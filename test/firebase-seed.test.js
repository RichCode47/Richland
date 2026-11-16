const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { test } = require("node:test");
const { programs } = require("../programs");

test("Firebase program seed contains the exact advertised program catalogue", () => {
  assert.equal(programs.length, 10);
  assert.deepEqual(
    Object.fromEntries(["diploma", "bachelor", "master"].map((level) => [
      level,
      programs.filter((program) => program.credentialLevel === level).length,
    ])),
    { diploma: 3, bachelor: 5, master: 2 },
  );
  assert.deepEqual(
    programs.map((program) => `${program.credentialName} in ${program.name}`),
    [
      "Diploma in Pastoral Theology",
      "Diploma in Prophetic Ministry",
      "Diploma in Church Planting",
      "Bachelor's Degree in Pastoral Theology",
      "Bachelor's Degree in Church Administration and Management",
      "Bachelor's Degree in Church Planting and Missions",
      "Bachelor's Degree in Christian Ministry and Leadership",
      "Bachelor's Degree in Prophetic Ministry",
      "Master's Degree in Christian Ministry and Leadership",
      "Master's Degree in Divinity and Social Studies",
    ],
  );
});

test("Firebase seed preserves configurable values and archives the historical intake", async () => {
  const seed = await fs.readFile(
    path.join(__dirname, "..", "scripts", "seed-firebase.js"),
    "utf8",
  );

  assert.match(seed, /existing\.description/);
  assert.match(seed, /existing\.admissionRequirements/);
  assert.match(seed, /startDate: "2026-07-06"/);
  assert.match(seed, /status: "archived"/);
});

test("Firestore direct client access is denied by default", async () => {
  const rules = await fs.readFile(path.join(__dirname, "..", "firestore.rules"), "utf8");

  assert.match(rules, /allow read, write: if false/);
});
