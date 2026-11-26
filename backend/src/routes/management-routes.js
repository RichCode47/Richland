"use strict";
const express = require("express");
const v = require("../security/validation");
const { roles, requireRoles, userView } = require("../security/session");
const { serializable } = require("../services/transactions");
const admin = requireRoles("administrator");
const has = (r, role) => r.account?.roles.some(x => x.role.name === role);
function announcementData(body) {
  v.object(body, ["title", "content", "isPublished", "publishedAt", "audiences"]);
  const data = { title: v.text(body.title, "announcement title", 240), content: v.text(body.content, "announcement", 20000), isPublished: v.boolean(body.isPublished, "isPublished") };
  if (!Array.isArray(body.audiences) || body.audiences.length < 1 || body.audiences.length > 5 || body.audiences.some(x => !["public", ...roles].includes(x))) v.fail(400, "Choose valid announcement audiences.");
  data.audiences = [...new Set(body.audiences)];
  data.publishedAt = data.isPublished ? (body.publishedAt ? v.date(body.publishedAt, "publication date") : new Date()) : null;
  return data;
}
function socialData(body) {
  const booleans = ["whatsappEnabled", "whatsappVerified", "facebookPageVerified", "socialButtonsVisible", "contactLinksVisible"];
  v.object(body, ["whatsappNumber", "whatsappMessage", "facebookPageUrl", ...booleans]);
  const data = {};
  for (const key of booleans) data[key] = v.boolean(body[key], key);
  data.whatsappNumber = v.text(body.whatsappNumber, "WhatsApp number", 40, false) || null;
  if (data.whatsappNumber && !["+260960902626", "+260970782181"].includes(data.whatsappNumber)) v.fail(400, "Choose a published KPOU contact number.");
  data.whatsappMessage = v.text(body.whatsappMessage, "WhatsApp message", 500);
  if (data.whatsappEnabled && (!data.whatsappVerified || !data.whatsappNumber)) v.fail(400, "Verify the selected WhatsApp number before enabling it.");
  data.facebookPageUrl = v.text(body.facebookPageUrl, "Facebook URL", 2048, false) || null;
  if (data.facebookPageUrl) { const url = new URL(v.url(data.facebookPageUrl)); if (!["facebook.com", "www.facebook.com", "m.facebook.com"].includes(url.hostname) || url.pathname === "/") v.fail(400, "Choose a Facebook profile or page."); }
  if (data.facebookPageVerified && !data.facebookPageUrl) v.fail(400, "Provide the confirmed Facebook URL.");
  return data;
}
function publicSettings(row) {
  return { whatsappNumber: row?.whatsappVerified && row?.whatsappEnabled ? row.whatsappNumber : null, whatsappEnabled: Boolean(row?.whatsappVerified && row?.whatsappEnabled), whatsappMessage: row?.whatsappMessage || "", facebookPageUrl: row?.facebookPageVerified ? row.facebookPageUrl : null, socialButtonsVisible: Boolean(row?.socialButtonsVisible), contactLinksVisible: Boolean(row?.contactLinksVisible) };
}
function createManagementRouter(prisma) {
  const router = express.Router();
  router.get("/announcements", async (request, response) => {
    const audiences = ["public", ...(request.account?.roles.map(r => r.role.name) || [])];
    const announcements = await prisma.announcement.findMany({ where: { isPublished: true, publishedAt: { lte: new Date() }, audiences: { hasSome: audiences } }, select: { id: true, title: true, content: true, publishedAt: true, audiences: true }, orderBy: [{ publishedAt: "desc" }, { id: "asc" }], take: 100 });
    response.json({ announcements });
  });
  router.get("/admin/announcements", admin, async (_request, response) => response.json({ announcements: await prisma.announcement.findMany({ orderBy: { createdAt: "desc" }, take: 200 }) }));
  router.post("/admin/announcements", admin, async (request, response) => response.status(201).json({ announcement: await prisma.announcement.create({ data: announcementData(request.body) }) }));
  router.put("/admin/announcements/:id", admin, async (request, response) => response.json({ announcement: await prisma.announcement.update({ where: { id: v.uuid(request.params.id) }, data: announcementData(request.body) }) }));
  router.delete("/admin/announcements/:id", admin, async (request, response) => {
    const id = v.uuid(request.params.id);
    await serializable(prisma, async tx => {
      await tx.announcement.delete({ where: { id } });
      await tx.auditLog.create({ data: { actorId: request.account.id, action: "announcement.delete", entityType: "Announcement", entityId: id } });
    });
    response.status(204).end();
  });
  router.get("/social-settings", async (_request, response) => response.json({ settings: publicSettings(await prisma.socialMediaSettings.findUnique({ where: { id: "public" } })) }));
  router.get("/admin/social-settings", admin, async (_request, response) => {
    const settings = await prisma.socialMediaSettings.findUnique({ where: { id: "public" } });
    response.json({ settings: settings || { whatsappNumber: null, whatsappEnabled: false, whatsappVerified: false, whatsappMessage: "", facebookPageUrl: null, facebookPageVerified: false, socialButtonsVisible: false, contactLinksVisible: false } });
  });
  router.put("/admin/social-settings", admin, async (request, response) => {
    const data = socialData(request.body);
    response.json({ settings: await prisma.socialMediaSettings.upsert({ where: { id: "public" }, create: { id: "public", ...data }, update: data }) });
  });
  router.get("/dashboard", requireRoles(...roles), async (request, response) => {
    if (has(request, "administrator")) {
      const [users, students, lecturers, programs, courses, applications, pendingApplications, announcements] = await Promise.all([prisma.user.count(), prisma.student.count(), prisma.lecturer.count(), prisma.academicProgram.count(), prisma.course.count(), prisma.application.count(), prisma.application.count({ where: { status: { in: ["SUBMITTED", "UNDER_REVIEW"] } } }), prisma.announcement.count()]);
      return response.json({ role: "administrator", statistics: { users, students, lecturers, programs, courses, applications, pendingApplications, announcements } });
    }
    const applications = await prisma.application.count({ where: { applicantId: request.account.id } });
    const student = has(request, "student") ? await prisma.student.findUnique({ where: { userId: request.account.id }, select: { studentNumber: true, status: true, _count: { select: { enrolments: true } } } }) : null;
    const teachingCourses = has(request, "lecturer") ? await prisma.courseLecturer.count({ where: { lecturer: { userId: request.account.id } } }) : 0;
    response.json({ role: has(request, "lecturer") ? "lecturer" : has(request, "student") ? "student" : "applicant", applications, student, teachingCourses });
  });
  router.get("/admin/users", admin, async (_request, response) => {
    const users = await prisma.user.findMany({ include: { roles: { include: { role: true } } }, take: 200, orderBy: { createdAt: "desc" } });
    response.json({ users: users.map(u => ({ ...userView(u), isActive: u.isActive })) });
  });
  router.put("/admin/users/:id", admin, async (request, response) => {
    const id = v.uuid(request.params.id); v.object(request.body, ["roles", "isActive"]);
    if (!Array.isArray(request.body.roles) || request.body.roles.length < 1 || request.body.roles.some(r => !roles.includes(r))) v.fail(400, "Choose valid roles.");
    const selectedRoles = [...new Set(request.body.roles)]; const isActive = v.boolean(request.body.isActive, "isActive");
    await serializable(prisma, async tx => {
      const current = await tx.user.findUnique({ where: { id }, include: { roles: { include: { role: true } } } });
      if (!current) v.fail(404, "User not found.", "NOT_FOUND");
      const removingAdmin = current.isActive && current.roles.some(r => r.role.name === "administrator") && (!isActive || !selectedRoles.includes("administrator"));
      if (removingAdmin && await tx.user.count({ where: { isActive: true, roles: { some: { role: { name: "administrator" } } } } }) <= 1) v.fail(409, "Keep at least one active administrator.");
      if (selectedRoles.includes("student") && !await tx.student.findUnique({ where: { userId: id } })) v.fail(400, "Student status must be created from an accepted application.");
      await tx.userRole.deleteMany({ where: { userId: id } });
      for (const name of selectedRoles) {
        const role = await tx.role.upsert({ where: { name }, create: { name }, update: {} });
        await tx.userRole.create({ data: { userId: id, roleId: role.id } });
      }
      if (selectedRoles.includes("lecturer")) await tx.lecturer.upsert({ where: { userId: id }, create: { userId: id }, update: {} });
      await tx.user.update({ where: { id }, data: { isActive } });
      await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.auditLog.create({ data: { actorId: request.account.id, action: "user.permissions", entityType: "User", entityId: id, details: { roles: selectedRoles, isActive } } });
    }); response.json({ updated: true });
  });
  router.get("/admin/students", admin, async (_request, response) => response.json({ students: await prisma.student.findMany({ include: { user: { select: { id: true, email: true, displayName: true, isActive: true } }, program: true }, take: 200, orderBy: { createdAt: "desc" } }) }));
  router.put("/admin/students/:id", admin, async (request, response) => {
    v.object(request.body, ["status"]); const status = v.text(request.body.status, "student status", 20).toUpperCase();
    if (!["ACTIVE", "INACTIVE", "SUSPENDED", "WITHDRAWN", "GRADUATED"].includes(status)) v.fail(400, "Choose a valid student status.");
    response.json({ student: await prisma.student.update({ where: { id: v.uuid(request.params.id) }, data: { status } }) });
  });
  router.get("/admin/lecturers", admin, async (_request, response) => response.json({ lecturers: await prisma.lecturer.findMany({ include: { user: { select: { id: true, displayName: true, email: true, isActive: true } }, courseAssignments: { include: { course: true } } }, take: 200 }) }));
  return router;
}
module.exports = { createManagementRouter, announcementData, socialData };
