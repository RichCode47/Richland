"use strict";
const express = require("express");
const { randomBytes } = require("node:crypto");
const v = require("../security/validation");
const { token, digest, equalDigest } = require("../security/passwords");
const { requireRoles } = require("../security/session");
const { createRateLimiter } = require("../security/rate-limit");
const { serializable } = require("../services/transactions");
const views = require("../services/views");
const admin = requireRoles("administrator");
const referencePattern = /^KPOU-[A-F0-9]{16}$/;
function validateApplication(body) {
  v.object(body, ["fullName", "email", "phone", "country", "city", "highestQualification", "programSlug", "intakeSlug", "institution", "personalStatement", "consent"]);
  const fullName = v.text(body.fullName, "full name", 160);
  const names = fullName.split(/\s+/); const firstName = names.shift(); const lastName = names.join(" ");
  if (firstName.length > 120 || lastName.length > 120) v.fail(400, "Name components must be at most 120 characters.");
  const data = { firstName, lastName, email: v.email(body.email), phone: v.text(body.phone, "phone", 30),
    country: v.text(body.country, "country", 100), city: v.text(body.city, "city", 100), highestQualification: v.text(body.highestQualification, "qualification", 200), institution: v.text(body.institution, "institution", 200, false), personalStatement: v.text(body.personalStatement, "personal statement", 2000, false) };
  if (!/^\+?[\d\s().-]+$/.test(data.phone) || data.phone.replace(/\D/g, "").length < 7) v.fail(400, "Provide a valid telephone number.");
  if (body.consent !== true) v.fail(400, "Confirm the application declaration.");
  return { data, programSlug: v.slug(body.programSlug), intakeSlug: v.slug(body.intakeSlug) };
}
function createAdmissionsRouter(prisma) {
  const router = express.Router();
  router.get("/admission-periods", async (_request, response) => {
    const rows = await prisma.admissionPeriod.findMany({ where: { status: { in: ["OPEN", "CLOSED", "ARCHIVED"] } }, orderBy: { classesStartAt: "desc" }, take: 100 });
    response.json({ intakes: rows.map(row => views.intake(row)) });
  });
  router.post("/applications", createRateLimiter(prisma, "application", 30), async (request, response) => {
    const { data, programSlug, intakeSlug } = validateApplication(request.body);
    if (request.account && request.account.email !== data.email) v.fail(400, "Use your account email when applying while signed in.");
    const accessCode = token(); const reference = `KPOU-${randomBytes(8).toString("hex").toUpperCase()}`;
    const result = await serializable(prisma, async tx => {
      const program = await tx.academicProgram.findFirst({ where: { slug: programSlug, isActive: true } });
      const period = await tx.admissionPeriod.findUnique({ where: { slug: intakeSlug } });
      if (!program || !period || views.intake(period).status !== "open") v.fail(409, "Choose an active program and a future intake open for applications.", "INTAKE_CLOSED");
      return tx.application.create({ data: { ...data, reference, applicantId: request.account?.id || null, programId: program.id, admissionPeriodId: period.id, status: "SUBMITTED", submittedAt: new Date(), consentAt: new Date(), accessCodeHash: digest(accessCode) }, include: views.applicationInclude });
    });
    response.status(201).json({ application: views.application(result), accessCode });
  });
  router.post("/applications/status", createRateLimiter(prisma, "tracking", 100), async (request, response) => {
    v.object(request.body, ["reference", "accessCode"]); const { reference, accessCode } = request.body;
    if (typeof reference !== "string" || !referencePattern.test(reference) || typeof accessCode !== "string" || accessCode.length !== 43) v.fail(404, "No matching application was found.", "NOT_FOUND");
    const record = await prisma.application.findUnique({ where: { reference }, include: views.applicationInclude });
    if (!record || !equalDigest(accessCode, record.accessCodeHash)) v.fail(404, "No matching application was found.", "NOT_FOUND");
    response.json({ application: views.application(record) });
  });
  router.get("/my/applications", requireRoles("applicant", "student", "administrator", "lecturer"), async (request, response) => {
    const rows = await prisma.application.findMany({ where: { applicantId: request.account.id }, include: views.applicationInclude, orderBy: { createdAt: "desc" }, take: 100 });
    response.json({ applications: rows.map(views.application) });
  });
  router.get("/admin/applications", admin, async (_request, response) => {
    const rows = await prisma.application.findMany({ include: views.applicationInclude, orderBy: { submittedAt: "desc" }, take: 100 });
    response.json({ applications: rows.map(views.application) });
  });
  router.put("/admin/admission-periods/:slug", admin, async (request, response) => {
    const slug = v.slug(request.params.slug);
    v.object(request.body, ["title", "startDate", "status", "applicationOpensAt", "applicationClosesAt"]);
    const data = { title: v.text(request.body.title, "intake title", 160), classesStartAt: v.date(request.body.startDate, "class start date"), status: v.text(request.body.status, "intake status", 20).toUpperCase() };
    if (!["DRAFT", "OPEN", "CLOSED", "ARCHIVED"].includes(data.status)) v.fail(400, "Choose a valid intake status.");
    for (const key of ["applicationOpensAt", "applicationClosesAt"]) if (key in request.body) data[key] = request.body[key] ? v.date(request.body[key], key) : null;
    if (data.applicationOpensAt && data.applicationClosesAt && data.applicationOpensAt >= data.applicationClosesAt) v.fail(400, "Applications must open before they close.");
    if (data.status === "OPEN" && data.classesStartAt <= new Date()) v.fail(400, "A historical intake cannot be opened.");
    const row = await prisma.admissionPeriod.upsert({ where: { slug }, create: { slug, ...data }, update: data });
    response.json({ intake: views.intake(row) });
  });
  router.put("/admin/applications/:reference/decision", admin, async (request, response) => {
    const reference = request.params.reference;
    if (!referencePattern.test(reference)) v.fail(404, "Application not found.", "NOT_FOUND");
    v.object(request.body, ["status", "message", "confirmAcceptance"]);
    const status = v.text(request.body.status, "decision", 30).toUpperCase();
    const message = v.text(request.body.message, "decision message", 2000, false);
    if (!["UNDER_REVIEW", "ACCEPTED", "REJECTED"].includes(status)) v.fail(400, "Choose a valid review decision.");
    if (status === "ACCEPTED" && request.body.confirmAcceptance !== true) v.fail(400, "Confirm acceptance before issuing a letter.");
    const row = await serializable(prisma, async tx => {
      const current = await tx.application.findUnique({ where: { reference }, include: views.applicationInclude });
      if (!current) v.fail(404, "Application not found.", "NOT_FOUND");
      if (["ACCEPTED", "REJECTED"].includes(current.status)) {
        if (current.status === status) return current;
        v.fail(409, "A final decision is already recorded.", "FINAL_DECISION");
      }
      if (!["SUBMITTED", "UNDER_REVIEW"].includes(current.status)) v.fail(409, "Only submitted applications can be reviewed.");
      const now = new Date(); const view = views.application(current);
      const letter = status === "ACCEPTED" ? { reference, issuedAt: now.toISOString(), applicantName: view.fullName, programTitle: view.programTitle, intakeTitle: view.intakeTitle, message, issuer: "Admissions Office" } : undefined;
      const updated = await tx.application.update({ where: { id: current.id }, data: { status, reviewNotes: message, reviewerId: request.account.id, reviewedAt: now, ...(letter ? { letter } : {}) }, include: views.applicationInclude });
      if (status !== "UNDER_REVIEW") await tx.admission.create({ data: { applicationId: current.id, programId: current.programId, admissionPeriodId: current.admissionPeriodId, decidedById: request.account.id, decision: status, decidedAt: now } });
      await tx.auditLog.create({ data: { actorId: request.account.id, action: "application.decision", entityType: "Application", entityId: current.id, details: { status } } });
      return updated;
    });
    response.json({ application: views.application(row) });
  });
  router.post("/student/register", requireRoles("applicant", "student"), async (request, response) => {
    v.object(request.body, ["reference", "accessCode"]); const reference = v.text(request.body.reference, "application reference", 40);
    const student = await serializable(prisma, async tx => {
      const row = await tx.application.findUnique({ where: { reference }, include: { admission: true } });
      if (!row || row.status !== "ACCEPTED" || !row.admission || row.email !== request.account.email || (row.applicantId !== request.account.id && !equalDigest(request.body.accessCode, row.accessCodeHash))) v.fail(403, "An accepted application belonging to your account is required.", "FORBIDDEN");
      const existing = await tx.student.findUnique({ where: { userId: request.account.id } });
      if (existing) { if (row.admission.studentId === existing.id) return existing; v.fail(409, "This account is already registered as a student."); }
      const studentNumber = `KPOU-${new Date().getFullYear()}-${randomBytes(8).toString("hex").toUpperCase()}`;
      const created = await tx.student.create({ data: { userId: request.account.id, programId: row.programId, studentNumber, enrolledAt: new Date() } });
      await tx.application.update({ where: { id: row.id }, data: { applicantId: request.account.id } });
      await tx.admission.update({ where: { id: row.admission.id }, data: { studentId: created.id } });
      const role = await tx.role.upsert({ where: { name: "student" }, create: { name: "student" }, update: {} });
      await tx.userRole.upsert({ where: { userId_roleId: { userId: request.account.id, roleId: role.id } }, create: { userId: request.account.id, roleId: role.id }, update: {} });
      return created;
    });
    response.status(201).json({ student });
  });
  return router;
}
module.exports = { createAdmissionsRouter, validateApplication };
