"use strict";
const express = require("express");
const v = require("../security/validation");
const { requireRoles } = require("../security/session");
const { serializable } = require("../services/transactions");
const { programme } = require("../services/views");
const admin = requireRoles("administrator");
const member = requireRoles("administrator", "lecturer", "student", "applicant");
const hasRole = (request, role) => request.account?.roles.some(r => r.role.name === role);
async function canManageCourse(prisma, request, id) {
  if (hasRole(request, "administrator")) return true;
  if (!hasRole(request, "lecturer")) return false;
  const lecturer = await prisma.lecturer.findUnique({ where: { userId: request.account.id } });
  return Boolean(lecturer && await prisma.courseLecturer.findUnique({ where: { courseId_lecturerId: { courseId: id, lecturerId: lecturer.id } } }));
}
async function courseAccess(prisma, request, id) {
  if (await canManageCourse(prisma, request, id)) return true;
  if (!hasRole(request, "student")) return false;
  const student = await prisma.student.findUnique({ where: { userId: request.account.id } });
  return Boolean(student && student.status === "ACTIVE" && await prisma.enrolment.findFirst({ where: { courseId: id, studentId: student.id, status: { in: ["ENROLLED", "COMPLETED"] } } }));
}
function programData(body, create = false) {
  v.object(body, ["slug", "name", "credentialLevel", "description", "admissionRequirements", "duration", "tuitionFees", "delivery", "isActive"]);
  const data = {};
  for (const [key, max] of Object.entries({ name: 240, description: 5000, admissionRequirements: 5000, duration: 200, tuitionFees: 200, delivery: 80 })) {
    if (key in body) data[key === "tuitionFees" ? "tuitionInformation" : key] = v.text(body[key], key, max, ["name", "delivery"].includes(key)) || null;
  }
  if (create) { data.slug = v.slug(body.slug); data.name = v.text(body.name, "program name", 240); }
  if ("credentialLevel" in body || create) { data.credentialLevel = v.text(body.credentialLevel, "credential", 20).toUpperCase(); if (!["DIPLOMA", "BACHELOR", "MASTER"].includes(data.credentialLevel)) v.fail(400, "Choose a valid credential."); }
  if ("isActive" in body) data.isActive = v.boolean(body.isActive, "isActive");
  return data;
}
function createAcademicRouter(prisma) {
  const router = express.Router();
  router.post("/admin/programs", admin, async (request, response) => response.status(201).json({ program: programme(await prisma.academicProgram.create({ data: programData(request.body, true) })) }));
  router.put("/admin/programs/:slug", admin, async (request, response) => response.json({ program: programme(await prisma.academicProgram.update({ where: { slug: v.slug(request.params.slug) }, data: programData(request.body) })) }));
  router.delete("/admin/programs/:slug", admin, async (request, response) => { await prisma.academicProgram.update({ where: { slug: v.slug(request.params.slug) }, data: { isActive: false } }); response.status(204).end(); });
  router.get("/admin/programs", admin, async (_request, response) => response.json({ programs: await prisma.academicProgram.findMany({ orderBy: { name: "asc" }, take: 500 }) }));
  router.get("/courses", async (request, response) => {
    const where = { isActive: true };
    if (request.query.program) where.programs = { some: { program: { slug: v.slug(request.query.program), isActive: true } } };
    const courses = await prisma.course.findMany({ where, select: { id: true, code: true, title: true, description: true }, orderBy: { title: "asc" }, take: 200 });
    response.json({ courses });
  });
  router.get("/courses/:id", async (request, response) => {
    const id = v.uuid(request.params.id);
    const row = await prisma.course.findFirst({ where: { id, ...(hasRole(request, "administrator") ? {} : { isActive: true }) }, select: { id: true, code: true, title: true, description: true } });
    if (!row) v.fail(404, "Course not found.", "NOT_FOUND");
    const access = await courseAccess(prisma, request, id);
    const manage = await canManageCourse(prisma, request, id);
    const materials = access ? await prisma.learningMaterial.findMany({ where: { courseId: id, ...(manage ? {} : { isPublished: true }) }, select: { id: true, title: true, description: true, type: true, externalUrl: true, isPublished: true }, orderBy: { createdAt: "asc" }, take: 200 }) : [];
    response.json({ course: row, canAccessMaterials: access, materials });
  });
  router.get("/admin/courses", admin, async (_request, response) => response.json({ courses: await prisma.course.findMany({ include: { lecturerAssignments: { include: { lecturer: { include: { user: { select: { id: true, email: true, displayName: true } } } } } } }, orderBy: { title: "asc" }, take: 500 }) }));
  async function saveCourse(request, response) {
    v.object(request.body, ["code", "title", "description", "isActive", "programSlug", "semesterId"]);
    const data = {};
    if (request.method === "POST" || "code" in request.body) data.code = v.text(request.body.code, "course code", 80);
    if (request.method === "POST" || "title" in request.body) data.title = v.text(request.body.title, "course title", 240);
    if ("description" in request.body) data.description = v.text(request.body.description, "description", 10000, false);
    if ("isActive" in request.body) data.isActive = v.boolean(request.body.isActive, "isActive");
    if ("semesterId" in request.body) data.semesterId = request.body.semesterId ? v.uuid(request.body.semesterId) : null;
    const row = await serializable(prisma, async tx => {
      const course = request.method === "POST" ? await tx.course.create({ data }) : await tx.course.update({ where: { id: v.uuid(request.params.id) }, data });
      if (request.body.programSlug) {
        const program = await tx.academicProgram.findUnique({ where: { slug: v.slug(request.body.programSlug) } });
        if (!program) v.fail(400, "Choose an existing programme.");
        const existing = await tx.programCourse.findUnique({ where: { programId_courseId: { programId: program.id, courseId: course.id } } });
        if (!existing) {
          const order = await tx.programCourse.aggregate({ where: { programId: program.id }, _max: { displayOrder: true } });
          await tx.programCourse.create({ data: { programId: program.id, courseId: course.id, displayOrder: (order._max.displayOrder ?? -1) + 1 } });
        }
      }
      return course;
    });
    response.status(request.method === "POST" ? 201 : 200).json({ course: row });
  }
  router.post("/admin/courses", admin, saveCourse);
  router.put("/admin/courses/:id", admin, saveCourse);
  router.delete("/admin/courses/:id", admin, async (request, response) => { await prisma.course.update({ where: { id: v.uuid(request.params.id) }, data: { isActive: false } }); response.status(204).end(); });
  router.put("/admin/courses/:id/lecturer", admin, async (request, response) => {
    v.object(request.body, ["userId"]); const courseId = v.uuid(request.params.id); const userId = v.uuid(request.body.userId);
    const row = await serializable(prisma, async tx => {
      const user = await tx.user.findFirst({ where: { id: userId, isActive: true, roles: { some: { role: { name: "lecturer" } } } } });
      if (!user) v.fail(400, "Choose an active lecturer account.");
      const lecturer = await tx.lecturer.upsert({ where: { userId }, create: { userId }, update: {} });
      return tx.courseLecturer.upsert({ where: { courseId_lecturerId: { courseId, lecturerId: lecturer.id } }, create: { courseId, lecturerId: lecturer.id }, update: {} });
    }); response.json({ assignment: row });
  });
  router.post("/courses/:id/materials", requireRoles("administrator", "lecturer"), async (request, response) => {
    const courseId = v.uuid(request.params.id);
    if (!await canManageCourse(prisma, request, courseId)) v.fail(403, "You are not assigned to this course.", "FORBIDDEN");
    v.object(request.body, ["title", "description", "externalUrl", "isPublished", "type"]);
    const type = (request.body.type || "LINK").toUpperCase();
    if (!["DOCUMENT", "PRESENTATION", "VIDEO", "AUDIO", "LINK", "OTHER"].includes(type)) v.fail(400, "Choose a valid material type.");
    const material = await prisma.learningMaterial.create({ data: { courseId, title: v.text(request.body.title, "material title", 240), description: v.text(request.body.description, "description", 5000, false), externalUrl: v.url(request.body.externalUrl), isPublished: v.boolean(request.body.isPublished ?? false, "isPublished"), type, uploadedById: request.account.id }, select: { id: true, title: true, externalUrl: true, isPublished: true } });
    response.status(201).json({ material });
  });
  router.put("/courses/:id/materials/:materialId", requireRoles("administrator", "lecturer"), async (request, response) => {
    const courseId = v.uuid(request.params.id); const id = v.uuid(request.params.materialId);
    if (!await canManageCourse(prisma, request, courseId)) v.fail(403, "You are not assigned to this course.", "FORBIDDEN");
    v.object(request.body, ["title", "description", "externalUrl", "isPublished"]);
    const data = {}; if ("title" in request.body) data.title = v.text(request.body.title, "title", 240);
    if ("description" in request.body) data.description = v.text(request.body.description, "description", 5000, false);
    if ("externalUrl" in request.body) data.externalUrl = v.url(request.body.externalUrl);
    if ("isPublished" in request.body) data.isPublished = v.boolean(request.body.isPublished, "isPublished");
    const result = await prisma.learningMaterial.updateMany({ where: { id, courseId }, data });
    if (result.count !== 1) v.fail(404, "Material not found.", "NOT_FOUND"); response.json({ updated: true });
  });
  router.get("/semesters", async (_request, response) => response.json({ semesters: await prisma.semester.findMany({ orderBy: { startsAt: "desc" }, take: 100 }) }));
  router.post("/admin/academic-years", admin, async (request, response) => {
    v.object(request.body, ["name", "startsAt", "endsAt"]); const data = { name: v.text(request.body.name, "year name", 80), startsAt: v.date(request.body.startsAt, "start date"), endsAt: v.date(request.body.endsAt, "end date") };
    if (data.startsAt >= data.endsAt) v.fail(400, "The year must end after its start.");
    response.status(201).json({ academicYear: await prisma.academicYear.create({ data }) });
  });
  router.post("/admin/semesters", admin, async (request, response) => {
    v.object(request.body, ["academicYearId", "name", "startsAt", "endsAt"]);
    const data = { academicYearId: v.uuid(request.body.academicYearId), name: v.text(request.body.name, "semester name", 80), startsAt: v.date(request.body.startsAt, "start date"), endsAt: v.date(request.body.endsAt, "end date") };
    const year = await prisma.academicYear.findUnique({ where: { id: data.academicYearId } });
    if (!year || data.startsAt >= data.endsAt || data.startsAt < year.startsAt || data.endsAt > year.endsAt) v.fail(400, "Semester dates must fall within its academic year.");
    response.status(201).json({ semester: await prisma.semester.create({ data }) });
  });
  router.get("/admin/academic-years", admin, async (_request, response) => response.json({ academicYears: await prisma.academicYear.findMany({ orderBy: { startsAt: "desc" }, take: 100 }) }));
  router.get("/student/profile", requireRoles("student"), async (request, response) => {
    const student = await prisma.student.findUnique({ where: { userId: request.account.id }, include: { program: true, enrolments: { include: { course: true, semester: true } }, courseProgress: true } });
    if (!student) v.fail(404, "Student profile not found.", "NOT_FOUND"); response.json({ student });
  });
  router.post("/student/enrolments", requireRoles("student"), async (request, response) => {
    v.object(request.body, ["courseId", "semesterId"]); const courseId = v.uuid(request.body.courseId); const semesterId = v.uuid(request.body.semesterId);
    const enrolment = await serializable(prisma, async tx => {
      const student = await tx.student.findUnique({ where: { userId: request.account.id } });
      if (!student || student.status !== "ACTIVE") v.fail(403, "An active student record is required.", "FORBIDDEN");
      const course = await tx.course.findFirst({ where: { id: courseId, isActive: true, programs: { some: { programId: student.programId } } } });
      const semester = await tx.semester.findUnique({ where: { id: semesterId } });
      if (!course || !semester || semester.endsAt < new Date() || (course.semesterId && course.semesterId !== semesterId)) v.fail(400, "Choose an available course in your programme and its valid semester.");
      return tx.enrolment.upsert({ where: { studentId_courseId_semesterId: { studentId: student.id, courseId, semesterId } }, create: { studentId: student.id, courseId, semesterId, status: "ENROLLED", enrolledAt: new Date() }, update: {} });
    }); response.status(201).json({ enrolment });
  });
  router.put("/student/progress/:id", requireRoles("student"), async (request, response) => {
    v.object(request.body, ["progressPercent"]); const courseId = v.uuid(request.params.id);
    const value = request.body.progressPercent;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) v.fail(400, "Progress must be between 0 and 100.");
    const student = await prisma.student.findUnique({ where: { userId: request.account.id } });
    if (!student || student.status !== "ACTIVE" || !await prisma.enrolment.findFirst({ where: { studentId: student.id, courseId, status: { in: ["ENROLLED", "COMPLETED"] } } })) v.fail(403, "Enrol in this course before recording learning progress.", "FORBIDDEN");
    const data = { progressPercent: value, lastActivityAt: new Date(), completedAt: value === 100 ? new Date() : null };
    const progress = await prisma.courseProgress.upsert({ where: { studentId_courseId: { studentId: student.id, courseId } }, create: { studentId: student.id, courseId, ...data }, update: data });
    response.json({ progress, type: "self-reported-learning-progress" });
  });
  router.get("/lecturer/courses", requireRoles("lecturer"), async (request, response) => {
    const courses = await prisma.course.findMany({ where: { lecturerAssignments: { some: { lecturer: { userId: request.account.id } } } }, include: { enrolments: { select: { id: true, status: true, student: { select: { studentNumber: true, user: { select: { displayName: true } } } } } }, progress: { select: { studentId: true, progressPercent: true, student: { select: { studentNumber: true, user: { select: { displayName: true } } } } } } }, take: 200 });
    response.json({ courses });
  });
  return router;
}
module.exports = { createAcademicRouter, courseAccess, canManageCourse, programData };
