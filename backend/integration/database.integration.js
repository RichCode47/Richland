"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const { test } = require("node:test");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });

const { loadConfiguration } = require("../src/config/environment");
const { createPrismaClient } = require("../src/database/client");
const { checkDatabase } = require("../src/services/health-service");

test("Prisma connects to the dedicated local KPOU development database", async (context) => {
  if (!process.env.DATABASE_URL) {
    context.skip("DATABASE_URL is not configured.");
    return;
  }

  const configuration = loadConfiguration();
  const databaseUrl = new URL(configuration.databaseUrl);
  const databaseName = decodeURIComponent(databaseUrl.pathname.slice(1));
  if (!["127.0.0.1", "localhost", "::1"].includes(databaseUrl.hostname)
    || databaseName !== "kpou_dev") {
    context.skip("Database integration tests only run against local kpou_dev.");
    return;
  }

  const prisma = createPrismaClient(configuration.databaseUrl);
  try {
    assert.deepEqual(await checkDatabase(prisma), {
      status: "ok",
      database: "connected",
    });
  } finally {
    await prisma.$disconnect();
  }
});
