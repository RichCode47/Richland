"use strict";

const express = require("express");
const helmet = require("helmet");
const { createErrorHandler, notFoundHandler } = require("./middleware/error-handler");
const { requestId } = require("./middleware/request-id");
const { createHealthRouter } = require("./routes/health-routes");

const { createCatalogueRouter } = require("./routes/catalogue-routes");

function createApiApp({ prisma, logger = console }) {
  if (!prisma || typeof prisma.$queryRaw !== "function") {
    throw new TypeError("createApiApp requires a Prisma client.");
  }

  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(requestId);
  app.use(express.json({ limit: "64kb" }));
  app.use("/api/v1/health", createHealthRouter(prisma));
  app.use("/api/v1", createCatalogueRouter(prisma));
  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));
  return app;
}

module.exports = { createApiApp };
