"use strict";

const { checkDatabase } = require("../services/health-service");
const { HttpError } = require("../errors/http-error");

function live(_request, response) {
  response.set("Cache-Control", "no-store");
  response.json({ status: "ok" });
}

function ready(prisma) {
  return async (_request, response, next) => {
    try {
      const result = await checkDatabase(prisma);
      response.set("Cache-Control", "no-store");
      response.json(result);
    } catch (error) {
      const unavailable = new HttpError(
        503,
        "DATABASE_UNAVAILABLE",
        "The database is temporarily unavailable.",
      );
      unavailable.cause = error;
      next(unavailable);
    }
  };
}

module.exports = { live, ready };
