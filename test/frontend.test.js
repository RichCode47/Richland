const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

class Element {
  constructor(dataset = {}) {
    this.dataset = dataset;
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.classNames = new Set();
    this.hidden = false;
    this.value = "";
    this.tagName = "DIV";
    this.href = "";
    this.isContentEditable = false;
    this.classList = {
      toggle: (name, enabled) => enabled ? this.classNames.add(name) : this.classNames.delete(name),
    };
  }

  set className(value) {
    this.classNames = new Set(value.split(/\s+/).filter(Boolean));
  }

  get className() {
    return [...this.classNames].join(" ");
  }

  set textContent(value) {
    this.children = [];
    this.text = value;
  }

  get textContent() {
    return `${this.text || ""}${this.children.map((child) => child.textContent).join("")}`;
  }

  addEventListener(type, listener) {
    this.listeners[type] = listener;
  }

  click() {
    this.listeners.click?.();
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  append(...elements) {
    this.children.push(...elements);
  }

  replaceChildren(...elements) {
    this.text = "";
    this.children = elements;
  }

  focus() {
    document.activeElement = this;
  }
}

function createDocument() {
  const search = new Element();
  search.tagName = "INPUT";
  const filters = ["all", "diploma", "bachelor", "master"]
    .map((category) => new Element({ category }));
  const heroLinks = ["diploma", "bachelor", "master"]
    .map((programCategory) => new Element({ programCategory }));
  const admissionProgram = new Element();
  admissionProgram.tagName = "SELECT";

  const elements = {
    "#listing-search": search,
    "#listing-grid": new Element(),
    "#program-status": new Element(),
    "#retry-programs": new Element(),
    "#empty-state": new Element(),
    "#admissions-program": admissionProgram,
    "#selected-program": new Element(),
    "#intake-status": new Element(),
    "#intake-list": new Element(),
    "#admissions-note": new Element(),
  };

  return {
    activeElement: new Element(),
    addEventListener(type, listener) {
      this.listeners = this.listeners || {};
      this.listeners[type] = listener;
    },
    createElement(tagName) {
      const element = new Element();
      element.tagName = tagName.toUpperCase();
      return element;
    },
    querySelector(selector) {
      return elements[selector];
    },
    querySelectorAll(selector) {
      if (selector === ".category-button") return filters;
      if (selector === "[data-program-category]") return heroLinks;
      return [];
    },
    elements,
    filters,
    heroLinks,
    search,
    admissionProgram,
  };
}

const programs = [
  ["diploma-pastoral-theology", "Pastoral Theology", "diploma", "Diploma"],
  ["diploma-prophetic-ministry", "Prophetic Ministry", "diploma", "Diploma"],
  ["diploma-church-planting", "Church Planting", "diploma", "Diploma"],
  ["bachelor-pastoral-theology", "Pastoral Theology", "bachelor", "Bachelor's Degree"],
  ["bachelor-church-administration-and-management", "Church Administration and Management", "bachelor", "Bachelor's Degree"],
  ["bachelor-church-planting-and-missions", "Church Planting and Missions", "bachelor", "Bachelor's Degree"],
  ["bachelor-christian-ministry-and-leadership", "Christian Ministry and Leadership", "bachelor", "Bachelor's Degree"],
  ["bachelor-prophetic-ministry", "Prophetic Ministry", "bachelor", "Bachelor's Degree"],
  ["master-christian-ministry-and-leadership", "Christian Ministry and Leadership", "master", "Master's Degree"],
  ["master-divinity-and-social-studies", "Divinity and Social Studies", "master", "Master's Degree"],
].map(([slug, name, credential_level, credential_name], index) => ({
  id: String(index + 1),
  slug,
  name,
  credential_level,
  description: "",
  delivery: "online",
  credential_name,
  is_preview: false,
}));

test("renders and filters Firebase-backed program results safely", async () => {
  const source = await fs.readFile(path.join(__dirname, "..", "app.js"), "utf8");
  const page = createDocument();
  const sandbox = {
    console,
    document: page,
    fetch: async (url) => url === "/api/programs"
      ? {
        ok: true,
        status: 200,
        json: async () => ({ programs }),
      }
      : {
        ok: true,
        status: 200,
        json: async () => ({
          intakes: [{ slug: "july-2026", title: "July 2026", start_date: "2026-07-06", status: "archived" }],
        }),
      },
  };

  vm.runInNewContext(source, sandbox);
  await new Promise(setImmediate);

  const grid = page.elements["#listing-grid"];
  assert.equal(grid.children.length, 10);
  assert.match(grid.children[0].textContent, /Pastoral Theology/);
  assert.match(grid.children[9].textContent, /Divinity and Social Studies/);
  assert.equal(page.admissionProgram.children.length, 11);
  assert.equal(page.elements["#program-status"].hidden, true);
  assert.match(page.elements["#intake-status"].textContent, /No future intake is open/i);
  assert.match(page.elements["#admissions-note"].textContent, /not being accepted/i);

  page.search.value = "divinity";
  page.search.listeners.input();
  assert.equal(grid.children.filter((card) => !card.hidden).length, 1);
  const interestLink = grid.children[9].children[1].children.find((child) =>
    child.className === "program-actions",
  ).children.find((child) => child.className === "program-interest-link");
  const detailLink = grid.children[9].children[1].children.find((child) =>
    child.className === "program-actions",
  ).children.find((child) => child.className === "program-detail-link");
  assert.equal(detailLink.href, "/program.html?slug=master-divinity-and-social-studies");
  interestLink.listeners.click();
  assert.equal(page.admissionProgram.value, "master-divinity-and-social-studies");
  assert.match(page.elements["#selected-program"].textContent, /Divinity and Social Studies/);

  page.search.value = "";
  page.search.listeners.input();
  page.filters[1].listeners.click();
  assert.equal(grid.children.filter((card) => !card.hidden).length, 3);
  page.filters[2].listeners.click();
  assert.equal(grid.children.filter((card) => !card.hidden).length, 5);
  page.filters[3].listeners.click();
  assert.equal(page.filters[3].attributes["aria-pressed"], "true");
  assert.equal(grid.children.filter((card) => !card.hidden).length, 2);
  page.filters[0].listeners.click();
  assert.equal(grid.children.filter((card) => !card.hidden).length, 10);
  page.search.value = "not-a-program";
  page.search.listeners.input();
  assert.equal(grid.children.filter((card) => !card.hidden).length, 0);
  assert.equal(page.elements["#empty-state"].hidden, false);

  page.heroLinks[0].click();
  assert.equal(page.search.value, "");
  assert.equal(grid.children.filter((card) => !card.hidden).length, 3);
  assert.equal(page.filters[1].attributes["aria-pressed"], "true");
  page.heroLinks[1].click();
  assert.equal(grid.children.filter((card) => !card.hidden).length, 5);
  page.heroLinks[2].click();
  assert.equal(grid.children.filter((card) => !card.hidden).length, 2);
});

test("closes mobile navigation after following a link or expanding to desktop", async () => {
  const source = await fs.readFile(path.join(__dirname, "..", "navbar.js"), "utf8");
  const drawer = new Element();
  const navbar = new Element();
  const toggle = { closest: () => navbar };
  let toggleDisplay = "block";
  let observeResize;
  let hideCount = 0;
  const sandbox = {
    document: {
      querySelector: (selector) => selector === "#site-menu" ? drawer : toggle,
    },
    Drawer: {
      getOrCreateInstance(element) {
        assert.equal(element, drawer);
        return { hide: () => { hideCount += 1; drawer.open = false; } };
      },
    },
    getComputedStyle: () => ({ display: toggleDisplay }),
    ResizeObserver: class {
      constructor(callback) {
        observeResize = callback;
      }

      observe(element) {
        assert.equal(element, navbar);
      }
    },
  };

  vm.runInNewContext(source.replace(/^import[^\n]+\n/, ""), sandbox);
  drawer.open = true;
  observeResize();
  assert.equal(hideCount, 0);
  drawer.listeners.click({ target: { closest: () => null } });
  assert.equal(hideCount, 0);
  drawer.listeners.click({ target: { closest: () => ({ href: "/#programs" }) } });
  assert.equal(hideCount, 1);
  drawer.open = true;
  toggleDisplay = "none";
  observeResize();
  assert.equal(hideCount, 2);
  assert.equal(drawer.open, false);
});

test("respects reduced motion when starting and updating the photo slideshow", async () => {
  const source = await fs.readFile(path.join(__dirname, "..", "gallery.js"), "utf8");

  for (const prefersReducedMotion of [false, true]) {
    let settings;
    let preferenceChanged;
    let pauseCount = 0;
    let playbackLabel = prefersReducedMotion ? "Play slideshow" : "Pause slideshow";
    const carousel = {
      querySelector: () => ({
        getAttribute: () => playbackLabel,
        click: () => { pauseCount += 1; playbackLabel = "Play slideshow"; },
      }),
    };
    const sandbox = {
      document: { querySelector: () => carousel },
      window: {
        matchMedia(query) {
          assert.equal(query, "(prefers-reduced-motion: reduce)");
          return {
            matches: prefersReducedMotion,
            addEventListener: (_event, callback) => { preferenceChanged = callback; },
          };
        },
      },
      Carousel: {
        getOrCreateInstance(element, options) {
          assert.equal(element, carousel);
          settings = options;
        },
      },
    };

    vm.runInNewContext(source.replace(/^import[^\n]+\n/, ""), sandbox);
    assert.equal(settings.autoplay, !prefersReducedMotion);
    assert.equal(settings.interval, 6000);
    preferenceChanged({ matches: false });
    assert.equal(pauseCount, 0);
    preferenceChanged({ matches: true });
    assert.equal(pauseCount, prefersReducedMotion ? 0 : 1);
    preferenceChanged({ matches: true });
    assert.equal(pauseCount, prefersReducedMotion ? 0 : 1);
  }
});

test("renders program detail pages without inventing unpublished requirements or fees", async () => {
  const source = await fs.readFile(path.join(__dirname, "..", "program.js"), "utf8");
  const elements = new Map([
    ["#program-status", new Element()],
    ["#program-content", new Element()],
    ["#program-retry", new Element()],
    ["#program-qualification", new Element()],
    ["#program-title", new Element()],
    ["#program-description", new Element()],
    ["#admission-requirements", new Element()],
    ["#program-duration", new Element()],
    ["#program-tuition", new Element()],
  ]);
  const document = {
    title: "",
    querySelector(selector) {
      return elements.get(selector);
    },
  };
  const sandbox = {
    console,
    document,
    window: { location: { search: "?slug=diploma-pastoral-theology" } },
    URLSearchParams,
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        program: {
          name: "Pastoral Theology",
          credential_name: "Diploma",
          description: "",
          admission_requirements: "",
          duration: null,
          tuition_fees: null,
        },
      }),
    }),
  };

  vm.runInNewContext(source, sandbox);
  await new Promise(setImmediate);

  assert.equal(elements.get("#program-title").textContent, "Diploma in Pastoral Theology");
  assert.equal(elements.get("#admission-requirements").textContent, "Not published by KPOU.");
  assert.equal(elements.get("#program-duration").textContent, "Not published by KPOU.");
  assert.equal(elements.get("#program-tuition").textContent, "Not published by KPOU.");
  assert.equal(elements.get("#program-content").hidden, false);
});

test("renders admissions periods and links selected programs to detail pages", async () => {
  const source = await fs.readFile(path.join(__dirname, "..", "admissions.js"), "utf8");
  const programSelect = new Element();
  programSelect.tagName = "SELECT";
  programSelect.selectedIndex = 0;
  Object.defineProperty(programSelect, "options", { get: () => programSelect.children });
  const elements = new Map([
    ["#admissions-status", new Element()],
    ["#admissions-intake-list", new Element()],
    ["#admissions-program", programSelect],
    ["#selected-program", new Element()],
    ["#program-detail-link", new Element()],
  ]);
  const document = {
    querySelector(selector) {
      return elements.get(selector);
    },
    createElement(tagName) {
      const element = new Element();
      element.tagName = tagName.toUpperCase();
      return element;
    },
  };
  const sandbox = {
    console,
    document,
    encodeURIComponent,
    fetch: async (url) => url === "/api/programs"
      ? { ok: true, json: async () => ({ programs }) }
      : {
        ok: true,
        json: async () => ({
          intakes: [{ slug: "july-2026", title: "July 2026", start_date: "2026-07-06", status: "archived" }],
        }),
      },
  };

  vm.runInNewContext(source, sandbox);
  await new Promise(setImmediate);

  assert.match(elements.get("#admissions-status").textContent, /No future intake is open/i);
  assert.match(elements.get("#admissions-intake-list").textContent, /July 2026/);
  assert.equal(programSelect.children.length, 11);
  programSelect.value = "master-divinity-and-social-studies";
  programSelect.selectedIndex = 10;
  programSelect.listeners.change();
  assert.equal(
    elements.get("#program-detail-link").href,
    "/program.html?slug=master-divinity-and-social-studies",
  );
  assert.equal(elements.get("#program-detail-link").hidden, false);
});

test("adds verified WhatsApp click-to-chat and safe Facebook links", async () => {
  const source = await fs.readFile(path.join(__dirname, "..", "social.js"), "utf8");

  class SocialElement {
    constructor(tagName = "DIV") {
      this.tagName = tagName.toUpperCase();
      this.children = [];
      this.attributes = {};
      this.classNames = new Set();
      this.classList = {
        add: (name) => this.classNames.add(name),
      };
    }

    set className(value) {
      this.classNames = new Set(value.split(/\s+/).filter(Boolean));
    }

    get className() {
      return [...this.classNames].join(" ");
    }

    append(...elements) {
      this.children.push(...elements);
    }

    replaceChildren(...elements) {
      this.children = elements;
    }

    setAttribute(name, value) {
      this.attributes[name] = value;
    }

    cloneNode(deep) {
      const clone = new SocialElement(this.tagName);
      clone.className = this.className;
      clone.attributes = { ...this.attributes };
      clone.href = this.href;
      clone.target = this.target;
      clone.rel = this.rel;
      clone.src = this.src;
      if (deep) clone.children = this.children.map((child) => child.cloneNode?.(true) || child);
      return clone;
    }
  }

  const area = new SocialElement();
  const body = new SocialElement("body");
  const document = {
    body,
    querySelectorAll: () => [area],
    createElement: (tagName) => new SocialElement(tagName),
    createTextNode: (text) => ({ textContent: text }),
  };
  const sandbox = {
    console,
    document,
    URL,
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        settings: {
          whatsappNumber: "+260960902626",
          whatsappMessage: "Hello, KPOU",
          whatsappEnabled: true,
          socialButtonsVisible: true,
          contactLinksVisible: true,
          facebookPageUrl: "https://www.facebook.com/KPOU.Official",
        },
      }),
    }),
  };

  vm.runInNewContext(source, sandbox);
  await new Promise(setImmediate);

  const whatsappLink = area.children.find((link) => link.className.includes("whatsapp-contact-link"));
  const facebookLink = area.children.find((link) =>
    link.children.some((child) => child.textContent === "KPOU on Facebook"),
  );
  const floatingButton = body.children[0];
  assert.match(whatsappLink.href, /^https:\/\/wa\.me\/260960902626\?text=Hello%2C%20KPOU$/);
  assert.equal(whatsappLink.target, "_blank");
  assert.equal(whatsappLink.rel, "noopener noreferrer");
  assert.match(whatsappLink.children[0].src, /cdnjs\.cloudflare\.com\/.*\/whatsapp\.svg$/);
  assert.equal(facebookLink.href, "https://www.facebook.com/KPOU.Official");
  assert.equal(facebookLink.target, "_blank");
  assert.equal(facebookLink.rel, "noopener noreferrer");
  assert.match(facebookLink.children[0].src, /cdnjs\.cloudflare\.com\/.*\/facebook\.svg$/);
  assert.match(floatingButton.className, /whatsapp-floating/);
  assert.match(floatingButton.attributes["aria-label"], /\+260 960 902 626/);
});

test("does not display WhatsApp actions until a number is verified", async () => {
  const source = await fs.readFile(path.join(__dirname, "..", "social.js"), "utf8");
  const area = new Element();
  const body = new Element();
  body.classList.add = () => {};
  const sandbox = {
    console,
    document: {
      body,
      querySelectorAll: () => [area],
      createElement: () => new Element(),
      createTextNode: (text) => ({ textContent: text }),
    },
    URL,
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        settings: {
          whatsappNumber: null,
          whatsappEnabled: false,
          socialButtonsVisible: true,
          contactLinksVisible: true,
          facebookPageUrl: null,
        },
      }),
    }),
  };

  vm.runInNewContext(source, sandbox);
  await new Promise(setImmediate);

  assert.equal(body.children.length, 0);
  assert.match(area.textContent, /availability has not been confirmed/i);
});

test("shows retry UI when the program API is unavailable", async () => {
  const source = await fs.readFile(path.join(__dirname, "..", "app.js"), "utf8");
  const page = createDocument();
  const originalError = console.error;
  console.error = () => {};
  const sandbox = {
    console,
    document: page,
    fetch: async (url) => {
      if (url === "/api/admission-periods") {
        return { ok: true, status: 200, json: async () => ({ intakes: [] }) };
      }
      throw new Error("offline");
    },
  };

  try {
    vm.runInNewContext(source, sandbox);
    await new Promise(setImmediate);

    assert.match(page.elements["#program-status"].textContent, /catalog is unavailable/i);
    assert.equal(page.elements["#retry-programs"].hidden, false);
    assert.equal(page.elements["#listing-grid"].children.length, 0);
  } finally {
    console.error = originalError;
  }
});

test("reports an unavailable admission-period catalog", async () => {
  const source = await fs.readFile(path.join(__dirname, "..", "app.js"), "utf8");
  const page = createDocument();
  const originalError = console.error;
  console.error = () => {};
  const sandbox = {
    console,
    document: page,
    fetch: async (url) => url === "/api/programs"
      ? { ok: true, status: 200, json: async () => ({ programs }) }
      : { ok: false, status: 503, json: async () => ({}) },
  };

  try {
    vm.runInNewContext(source, sandbox);
    await new Promise(setImmediate);
    assert.match(page.elements["#intake-status"].textContent, /could not be loaded/i);
  } finally {
    console.error = originalError;
  }
});
