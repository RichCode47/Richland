"use strict";
const express = require("express");
const { object, text, email, fail } = require("../security/validation");
const { hashPassword, verifyPassword, validatePassword, token, digest } = require("../security/passwords");
const { userView, setSessionCookies, clearCookies, requireRoles } = require("../security/session");
const { createRateLimiter } = require("../security/rate-limit");
const userInclude = { roles: { include: { role: true } } };
function createAuthRouter(prisma, { production = false, sendEmail = null } = {}) {
  const router = express.Router();
  const authLimit = createRateLimiter(prisma, "auth", 30);
  async function issueSession(request, response, user) {
    const value = token(); const csrf = token(); const expiresAt = new Date(Date.now() + 7 * 86400000);
    await prisma.session.create({ data: { userId: user.id, tokenHash: digest(value), csrfHash: digest(csrf), expiresAt, userAgent: (request.get("user-agent") || "").slice(0, 1000) } });
    setSessionCookies(response, value, csrf, expiresAt, production);
    return userView(user);
  }
  async function verification(user) {
    const value = token();
    await prisma.emailVerificationToken.create({ data: { userId: user.id, tokenHash: digest(value), expiresAt: new Date(Date.now() + 86400000) } });
    await sendEmail({ email: user.email, purpose: "verify-email", token: value });
  }
  router.get("/session", (request, response) => response.json({ user: request.account ? userView(request.account) : null, emailVerificationSupported: Boolean(sendEmail) }));
  router.post("/register", authLimit, async (request, response) => {
    object(request.body, ["email", "password", "displayName"]);
    const address = email(request.body.email); const displayName = text(request.body.displayName, "full name", 160);
    const passwordHash = await hashPassword(request.body.password);
    const user = await prisma.$transaction(async tx => {
      const role = await tx.role.upsert({ where: { name: "applicant" }, create: { name: "applicant" }, update: {} });
      return tx.user.create({ data: { email: address, displayName, passwordHash, roles: { create: { roleId: role.id } } }, include: userInclude });
    });
    let verificationQueued = false;
    if (sendEmail) { try { await verification(user); verificationQueued = true; } catch { /* Account remains usable; verification may be requested again. */ } }
    response.status(201).json({ user: await issueSession(request, response, user), emailVerificationSupported: Boolean(sendEmail), verificationQueued });
  });
  router.post("/login", authLimit, async (request, response) => {
    object(request.body, ["email", "password"]);
    const address = email(request.body.email);
    const user = await prisma.user.findUnique({ where: { email: address }, include: userInclude });
    const matches = await verifyPassword(request.body.password, user?.passwordHash);
    if (!matches || !user?.isActive) fail(401, "Email or password is incorrect.", "INVALID_CREDENTIALS");
    // Rotate an existing authenticated session on every successful login.
    if (request.session) await prisma.session.update({ where: { id: request.session.id }, data: { revokedAt: new Date() } });
    response.json({ user: await issueSession(request, response, user) });
  });
  router.post("/logout", requireRoles("administrator", "lecturer", "student", "applicant"), async (request, response) => {
    await prisma.session.update({ where: { id: request.session.id }, data: { revokedAt: new Date() } });
    clearCookies(response, production); response.status(204).end();
  });
  router.get("/profile", requireRoles("administrator", "lecturer", "student", "applicant"), (request, response) => response.json({ user: userView(request.account) }));
  router.patch("/profile", requireRoles("administrator", "lecturer", "student", "applicant"), async (request, response) => {
    object(request.body, ["displayName", "phone", "city", "country"]); const data = {};
    for (const [key, max] of Object.entries({ displayName: 160, phone: 40, city: 100, country: 100 })) if (key in request.body) data[key] = text(request.body[key], key, max, key === "displayName");
    const user = await prisma.user.update({ where: { id: request.account.id }, data, include: userInclude });
    response.json({ user: userView(user) });
  });
  router.post("/forgot-password", authLimit, async (request, response) => {
    object(request.body, ["email"]); const address = email(request.body.email);
    if (!sendEmail) fail(503, "Email recovery is not configured. Contact university support.", "EMAIL_UNAVAILABLE");
    const user = await prisma.user.findUnique({ where: { email: address } });
    if (user?.isActive) {
      const value = token();
      await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: digest(value), expiresAt: new Date(Date.now() + 30 * 60000) } });
      await sendEmail({ email: address, purpose: "reset-password", token: value });
    }
    response.status(202).json({ message: "If an active account exists, recovery instructions will be delivered." });
  });
  router.post("/reset-password", authLimit, async (request, response) => {
    object(request.body, ["token", "password"]); const value = text(request.body.token, "recovery token", 100);
    validatePassword(request.body.password); const passwordHash = await hashPassword(request.body.password);
    await prisma.$transaction(async tx => {
      const record = await tx.passwordResetToken.findUnique({ where: { tokenHash: digest(value) } });
      if (!record || record.usedAt || record.expiresAt <= new Date()) fail(400, "This recovery link is invalid or expired.");
      const changed = await tx.passwordResetToken.updateMany({ where: { id: record.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
      if (changed.count !== 1) fail(400, "This recovery link has already been used.");
      await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
      await tx.session.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.passwordResetToken.updateMany({ where: { userId: record.userId, usedAt: null }, data: { usedAt: new Date() } });
    });
    clearCookies(response, production); response.json({ message: "Password updated. Sign in again." });
  });
  router.post("/request-verification", authLimit, requireRoles("administrator", "lecturer", "student", "applicant"), async (request, response) => {
    if (!sendEmail) fail(503, "Email verification is not configured.", "EMAIL_UNAVAILABLE");
    if (!request.account.emailVerifiedAt) await verification(request.account);
    response.status(202).json({ message: "Verification instructions requested." });
  });
  router.post("/verify-email", authLimit, async (request, response) => {
    object(request.body, ["token"]); const value = text(request.body.token, "verification token", 100);
    await prisma.$transaction(async tx => {
      const record = await tx.emailVerificationToken.findUnique({ where: { tokenHash: digest(value) } });
      if (!record || record.usedAt || record.expiresAt <= new Date()) fail(400, "This verification link is invalid or expired.");
      const changed = await tx.emailVerificationToken.updateMany({ where: { id: record.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
      if (changed.count !== 1) fail(400, "This verification link has already been used.");
      await tx.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } });
    });
    response.json({ message: "Email verified." });
  });
  return router;
}
module.exports = { createAuthRouter };
