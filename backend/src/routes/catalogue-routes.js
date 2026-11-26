"use strict";
const express = require("express");
const { createCatalogueService } = require("../services/catalogue-service");
function createCatalogueRouter(prisma) {
  const router = express.Router();
  const service = createCatalogueService(prisma);
  router.use((_request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });
  router.get("/programs", async (_request, response) => {
    response.json({ programs: await service.listPrograms() });
  });
  router.get("/programs/:slug", async (request, response) => {
    response.json({ program: await service.getProgram(request.params.slug) });
  });
  router.get("/announcements", async (_request, response) => {
    response.json({ announcements: await service.listAnnouncements() });
  });
  return router;
}
module.exports = { createCatalogueRouter };
