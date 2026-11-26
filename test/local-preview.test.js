"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createLocalPreviewApp } = require("../scripts/start-preview");
const { createTestFetch } = require("../test-support/http-client");
const fetch = createTestFetch(createLocalPreviewApp());
test("local preview serves homepage, program page, styling, and original logo", async () => {
  const home = await fetch("/");
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Website preview/);
  for (const route of ["/program.html", "/styles.css", "/app.js", "/assets/kpou-logo.png", "/vendor/bootstrap/bootstrap.min.css", "/vendor/bootstrap/bootstrap.bundle.min.js"]) {
    assert.equal((await fetch(route)).status, 200, route);
  }
});
test("local preview exposes ten programs while private routes and files remain unavailable", async () => {
  assert.equal((await (await fetch("/api/programs")).json()).programs.length, 10);
  assert.equal((await fetch("/api/applications", { method: "POST" })).status, 503);
  for (const route of ["/.env", "/package.json", "/backend/prisma/schema.prisma"]) {
    assert.equal((await fetch(route)).status, 404, route);
  }
});
