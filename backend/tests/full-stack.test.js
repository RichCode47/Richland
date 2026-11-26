"use strict";
const assert = require("node:assert/strict");
const { test, before, after } = require("node:test");
const fs = require("node:fs");
const { createSqlTestDatabase } = require("../../test-support/sql-database");
const { createTestFetch } = require("../../test-support/http-client");
const { createRuntimeApp } = require("../src/runtime");
const { hashPassword, digest } = require("../src/security/passwords");
const { seedCatalogue } = require("../../scripts/seed-postgres");
let database, prisma, fetch, admin, lecturer, applicant, outsider, program, course, semester, application, accessCode;
const sentMail = [];
const password = "Test-only strong password 2026!";
class Client {
  jar = new Map();
  async send(path, method = "GET", body, { csrf = true, origin = "http://kpou.test" } = {}) {
    const headers = { Origin: origin };
    if (this.jar.size) headers.Cookie = [...this.jar].map(([k,v]) => k + "=" + v).join("; ");
    if (csrf && this.jar.has("kpou_csrf")) headers["X-CSRF-Token"] = this.jar.get("kpou_csrf");
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(path, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    for (const header of response.headers.getSetCookie()) for (const match of header.matchAll(/(kpou_session|kpou_csrf)=([^;,]*)/g)) this.jar.set(match[1], match[2]);
    const data = response.status === 204 ? null : await response.json();
    return { status: response.status, data, headers: response.headers };
  }
}
async function account(email, role) {
  const result = await prisma.user.create({ data: { email, passwordHash: await hashPassword(password), displayName: role + " test user", roles: { create: { role: { connect: { name: role } } } } } });
  const client = new Client();
  assert.equal((await client.send("/api/auth/login", "POST", { email, password })).status, 200);
  return { client, user: result };
}
before(async () => {
  database = await createSqlTestDatabase(); prisma = database.prisma;
  fetch = createTestFetch(createRuntimeApp({ prisma, environment: { APP_ORIGIN: "http://kpou.test" }, logger: { error() {} }, sendEmail: async message => sentMail.push(message) }));
  await seedCatalogue(prisma);
  admin = await account("admin@example.test", "administrator");
  lecturer = await account("lecturer@example.test", "lecturer");
  applicant = { client: new Client() };
  outsider = await account("outsider@example.test", "applicant");
});
after(async () => { await database?.close(); });
test("runtime serves original branding and new pages without a preview gate or Firebase client", async () => {
  for (const route of ["/", "/account.html", "/portal.html", "/courses.html", "/announcements.html", "/assets/kpou-logo.jpg", "/vendor/bootstrap/bootstrap.bundle.min.js"]) {
    const response = await fetch(route); assert.equal(response.status, 200, route);
    if (route.endsWith(".html") || route === "/") { const html = await response.text(); assert.match(html, /Kings and Priests/); assert.doesNotMatch(html, /Website preview|gstatic.com\/firebase/); }
  }
  assert.doesNotMatch(fs.readFileSync("admin.js", "utf8"), /firebase|gstatic|getIdToken/);
  for (const route of ["/.env", "/package.json", "/backend/prisma/schema.prisma"]) assert.equal((await fetch(route)).status, 404);
});
test("public page assets, links, module imports and portal form identifiers resolve", async () => {
  for (const page of ["index.html", "program.html", "admissions.html", "contact.html", "admin.html", "account.html", "portal.html", "courses.html", "announcements.html"]) {
    const html = fs.readFileSync(page, "utf8");
    const targets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]);
    for (const target of targets) {
      if (/^(https?:|tel:|mailto:|#)/.test(target)) continue;
      const url = new URL(target, "http://kpou.test/" + page);
      assert.equal((await fetch(url.pathname + url.search)).status, 200, page + " -> " + target);
    }
  }
  for (const [script, page] of [["portal.js", "portal.html"], ["account.js", "account.html"]]) {
    const code = fs.readFileSync(script, "utf8"); const html = fs.readFileSync(page, "utf8");
    const ids = script === "portal.js" ? [...code.matchAll(/\$\("([^"]+)"\)/g)].map(m => m[1]) : [...code.matchAll(/querySelector\("#([^"]+)"\)/g)].map(m => m[1]);
    for (const id of ids) assert.ok(html.includes('id="' + id + '"'), script + " missing element " + id);
  }
});
test("additive upgrade preserves existing data and public registration is unavailable without its database", async () => {
  const { PGlite } = require("@electric-sql/pglite"); const db = new PGlite();
  try {
    await db.exec(fs.readFileSync("backend/prisma/migrations/20261027000000_init/migration.sql", "utf8"));
    await db.query('INSERT INTO "User" ("id", "email", "passwordHash", "updatedAt") VALUES ($1, $2, $3, CURRENT_TIMESTAMP)', ["11111111-1111-4111-8111-111111111111", "preserved@example.test", "existing-password-hash"]);
    await db.exec(fs.readFileSync("backend/prisma/migrations/20261126000000_runtime_integration/migration.sql", "utf8"));
    const preserved = await db.query('SELECT "passwordHash", "displayName" FROM "User" WHERE "email" = $1', ["preserved@example.test"]);
    assert.equal(preserved.rows[0].passwordHash, "existing-password-hash"); assert.equal(preserved.rows[0].displayName, null);
  } finally { await db.close(); }
  const denied = { $queryRaw: async () => { throw Object.assign(new Error("private database location"), { code: "EACCES" }); }, rateLimitBucket: { upsert: async () => { throw Object.assign(new Error("private database location"), { code: "EACCES" }); } } };
  const request = createTestFetch(createRuntimeApp({ prisma: denied, environment: {}, logger: { error() {} }, sendEmail: null }));
  const response = await request("/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "blocked@example.test", displayName: "Blocked", password }) });
  assert.equal(response.status, 503); assert.doesNotMatch(JSON.stringify(await response.json()), /private database location/);
});
test("migrations create relational tables and preserve constraints", async () => {
  const tables = await prisma.$queryRaw`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`;
  assert.ok(tables.some(t => t.table_name === "EmailVerificationToken"));
  assert.ok(tables.some(t => t.table_name === "RateLimitBucket"));
  await assert.rejects(prisma.user.create({ data: { email: "admin@example.test", passwordHash: "not-a-password" } }), { code: "P2002" });
});
test("programme data comes from SQL and both API prefixes use the same frontend-compatible contract", async () => {
  const publicClient = new Client();
  const one = await publicClient.send("/api/programs"); const versioned = await publicClient.send("/api/v1/programs");
  assert.equal(one.status, 200); assert.deepEqual(one.data, versioned.data); assert.equal(one.data.programs.length, 10);
  for (const p of one.data.programs) { assert.equal(p.is_preview, false); assert.equal(p.delivery, "online"); assert.equal(typeof p.credential_level, "string"); }
  program = await prisma.academicProgram.findFirst({ where: { slug: "diploma-pastoral-theology" } });
  const changed = await admin.client.send("/api/admin/programs/" + program.slug, "PUT", { description: "A SQL-persisted description", duration: "Approved duration", tuitionFees: "Published fee information" });
  assert.equal(changed.status, 200);
  const detail = await publicClient.send("/api/programs/" + program.slug);
  assert.equal(detail.data.program.description, "A SQL-persisted description");
  assert.equal(detail.data.program.tuition_fees, "Published fee information");
  assert.equal((await publicClient.send("/api/health/ready")).status, 200);
  assert.equal((await publicClient.send("/api/health")).status, 200);
});
test("registration rejects privilege injection and weak passwords, hashes passwords and sets secure session attributes", async () => {
  const c = applicant.client;
  assert.equal((await c.send("/api/auth/register", "POST", { email: "new@example.test", displayName: "New User", password: "short" })).status, 400);
  assert.equal((await c.send("/api/auth/register", "POST", { email: "new@example.test", displayName: "New User", password, roles: ["administrator"] })).status, 400);
  const result = await c.send("/api/auth/register", "POST", { email: "new@example.test", displayName: "New Applicant", password });
  assert.equal(result.status, 201); assert.deepEqual(result.data.user.roles, ["applicant"]);
  applicant.user = await prisma.user.findUnique({ where: { email: "new@example.test" } });
  assert.notEqual(applicant.user.passwordHash, password); assert.match(applicant.user.passwordHash, /^scrypt\$/);
  assert.equal(JSON.stringify(result.data).includes("passwordHash"), false);
  assert.match(result.headers.get("set-cookie"), /HttpOnly/); assert.match(result.headers.get("set-cookie"), /SameSite=Lax/);
  const stored = await prisma.session.findUnique({ where: { tokenHash: digest(c.jar.get("kpou_session")) } }); assert.ok(stored); assert.notEqual(stored.tokenHash, c.jar.get("kpou_session"));
  assert.equal((await c.send("/api/auth/session")).data.user.email, "new@example.test");
});
test("authorization and CSRF are enforced by the server for all users", async () => {
  assert.equal((await new Client().send("/api/admin/users")).status, 401);
  assert.equal((await applicant.client.send("/api/admin/users")).status, 403);
  assert.equal((await admin.client.send("/api/admin/programs/" + program.slug, "PUT", { description: "blocked" }, { csrf: false })).status, 403);
  assert.equal((await admin.client.send("/api/admin/programs/" + program.slug, "PUT", { description: "blocked" }, { origin: "https://attacker.test" })).status, 403);
  assert.equal((await prisma.academicProgram.findUnique({ where: { id: program.id } })).description, "A SQL-persisted description");
});
test("email verification consumes a real hashed one-time token", async () => {
  const mail = sentMail.find(m => m.email === applicant.user.email && m.purpose === "verify-email"); assert.ok(mail);
  const record = await prisma.emailVerificationToken.findUnique({ where: { tokenHash: digest(mail.token) } }); assert.ok(record);
  assert.equal((await applicant.client.send("/api/auth/verify-email", "POST", { token: mail.token })).status, 200);
  assert.equal((await applicant.client.send("/api/auth/verify-email", "POST", { token: mail.token })).status, 400);
  assert.equal((await applicant.client.send("/api/auth/session")).data.user.emailVerified, true);
});
test("administrators create semester, course and lecturer assignment in SQL", async () => {
  const year = await admin.client.send("/api/admin/academic-years", "POST", { name: "Integration test academic year", startsAt: "2026-01-01", endsAt: "2030-12-31" });
  assert.equal(year.status, 201);
  const result = await admin.client.send("/api/admin/semesters", "POST", { academicYearId: year.data.academicYear.id, name: "Integration semester", startsAt: "2026-01-02", endsAt: "2030-12-30" });
  assert.equal(result.status, 201); semester = result.data.semester;
  const created = await admin.client.send("/api/admin/courses", "POST", { code: "TEST101", title: "SQL Test Course", description: "Approved test fixture", programSlug: program.slug, semesterId: semester.id });
  assert.equal(created.status, 201); course = created.data.course;
  const role = await prisma.role.findUnique({ where: { name: "lecturer" } }); assert.ok(role);
  assert.equal((await admin.client.send("/api/admin/courses/" + course.id + "/lecturer", "PUT", { userId: lecturer.user.id })).status, 200);
  assert.equal((await lecturer.client.send("/api/lecturer/courses")).data.courses[0].id, course.id);
});
test("admissions validate the published intake and preserve private tracking details", async () => {
  const startDate = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
  assert.equal((await admin.client.send("/api/admin/admission-periods/test-intake", "PUT", { title: "Test intake", startDate, status: "open" })).status, 200);
  const body = { fullName: "New Applicant", email: applicant.user.email, phone: "+260960123456", country: "Zambia", city: "Lusaka", highestQualification: "Test qualification", programSlug: program.slug, intakeSlug: "test-intake", personalStatement: "Test statement", consent: true };
  assert.equal((await applicant.client.send("/api/applications", "POST", { ...body, status: "accepted" })).status, 400);
  const result = await applicant.client.send("/api/applications", "POST", body);
  assert.equal(result.status, 201); application = result.data.application; accessCode = result.data.accessCode;
  assert.match(application.reference, /^KPOU-[A-F0-9]{16}$/); assert.equal(application.status, "submitted");
  const stored = await prisma.application.findUnique({ where: { reference: application.reference } }); assert.equal(stored.accessCodeHash, digest(accessCode)); assert.notEqual(stored.accessCodeHash, accessCode);
  assert.equal((await new Client().send("/api/applications/status", "POST", { reference: application.reference, accessCode: "x".repeat(43) })).status, 404);
  const tracking = await new Client().send("/api/applications/status", "POST", { reference: application.reference, accessCode }); assert.equal(tracking.status, 200); assert.equal(tracking.data.application.letter, null);
});
test("only administrators can make final decisions and acceptance letters remain immutable", async () => {
  const route = "/api/admin/applications/" + application.reference + "/decision";
  assert.equal((await applicant.client.send(route, "PUT", { status: "accepted", confirmAcceptance: true })).status, 403);
  assert.equal((await admin.client.send(route, "PUT", { status: "accepted" })).status, 400);
  const result = await admin.client.send(route, "PUT", { status: "accepted", confirmAcceptance: true, message: "Approved test admission" });
  assert.equal(result.status, 200); assert.equal(result.data.application.letter.applicantName, "New Applicant");
  const repeat = await admin.client.send(route, "PUT", { status: "accepted", confirmAcceptance: true, message: "Changed message" });
  assert.deepEqual(repeat.data.application.letter, result.data.application.letter);
  assert.equal((await admin.client.send(route, "PUT", { status: "rejected" })).status, 409);
});
test("accepted applicants register once and enrol only into their programme courses", async () => {
  assert.equal((await outsider.client.send("/api/student/register", "POST", { reference: application.reference, accessCode })).status, 403);
  const result = await applicant.client.send("/api/student/register", "POST", { reference: application.reference, accessCode });
  assert.equal(result.status, 201); assert.match(result.data.student.studentNumber, /^KPOU-\d{4}-[A-F0-9]{16}$/);
  const repeat = await applicant.client.send("/api/student/register", "POST", { reference: application.reference, accessCode }); assert.equal(repeat.data.student.id, result.data.student.id);
  const enrolled = await applicant.client.send("/api/student/enrolments", "POST", { courseId: course.id, semesterId: semester.id }); assert.equal(enrolled.status, 201);
  const same = await applicant.client.send("/api/student/enrolments", "POST", { courseId: course.id, semesterId: semester.id }); assert.equal(same.data.enrolment.id, enrolled.data.enrolment.id);
  const other = await prisma.course.create({ data: { code: "OTHER", title: "Unlinked course" } });
  assert.equal((await applicant.client.send("/api/student/enrolments", "POST", { courseId: other.id, semesterId: semester.id })).status, 400);
  assert.equal((await applicant.client.send("/api/student/progress/" + course.id, "PUT", { progressPercent: 55 })).status, 200);
  assert.equal((await applicant.client.send("/api/student/profile")).data.student.courseProgress[0].progressPercent, "55");
});
test("course materials enforce lecturer assignments, enrolment and publication state", async () => {
  const body = { title: "Lecture material", description: "Test lecture", externalUrl: "https://example.test/material", isPublished: false };
  assert.equal((await outsider.client.send("/api/courses/" + course.id + "/materials", "POST", body)).status, 403);
  const material = await lecturer.client.send("/api/courses/" + course.id + "/materials", "POST", body); assert.equal(material.status, 201);
  assert.equal((await applicant.client.send("/api/courses/" + course.id)).data.materials.length, 0);
  assert.equal((await lecturer.client.send("/api/courses/" + course.id)).data.materials.length, 1);
  assert.equal((await lecturer.client.send("/api/courses/" + course.id + "/materials/" + material.data.material.id, "PUT", { isPublished: true })).status, 200);
  assert.equal((await applicant.client.send("/api/courses/" + course.id)).data.materials.length, 1);
  assert.equal((await new Client().send("/api/courses/" + course.id)).data.materials.length, 0);
  assert.equal((await lecturer.client.send("/api/courses/" + course.id + "/materials", "POST", { ...body, externalUrl: "javascript:alert(1)" })).status, 400);
});
test("a lecturer who is merely enrolled as a student cannot manage an unassigned course", async () => {
  const role = await prisma.role.findUnique({ where: { name: "lecturer" } });
  await prisma.lecturer.upsert({ where: { userId: applicant.user.id }, create: { userId: applicant.user.id }, update: {} });
  await prisma.userRole.create({ data: { userId: applicant.user.id, roleId: role.id } });
  try {
    const body = { title: "Unauthorized material", externalUrl: "https://example.test/material", isPublished: true };
    assert.equal((await applicant.client.send("/api/courses/" + course.id + "/materials", "POST", body)).status, 403);
  } finally { await prisma.userRole.delete({ where: { userId_roleId: { userId: applicant.user.id, roleId: role.id } } }); }
});
test("announcements support create, edit, delete, drafts, scheduling and role visibility", async () => {
  const base = { title: "Student notice", content: "<script>plain text only</script>", audiences: ["student"], isPublished: true };
  const created = await admin.client.send("/api/admin/announcements", "POST", base); assert.equal(created.status, 201);
  const id = created.data.announcement.id;
  assert.equal((await new Client().send("/api/announcements")).data.announcements.length, 0);
  assert.equal((await lecturer.client.send("/api/announcements")).data.announcements.length, 0);
  assert.equal((await applicant.client.send("/api/announcements")).data.announcements[0].id, id);
  assert.equal((await outsider.client.send("/api/admin/announcements", "POST", base)).status, 403);
  assert.equal((await admin.client.send("/api/admin/announcements/" + id, "PUT", { ...base, audiences: ["public"], content: "Edited" })).status, 200);
  assert.equal((await new Client().send("/api/announcements")).data.announcements[0].content, "Edited");
  await admin.client.send("/api/admin/announcements", "POST", { ...base, title: "Draft", isPublished: false, audiences: ["public"] });
  await admin.client.send("/api/admin/announcements", "POST", { ...base, title: "Future", publishedAt: new Date(Date.now() + 86400000).toISOString(), audiences: ["public"] });
  assert.equal((await new Client().send("/api/announcements")).data.announcements.length, 1);
  assert.equal((await admin.client.send("/api/admin/announcements/" + id, "DELETE")).status, 204);
  assert.equal((await new Client().send("/api/announcements")).data.announcements.length, 0);
});
test("administration statistics are database-driven and the final administrator cannot be removed", async () => {
  const dashboard = await admin.client.send("/api/dashboard"); assert.equal(dashboard.data.role, "administrator"); assert.equal(dashboard.data.statistics.students, 1);
  assert.equal((await applicant.client.send("/api/dashboard")).data.role, "student");
  const users = await admin.client.send("/api/admin/users"); assert.equal(JSON.stringify(users.data).includes("passwordHash"), false);
  assert.equal((await admin.client.send("/api/admin/users/" + admin.user.id, "PUT", { roles: ["applicant"], isActive: true })).status, 409);
});
test("profile and administrator account management persist changes and revoke permissions", async () => {
  const profile = await applicant.client.send("/api/auth/profile", "PATCH", { displayName: "Updated Applicant", phone: "+260960123456", city: "Lusaka", country: "Zambia" });
  assert.equal(profile.status, 200); assert.equal(profile.data.user.displayName, "Updated Applicant");
  assert.equal((await prisma.user.findUnique({ where: { id: applicant.user.id } })).city, "Lusaka");
  assert.equal((await applicant.client.send("/api/auth/profile", "PATCH", { roles: ["administrator"] })).status, 400);
  const managed = await account("managed@example.test", "applicant");
  assert.equal((await admin.client.send("/api/admin/users/" + managed.user.id, "PUT", { roles: ["lecturer"], isActive: true })).status, 200);
  assert.equal((await managed.client.send("/api/auth/session")).data.user, null);
  assert.ok(await prisma.lecturer.findUnique({ where: { userId: managed.user.id } }));
  assert.equal((await managed.client.send("/api/auth/login", "POST", { email: managed.user.email, password })).status, 200);
  assert.equal((await managed.client.send("/api/auth/session")).data.user.roles[0], "lecturer");
  assert.equal((await admin.client.send("/api/admin/users/" + managed.user.id, "PUT", { roles: ["lecturer"], isActive: false })).status, 200);
  assert.equal((await managed.client.send("/api/auth/login", "POST", { email: managed.user.email, password })).status, 401);
  const student = await prisma.student.findUnique({ where: { userId: applicant.user.id } });
  assert.equal((await admin.client.send("/api/admin/students/" + student.id, "PUT", { status: "SUSPENDED" })).status, 200);
  assert.equal((await applicant.client.send("/api/student/enrolments", "POST", { courseId: course.id, semesterId: semester.id })).status, 403);
  assert.equal((await admin.client.send("/api/admin/students/" + student.id, "PUT", { status: "ACTIVE" })).status, 200);
});
test("persistent rate limits enforce a cap and cannot be bypassed through invalid credentials", async () => {
  const start = new Date(Math.floor(Date.now() / 900000) * 900000);
  await prisma.rateLimitBucket.updateMany({ where: { key: { startsWith: "auth:" } }, data: { count: 30, windowStart: start } });
  const result = await new Client().send("/api/auth/login", "POST", { email: "unknown@example.test", password }); assert.equal(result.status, 429); assert.ok(result.headers.get("retry-after"));
  await prisma.rateLimitBucket.deleteMany({ where: { key: { startsWith: "auth:" } } });
});
test("production sessions use secure host-only cookies and reject an invalid application origin", async () => {
  assert.throws(() => createRuntimeApp({ prisma, environment: { NODE_ENV: "production" } }), /APP_ORIGIN/);
  const productionFetch = createTestFetch(createRuntimeApp({ prisma, environment: { NODE_ENV: "production", APP_ORIGIN: "https://kpou.test" }, sendEmail: null }));
  const response = await productionFetch("/api/auth/login", { method: "POST", headers: { Origin: "https://kpou.test", "Content-Type": "application/json" }, body: JSON.stringify({ email: admin.user.email, password }) });
  assert.equal(response.status, 200); assert.match(response.headers.get("set-cookie"), /__Host-kpou_session=/); assert.match(response.headers.get("set-cookie"), /Secure/); assert.match(response.headers.get("set-cookie"), /HttpOnly/);
});
test("unsupported email recovery reports unavailability rather than claiming delivery", async () => {
  const noMail = createTestFetch(createRuntimeApp({ prisma, environment: { APP_ORIGIN: "http://kpou.test" }, sendEmail: null }));
  const response = await noMail("/api/auth/forgot-password", { method: "POST", headers: { "Content-Type": "application/json", Origin: "http://kpou.test" }, body: JSON.stringify({ email: applicant.user.email }) });
  assert.equal(response.status, 503); assert.equal((await response.json()).error.code, "EMAIL_UNAVAILABLE");
});
test("malformed payloads and revoked or expired sessions cannot access protected records", async () => {
  const malformed = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" });
  assert.equal(malformed.status, 400);
  await prisma.session.updateMany({ where: { userId: outsider.user.id }, data: { expiresAt: new Date(0) } });
  assert.equal((await outsider.client.send("/api/auth/session")).data.user, null);
  assert.equal((await outsider.client.send("/api/my/applications")).status, 401);
});
test("password recovery is one-time, revokes sessions, and logout invalidates persistent sessions", async () => {
  const unknown = await new Client().send("/api/auth/forgot-password", "POST", { email: "unknown@example.test" });
  const known = await new Client().send("/api/auth/forgot-password", "POST", { email: applicant.user.email }); assert.deepEqual(known.data, unknown.data); assert.equal(known.status, 202);
  const mail = sentMail.find(m => m.email === applicant.user.email && m.purpose === "reset-password"); assert.ok(mail);
  const replacement = "Replacement strong password 2026!";
  assert.equal((await new Client().send("/api/auth/reset-password", "POST", { token: mail.token, password: replacement })).status, 200);
  assert.equal((await new Client().send("/api/auth/reset-password", "POST", { token: mail.token, password: replacement })).status, 400);
  assert.equal((await applicant.client.send("/api/auth/session")).data.user, null);
  const relogin = new Client(); assert.equal((await relogin.send("/api/auth/login", "POST", { email: applicant.user.email, password: replacement })).status, 200);
  assert.equal((await relogin.send("/api/auth/logout", "POST", {})).status, 204); assert.equal((await relogin.send("/api/auth/session")).data.user, null);
});
