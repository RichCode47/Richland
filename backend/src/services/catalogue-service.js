"use strict";
const { HttpError } = require("../errors/http-error");
const programFields = {
  slug: true, name: true, credentialLevel: true, description: true,
  admissionRequirements: true, duration: true, delivery: true, tuitionInformation: true,
  tuitionFees: { where: { isActive: true }, select: { name: true, amount: true, currency: true } },
};
const { programme: publicProgram } = require("./views");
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
