"use strict";

const { PrismaPg } = require("@prisma/adapter-pg");
const { PrismaClient } = require("../../generated/client");

function createPrismaClient(databaseUrl) {
  if (typeof databaseUrl !== "string" || databaseUrl.length === 0) {
    throw new TypeError("A PostgreSQL connection URL is required.");
  }

  const adapter = new PrismaPg({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    max: 10,
  });

  return new PrismaClient({ adapter });
}

module.exports = { createPrismaClient };
