"use strict";

const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { requireJsonObject, validateRequest } = require("../src/middleware/request-validation");
const { createApiApp } = require("../src/app");

let databaseUnavailable = false;
let server;
let baseUrl;
const logs = [];

const prisma = {
  async $queryRaw(strings) {
    assert.deepEqual([...strings], ["SELECT 1"]);
    if (databaseUnavailable) throw new Error("private PostgreSQL connection detail");
    return [{ "?column?": 1 }];
  },
};

const logger = {
  error(message, details) {
    logs.push({ message, details });
  },
};

before(async () => {
  server = createApiApp({ prisma, logger }).listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

test("liveness endpoint does not depend on PostgreSQL", async () => {
  databaseUnavailable = true;
  try {
    const response = await fetch(`${baseUrl}/api/v1/health/live`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok" });
    assert.match(response.headers.get("x-request-id"), /^[0-9a-f-]{36}$/);
    assert.equal(response.headers.get("cache-control"), "no-store");
  } finally {
    databaseUnavailable = false;
  }
});

test("readiness endpoint checks PostgreSQL via Prisma", async () => {
  const response = await fetch(`${baseUrl}/api/v1/health/ready`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok", database: "connected" });
});

test("database errors return a safe readiness response and are logged without details", async () => {
  const priorLogCount = logs.length;
  databaseUnavailable = true;
  try {
    const response = await fetch(`${baseUrl}/api/v1/health/ready`);
    const result = await response.json();
    assert.equal(response.status, 503);
    assert.equal(result.error.code, "DATABASE_UNAVAILABLE");
    assert.doesNotMatch(JSON.stringify(result), /private PostgreSQL connection detail/);
    assert.equal(logs.length, priorLogCount + 1);
    assert.equal(logs.at(-1).details.errorName, "Error");
    assert.ok(logs.at(-1).details.requestId);
  } finally {
    databaseUnavailable = false;
  }
});

test("unknown versioned API routes return a consistent not-found response", async () => {
  const response = await fetch(`${baseUrl}/api/v1/not-found`);
  const result = await response.json();
  assert.equal(response.status, 404);
  assert.equal(result.error.code, "NOT_FOUND");
  assert.ok(result.error.requestId);
});

test("malformed JSON is rejected by the centralized error handler", async () => {
  const response = await fetch(`${baseUrl}/api/v1/health/ready`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalid",
  });
  const result = await response.json();
  assert.equal(response.status, 400);
  assert.equal(result.error.code, "INVALID_JSON");
});

test("request validation rejects non-object JSON payloads", () => {
  const middleware = validateRequest(requireJsonObject);
  let validationError;

  middleware({ body: [] }, {}, (error) => { validationError = error; });

  assert.equal(validationError.status, 400);
  assert.equal(validationError.code, "INVALID_REQUEST");
  assert.equal(validationError.message, "The request body must be a JSON object.");
});
