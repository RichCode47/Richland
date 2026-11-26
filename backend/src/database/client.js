"use strict";

const { PrismaPg } = require("@prisma/adapter-pg");
const { PrismaClient } = require("../../generated/client");

function createPrismaClient(databaseUrl) {
  if (typeof databaseUrl !== "string" || databaseUrl.length === 0) {
    throw new TypeError("A PostgreSQL connection URL is required.");
  }

  const max = Number(process.env.DATABASE_POOL_MAX || (process.env.VERCEL ? 3 : 10));
  if (!Number.isInteger(max) || max < 1 || max > 50) throw new Error("DATABASE_POOL_MAX must be between 1 and 50.");
  const adapter = new PrismaPg({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    max,
  });

  return new PrismaClient({ adapter });
}

module.exports = { createPrismaClient };
