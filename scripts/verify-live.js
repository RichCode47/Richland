"use strict";
require("dotenv").config();
const assert = require("node:assert/strict");
const { createPrismaClient } = require("../backend/src/database/client");
async function main() {
  const url = new URL(process.env.DATABASE_URL);
  console.log("Verifying PostgreSQL:", url.hostname, url.port || "5432", url.pathname.slice(1));
  const prisma = createPrismaClient(process.env.DATABASE_URL);
  try {
    const rows = await prisma.$queryRaw`SELECT current_database() AS database, version() AS version`;
    assert.ok(rows[0].database);
    // Check the new schema and perform reversible CRUD inside a rolled-back transaction.
    class RollbackCheck extends Error {}
    try {
      await prisma.$transaction(async tx => {
        const key = "verification-" + require("node:crypto").randomUUID();
        await tx.rateLimitBucket.create({ data: { key, windowStart: new Date(), count: 1 } });
        assert.equal((await tx.rateLimitBucket.findUnique({ where: { key } })).count, 1);
        await tx.rateLimitBucket.update({ where: { key }, data: { count: 2 } });
        assert.equal((await tx.rateLimitBucket.findUnique({ where: { key } })).count, 2);
        await tx.rateLimitBucket.delete({ where: { key } });
        throw new RollbackCheck();
      });
    } catch (error) { if (!(error instanceof RollbackCheck)) throw error; }
    console.log("VERIFIED: actual PostgreSQL connection, migrated schema, and reversible create/read/update/delete.");
    const origin = process.env.APP_ORIGIN || "http://127.0.0.1:3000";
    for (const route of ["/", "/api/health/ready", "/api/programs", "/api/courses", "/api/announcements"]) {
      const response = await fetch(origin + route, { signal: AbortSignal.timeout(10000) }); assert.equal(response.status, 200, route);
      console.log("VERIFIED HTTP:", route, response.status);
    }
  } finally { await prisma.$disconnect(); }
}
main().catch(error => { console.error("LIVE VERIFICATION FAILED:", error.code || error.name, "Check permissions, PostgreSQL service, DATABASE_URL, migrations and application startup."); process.exitCode = 1; });
