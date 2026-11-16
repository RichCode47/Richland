const path = require("node:path");
const { randomUUID } = require("node:crypto");
const express = require("express");
const helmet = require("helmet");
const { programs, programBySlug } = require("./programs");
const { createApplicationRouter } = require("./applications-api");

require("dotenv").config();

const publicFiles = {
  "/": "index.html",
  "/index.html": "index.html",
  "/styles.css": "styles.css",
  "/app.js": "app.js",
  "/navbar.js": "navbar.js",
  "/gallery.js": "gallery.js",
  "/vendor/bootstrap/bootstrap.min.css": "node_modules/bootstrap/dist/css/bootstrap.min.css",
  "/vendor/bootstrap/bootstrap.bundle.min.js": "node_modules/bootstrap/dist/js/bootstrap.bundle.min.js",
  "/program.html": "program.html",
  "/program.js": "program.js",
  "/admissions.html": "admissions.html",
  "/admissions.js": "admissions.js",
  "/registration.js": "registration.js",
  "/applications-admin.js": "applications-admin.js",
  "/contact.html": "contact.html",
  "/social.js": "social.js",
  "/admin.html": "admin.html",
  "/admin.js": "admin.js",
};

const intakeStatuses = new Set(["draft", "open", "closed", "archived"]);
const publicIntakeStatuses = new Set(["open", "closed", "archived"]);
const whatsappNumbers = new Set(["+260960902626", "+260970782181"]);
const defaultSocialSettings = {
  whatsappNumber: null,
  whatsappMessage: "Hello, Kings and Priests Online University. I would like to enquire about your academic programs and admission requirements.",
  whatsappEnabled: false,
  whatsappVerified: false,
  facebookPageUrl: "https://www.facebook.com/profile.php?id=100079217150517",
  facebookPageVerified: true,
  socialButtonsVisible: true,
  contactLinksVisible: true,
};
const editableProgramFields = new Set([
  "description",
  "admissionRequirements",
  "duration",
  "tuitionFees",
]);
const fieldLimits = {
  description: 5000,
  admissionRequirements: 5000,
  duration: 200,
  tuitionFees: 200,
};

const contentSecurityPolicy = {
  directives: {
    "default-src": ["'self'"],
    "base-uri": ["'self'"],
    "connect-src": [
      "'self'",
      "https://identitytoolkit.googleapis.com",
      "https://securetoken.googleapis.com",
      "https://firebaseinstallations.googleapis.com",
    ],
    "font-src": ["'self'", "https://fonts.gstatic.com"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
    "img-src": ["'self'", "data:", "https://cdnjs.cloudflare.com"],
    "object-src": ["'none'"],
    "script-src": ["'self'", "https://www.gstatic.com"],
    "style-src": ["'self'", "https://fonts.googleapis.com"],
  },
};

function authenticate(auth) {
  return async (request, response, next) => {
    const authorization = request.get("authorization") || "";
    const match = authorization.match(/^Bearer ([^\s]+)$/);
    if (!match) {
      response.status(401).json({ error: "Authentication is required." });
      return;
    }

    try {
      request.user = await auth.verifyIdToken(match[1], true);
      next();
    } catch {
      response.status(401).json({ error: "The authentication token is invalid or expired." });
    }
  };
}

function requireRole(role) {
  return (request, response, next) => {
    if (request.user?.role !== role) {
      response.status(403).json({ error: "You do not have permission to perform this action." });
      return;
    }
    next();
  };
}

function toProgram(slug, data) {
  const definition = programBySlug.get(slug);
  return {
    id: slug,
    slug,
    name: definition.name,
    credential_level: definition.credentialLevel,
    description: data.description || "",
    delivery: "online",
    credential_name: definition.credentialName,
    is_preview: false,
    is_active: true,
    admission_requirements: data.admissionRequirements || "",
    duration: data.duration || null,
    tuition_fees: data.tuitionFees || null,
  };
}

function dateToString(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value.toDate === "function") return value.toDate().toISOString().slice(0, 10);
  return null;
}

function validateProgramUpdate(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return "Provide a JSON object with program fields to update.";
  }

  const fields = Object.keys(body);
  if (fields.length === 0 || fields.some((field) => !editableProgramFields.has(field))) {
    return "Only description, admissionRequirements, duration, and tuitionFees can be updated.";
  }

  for (const field of fields) {
    const value = body[field];
    if (field === "description" || field === "admissionRequirements") {
      if (typeof value !== "string" || value.length > fieldLimits[field]) {
        return `${field} must be a string of at most ${fieldLimits[field]} characters.`;
      }
    } else if (value !== null && (typeof value !== "string" || value.length > fieldLimits[field])) {
      return `${field} must be null or a string of at most ${fieldLimits[field]} characters.`;
    }
  }

  return null;
}

function validateIntake(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return "Provide a JSON object with title, startDate, and status.";
  }
  if (Object.keys(body).some((field) => !["title", "startDate", "status"].includes(field))) {
    return "Only title, startDate, and status can be updated.";
  }
  const { title, startDate, status } = body;
  if (typeof title !== "string" || title.trim().length === 0 || title.length > 120) {
    return "title must be a non-empty string of at most 120 characters.";
  }
  if (startDate !== null && startDate !== undefined
    && (typeof startDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)
      || Number.isNaN(Date.parse(`${startDate}T00:00:00Z`))
      || new Date(`${startDate}T00:00:00Z`).toISOString().slice(0, 10) !== startDate)) {
    return "startDate must be null or a date in YYYY-MM-DD format.";
  }
  if (!intakeStatuses.has(status)) {
    return "status must be draft, open, closed, or archived.";
  }
  if (status === "open" && (!startDate || startDate <= new Date().toISOString().slice(0, 10))) {
    return "Only future admission periods can be opened.";
  }
  return null;
}

function validateCourse(body, creating = false) {
  const allowedFields = new Set(["code", "title", "description", "isActive"]);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return "Provide a JSON object with course details.";
  }
  const fields = Object.keys(body);
  if (fields.length === 0 || fields.some((field) => !allowedFields.has(field))) {
    return "Only code, title, description, and isActive can be updated.";
  }
  if (creating && (typeof body.title !== "string" || body.title.trim().length === 0)) {
    return "A course title is required.";
  }
  if (body.title !== undefined
    && (typeof body.title !== "string" || body.title.trim().length === 0 || body.title.length > 160)) {
    return "The course title must contain 1 to 160 characters.";
  }
  if (body.code !== undefined && (typeof body.code !== "string" || body.code.length > 32)) {
    return "The course code must be a string of at most 32 characters.";
  }
  if (body.description !== undefined
    && (typeof body.description !== "string" || body.description.length > 5000)) {
    return "The course description must be a string of at most 5000 characters.";
  }
  if (body.isActive !== undefined && typeof body.isActive !== "boolean") {
    return "isActive must be true or false.";
  }
  return null;
}

function validateCourseModule(body, creating = false) {
  const allowedFields = new Set(["title", "description", "displayOrder", "isActive"]);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return "Provide a JSON object with course module details.";
  }
  const fields = Object.keys(body);
  if (fields.length === 0 || fields.some((field) => !allowedFields.has(field))) {
    return "Only title, description, displayOrder, and isActive can be updated.";
  }
  if (creating && (typeof body.title !== "string" || body.title.trim().length === 0)) {
    return "A module title is required.";
  }
  if (body.title !== undefined
    && (typeof body.title !== "string" || body.title.trim().length === 0 || body.title.length > 160)) {
    return "The module title must contain 1 to 160 characters.";
  }
  if (body.description !== undefined
    && (typeof body.description !== "string" || body.description.length > 5000)) {
    return "The module description must be a string of at most 5000 characters.";
  }
  if (body.displayOrder !== undefined
    && (!Number.isInteger(body.displayOrder) || body.displayOrder < 1 || body.displayOrder > 1000)) {
    return "displayOrder must be an integer from 1 to 1000.";
  }
  if (body.isActive !== undefined && typeof body.isActive !== "boolean") {
    return "isActive must be true or false.";
  }
  if (creating && !Number.isInteger(body.displayOrder)) {
    return "A module display order is required.";
  }
  return null;
}

function validateSocialSettings(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return "Provide a JSON object with the social media settings.";
  }
  const allowedFields = Object.keys(defaultSocialSettings);
  if (Object.keys(body).some((field) => !allowedFields.includes(field))) {
    return "The request contains an unsupported social media setting.";
  }

  const {
    whatsappNumber,
    whatsappMessage,
    whatsappEnabled,
    whatsappVerified,
    facebookPageUrl,
    facebookPageVerified,
  } = body;
  if (whatsappNumber !== null && !whatsappNumbers.has(whatsappNumber)) {
    return "Choose one of the two published KPOU contact numbers or leave WhatsApp unconfigured.";
  }
  if (typeof whatsappMessage !== "string" || whatsappMessage.trim().length === 0
    || whatsappMessage.length > 500) {
    return "The WhatsApp message must contain 1 to 500 characters.";
  }
  if (typeof whatsappEnabled !== "boolean" || typeof whatsappVerified !== "boolean"
    || typeof body.socialButtonsVisible !== "boolean"
    || typeof body.contactLinksVisible !== "boolean") {
    return "WhatsApp and social visibility settings must use true or false.";
  }
  if (whatsappEnabled && (!whatsappNumber || !whatsappVerified)) {
    return "Enable WhatsApp only after an administrator confirms the selected number is WhatsApp-enabled.";
  }
  if (whatsappVerified && !whatsappNumber) {
    return "Select a KPOU contact number before confirming WhatsApp availability.";
  }
  if (typeof facebookPageVerified !== "boolean") {
    return "Confirm whether the Facebook page URL has been verified as KPOU's official page.";
  }

  if (facebookPageUrl !== null) {
    if (typeof facebookPageUrl !== "string" || facebookPageUrl.length > 300) {
      return "The Facebook page URL must be null or a valid Facebook page URL.";
    }
    try {
      const url = new URL(facebookPageUrl);
      if (url.protocol !== "https:" || !["facebook.com", "www.facebook.com", "m.facebook.com"].includes(url.hostname)
        || !url.pathname || url.pathname === "/" || url.username || url.password) {
        return "Use a verified KPOU Facebook page URL beginning with https://www.facebook.com/.";
      }
    } catch {
      return "Use a valid Facebook page URL.";
    }
  }
  if (facebookPageVerified && !facebookPageUrl) {
    return "Enter the official Facebook page URL before confirming it.";
  }
  return null;
}

function publicSocialSettings(settings) {
  const config = { ...defaultSocialSettings, ...settings };
  const whatsappIsPublic = config.whatsappEnabled
    && config.whatsappVerified
    && whatsappNumbers.has(config.whatsappNumber);
  return {
    whatsappNumber: whatsappIsPublic ? config.whatsappNumber : null,
    whatsappMessage: config.whatsappMessage,
    whatsappEnabled: whatsappIsPublic,
    socialButtonsVisible: config.socialButtonsVisible,
    contactLinksVisible: config.contactLinksVisible,
    facebookPageUrl: config.contactLinksVisible && config.facebookPageVerified
      ? config.facebookPageUrl
      : null,
  };
}

function createApp({ firestore, auth }) {
  if (!firestore || typeof firestore.collection !== "function" || !auth
    || typeof auth.verifyIdToken !== "function") {
    throw new TypeError("createApp requires Firebase Firestore and Auth services.");
  }

  const app = express();
  app.disable("x-powered-by");
  app.use(helmet({ contentSecurityPolicy }));
  app.use(express.json({ limit: "32kb" }));

  for (const [route, fileName] of Object.entries(publicFiles)) {
    app.get(route, (_request, response, next) => {
      response.sendFile(path.join(__dirname, fileName), (error) => {
        if (error) next(error);
      });
    });
  }

  app.use("/assets", express.static(path.join(__dirname, "assets")));
  app.use(createApplicationRouter({
    firestore,
    authenticate: authenticate(auth),
    administrator: requireRole("administrator"),
  }));

  app.get("/api/health", async (_request, response) => {
    try {
      await firestore.collection("academicPrograms").limit(1).get();
      response.json({ status: "ok", database: "connected" });
    } catch (error) {
      console.error("Firestore health check failed:", error);
      response.status(503).json({ status: "unavailable", database: "disconnected" });
    }
  });

  app.get("/api/client-config", (_request, response) => {
    const config = {
      apiKey: process.env.FIREBASE_API_KEY,
      authDomain: process.env.FIREBASE_AUTH_DOMAIN,
      projectId: process.env.FIREBASE_PROJECT_ID,
      appId: process.env.FIREBASE_APP_ID,
    };
    if (Object.values(config).some((value) => !value)) {
      response.status(503).json({ error: "Firebase web authentication is not configured." });
      return;
    }
    response.set("Cache-Control", "no-store");
    response.json(config);
  });

  app.get("/api/programs", async (_request, response) => {
    try {
      const snapshot = await firestore.collection("academicPrograms").get();
      const availablePrograms = new Map(
        snapshot.docs
          .filter((document) => programBySlug.has(document.id))
          .map((document) => [document.id, document.data()]),
      );
      const result = programs
        .filter((program) => availablePrograms.has(program.slug))
        .map((program) => toProgram(program.slug, availablePrograms.get(program.slug)));

      response.set("Cache-Control", "no-store");
      response.json({ programs: result });
    } catch (error) {
      console.error("Program catalog request failed:", error);
      response.status(503).json({ error: "The program catalog is temporarily unavailable." });
    }
  });

  app.get("/api/programs/:slug", async (request, response) => {
    const { slug } = request.params;
    if (!programBySlug.has(slug)) {
      response.status(404).json({ error: "Program not found." });
      return;
    }

    try {
      const document = await firestore.collection("academicPrograms").doc(slug).get();
      if (!document.exists) {
        response.status(404).json({ error: "Program not found." });
        return;
      }
      response.set("Cache-Control", "no-store");
      response.json({ program: toProgram(slug, document.data()) });
    } catch (error) {
      console.error("Program detail request failed:", error);
      response.status(503).json({ error: "Program details are temporarily unavailable." });
    }
  });

  app.get("/api/admission-periods", async (_request, response) => {
    try {
      const snapshot = await firestore.collection("admissionPeriods").get();
      const intakes = snapshot.docs
        .map((document) => {
          const intake = document.data();
          return {
            slug: document.id,
            title: intake.title,
            start_date: dateToString(intake.startDate),
            status: intake.status,
          };
        })
        .filter((intake) => publicIntakeStatuses.has(intake.status))
        .sort((left, right) => (right.start_date || "").localeCompare(left.start_date || ""));
      response.set("Cache-Control", "no-store");
      response.json({ intakes });
    } catch (error) {
      console.error("Admission period request failed:", error);
      response.status(503).json({ error: "Admission period information is temporarily unavailable." });
    }
  });

  app.get("/api/social-settings", async (_request, response) => {
    try {
      const document = await firestore.collection("siteSettings").doc("social").get();
      response.set("Cache-Control", "no-store");
      response.json({ settings: publicSocialSettings(document.exists ? document.data() : {}) });
    } catch (error) {
      console.error("Public social settings request failed:", error);
      response.status(503).json({ error: "Social media contact information is temporarily unavailable." });
    }
  });

  app.get(
    "/api/admin/social-settings",
    authenticate(auth),
    requireRole("administrator"),
    async (_request, response) => {
      try {
        const document = await firestore.collection("siteSettings").doc("social").get();
        response.set("Cache-Control", "no-store");
        response.json({ settings: { ...defaultSocialSettings, ...(document.exists ? document.data() : {}) } });
      } catch (error) {
        console.error("Administrator social settings request failed:", error);
        response.status(503).json({ error: "Social media settings could not be loaded." });
      }
    },
  );

  app.put(
    "/api/admin/social-settings",
    authenticate(auth),
    requireRole("administrator"),
    async (request, response) => {
      const validationError = validateSocialSettings(request.body);
      if (validationError) {
        response.status(400).json({ error: validationError });
        return;
      }

      try {
        const settings = {
          ...request.body,
          updatedAt: new Date().toISOString(),
          updatedBy: request.user.uid,
        };
        await firestore.collection("siteSettings").doc("social").set(settings, { merge: true });
        response.set("Cache-Control", "no-store");
        response.json({ settings: { ...defaultSocialSettings, ...settings } });
      } catch (error) {
        console.error("Administrator social settings update failed:", error);
        response.status(503).json({ error: "Social media settings could not be saved." });
      }
    },
  );

  app.put(
    "/api/admin/programs/:slug",
    authenticate(auth),
    requireRole("administrator"),
    async (request, response) => {
      const { slug } = request.params;
      if (!programBySlug.has(slug)) {
        response.status(404).json({ error: "Program not found." });
        return;
      }
      const validationError = validateProgramUpdate(request.body);
      if (validationError) {
        response.status(400).json({ error: validationError });
        return;
      }

      try {
        const reference = firestore.collection("academicPrograms").doc(slug);
        const document = await reference.get();
        if (!document.exists) {
          response.status(404).json({ error: "Program not found." });
          return;
        }
        await reference.set({
          ...request.body,
          updatedAt: new Date().toISOString(),
          updatedBy: request.user.uid,
        }, { merge: true });
        const updated = await reference.get();
        response.set("Cache-Control", "no-store");
        response.json({ program: toProgram(slug, updated.data()) });
      } catch (error) {
        console.error("Program update failed:", error);
        response.status(503).json({ error: "The program could not be updated." });
      }
    },
  );

  app.get(
    "/api/admin/programs/:slug/courses",
    authenticate(auth),
    requireRole("administrator"),
    async (request, response) => {
      const { slug } = request.params;
      if (!programBySlug.has(slug)) {
        response.status(404).json({ error: "Program not found." });
        return;
      }

      try {
        const snapshot = await firestore.collection("academicCourses")
          .where("programSlug", "==", slug)
          .get();
        const courses = snapshot.docs
          .map((document) => ({ id: document.id, ...document.data() }))
          .sort((left, right) => left.title.localeCompare(right.title));
        response.set("Cache-Control", "no-store");
        response.json({ courses });
      } catch (error) {
        console.error("Administrator course list request failed:", error);
        response.status(503).json({ error: "Courses could not be loaded." });
      }
    },
  );

  app.post(
    "/api/admin/programs/:slug/courses",
    authenticate(auth),
    requireRole("administrator"),
    async (request, response) => {
      const { slug } = request.params;
      if (!programBySlug.has(slug)) {
        response.status(404).json({ error: "Program not found." });
        return;
      }
      const validationError = validateCourse(request.body, true);
      if (validationError) {
        response.status(400).json({ error: validationError });
        return;
      }

      try {
        const program = await firestore.collection("academicPrograms").doc(slug).get();
        if (!program.exists) {
          response.status(404).json({ error: "Program not found." });
          return;
        }
        const id = randomUUID();
        const course = {
          programSlug: slug,
          code: request.body.code?.trim() || "",
          title: request.body.title.trim(),
          description: request.body.description?.trim() || "",
          isActive: request.body.isActive ?? true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          updatedBy: request.user.uid,
        };
        await firestore.collection("academicCourses").doc(id).set(course);
        response.status(201).json({ course: { id, ...course } });
      } catch (error) {
        console.error("Administrator course creation failed:", error);
        response.status(503).json({ error: "The course could not be created." });
      }
    },
  );

  app.put(
    "/api/admin/courses/:courseId",
    authenticate(auth),
    requireRole("administrator"),
    async (request, response) => {
      const validationError = validateCourse(request.body);
      if (validationError) {
        response.status(400).json({ error: validationError });
        return;
      }

      try {
        const reference = firestore.collection("academicCourses").doc(request.params.courseId);
        const document = await reference.get();
        if (!document.exists || !programBySlug.has(document.data().programSlug)) {
          response.status(404).json({ error: "Course not found." });
          return;
        }
        const update = {
          ...request.body,
          ...(typeof request.body.code === "string" ? { code: request.body.code.trim() } : {}),
          ...(typeof request.body.title === "string" ? { title: request.body.title.trim() } : {}),
          ...(typeof request.body.description === "string"
            ? { description: request.body.description.trim() }
            : {}),
          updatedAt: new Date().toISOString(),
          updatedBy: request.user.uid,
        };
        await reference.set(update, { merge: true });
        response.set("Cache-Control", "no-store");
        response.json({ course: { id: document.id, ...document.data(), ...update } });
      } catch (error) {
        console.error("Administrator course update failed:", error);
        response.status(503).json({ error: "The course could not be updated." });
      }
    },
  );

  app.get(
    "/api/admin/courses/:courseId/modules",
    authenticate(auth),
    requireRole("administrator"),
    async (request, response) => {
      try {
        const course = await firestore.collection("academicCourses").doc(request.params.courseId).get();
        if (!course.exists) {
          response.status(404).json({ error: "Course not found." });
          return;
        }
        const snapshot = await firestore.collection("courseModules")
          .where("courseId", "==", request.params.courseId)
          .get();
        const modules = snapshot.docs
          .map((document) => ({ id: document.id, ...document.data() }))
          .sort((left, right) => left.displayOrder - right.displayOrder);
        response.set("Cache-Control", "no-store");
        response.json({ modules });
      } catch (error) {
        console.error("Administrator module list request failed:", error);
        response.status(503).json({ error: "Course modules could not be loaded." });
      }
    },
  );

  app.post(
    "/api/admin/courses/:courseId/modules",
    authenticate(auth),
    requireRole("administrator"),
    async (request, response) => {
      const validationError = validateCourseModule(request.body, true);
      if (validationError) {
        response.status(400).json({ error: validationError });
        return;
      }

      try {
        const course = await firestore.collection("academicCourses").doc(request.params.courseId).get();
        if (!course.exists) {
          response.status(404).json({ error: "Course not found." });
          return;
        }
        const id = randomUUID();
        const module = {
          courseId: request.params.courseId,
          title: request.body.title.trim(),
          description: request.body.description?.trim() || "",
          displayOrder: request.body.displayOrder,
          isActive: request.body.isActive ?? true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          updatedBy: request.user.uid,
        };
        await firestore.collection("courseModules").doc(id).set(module);
        response.status(201).json({ module: { id, ...module } });
      } catch (error) {
        console.error("Administrator module creation failed:", error);
        response.status(503).json({ error: "The course module could not be created." });
      }
    },
  );

  app.put(
    "/api/admin/modules/:moduleId",
    authenticate(auth),
    requireRole("administrator"),
    async (request, response) => {
      const validationError = validateCourseModule(request.body);
      if (validationError) {
        response.status(400).json({ error: validationError });
        return;
      }

      try {
        const reference = firestore.collection("courseModules").doc(request.params.moduleId);
        const document = await reference.get();
        if (!document.exists) {
          response.status(404).json({ error: "Course module not found." });
          return;
        }
        const update = {
          ...request.body,
          ...(typeof request.body.title === "string" ? { title: request.body.title.trim() } : {}),
          ...(typeof request.body.description === "string"
            ? { description: request.body.description.trim() }
            : {}),
          updatedAt: new Date().toISOString(),
          updatedBy: request.user.uid,
        };
        await reference.set(update, { merge: true });
        response.set("Cache-Control", "no-store");
        response.json({ module: { id: document.id, ...document.data(), ...update } });
      } catch (error) {
        console.error("Administrator module update failed:", error);
        response.status(503).json({ error: "The course module could not be updated." });
      }
    },
  );

  app.put(
    "/api/admin/admission-periods/:slug",
    authenticate(auth),
    requireRole("administrator"),
    async (request, response) => {
      const { slug } = request.params;
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) {
        response.status(400).json({ error: "The admission period identifier is invalid." });
        return;
      }
      const validationError = validateIntake(request.body);
      if (validationError) {
        response.status(400).json({ error: validationError });
        return;
      }

      try {
        const intake = {
          title: request.body.title.trim(),
          startDate: request.body.startDate || null,
          status: request.body.status,
          updatedAt: new Date().toISOString(),
          updatedBy: request.user.uid,
        };
        await firestore.collection("admissionPeriods").doc(slug).set(intake, { merge: true });
        response.set("Cache-Control", "no-store");
        response.json({
          intake: {
            slug,
            title: intake.title,
            start_date: intake.startDate,
            status: intake.status,
          },
        });
      } catch (error) {
        console.error("Admission period update failed:", error);
        response.status(503).json({ error: "The admission period could not be updated." });
      }
    },
  );

  app.use((_request, response) => {
    response.status(404).json({ error: "Not found." });
  });

  app.use((error, _request, response, next) => {
    console.error("Unhandled request error:", error);
    if (response.headersSent) return next(error);
    const status = error.type === "entity.parse.failed"
      ? 400
      : error.type === "entity.too.large"
        ? 413
        : 500;
    response.status(status).json({
      error: status === 400
        ? "The request body must contain valid JSON."
        : status === 413
          ? "The request body exceeds the allowed size."
          : "An unexpected server error occurred.",
    });
  });

  return app;
}

function createPreviewApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet({ contentSecurityPolicy }));
  app.use((_request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });

  app.get("/api/programs", (_request, response) => {
    response.json({ programs: programs.map(({ slug }) => ({ ...toProgram(slug, {}), is_preview: true })) });
  });
  app.get("/api/programs/:slug", (request, response) => {
    if (!programBySlug.has(request.params.slug)) {
      response.status(404).json({ error: "Program not found." });
      return;
    }
    response.json({ program: { ...toProgram(request.params.slug, {}), is_preview: true } });
  });
  app.get("/api/admission-periods", (_request, response) => {
    response.json({ intakes: [] });
  });
  app.get("/api/social-settings", (_request, response) => {
    response.json({ settings: publicSocialSettings() });
  });
  app.get("/api/health", (_request, response) => {
    response.status(503).json({ status: "preview", database: "not_connected" });
  });
  app.use("/api", (_request, response) => {
    response.status(503).json({
      error: "This is a website preview. Online applications and account access are currently unavailable. Please contact admissions for assistance.",
    });
  });
  app.use((_request, response) => {
    response.status(404).json({ error: "Not found." });
  });
  return app;
}

function createFirebaseServices(environment = process.env) {
  if (!environment.FIREBASE_PROJECT_ID) {
    throw new Error("FIREBASE_PROJECT_ID is required. Copy .env.example and configure Firebase.");
  }

  const { applicationDefault, getApps, initializeApp } = require("firebase-admin/app");
  const { getAuth } = require("firebase-admin/auth");
  const { getFirestore } = require("firebase-admin/firestore");
  const app = getApps().find((instance) => instance.name === "[DEFAULT]")
    || initializeApp({
      credential: applicationDefault(),
      projectId: environment.FIREBASE_PROJECT_ID,
    });

  return { app, auth: getAuth(app), firestore: getFirestore(app) };
}

if (require.main === module && process.env.VERCEL !== "1") {
  let services;
  try {
    services = createFirebaseServices();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }

  if (services) {
    const port = Number(process.env.PORT || 3000);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      console.error("PORT must be an integer between 1 and 65535.");
      services.app.delete().finally(() => { process.exitCode = 1; });
    } else {
      const server = createApp(services).listen(port, () => {
        console.log(`KPOU server listening on port ${port}.`);
      });

      for (const signal of ["SIGINT", "SIGTERM"]) {
        process.on(signal, () => {
          server.close(async () => {
            await services.app.delete();
            process.exitCode = 0;
          });
        });
      }
    }
  }
}

const exportedApi = {
  authenticate,
  createApp,
  createPreviewApp,
  createFirebaseServices,
  publicFiles,
  requireRole,
  validateIntake,
  validateProgramUpdate,
  validateSocialSettings,
  publicSocialSettings,
};

module.exports = process.env.VERCEL === "1"
  ? Object.assign(createPreviewApp(), exportedApi)
  : exportedApi;
