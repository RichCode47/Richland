"use strict";

const express = require("express");
const { live, ready } = require("../controllers/health-controller");

function createHealthRouter(prisma) {
  const router = express.Router();
  router.get("/live", live);
  router.get("/ready", ready(prisma));
  return router;
}

module.exports = { createHealthRouter };
