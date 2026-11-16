const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { test } = require("node:test");
const { createApp } = require("../server");
const { programs } = require("../programs");

function firestoreFixture() {
  const future = new Date();
  future.setUTCFullYear(future.getUTCFullYear() + 1);
  const collections = new Map([
    ["academicPrograms", new Map(programs.map((program) => [program.slug, {}]))],
    ["admissionPeriods", new Map([
      ["future-intake", { title: "Future intake", startDate: future.toISOString().slice(0, 10), status: "open" }],
      ["closed-intake", { title: "Closed intake", startDate: future.toISOString().slice(0, 10), status: "closed" }],
    ])],
    ["applications", new Map()],
  ]);
  let transactionTail = Promise.resolve();
  let unavailable = false;
  function dataFor(name) {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name);
  }
  const firestore = {
    collection(name) {
      const data = dataFor(name);
      function query(order, count = Infinity) {
        return {
          orderBy: (field, direction) => query([field, direction], count),
          limit: (maximum) => query(order, maximum),
          async get() {
            if (unavailable) throw Object.assign(new Error("Private provider detail"), { code: "unavailable" });
            let records = [...data];
            if (order) records.sort((left, right) => String(left[1][order[0]]).localeCompare(String(right[1][order[0]])) * (order[1] === "desc" ? -1 : 1));
            return { docs: records.slice(0, count).map(([id, record]) => ({ id, data: () => structuredClone(record) })) };
          },
          doc(id) {
            return {
              id,
              async get() {
                if (unavailable) throw Object.assign(new Error("Private provider detail"), { code: "unavailable" });
                return { id, exists: data.has(id), data: () => structuredClone(data.get(id)) };
              },
              async set(record, options = {}) {
                data.set(id, structuredClone(options.merge ? { ...data.get(id), ...record } : record));
              },
              async create(record) {
                assert.equal(data.has(id), false);
                data.set(id, structuredClone(record));
              },
            };
          },
        };
      }
      return query();
    },
    runTransaction(callback) {
      const operation = transactionTail.then(async () => {
        const writes = [];
        const result = await callback({
          get: (reference) => reference.get(),
          create: (reference, data) => writes.push(() => reference.create(data)),
          set: (reference, data) => writes.push(() => reference.set(data)),
        });
        for (const write of writes) await write();
        return result;
      });
      transactionTail = operation.catch(() => {});
      return operation;
    },
  };
  return { firestore, collections, setUnavailable: (value) => { unavailable = value; } };
}

const validApplication = {
  fullName: "Test Applicant",
  email: "Applicant@Example.test",
  phone: "+260 960 000 000",
  country: "Zambia",
  city: "Lusaka",
  highestQualification: "Secondary school certificate",
  institution: "Example School",
  personalStatement: "I would like to continue my studies.",
  programSlug: "diploma-pastoral-theology",
  intakeSlug: "future-intake",
  consent: true,
};

async function withApplicationApp(callback) {
  const fixture = firestoreFixture();
  const auth = {
    async verifyIdToken(token) {
      if (token === "test-administrator") return { uid: "test-reviewer", role: "administrator" };
      if (token === "test-student") return { uid: "test-student", role: "student" };
      throw new Error("Invalid test identity");
    },
  };
  const server = createApp({ firestore: fixture.firestore, auth }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  async function request(route, body, token, method = body ? "POST" : "GET") {
    const response = await fetch(`${baseUrl}${route}`, {
      method,
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, headers: response.headers, body: await response.json() };
  }
  try {
    await callback({ ...fixture, request });
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

test("registers an applicant and stores only a hash of their private tracking code", async () => {
  await withApplicationApp(async ({ request, collections }) => {
    const result = await request("/api/applications", validApplication);
    assert.equal(result.status, 201);
    assert.equal(result.headers.get("cache-control"), "no-store");
    const { application, accessCode } = result.body;
    assert.match(application.reference, /^KPOU-[A-F0-9]{16}$/);
    assert.equal(accessCode.length, 43);
    assert.equal(application.email, "applicant@example.test");
    assert.equal(application.status, "submitted");
    assert.equal(application.letter, null);
    assert.equal(application.accessCodeHash, undefined);
    assert.equal(application.history, undefined);
    const stored = collections.get("applications").get(application.reference);
    assert.equal(stored.accessCodeHash, createHash("sha256").update(accessCode).digest("hex"));
    assert.equal(stored.accessCode, undefined);
    const lookup = await request("/api/applications/status", { reference: application.reference, accessCode });
    assert.equal(lookup.status, 200);
    assert.equal(lookup.body.application.letter, null);
  });
});

test("rejects incomplete registration, fabricated decisions, and closed or historical intakes", async () => {
  await withApplicationApp(async ({ request, collections }) => {
    for (const invalid of [
      { ...validApplication, consent: false }, { ...validApplication, email: "invalid" },
      { ...validApplication, phone: "123" }, { ...validApplication, fullName: "" },
      { ...validApplication, status: "accepted" }, { ...validApplication, letter: { accepted: true } },
    ]) assert.equal((await request("/api/applications", invalid)).status, 400);
    assert.equal((await request("/api/applications", { ...validApplication, intakeSlug: "closed-intake" })).status, 409);
    assert.equal((await request("/api/applications", { ...validApplication, intakeSlug: "missing-intake" })).status, 409);
    collections.get("admissionPeriods").get("future-intake").startDate = "2020-01-01";
    assert.equal((await request("/api/applications", validApplication)).status, 409);
    assert.equal(collections.get("applications").size, 0);
  });
});

test("keeps applicant records private and requires administrator authority for decisions", async () => {
  await withApplicationApp(async ({ request }) => {
    const created = (await request("/api/applications", validApplication)).body;
    const wrong = await request("/api/applications/status", { reference: created.application.reference, accessCode: "a".repeat(43) });
    const missing = await request("/api/applications/status", { reference: "KPOU-0000000000000000", accessCode: "a".repeat(43) });
    assert.equal(wrong.status, 404);
    assert.deepEqual(wrong.body, missing.body);
    assert.equal((await request("/api/admin/applications")).status, 401);
    assert.equal((await request("/api/admin/applications", undefined, "test-student")).status, 403);
    const decisionUrl = `/api/admin/applications/${created.application.reference}/decision`;
    assert.equal((await request(decisionUrl, { status: "accepted", confirmAcceptance: true }, "test-student", "PUT")).status, 403);
    const list = await request("/api/admin/applications", undefined, "test-administrator");
    assert.equal(list.status, 200);
    assert.equal(list.body.applications[0].accessCodeHash, undefined);
  });
});

test("issues an immutable acceptance letter only after explicit administrator approval", async () => {
  await withApplicationApp(async ({ request, collections }) => {
    const created = (await request("/api/applications", validApplication)).body;
    const decisionUrl = `/api/admin/applications/${created.application.reference}/decision`;
    const decide = (body) => request(decisionUrl, body, "test-administrator", "PUT");
    assert.equal((await decide({ status: "accepted" })).status, 400);
    const reviewing = await decide({ status: "under_review", message: "Review in progress." });
    assert.equal(reviewing.body.application.letter, null);
    const accepted = await decide({ status: "accepted", confirmAcceptance: true, message: "Contact admissions for enrolment arrangements." });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.body.application.letter.applicantName, "Test Applicant");
    assert.equal(accepted.body.application.letter.programTitle, "Diploma in Pastoral Theology");
    const lookup = await request("/api/applications/status", { reference: created.application.reference, accessCode: created.accessCode });
    assert.deepEqual(lookup.body.application.letter, accepted.body.application.letter);
    const repeated = await decide({ status: "accepted", confirmAcceptance: true, message: "Should not overwrite the issued letter." });
    assert.deepEqual(repeated.body.application.letter, accepted.body.application.letter);
    assert.equal((await decide({ status: "rejected" })).status, 409);
    assert.equal(collections.get("applications").get(created.application.reference).history.length, 3);
  });
});

test("rejection never releases an acceptance letter and competing decisions cannot both succeed", async () => {
  await withApplicationApp(async ({ request }) => {
    const created = (await request("/api/applications", validApplication)).body;
    const decisionUrl = `/api/admin/applications/${created.application.reference}/decision`;
    const outcomes = await Promise.all([
      request(decisionUrl, { status: "rejected", message: "Please contact admissions." }, "test-administrator", "PUT"),
      request(decisionUrl, { status: "accepted", confirmAcceptance: true }, "test-administrator", "PUT"),
    ]);
    assert.deepEqual(outcomes.map((outcome) => outcome.status).sort(), [200, 409]);
    const lookup = await request("/api/applications/status", { reference: created.application.reference, accessCode: created.accessCode });
    const winningDecision = outcomes.find((outcome) => outcome.status === 200).body.application;
    assert.equal(lookup.body.application.status, winningDecision.status);
    assert.equal(Boolean(lookup.body.application.letter), winningDecision.status === "accepted");
    const rejectedApplication = (await request("/api/applications", validApplication)).body;
    await request(`/api/admin/applications/${rejectedApplication.application.reference}/decision`, { status: "rejected" }, "test-administrator", "PUT");
    const rejectedLookup = await request("/api/applications/status", { reference: rejectedApplication.application.reference, accessCode: rejectedApplication.accessCode });
    assert.equal(rejectedLookup.body.application.status, "rejected");
    assert.equal(rejectedLookup.body.application.letter, null);
  });
});

test("returns safe failures and limits repeated public submission attempts", async () => {
  await withApplicationApp(async ({ request, setUnavailable }) => {
    setUnavailable(true);
    const failure = await request("/api/applications", validApplication);
    assert.equal(failure.status, 503);
    assert.doesNotMatch(JSON.stringify(failure.body), /Private provider detail/);
    setUnavailable(false);
    for (let attempt = 0; attempt < 29; attempt += 1) {
      assert.equal((await request("/api/applications", {})).status, 400);
    }
    const limited = await request("/api/applications", {});
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get("retry-after")) > 0);
  });
});
