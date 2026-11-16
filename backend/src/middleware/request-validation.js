"use strict";

const { HttpError } = require("../errors/http-error");

function validateRequest(validator) {
  if (typeof validator !== "function") {
    throw new TypeError("A request validator function is required.");
  }

  return (request, _response, next) => {
    try {
      const message = validator(request);
      if (message) {
        next(new HttpError(400, "INVALID_REQUEST", message));
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

function requireJsonObject(request) {
  if (!request.body || typeof request.body !== "object" || Array.isArray(request.body)) {
    return "The request body must be a JSON object.";
  }
  return null;
}

module.exports = { requireJsonObject, validateRequest };
