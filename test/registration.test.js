const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

class FormElement {
  constructor() {
    this.hidden = false;
    this.disabled = false;
    this.value = "";
    this.textContent = "";
    this.children = [];
    this.listeners = {};
    this.classNames = new Set();
    this.classList = {
      add: (name) => this.classNames.add(name),
      remove: (name) => this.classNames.delete(name),
      toggle: (name, enabled) => enabled ? this.classNames.add(name) : this.classNames.delete(name),
    };
  }

  addEventListener(type, callback) { this.listeners[type] = callback; }
  replaceChildren(...children) { this.children = children; }
  append(...children) { this.children.push(...children); }
  reportValidity() { return true; }
  reset() { this.didReset = true; }
}

const sampleApplication = {
  reference: "KPOU-0123456789ABCDEF", fullName: "Test Applicant", status: "submitted",
  programTitle: "Diploma in Pastoral Theology", intakeTitle: "Test intake", letter: null,
};

async function registrationPage({ open = true, failOptions = false, post } = {}) {
  const elements = new Map();
  const elementFor = (selector) => {
    if (!elements.has(selector)) elements.set(selector, new FormElement());
    return elements.get(selector);
  };
  const requests = [];
  const windowListeners = {};
  let printCount = 0;
  const form = elementFor("#application-form");
  form.elements = { consent: { checked: true } };
  const tracking = elementFor("#application-tracking-form");
  tracking.elements = { reference: new FormElement(), accessCode: new FormElement() };
  elementFor("#application-receipt").hidden = true;
  elementFor("#acceptance-letter").hidden = true;
  elementFor("#acceptance-actions").hidden = true;
  const future = new Date();
  future.setUTCFullYear(future.getUTCFullYear() + 1);
  const body = new FormElement();
  const sandbox = {
    console,
    document: { querySelector: elementFor, createElement: () => new FormElement(), body },
    window: {
      location: { origin: "http://localhost" },
      print: () => { printCount += 1; },
      addEventListener: (event, callback) => { windowListeners[event] = callback; },
    },
    FormData: class {
      entries() { return [["fullName", "Test Applicant"], ["consent", "on"]][Symbol.iterator](); }
    },
    fetch: async (url, options = {}) => {
      requests.push({ url, options });
      if (options.method === "POST") return post(url, options);
      if (failOptions) throw new Error("Admissions service unavailable");
      return {
        ok: true,
        json: async () => url === "/api/programs"
          ? { programs: [{ slug: "diploma-pastoral-theology", name: "Pastoral Theology", credential_name: "Diploma" }] }
          : { intakes: [{ slug: "test-intake", title: "Test intake", status: open ? "open" : "archived", start_date: future.toISOString().slice(0, 10) }] },
      };
    },
  };
  const source = await fs.readFile(path.join(__dirname, "..", "registration.js"), "utf8");
  vm.runInNewContext(source, sandbox);
  await new Promise(setImmediate);
  return { sandbox, elements, elementFor, requests, windowListeners, getPrintCount: () => printCount };
}

test("registration stays closed without an open future intake and fails closed on service outages", async () => {
  for (const options of [{ open: false }, { failOptions: true }]) {
    const page = await registrationPage(options);
    assert.equal(page.elementFor("#application-submit").disabled, true);
    await page.elementFor("#application-form").listeners.submit({ preventDefault() {} });
    assert.equal(page.requests.filter((request) => request.options.method === "POST").length, 0);
  }
});

test("submission shows private tracking details only after the server confirms registration", async () => {
  const accessCode = "a".repeat(43);
  const page = await registrationPage({ post: async () => ({ ok: true, json: async () => ({ application: sampleApplication, accessCode }) }) });
  await page.elementFor("#application-form").listeners.submit({ preventDefault() {} });
  assert.equal(page.elementFor("#application-receipt").hidden, false);
  assert.equal(page.elementFor("#receipt-reference").value, sampleApplication.reference);
  assert.equal(page.elementFor("#receipt-access-code").value, accessCode);
  assert.equal(page.elementFor("#application-form").didReset, true);
  assert.equal(page.elementFor("#acceptance-letter").hidden, true);
  assert.equal(page.elementFor("#application-tracking-form").elements.accessCode.value, accessCode);
});

test("failed submissions never show a receipt or claim an application was received", async () => {
  const page = await registrationPage({ post: async () => ({ ok: false, json: async () => ({ error: "This intake has just closed." }) }) });
  await page.elementFor("#application-form").listeners.submit({ preventDefault() {} });
  assert.equal(page.elementFor("#application-receipt").hidden, true);
  assert.match(page.elementFor("#application-submit-status").textContent, /intake has just closed/);
  assert.equal(page.elementFor("#application-form").didReset, undefined);
});

test("renders letters only for accepted applicants and prints only the letter", async () => {
  const page = await registrationPage();
  const letter = {
    reference: sampleApplication.reference, issuedAt: "2026-11-12T10:00:00Z",
    applicantName: "<script>not executable</script>", programTitle: sampleApplication.programTitle,
    intakeTitle: "Test intake", message: "Please contact admissions.",
  };
  page.sandbox.renderApplication({ ...sampleApplication, status: "under_review", letter });
  assert.equal(page.elementFor("#acceptance-letter").hidden, true);
  page.elementFor("#print-acceptance").listeners.click();
  assert.equal(page.getPrintCount(), 0);
  page.sandbox.renderApplication({ ...sampleApplication, status: "accepted", letter });
  assert.equal(page.elementFor("#acceptance-letter").hidden, false);
  assert.equal(page.elementFor("#letter-applicant").textContent, letter.applicantName);
  page.elementFor("#print-acceptance").listeners.click();
  assert.equal(page.getPrintCount(), 1);
  assert.equal(page.sandbox.document.body.classNames.has("printing-letter"), true);
  page.windowListeners.afterprint();
  assert.equal(page.sandbox.document.body.classNames.has("printing-letter"), false);
  page.sandbox.renderApplication({ ...sampleApplication, status: "rejected", letter });
  assert.equal(page.elementFor("#acceptance-letter").hidden, true);
  assert.equal(page.elementFor("#letter-applicant").textContent, "");
});

test("an invalid tracking attempt hides an earlier acceptance letter", async () => {
  const page = await registrationPage({ post: async () => ({ ok: false, json: async () => ({ error: "No application matches those details." }) }) });
  page.sandbox.renderApplication({ ...sampleApplication, status: "accepted", letter: {
    reference: sampleApplication.reference, issuedAt: "2026-11-12T10:00:00Z", applicantName: "Test Applicant",
    programTitle: sampleApplication.programTitle, intakeTitle: "Test intake",
  } });
  await page.elementFor("#application-tracking-form").listeners.submit({ preventDefault() {} });
  assert.equal(page.elementFor("#acceptance-letter").hidden, true);
  assert.equal(page.elementFor("#application-result").hidden, true);
  assert.match(page.elementFor("#tracking-status").textContent, /No application matches/);
});
