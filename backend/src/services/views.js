"use strict";
const credentials = { DIPLOMA: "Diploma", BACHELOR: "Bachelor's Degree", MASTER: "Master's Degree" };
function programme(row) {
  return { slug: row.slug, name: row.name, credential_level: row.credentialLevel.toLowerCase(), credential_name: credentials[row.credentialLevel], description: row.description || "", admission_requirements: row.admissionRequirements || "", duration: row.duration, tuition_fees: row.tuitionInformation || (row.tuitionFees?.length ? row.tuitionFees.map(f => `${f.name}: ${f.currency} ${f.amount}`).join("; ") : null), delivery: row.delivery || "online", is_preview: false, is_active: row.isActive !== false };
}
function intake(row, now = new Date()) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lusaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const start = row.classesStartAt?.toISOString().slice(0, 10) || null;
  const available = row.status === "OPEN" && start && start > today && (!row.applicationOpensAt || row.applicationOpensAt <= now) && (!row.applicationClosesAt || row.applicationClosesAt >= now);
  return { slug: row.slug, title: row.title, start_date: start, status: row.status === "OPEN" && !available ? "closed" : row.status.toLowerCase() };
}
function application(row) {
  return { reference: row.reference || row.id, fullName: `${row.firstName} ${row.lastName}`.trim(), email: row.email, phone: row.phone || "", country: row.country || "", city: row.city || "", highestQualification: row.highestQualification || "", institution: row.institution || "", personalStatement: row.personalStatement || "", programSlug: row.program.slug, programTitle: `${credentials[row.program.credentialLevel]} in ${row.program.name}`, intakeSlug: row.admissionPeriod.slug, intakeTitle: row.admissionPeriod.title, status: row.status.toLowerCase(), submittedAt: row.submittedAt?.toISOString() || null, decisionMessage: row.reviewNotes || "", letter: row.status === "ACCEPTED" ? row.letter : null };
}
const applicationInclude = { program: true, admissionPeriod: true };
module.exports = { credentials, programme, intake, application, applicationInclude };
