"use strict";
const express = require("express");
const helmet = require("helmet");
const { createErrorHandler, notFoundHandler } = require("./middleware/error-handler");
const { requestId } = require("./middleware/request-id");
const { createHealthRouter } = require("./routes/health-routes");
const { createCatalogueRouter } = require("./routes/catalogue-routes");
const { createAuthRouter } = require("./routes/auth-routes");
const { createAdmissionsRouter } = require("./routes/admissions-routes");
const { createAcademicRouter } = require("./routes/academic-routes");
const { createManagementRouter } = require("./routes/management-routes");
const { createSessionMiddleware, protectWrites } = require("./security/session");
function createApiApp({ prisma, logger = console, appOrigin, production = false, sendEmail = null }) {
  if (!prisma || typeof prisma.$queryRaw !== "function") throw new TypeError("createApiApp requires a Prisma client.");
  if (production && !appOrigin) throw new Error("APP_ORIGIN is required for production.");
  if (appOrigin) { const origin = new URL(appOrigin); if (origin.origin !== appOrigin || (production && origin.protocol !== "https:")) throw new Error("APP_ORIGIN must be a canonical origin; production requires HTTPS."); }
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: production ? [] : null } } }));
  app.use(requestId);
  app.use((_request, response, next) => { response.set("Cache-Control", "no-store"); next(); });
  app.use(express.json({ limit: "64kb", strict: true }));
  // Health endpoints remain usable even if a session cookie or session table is invalid.
  const health = createHealthRouter(prisma);
  app.use(["/api/v1/health", "/api/health"], (request, response, next) => { if (request.url === "/" || request.url === "") request.url = "/ready"; return health(request, response, next); });
  app.use(createSessionMiddleware(prisma, { production }));
  app.use(protectWrites({ appOrigin, production }));
  const router = express.Router();
  router.use("/auth", createAuthRouter(prisma, { production, sendEmail }));
  router.use(createCatalogueRouter(prisma));
  router.use(createAdmissionsRouter(prisma));
  router.use(createAcademicRouter(prisma));
  router.use(createManagementRouter(prisma));
  app.use(["/api/v1", "/api"], router);
  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));
  return app;
}
module.exports = { createApiApp };
