"use strict";
const { digest, equalDigest } = require("./passwords");
const { fail } = require("./validation");
const roles = ["administrator", "lecturer", "student", "applicant"];
function cookieNames(production) { return { session: production ? "__Host-kpou_session" : "kpou_session", csrf: production ? "__Host-kpou_csrf" : "kpou_csrf" }; }
function cookies(request) {
  return Object.fromEntries((request.headers.cookie || "").split(";").map(s => s.trim().split(/=(.*)/s).slice(0, 2)).filter(p => p.length === 2));
}
function userView(user) { return { id: user.id, email: user.email, displayName: user.displayName || "", emailVerified: Boolean(user.emailVerifiedAt), roles: user.roles.map(r => r.role.name), phone: user.phone || "", city: user.city || "", country: user.country || "" }; }
function setSessionCookies(response, sessionToken, csrf, expiresAt, production) {
  const names = cookieNames(production);
  const options = { secure: production, sameSite: "lax", path: "/", expires: expiresAt };
  response.cookie(names.session, sessionToken, { ...options, httpOnly: true });
  response.cookie(names.csrf, csrf, options);
}
function clearCookies(response, production) { for (const name of Object.values(cookieNames(production))) response.clearCookie(name, { path: "/", secure: production, sameSite: "lax" }); }
function createSessionMiddleware(prisma, { production = false } = {}) {
  return async (request, _response, next) => {
    try {
      const value = cookies(request)[cookieNames(production).session];
      if (value && /^[A-Za-z0-9_-]{43}$/.test(value)) {
        const session = await prisma.session.findUnique({ where: { tokenHash: digest(value) }, include: { user: { include: { roles: { include: { role: true } } } } } });
        if (session && !session.revokedAt && session.expiresAt > new Date() && session.user.isActive) { request.session = session; request.account = session.user; }
      }
      next();
    } catch (error) { next(error); }
  };
}
const requireAccount = requireRoles(...roles);
function requireRoles(...allowed) {
  return (request, _response, next) => {
    try { if (!request.account) fail(401, "Sign in to continue.", "UNAUTHENTICATED"); if (!request.account.roles.some(r => allowed.includes(r.role.name))) fail(403, "You do not have permission for this action.", "FORBIDDEN"); next(); } catch (e) { next(e); }
  };
}
function protectWrites({ appOrigin, production = false } = {}) {
  return (request, _response, next) => {
    try {
      if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return next();
      const expected = appOrigin || `${request.protocol}://${request.get("host")}`;
      if (request.get("sec-fetch-site") === "cross-site" || (request.get("origin") && request.get("origin") !== expected)) fail(403, "Cross-site requests are not allowed.", "CSRF_REJECTED");
      if (request.session && !equalDigest(request.get("x-csrf-token"), request.session.csrfHash)) fail(403, "Refresh the page and try again.", "CSRF_REJECTED");
      next();
    } catch (error) { next(error); }
  };
}
module.exports = { roles, cookies, cookieNames, userView, setSessionCookies, clearCookies, createSessionMiddleware, requireAccount, requireRoles, protectWrites };
