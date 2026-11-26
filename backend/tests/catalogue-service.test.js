"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createCatalogueService } = require("../src/services/catalogue-service");
const row = { slug: "diploma-theology", name: "Theology", credentialLevel: "DIPLOMA",
  description: null, admissionRequirements: null, duration: null, internalNote: "private" };
test("catalogue requests active programs and exposes only public fields", async () => {
  const service = createCatalogueService({ academicProgram: {
    async findMany(query) {
      assert.deepEqual(query.where, { isActive: true });
      assert.equal(query.select.id, undefined);
      assert.deepEqual(query.orderBy, [{ name: "asc" }, { slug: "asc" }]);
      return [row];
    },
  } });
  const [program] = await service.listPrograms();
  assert.equal(program.description, "");
  assert.equal(program.admission_requirements, "");
  assert.equal(program.credential_level, "diploma");
  assert.equal(program.duration, null);
  assert.equal(program.tuition_fees, null);
  assert.equal(program.internalNote, undefined);
});
test("program details query excludes inactive programs", async () => {
  const service = createCatalogueService({ academicProgram: {
    async findFirst(query) {
      assert.deepEqual(query.where, { slug: row.slug, isActive: true });
      return row;
    },
  } });
  assert.equal((await service.getProgram(row.slug)).slug, row.slug);
});
test("missing or inactive programs return not found", async () => {
  const service = createCatalogueService({ academicProgram: { async findFirst() { return null; } } });
  await assert.rejects(service.getProgram(row.slug), { status: 404, code: "NOT_FOUND" });
});
test("invalid slugs are rejected before database access", async () => {
  const service = createCatalogueService({});
  for (const slug of ["", "../private", "a".repeat(161), null]) {
    await assert.rejects(service.getProgram(slug), { status: 400, code: "INVALID_SLUG" });
  }
});
test("announcements exclude drafts and future publications with a bounded response", async () => {
  const date = new Date("2026-11-26T10:00:00Z");
  const service = createCatalogueService({ announcement: {
    async findMany(query) {
      assert.deepEqual(query.where, { isPublished: true, publishedAt: { lte: date } });
      assert.equal(query.take, 50);
      assert.deepEqual(query.select, { id: true, title: true, content: true, publishedAt: true });
      assert.deepEqual(query.orderBy, [{ publishedAt: "desc" }, { id: "asc" }]);
      return [];
    },
  } }, () => date);
  assert.deepEqual(await service.listAnnouncements(), []);
});
test("database failures propagate without falling back to sample data", async () => {
  const service = createCatalogueService({ academicProgram: {
    async findMany() { throw new Error("connection unavailable"); },
  } });
  await assert.rejects(service.listPrograms(), /connection unavailable/);
});
