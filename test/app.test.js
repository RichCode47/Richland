const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { createApp } = require("../server");
const { programs } = require("../programs");

const programData = new Map(programs.map((_program, index) => [
  programs[index].slug,
  { description: "", admissionRequirements: "", duration: null, tuitionFees: null },
]));
programData.set("legacy-unlisted-program", { name: "Legacy program" });

const intakeData = new Map([
  ["july-2026", {
    title: "July 2026",
    startDate: "2026-07-06",
    status: "archived",
  }],
  ["future-draft", {
    title: "Future draft",
    startDate: "2027-01-05",
    status: "draft",
  }],
]);
const socialData = new Map();
const courseData = new Map();
const moduleData = new Map();

let databaseUnavailable = false;
let server;
let baseUrl;

function documentSnapshot(collectionName, id) {
  const collectionData = collectionDataFor(collectionName);
  const value = collectionData.get(id);
  return {
    id,
    exists: value !== undefined,
    data: () => value,
  };
}

function collectionDataFor(collectionName) {
  if (collectionName === "academicPrograms") return programData;
  if (collectionName === "admissionPeriods") return intakeData;
  if (collectionName === "academicCourses") return courseData;
  if (collectionName === "courseModules") return moduleData;
  return socialData;
}

const firestore = {
  collection(collectionName) {
    const collectionData = collectionDataFor(collectionName);
    return {
      async get() {
        if (databaseUnavailable) throw new Error("private Firebase detail");
        return {
          docs: [...collectionData.keys()].map((id) => documentSnapshot(collectionName, id)),
        };
      },
      where(field, operator, value) {
        return {
          async get() {
            if (databaseUnavailable) throw new Error("private Firebase detail");
            if (operator !== "==") throw new Error("Unsupported test query operator");
            return {
              docs: [...collectionData.entries()]
                .filter(([, data]) => data[field] === value)
                .map(([id]) => documentSnapshot(collectionName, id)),
            };
          },
        };
      },
      limit() {
        return {
          get: async () => {
            if (databaseUnavailable) throw new Error("private Firebase detail");
            return { empty: collectionData.size === 0 };
          },
        };
      },
      doc(id) {
        return {
          get: async () => documentSnapshot(collectionName, id),
          set: async (value, options = {}) => {
            const existing = collectionData.get(id) || {};
            collectionData.set(id, options.merge ? { ...existing, ...value } : value);
          },
        };
      },
    };
  },
};

const auth = {
  async verifyIdToken(token) {
    if (token === "invalid") throw new Error("private token detail");
    if (token === "administrator-token") return { uid: "admin-1", role: "administrator" };
    return { uid: "student-1", role: "student" };
  },
};

before(async () => {
  server = createApp({ firestore, auth }).listen(0, "127.0.0.1");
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

test("serves the KPOU homepage with a restrictive security policy", async () => {
  const response = await fetch(baseUrl);
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /Kings and Priests Online University \(KPOU\)/);
  assert.match(html, /href="\/contact.html"/);
  assert.match(html, /tel:\+260960902626/);
  assert.match(html, /tel:\+260970782181/);
  assert.match(html, /id="programs"/);
  assert.match(html, /id="graduation-gallery"/);
  assert.match(response.headers.get("content-security-policy"), /default-src 'self'/);
});

test("serves local Bootstrap assets and responsive navigation on public pages", async () => {
  for (const route of ["/", "/admissions.html", "/contact.html", "/program.html"]) {
    const response = await fetch(`${baseUrl}${route}`);
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.match(html, /href="\/vendor\/bootstrap\/bootstrap.min.css"/);
    assert.match(html, /type="module" src="\/navbar.js"/);
    assert.match(html, /<dialog[^>]+id="site-menu"/);
    assert.match(html, /aria-controls="site-menu" aria-expanded="false"/);
  }

  for (const route of ["/vendor/bootstrap/bootstrap.min.css", "/vendor/bootstrap/bootstrap.bundle.min.js"]) {
    const response = await fetch(`${baseUrl}${route}`);
    assert.equal(response.status, 200);
    const expectedContent = route.endsWith(".css") ? ".navbar" : "Bootstrap v6.0.0-alpha.1";
    assert.ok((await response.text()).includes(expectedContent));
  }

  const navigation = await fetch(`${baseUrl}/navbar.js`);
  assert.equal(navigation.status, 200);
  assert.match(navigation.headers.get("content-type"), /javascript/);

  for (const route of ["/node_modules/bootstrap/package.json", "/vendor/bootstrap/package.json"]) {
    assert.equal((await fetch(`${baseUrl}${route}`)).status, 404);
  }
});

test("returns only canonical KPOU programs without caching", async () => {
  const response = await fetch(`${baseUrl}/api/programs`);
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(result.programs.length, 10);
  assert.equal(result.programs[0].slug, "diploma-pastoral-theology");
  assert.equal(result.programs.at(-1).slug, "master-divinity-and-social-studies");
  assert.ok(result.programs.every((program) => program.is_active));
  assert.ok(!result.programs.some((program) => program.slug === "legacy-unlisted-program"));
});

test("returns an individual program and rejects unknown program slugs", async () => {
  const pageResponse = await fetch(`${baseUrl}/program.html`);
  const response = await fetch(`${baseUrl}/api/programs/diploma-pastoral-theology`);
  const result = await response.json();
  const missingResponse = await fetch(`${baseUrl}/api/programs/not-a-kpou-program`);

  assert.equal(pageResponse.status, 200);
  assert.match(await pageResponse.text(), /id="program-content"/);
  assert.equal(response.status, 200);
  assert.equal(result.program.credential_level, "diploma");
  assert.equal(result.program.tuition_fees, null);
  assert.equal(missingResponse.status, 404);
});

test("returns published and archived admission periods without drafts", async () => {
  const response = await fetch(`${baseUrl}/api/admission-periods`);
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(result.intakes, [{
    slug: "july-2026",
    title: "July 2026",
    start_date: "2026-07-06",
    status: "archived",
  }]);
});

test("serves the official logo and graduation photographs", async () => {
  for (const asset of ["/assets/kpou-logo.jpg", "/assets/graduation/graduation-procession.jpg"]) {
    const response = await fetch(`${baseUrl}${asset}`);
    assert.equal(response.status, 200);
  }
});

test("serves all nine carousel photos and its Bootstrap module", async () => {
  const homepage = await fetch(baseUrl);
  const html = await homepage.text();
  assert.match(html, /id="myCarousel"[^>]+aria-roledescription="carousel"/);
  assert.match(html, /type="module" src="\/gallery.js"/);
  assert.equal((html.match(/aria-roledescription="slide"/g) || []).length, 9);
  assert.equal((html.match(/data-bs-slide-to="\d"/g) || []).length, 9);
  assert.match(html, /aria-label="Previous photo"/);
  assert.match(html, /aria-label="Next photo"/);
  assert.match(html, /data-bs-pause-label="Pause slideshow"/);

  const carouselMarkup = html.slice(html.indexOf('id="myCarousel"'));
  const photoPaths = [...carouselMarkup.matchAll(/src="(assets\/graduation\/[^\"]+)"/g)]
    .map((match) => match[1]);
  assert.equal(new Set(photoPaths).size, 9);
  for (const photoPath of photoPaths) {
    const photo = await fetch(`${baseUrl}/${photoPath}`);
    assert.equal(photo.status, 200, photoPath);
    assert.match(photo.headers.get("content-type"), /image\/jpeg/);
  }

  const galleryModule = await fetch(`${baseUrl}/gallery.js`);
  assert.equal(galleryModule.status, 200);
  assert.match(galleryModule.headers.get("content-type"), /javascript/);
});

test("serves admissions, Contact Us, and administrator social settings pages", async () => {
  for (const route of [
    "/admissions.html",
    "/admissions.js",
    "/contact.html",
    "/admin.html",
    "/social.js",
    "/admin.js",
    "/registration.js",
    "/applications-admin.js",
  ]) {
    const response = await fetch(`${baseUrl}${route}`);
    assert.equal(response.status, 200, `${route} should be available`);
  }
  const admissionsPage = await fetch(`${baseUrl}/admissions.html`);
  const [contactPage, socialScript] = await Promise.all([
    fetch(`${baseUrl}/contact.html`),
    fetch(`${baseUrl}/social.js`),
  ]);
  const admissionsHtml = await admissionsPage.text();
  assert.match(admissionsHtml, /id="application-form"/);
  assert.match(admissionsHtml, /id="application-tracking-form"/);
  assert.match(admissionsHtml, /id="acceptance-letter"[^>]*hidden/);
  const html = await contactPage.text();
  assert.match(html, /Social contact links appear only when configured and verified/);
  assert.match(await socialScript.text(), /WhatsApp availability has not been confirmed/);
  assert.match(html, /KPOU's Facebook page will be linked after its official URL is configured/);
});

test("requires administrator claims to update a program", async () => {
  const unauthenticated = await fetch(`${baseUrl}/api/admin/programs/diploma-pastoral-theology`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ duration: "Not set" }),
  });
  const forbidden = await fetch(`${baseUrl}/api/admin/programs/diploma-pastoral-theology`, {
    method: "PUT",
    headers: {
      Authorization: "Bearer student-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ duration: "Not set" }),
  });
  const updated = await fetch(`${baseUrl}/api/admin/programs/diploma-pastoral-theology`, {
    method: "PUT",
    headers: {
      Authorization: "Bearer administrator-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ description: "Admin-entered description", tuitionFees: null }),
  });
  const result = await updated.json();

  assert.equal(unauthenticated.status, 401);
  assert.equal(forbidden.status, 403);
  assert.equal(updated.status, 200);
  assert.equal(result.program.description, "Admin-entered description");
  assert.equal(result.program.tuition_fees, null);
});

test("rejects malformed or oversized program and intake fields", async () => {
  const headers = {
    Authorization: "Bearer administrator-token",
    "Content-Type": "application/json",
  };
  const unknownProgramField = await fetch(
    `${baseUrl}/api/admin/programs/diploma-pastoral-theology`,
    { method: "PUT", headers, body: JSON.stringify({ isActive: false }) },
  );
  const invalidDate = await fetch(`${baseUrl}/api/admin/admission-periods/future-intake`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ title: "Future intake", startDate: "2027-02-31", status: "draft" }),
  });

  assert.equal(unknownProgramField.status, 400);
  assert.equal(invalidDate.status, 400);
});

test("administrator can publish a future intake but cannot reopen a historical period", async () => {
  const headers = {
    Authorization: "Bearer administrator-token",
    "Content-Type": "application/json",
  };
  const published = await fetch(`${baseUrl}/api/admin/admission-periods/january-2027`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ title: "January 2027", startDate: "2027-01-05", status: "open" }),
  });
  const historical = await fetch(`${baseUrl}/api/admin/admission-periods/july-2026`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ title: "July 2026", startDate: "2026-07-06", status: "open" }),
  });

  assert.equal(published.status, 200);
  assert.equal(historical.status, 400);
});

test("social settings keep WhatsApp unconfigured and publish the confirmed KPOU Facebook profile", async () => {
  const response = await fetch(`${baseUrl}/api/social-settings`);
  const { settings } = await response.json();

  assert.equal(response.status, 200);
  assert.equal(settings.whatsappEnabled, false);
  assert.equal(settings.whatsappNumber, null);
  assert.equal(settings.facebookPageUrl, "https://www.facebook.com/profile.php?id=100079217150517");
  assert.equal(
    settings.whatsappMessage,
    "Hello, Kings and Priests Online University. I would like to enquire about your academic programs and admission requirements.",
  );
});

test("only administrators can configure verified KPOU social contact options", async () => {
  const endpoint = `${baseUrl}/api/admin/social-settings`;
  const headers = {
    Authorization: "Bearer administrator-token",
    "Content-Type": "application/json",
  };
  const candidate = {
    whatsappNumber: "+260960902626",
    whatsappMessage: "Hello, Kings and Priests Online University. I would like to enquire about your academic programs and admission requirements.",
    whatsappEnabled: true,
    whatsappVerified: true,
    facebookPageUrl: "https://www.facebook.com/profile.php?id=100079217150517",
    facebookPageVerified: false,
    socialButtonsVisible: true,
    contactLinksVisible: true,
  };
  const invalidFacebook = await fetch(endpoint, {
    method: "PUT",
    headers,
    body: JSON.stringify({ ...candidate, facebookPageUrl: "https://example.com/kpou" }),
  });
  const saved = await fetch(endpoint, {
    method: "PUT",
    headers,
    body: JSON.stringify(candidate),
  });
  const savedResult = await saved.json();
  const publicResponse = await fetch(`${baseUrl}/api/social-settings`);
  const publicResult = await publicResponse.json();
  const verifiedFacebook = await fetch(endpoint, {
    method: "PUT",
    headers,
    body: JSON.stringify({
      ...candidate,
      facebookPageUrl: "https://www.facebook.com/profile.php?id=100079217150517",
      facebookPageVerified: true,
    }),
  });
  const verifiedPublicResponse = await fetch(`${baseUrl}/api/social-settings`);
  const verifiedPublicResult = await verifiedPublicResponse.json();
  const denied = await fetch(endpoint, {
    headers: { Authorization: "Bearer student-token" },
  });

  assert.equal(invalidFacebook.status, 400);
  assert.equal(saved.status, 200);
  assert.equal(savedResult.settings.whatsappNumber, "+260960902626");
  assert.equal(publicResult.settings.whatsappEnabled, true);
  assert.equal(publicResult.settings.whatsappNumber, "+260960902626");
  assert.equal(publicResult.settings.facebookPageUrl, null);
  assert.equal(verifiedFacebook.status, 200);
  assert.equal(verifiedPublicResult.settings.facebookPageUrl, "https://www.facebook.com/profile.php?id=100079217150517");
  assert.equal(denied.status, 403);
});

test("reports Firestore outages without exposing provider errors", async () => {
  const originalError = console.error;
  console.error = () => {};
  databaseUnavailable = true;

  try {
    const [catalogResponse, healthResponse] = await Promise.all([
      fetch(`${baseUrl}/api/programs`),
      fetch(`${baseUrl}/api/health`),
    ]);
    const catalog = await catalogResponse.json();
    const health = await healthResponse.json();

    assert.equal(catalogResponse.status, 503);
    assert.equal(healthResponse.status, 503);
    assert.equal(catalog.error, "The program catalog is temporarily unavailable.");
    assert.equal(health.database, "disconnected");
    assert.doesNotMatch(JSON.stringify(catalog), /private Firebase detail/);
  } finally {
    databaseUnavailable = false;
    console.error = originalError;
  }
});

test("returns JSON not-found responses for unknown routes", async () => {
  const response = await fetch(`${baseUrl}/not-a-route`);

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "Not found." });
});
