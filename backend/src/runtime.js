"use strict";
const path = require("node:path");
const express = require("express");
const helmet = require("helmet");
const { publicFiles } = require("./public-files");
const { createApiApp } = require("./app");
const { createPrismaClient } = require("./database/client");
const { createEmailService } = require("./services/email-service");
const root = path.resolve(__dirname, "../..");
function createRuntimeApp({ prisma, logger = console, environment = process.env, sendEmail } = {}) {
  const production = environment.NODE_ENV === "production" || environment.VERCEL === "1";
  if (production && !environment.APP_ORIGIN) throw new Error("APP_ORIGIN is required for production CSRF protection.");
  if (environment.APP_ORIGIN) { const origin = new URL(environment.APP_ORIGIN); if (origin.origin !== environment.APP_ORIGIN || (production && origin.protocol !== "https:")) throw new Error("APP_ORIGIN must be a canonical origin; production requires HTTPS."); }
  const client = prisma || createPrismaClient(environment.DATABASE_URL);
  const app = express();
  app.disable("x-powered-by");
  const hops = Number(environment.TRUST_PROXY_HOPS || 0);
  if (!Number.isInteger(hops) || hops < 0 || hops > 2) throw new Error("TRUST_PROXY_HOPS must be 0, 1, or 2.");
  app.set("trust proxy", hops);
  app.use(helmet({ contentSecurityPolicy: { directives: {
    defaultSrc: ["'self'"], baseUri: ["'self'"], objectSrc: ["'none'"], scriptSrc: ["'self'"],
    styleSrc: ["'self'", "https://fonts.googleapis.com"], fontSrc: ["'self'", "https://fonts.gstatic.com"],
    imgSrc: ["'self'", "data:", "https://cdnjs.cloudflare.com"], connectSrc: ["'self'"], frameAncestors: ["'none'"],
    upgradeInsecureRequests: production ? [] : null,
  } } }));
  for (const [route, file] of Object.entries(publicFiles)) app.get(route, (_request, response) => response.sendFile(path.join(root, file)));
  app.use("/assets", express.static(path.join(root, "assets"), { dotfiles: "deny" }));
  app.use(createApiApp({ prisma: client, logger, appOrigin: environment.APP_ORIGIN, production, sendEmail: sendEmail === undefined ? createEmailService(environment) : sendEmail }));
  app.locals.prisma = client;
  return app;
}
module.exports = { createRuntimeApp, publicFiles };
