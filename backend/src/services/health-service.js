"use strict";

async function checkDatabase(prisma) {
  await prisma.$queryRaw`SELECT 1`;
  return { status: "ok", database: "connected" };
}

module.exports = { checkDatabase };
