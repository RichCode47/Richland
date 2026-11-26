"use strict";

const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });

const { createApiApp } = require("./app");
const { loadConfiguration } = require("./config/environment");
const { createPrismaClient } = require("./database/client");
const { createEmailService } = require("./services/email-service");

async function start() {
  const configuration = loadConfiguration();
  const prisma = createPrismaClient(configuration.databaseUrl);
  const production = configuration.nodeEnvironment === "production";
  if (production && !process.env.APP_ORIGIN) throw new Error("APP_ORIGIN is required in production.");
  const app = createApiApp({ prisma, production, appOrigin: process.env.APP_ORIGIN, sendEmail: createEmailService() });
  const server = app.listen(configuration.port, configuration.host, () => {
    console.log(`KPOU versioned API listening on ${configuration.host}:${configuration.port}.`);
  });

  server.on("error", async error => {
    console.error("KPOU API listener failed.", { errorCode: error.code || null });
    await prisma.$disconnect();
    process.exitCode = 1;
  });

  let stopping = false;
  const shutdown = (signal) => {
    if (stopping) return;
    stopping = true;
    server.close(async (error) => {
      try {
        await prisma.$disconnect();
      } catch (disconnectError) {
        console.error("KPOU API database shutdown failed.", {
          errorName: disconnectError.name,
          errorCode: disconnectError.code || null,
        });
        process.exitCode = 1;
      }
      if (error) {
        console.error(`KPOU API failed to close after ${signal}.`, { errorCode: error.code || null });
        process.exitCode = 1;
      }
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

if (require.main === module) {
  start().catch((error) => {
    console.error("KPOU API failed to start.", {
      errorName: error.name,
      errorCode: error.code || null,
    });
    process.exitCode = 1;
  });
}

module.exports = { start };
