"use strict";
require("dotenv").config();
const { createRuntimeApp } = require("../backend/src/runtime");
let application;
module.exports = (request, response) => {
  try { application ||= createRuntimeApp(); return application(request, response); }
  catch { response.statusCode = 503; response.setHeader("Content-Type", "application/json"); response.end(JSON.stringify({ error: { code: "CONFIGURATION_ERROR", message: "The service is not configured. Contact university support." }, message: "The service is not configured. Contact university support." })); }
};
