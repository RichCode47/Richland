"use strict";
const { HttpError } = require("../errors/http-error");
const programFields = {
  slug: true, name: true, credentialLevel: true, description: true,
  admissionRequirements: true, duration: true,
};
const credentials = { DIPLOMA: "Diploma", BACHELOR: "Bachelor's Degree", MASTER: "Master's Degree" };
function publicProgram(row) {
  return {
    slug: row.slug, name: row.name, credential_level: row.credentialLevel.toLowerCase(), credential_name: credentials[row.credentialLevel],
    description: row.description || "", admission_requirements: row.admissionRequirements || "",
    duration: row.duration, tuition_fees: null,
  };
}
function createCatalogueService(prisma, now = () => new Date()) {
  return {
    async listPrograms() {
      const rows = await prisma.academicProgram.findMany({
        where: { isActive: true }, select: programFields, orderBy: [{ name: "asc" }, { slug: "asc" }],
      });
      return rows.map(publicProgram);
    },
    async getProgram(slug) {
      if (typeof slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 160) {
        throw new HttpError(400, "INVALID_SLUG", "Choose a valid program.");
      }
      const row = await prisma.academicProgram.findFirst({
        where: { slug, isActive: true }, select: programFields,
      });
      if (!row) throw new HttpError(404, "NOT_FOUND", "The program was not found.");
      return publicProgram(row);
    },
    async listAnnouncements() {
      return prisma.announcement.findMany({
        where: { isPublished: true, publishedAt: { lte: now() } },
        select: { id: true, title: true, content: true, publishedAt: true },
        orderBy: [{ publishedAt: "desc" }, { id: "asc" }], take: 50,
      });
    },
  };
}
module.exports = { createCatalogueService };
