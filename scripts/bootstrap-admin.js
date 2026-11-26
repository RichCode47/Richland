"use strict";
require("dotenv").config();
const { createPrismaClient } = require("../backend/src/database/client");
const { hashPassword } = require("../backend/src/security/passwords");
const { email } = require("../backend/src/security/validation");
async function main() {
  if (process.env.ALLOW_ADMIN_BOOTSTRAP !== "true") throw new Error("Set ALLOW_ADMIN_BOOTSTRAP=true for this explicit administrator provisioning command.");
  const address = email(process.env.KPOU_ADMIN_EMAIL);
  const passwordHash = await hashPassword(process.env.KPOU_ADMIN_PASSWORD);
  const prisma = createPrismaClient(process.env.DATABASE_URL);
  try {
    await prisma.$transaction(async tx => {
      if (await tx.user.findUnique({ where: { email: address } })) throw new Error("This email already has an account; use an existing administrator to change its role.");
      const role = await tx.role.upsert({ where: { name: "administrator" }, create: { name: "administrator" }, update: {} });
      await tx.user.create({ data: { email: address, passwordHash, displayName: "KPOU Administrator", roles: { create: { roleId: role.id } } } });
    });
    console.log("Administrator provisioned. Remove bootstrap variables from the environment.");
  } finally { await prisma.$disconnect(); }
}
main().catch(error => { console.error(error.message.startsWith("Set ") || error.message.startsWith("This email") ? error.message : "Administrator provisioning failed. Verify inputs and database readiness."); process.exitCode = 1; });
