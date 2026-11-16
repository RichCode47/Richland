"use strict";

const { randomUUID } = require("node:crypto");

function requestId(request, response, next) {
  request.id = randomUUID();
  response.set("X-Request-Id", request.id);
  next();
}

module.exports = { requestId };
