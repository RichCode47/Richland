"use strict";
require("dotenv").config();
const { programs } = require("../programs");
const { createPrismaClient } = require("../backend/src/database/client");
async function seedCatalogue(prisma) {
  return prisma.$transaction(async tx => {
    for (const name of ["administrator", "lecturer", "student", "applicant"]) await tx.role.upsert({ where: { name }, create: { name }, update: {} });
    for (const p of programs) await tx.academicProgram.upsert({ where: { slug: p.slug }, create: { slug: p.slug, name: p.name, credentialLevel: p.credentialLevel.toUpperCase() }, update: {} });
    await tx.socialMediaSettings.upsert({ where: { id: "public" }, create: { id: "public", facebookPageUrl: "https://www.facebook.com/kings-and-priests-school-of-ministry-104985781959791", facebookPageVerified: true, contactLinksVisible: true, whatsappEnabled: false, whatsappVerified: false }, update: {} });
  });
}
async function main() {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.pathname !== "/kpou_dev") throw new Error("Development seeding is restricted to localhost/kpou_dev.");
  const prisma = createPrismaClient(process.env.DATABASE_URL);
  try { await seedCatalogue(prisma); console.log("Confirmed programme identities and roles seeded; existing records preserved. No intake was opened."); } finally { await prisma.$disconnect(); }
}
if (require.main === module) main().catch(() => { console.error("Development seeding failed. Verify local database configuration and migrations."); process.exitCode = 1; });
module.exports = { seedCatalogue };
