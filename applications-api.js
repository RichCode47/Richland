const { createHash, randomBytes, timingSafeEqual } = require("node:crypto");
const express = require("express");
const { programBySlug } = require("./programs");

const referencePattern = /^KPOU-[A-F0-9]{16}$/;
const accessCodePattern = /^[A-Za-z0-9_-]{43}$/;
const requiredFields = {
  fullName: 160,
  email: 254,
  phone: 30,
  country: 100,
  city: 100,
  highestQualification: 200,
  programSlug: 160,
  intakeSlug: 80,
};
const optionalFields = { institution: 200, personalStatement: 2000 };

function fail(status, message) {
  throw Object.assign(new Error(message), { httpStatus: status });
}

function validateApplication(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return "Provide an application form.";
  }
  const allowedFields = [...Object.keys(requiredFields), ...Object.keys(optionalFields), "consent"];
  if (Object.keys(body).some((field) => !allowedFields.includes(field))) {
    return "The application contains unsupported fields.";
  }
  for (const [field, limit] of Object.entries(requiredFields)) {
    if (typeof body[field] !== "string" || !body[field].trim() || body[field].length > limit
      || /[\u0000-\u001f\u007f]/.test(body[field])) {
      return `${field} is required and must contain at most ${limit} characters.`;
    }
  }
  for (const [field, limit] of Object.entries(optionalFields)) {
    if (body[field] !== undefined && (typeof body[field] !== "string" || body[field].length > limit
      || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(body[field]))) {
      return `${field} must contain at most ${limit} characters.`;
    }
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) return "Enter a valid email address.";
  if (!/^\+?[\d\s().-]+$/.test(body.phone.trim()) || body.phone.replace(/\D/g, "").length < 7) {
    return "Enter a valid contact telephone number.";
  }
  if (!programBySlug.has(body.programSlug)
    || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.intakeSlug)) {
    return "Choose a published program and intake.";
  }
  if (body.consent !== true) return "Confirm the application declaration before submitting.";
  return null;
}

function hashAccessCode(accessCode) {
  return createHash("sha256").update(accessCode).digest();
}

function applicationView(application) {
  const { accessCodeHash, reviewedBy, history, ...visible } = application;
  return visible;
}

function requestLimit(maximum) {
  const attempts = new Map();
  return (request, response, next) => {
    const now = Date.now();
    const key = request.ip;
    let record = attempts.get(key);
    if (!record || record.expires <= now) {
      for (const [address, entry] of attempts) {
        if (entry.expires <= now) attempts.delete(address);
      }
      if (attempts.size >= 5000 && !attempts.has(key)) {
        response.status(503).json({ error: "Please try again shortly." });
        return;
      }
      record = { count: 0, expires: now + 15 * 60 * 1000 };
      attempts.set(key, record);
    }
    record.count += 1;
    if (record.count > maximum) {
      response.set("Retry-After", String(Math.ceil((record.expires - now) / 1000)));
      response.status(429).json({ error: "Too many requests. Please try again later." });
      return;
    }
    next();
  };
}

function handleFailure(response, error) {
  if (error.httpStatus) {
    response.status(error.httpStatus).json({ error: error.message });
    return;
  }
  console.error("Application service request failed.", { code: error.code || "unavailable" });
  response.status(503).json({ error: "The application service is temporarily unavailable. Please try again later." });
}

function createApplicationRouter({ firestore, authenticate, administrator }) {
  const router = express.Router();
  router.use(["/api/applications", "/api/admin/applications"], (_request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });

  router.post("/api/applications", requestLimit(30), async (request, response) => {
    const validationError = validateApplication(request.body);
    if (validationError) {
      response.status(400).json({ error: validationError });
      return;
    }
    try {
      const body = request.body;
      const reference = `KPOU-${randomBytes(8).toString("hex").toUpperCase()}`;
      const accessCode = randomBytes(32).toString("base64url");
      const program = programBySlug.get(body.programSlug);
      const submittedAt = new Date().toISOString();
      const application = await firestore.runTransaction(async (transaction) => {
        const programReference = firestore.collection("academicPrograms").doc(body.programSlug);
        const intakeReference = firestore.collection("admissionPeriods").doc(body.intakeSlug);
        const [programDocument, intakeDocument] = await Promise.all([
          transaction.get(programReference), transaction.get(intakeReference),
        ]);
        if (!programDocument.exists || programDocument.data().isActive === false) {
          fail(409, "This program is not currently accepting applications.");
        }
        const intake = intakeDocument.exists ? intakeDocument.data() : null;
        const startDate = intake?.startDate?.toDate instanceof Function
          ? intake.startDate.toDate().toISOString().slice(0, 10)
          : intake?.startDate instanceof Date
            ? intake.startDate.toISOString().slice(0, 10) : intake?.startDate;
        if (!intake || intake.status !== "open" || typeof startDate !== "string"
          || startDate <= submittedAt.slice(0, 10)) {
          fail(409, "This intake is closed. Choose a published future intake that is open for applications.");
        }
        const record = {
          reference,
          fullName: body.fullName.trim(),
          email: body.email.trim().toLowerCase(),
          phone: body.phone.trim(),
          country: body.country.trim(),
          city: body.city.trim(),
          highestQualification: body.highestQualification.trim(),
          institution: (body.institution || "").trim(),
          personalStatement: (body.personalStatement || "").trim(),
          programSlug: body.programSlug,
          programTitle: `${program.credentialName} in ${program.name}`,
          intakeSlug: body.intakeSlug,
          intakeTitle: intake.title,
          status: "submitted",
          submittedAt,
          consentAt: submittedAt,
          accessCodeHash: hashAccessCode(accessCode).toString("hex"),
          decisionMessage: "",
          letter: null,
          history: [{ status: "submitted", at: submittedAt }],
        };
        transaction.create(firestore.collection("applications").doc(reference), record);
        return record;
      });
      response.status(201).json({ application: applicationView(application), accessCode });
    } catch (error) {
      handleFailure(response, error);
    }
  });

  router.post("/api/applications/status", requestLimit(100), async (request, response) => {
    try {
      const { reference, accessCode } = request.body || {};
      if (typeof reference !== "string" || !referencePattern.test(reference)
        || typeof accessCode !== "string" || !accessCodePattern.test(accessCode)) {
        fail(404, "No application matches that reference and private access code.");
      }
      const document = await firestore.collection("applications").doc(reference).get();
      const application = document.exists ? document.data() : null;
      const storedHash = application?.accessCodeHash;
      const matches = typeof storedHash === "string" && /^[a-f0-9]{64}$/.test(storedHash)
        && timingSafeEqual(Buffer.from(storedHash, "hex"), hashAccessCode(accessCode));
      if (!application || !matches) fail(404, "No application matches that reference and private access code.");
      const visible = applicationView(application);
      if (visible.status !== "accepted") visible.letter = null;
      response.json({ application: visible });
    } catch (error) {
      handleFailure(response, error);
    }
  });

  router.get("/api/admin/applications", authenticate, administrator, async (_request, response) => {
    try {
      const snapshot = await firestore.collection("applications").orderBy("submittedAt", "desc").limit(100).get();
      response.json({ applications: snapshot.docs.map((document) => applicationView(document.data())) });
    } catch (error) {
      handleFailure(response, error);
    }
  });

  router.put("/api/admin/applications/:reference/decision", authenticate, administrator, async (request, response) => {
    try {
      const body = request.body;
      if (!referencePattern.test(request.params.reference)) fail(404, "Application not found.");
      if (!body || typeof body !== "object" || Array.isArray(body)
        || Object.keys(body).some((key) => !["status", "message", "confirmAcceptance"].includes(key))
        || !["under_review", "accepted", "rejected"].includes(body.status)
        || (body.message !== undefined && (typeof body.message !== "string" || body.message.length > 2000))) {
        fail(400, "Choose a valid review decision and an optional message of at most 2000 characters.");
      }
      if (body.status === "accepted" && body.confirmAcceptance !== true) {
        fail(400, "Confirm that KPOU has approved this applicant before issuing an acceptance letter.");
      }
      const reference = firestore.collection("applications").doc(request.params.reference);
      const application = await firestore.runTransaction(async (transaction) => {
        const document = await transaction.get(reference);
        if (!document.exists) fail(404, "Application not found.");
        const current = document.data();
        if (["accepted", "rejected"].includes(current.status)) {
          if (current.status === body.status) return current;
          fail(409, "A final decision has already been recorded for this application.");
        }
        const decidedAt = new Date().toISOString();
        const message = (body.message || "").trim();
        const updated = {
          ...current,
          status: body.status,
          decisionMessage: message,
          reviewedAt: decidedAt,
          reviewedBy: request.user.uid,
          history: [...(current.history || []), { status: body.status, at: decidedAt, by: request.user.uid }],
          letter: body.status === "accepted" ? {
            reference: current.reference,
            issuedAt: decidedAt,
            applicantName: current.fullName,
            programTitle: current.programTitle,
            intakeTitle: current.intakeTitle,
            message,
            issuer: "Admissions Office",
          } : null,
        };
        transaction.set(reference, updated);
        return updated;
      });
      response.json({ application: applicationView(application) });
    } catch (error) {
      handleFailure(response, error);
    }
  });
  return router;
}

module.exports = { createApplicationRouter, validateApplication };
