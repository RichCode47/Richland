const assert = require("node:assert/strict");
const { test } = require("node:test");
const previewApp = require("../legacy-server").createPreviewApp();
const { createTestFetch } = require("../test-support/http-client");

const fetch = createTestFetch(previewApp);

test("preview publishes the source catalog and confirmed social settings", async () => {
  const catalog = await fetch("/api/programs");
  assert.equal(catalog.status, 200);
  const { programs } = await catalog.json();
  assert.equal(programs.length, 10);
  assert.ok(programs.every((program) => program.is_preview && program.tuition_fees === null));
  const detail = await fetch(`/api/programs/${programs[0].slug}`);
  assert.equal((await detail.json()).program.slug, programs[0].slug);
  assert.equal((await fetch("/api/programs/unknown")).status, 404);
  const settings = (await (await fetch("/api/social-settings")).json()).settings;
  assert.equal(settings.whatsappEnabled, false);
  assert.equal(settings.facebookPageUrl, "https://www.facebook.com/kings-and-priests-school-of-ministry-104985781959791");
});

test("preview keeps admissions, private tracking, and administrator access unavailable", async () => {
  assert.deepEqual(await (await fetch("/api/admission-periods")).json(), { intakes: [] });
  for (const [method, route] of [
    ["POST", "/api/applications"],
    ["POST", "/api/applications/status"],
    ["PUT", "/api/admin/programs/diploma-pastoral-theology"],
    ["GET", "/api/client-config"],
  ]) {
    const response = await fetch(route, { method });
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /website preview/);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  const health = await fetch("/api/health");
  assert.equal(health.status, 503);
  assert.deepEqual(await health.json(), { status: "preview", database: "not_connected" });
});
