import { request, formAction } from "/session-client.js";
const $ = id => document.getElementById(id);
const status = $("portal-status");
let currentUser;
let lecturerCourses = [];
function node(tag, text, parent) { const n = document.createElement(tag); n.textContent = text; if (parent) parent.append(n); return n; }
function optionList(id, rows, label, value = r => r.id) {
  const select = $(id); const previous = select.value;
  select.replaceChildren(...rows.map(row => { const option = document.createElement("option"); option.value = value(row); option.textContent = label(row); return option; }));
  if ([...select.options].some(o => o.value === previous)) select.value = previous;
}
function button(parent, label, action) {
  const b = node("button", label, parent); b.type = "button"; b.className = "filter-button";
  b.addEventListener("click", async () => { b.disabled = true; try { await action(); } catch (e) { status.textContent = e.message; status.classList.add("is-error"); } finally { b.disabled = false; } });
  return b;
}
function row(parentId, title, details = "") { const parent = $(parentId); const box = node("div", "", parent); box.className = "portal-row"; node("strong", title, box); if (details) node("p", details, box); return box; }
function fill(form, record) { for (const [key, value] of Object.entries(record)) { const field = form.elements.namedItem(key); if (!field || key === "audiences") continue; if (field.type === "checkbox") field.checked = Boolean(value); else field.value = value ?? ""; } }
async function loadStudent() {
  const [{ student }, { semesters }, { courses }] = await Promise.all([request("/api/student/profile"), request("/api/semesters"), request("/api/courses")]);
  $("student-number").textContent = "Student number: " + student.studentNumber + " · " + student.program.name + " · " + student.status;
  const programmeCourses = await request("/api/courses?program=" + encodeURIComponent(student.program.slug));
  optionList("enrolment-course", programmeCourses.courses, c => c.code + " — " + c.title);
  optionList("enrolment-semester", semesters.filter(s => new Date(s.endsAt) >= new Date()), s => s.name);
  $("student-enrolments").replaceChildren();
  for (const item of student.enrolments) row("student-enrolments", item.course.title, item.semester.name + " · " + item.status);
  const enrolled = student.enrolments.filter(e => ["ENROLLED", "COMPLETED"].includes(e.status)).map(e => e.course);
  optionList("progress-course", [...new Map(enrolled.map(c => [c.id, c])).values()], c => c.title);
  for (const item of student.courseProgress) { const course = courses.find(c => c.id === item.courseId); row("student-enrolments", course?.title || "Learning progress", item.progressPercent + "% self-reported"); }
}
async function loadMaterials() {
  const id = $("material-course").value; $("material-list").replaceChildren();
  if (!id) return;
  const { materials } = await request("/api/courses/" + encodeURIComponent(id));
  for (const material of materials) {
    const box = row("material-list", material.title, material.isPublished ? "Published" : "Draft");
    button(box, "Edit material", () => { fill($("material-form"), { ...material, courseId: id }); });
  }
}
async function loadLecturer() {
  const { courses } = await request("/api/lecturer/courses"); lecturerCourses = courses;
  $("lecturer-courses").replaceChildren();
  for (const course of courses) {
    const box = row("lecturer-courses", course.code + " — " + course.title, course.enrolments.length + " course registrations");
    for (const enrolment of course.enrolments) node("p", enrolment.student.studentNumber + " · " + enrolment.student.user.displayName + " · " + enrolment.status, box);
    for (const progress of course.progress) node("p", "Learning progress: " + progress.student.studentNumber + " · " + progress.student.user.displayName + " · " + progress.progressPercent + "%", box);
  }
  optionList("material-course", courses, c => c.title);
  await loadMaterials();
}
async function loadAdmin() {
  const [users, students, lecturers, programmes, courses, years, semesters, announcements] = await Promise.all([
    request("/api/admin/users"), request("/api/admin/students"), request("/api/admin/lecturers"), request("/api/admin/programs"),
    request("/api/admin/courses"), request("/api/admin/academic-years"), request("/api/semesters"), request("/api/admin/announcements"),
  ]);
  for (const id of ["users-list", "students-list", "lecturers-list", "programmes-list", "admin-courses", "semester-list", "admin-announcements"]) $(id).replaceChildren();
  for (const user of users.users) {
    const box = row("users-list", user.displayName || user.email, user.email);
    const selected = new Set(user.roles);
    for (const role of ["administrator", "lecturer", "student", "applicant"]) {
      const label = node("label", "", box); const input = document.createElement("input"); input.type = "checkbox"; input.checked = selected.has(role);
      input.addEventListener("change", () => input.checked ? selected.add(role) : selected.delete(role)); label.append(input, document.createTextNode(" " + role));
    }
    const label = node("label", "", box); const active = document.createElement("input"); active.type = "checkbox"; active.checked = user.isActive; label.append(active, document.createTextNode(" Active account"));
    button(box, "Save account access", async () => { await request("/api/admin/users/" + user.id, "PUT", { roles: [...selected], isActive: active.checked }); if (user.id === currentUser.id) { location.href = "/account.html"; return; } status.textContent = "Account access updated."; await loadAdmin(); });
  }
  for (const student of students.students) {
    const box = row("students-list", student.studentNumber, student.user.displayName + " · " + student.user.email + " · " + student.program.name);
    const select = document.createElement("select");
    for (const value of ["ACTIVE", "INACTIVE", "SUSPENDED", "WITHDRAWN", "GRADUATED"]) { const option = document.createElement("option"); option.value = value; option.textContent = value; select.append(option); } select.value = student.status; box.append(select);
    button(box, "Update student status", async () => { await request("/api/admin/students/" + student.id, "PUT", { status: select.value }); status.textContent = "Student status saved."; });
  }
  for (const lecturer of lecturers.lecturers) row("lecturers-list", lecturer.user.displayName || lecturer.user.email, lecturer.courseAssignments.map(a => a.course.title).join("; ") || "No courses assigned");
  for (const program of programmes.programs) {
    const box = row("programmes-list", program.name, program.credentialLevel + " · " + (program.isActive ? "Active" : "Inactive"));
    button(box, program.isActive ? "Deactivate programme" : "Activate programme", async () => { await request("/api/admin/programs/" + program.slug, "PUT", { isActive: !program.isActive }); await loadAdmin(); });
  }
  optionList("course-program", programmes.programs, p => p.name + " · " + p.credentialLevel, p => p.slug);
  optionList("assignment-course", courses.courses, c => c.code + " — " + c.title);
  optionList("material-course", courses.courses, c => c.code + " — " + c.title);
  await loadMaterials();
  optionList("assignment-lecturer", lecturers.lecturers.filter(l => l.user.isActive), l => l.user.displayName || l.user.email, l => l.userId);
  optionList("semester-year", years.academicYears, y => y.name);
  for (const semester of semesters.semesters) row("semester-list", semester.name, new Date(semester.startsAt).toLocaleDateString() + " – " + new Date(semester.endsAt).toLocaleDateString());
  for (const course of courses.courses) {
    const box = row("admin-courses", course.code + " — " + course.title, course.isActive ? "Active" : "Inactive");
    button(box, "Edit course", () => { fill($("course-form"), course); });
    button(box, course.isActive ? "Deactivate course" : "Activate course", async () => { await request("/api/admin/courses/" + course.id, "PUT", { isActive: !course.isActive }); await loadAdmin(); });
  }
  for (const announcement of announcements.announcements) {
    const box = row("admin-announcements", announcement.title, (announcement.isPublished ? "Published or scheduled" : "Draft") + " · " + announcement.audiences.join(", "));
    button(box, "Edit announcement", () => {
      fill($("announcement-form"), { ...announcement, publishedAt: announcement.publishedAt ? new Date(new Date(announcement.publishedAt).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "" });
      for (const option of $("announcement-form").elements.audiences.options) option.selected = announcement.audiences.includes(option.value);
    });
    button(box, "Delete announcement", async () => { if (!confirm("Delete this announcement permanently?")) return; await request("/api/admin/announcements/" + announcement.id, "DELETE"); await loadAdmin(); });
  }
}
async function load() {
  status.textContent = "Loading your university information...";
  const session = await request("/api/auth/session"); currentUser = session.user;
  $("portal-guest").hidden = Boolean(currentUser); $("portal-body").hidden = !currentUser;
  if (!currentUser) { status.textContent = "Sign in to continue."; return; }
  fill($("profile-form"), currentUser);
  $("request-verification").hidden = currentUser.emailVerified || !session.emailVerificationSupported;
  const roles = currentUser.roles;
  const admin = roles.includes("administrator"); const student = roles.includes("student"); const lecturer = roles.includes("lecturer");
  $("admin-section").hidden = !admin; $("admin-link").hidden = !admin;
  $("student-section").hidden = !student; $("lecturer-section").hidden = !(lecturer || admin);
  $("applicant-section").hidden = !roles.includes("applicant");
  const dashboard = await request("/api/dashboard");
  $("dashboard-facts").replaceChildren();
  for (const [key, value] of Object.entries(dashboard.statistics || { role: dashboard.role, applications: dashboard.applications, teachingCourses: dashboard.teachingCourses })) node("p", key.replace(/([A-Z])/g, " $1") + ": " + value, $("dashboard-facts"));
  if (roles.includes("applicant")) {
    const result = await request("/api/my/applications"); $("my-applications").replaceChildren();
    for (const application of result.applications) row("my-applications", application.programTitle, application.reference + " · " + application.status);
  }
  if (student) await loadStudent();
  if (lecturer) await loadLecturer();
  if (admin) await loadAdmin();
  status.textContent = "Your portal is up to date.";
}
const action = (id, fn) => formAction($(id), fn, status);
action("profile-form", async body => { await request("/api/auth/profile", "PATCH", body); status.textContent = "Profile updated."; });
action("student-registration-form", async body => { await request("/api/student/register", "POST", body); await load(); status.textContent = "Student registration completed."; });
action("enrolment-form", async body => { await request("/api/student/enrolments", "POST", body); await loadStudent(); status.textContent = "Course registration saved."; });
action("progress-form", async body => { await request("/api/student/progress/" + body.courseId, "PUT", { progressPercent: Number(body.progressPercent) }); await loadStudent(); status.textContent = "Learning progress saved."; });
action("programme-form", async (body, form) => { await request("/api/admin/programs", "POST", body); form.reset(); await loadAdmin(); status.textContent = "Programme created."; });
action("course-form", async (body, form) => { const { id, ...data } = body; await request("/api/admin/courses" + (id ? "/" + id : ""), id ? "PUT" : "POST", data); form.reset(); await loadAdmin(); status.textContent = "Course saved."; });
action("assignment-form", async body => { await request("/api/admin/courses/" + body.courseId + "/lecturer", "PUT", { userId: body.userId }); await loadAdmin(); status.textContent = "Lecturer assigned."; });
action("year-form", async (body, form) => { await request("/api/admin/academic-years", "POST", body); form.reset(); await loadAdmin(); status.textContent = "Academic year created."; });
action("semester-form", async (body, form) => { await request("/api/admin/semesters", "POST", body); form.reset(); await loadAdmin(); status.textContent = "Semester created."; });
action("announcement-form", async (body, form) => {
  const { id, ...data } = body; data.audiences = [...form.elements.audiences.selectedOptions].map(o => o.value); data.isPublished = form.elements.isPublished.checked;
  data.publishedAt = data.publishedAt ? new Date(data.publishedAt).toISOString() : null;
  await request("/api/admin/announcements" + (id ? "/" + id : ""), id ? "PUT" : "POST", data); form.reset(); await loadAdmin(); status.textContent = "Announcement saved.";
});
action("material-form", async (body, form) => {
  const { id, courseId, ...data } = body; data.isPublished = form.elements.isPublished.checked;
  await request("/api/courses/" + courseId + "/materials" + (id ? "/" + id : ""), id ? "PUT" : "POST", data); form.elements.id.value = ""; await loadMaterials(); status.textContent = "Learning material saved.";
});
$("material-course").addEventListener("change", () => { $("material-form").elements.id.value = ""; loadMaterials().catch(e => status.textContent = e.message); });
$("new-material").addEventListener("click", () => $("material-form").reset());
$("new-course").addEventListener("click", () => $("course-form").reset());
$("new-announcement").addEventListener("click", () => $("announcement-form").reset());
$("portal-logout").addEventListener("click", async () => { try { await request("/api/auth/logout", "POST", {}); location.href = "/account.html"; } catch (e) { status.textContent = e.message; } });
$("portal-refresh").addEventListener("click", () => load().catch(e => status.textContent = e.message));
$("request-verification").addEventListener("click", async () => { try { status.textContent = (await request("/api/auth/request-verification", "POST", {})).message; } catch (e) { status.textContent = e.message; } });
load().catch(error => { status.textContent = error.message; status.classList.add("is-error"); });
