import { request, apiFetch as fetch } from "/session-client.js";
import { clearApplicationReview, loadApplicationReview } from "/applications-admin.js";
const status = document.querySelector("#admin-status");
const loginSection = document.querySelector("#admin-login-section");
const loginForm = document.querySelector("#admin-login-form");
const settingsPanel = document.querySelector("#social-settings-panel");
const programForm = document.querySelector("#program-settings-form");
const settingsForm = document.querySelector("#social-settings-form");
const signOutButton = document.querySelector("#admin-sign-out");

let currentUser;

function showStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle("is-error", isError);
}

function fillSettings(settings) {
  settingsForm.elements.whatsappNumber.value = settings.whatsappNumber || "";
  settingsForm.elements.whatsappVerified.checked = settings.whatsappVerified === true;
  settingsForm.elements.whatsappEnabled.checked = settings.whatsappEnabled === true;
  settingsForm.elements.whatsappMessage.value = settings.whatsappMessage;
  settingsForm.elements.facebookPageUrl.value = settings.facebookPageUrl || "";
  settingsForm.elements.facebookPageVerified.checked = settings.facebookPageVerified === true;
  settingsForm.elements.socialButtonsVisible.checked = settings.socialButtonsVisible === true;
  settingsForm.elements.contactLinksVisible.checked = settings.contactLinksVisible === true;
}

async function requestAdminSettings(method = "GET", body) {
  const token = "";
  const response = await fetch("/api/admin/social-settings", {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || result.error?.message || result.error || "The settings request failed.");
  return result.settings;
}

async function loadProgramDetails(slug) {
  if (!slug) return;
  const response = await fetch(`/api/programs/${encodeURIComponent(slug)}`, { cache: "no-store" });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || result.error?.message || result.error || "Program details could not be loaded.");
  programForm.elements.description.value = result.program.description;
  programForm.elements.admissionRequirements.value = result.program.admission_requirements;
  programForm.elements.duration.value = result.program.duration || "";
  programForm.elements.tuitionFees.value = result.program.tuition_fees || "";
}

async function loadAdminSettings(user) {
  currentUser = user;
  signOutButton.hidden = false;
  loginSection.hidden = true;
  try {
    const [settings, programResponse] = await Promise.all([
      requestAdminSettings(),
      fetch("/api/programs", { cache: "no-store" }),
    ]);
    const programs = await programResponse.json();
    if (!programResponse.ok || !Array.isArray(programs.programs)) {
      throw new Error(programs.error || "The academic program catalog could not be loaded.");
    }
    const options = programs.programs.map((program) => {
      const option = document.createElement("option");
      option.value = program.slug;
      option.textContent = `${program.credential_name} — ${program.name}`;
      return option;
    });
    programForm.elements.programSlug.replaceChildren(...options);
    if (options.length > 0) await loadProgramDetails(options[0].value);
    fillSettings(settings);
    settingsPanel.hidden = false;
    await loadApplicationReview(user);
    showStatus("Signed in as an authorized KPOU administrator.");
  } catch (error) {
    settingsPanel.hidden = true;
    showStatus(error.message, true);
  }
}

programForm.elements.programSlug.addEventListener("change", async () => {
  try {
    await loadProgramDetails(programForm.elements.programSlug.value);
    showStatus("Program details loaded.");
  } catch (error) {
    console.error("Could not load KPOU program details:", error);
    showStatus(error.message, true);
  }
});

programForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const slug = programForm.elements.programSlug.value;
  try {
    const token = "";
    const response = await fetch(`/api/admin/programs/${encodeURIComponent(slug)}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        description: programForm.elements.description.value,
        admissionRequirements: programForm.elements.admissionRequirements.value,
        duration: programForm.elements.duration.value || null,
        tuitionFees: programForm.elements.tuitionFees.value || null,
      }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || result.error?.message || result.error || "Program details could not be saved.");
    showStatus("Program details saved.");
  } catch (error) {
    console.error("KPOU program details save failed:", error);
    showStatus(error.message, true);
  }
});

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = loginForm.elements.email.value.trim();
  const password = loginForm.elements.password.value;
  try {
    await request("/api/auth/login", "POST", { email, password });
    await initializeAdmin();
  } catch (error) {
    console.error("KPOU administrator sign-in failed:", error);
    showStatus("Sign-in failed. Check your credentials and administrator access.", true);
  }
});

settingsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const body = {
    whatsappNumber: settingsForm.elements.whatsappNumber.value || null,
    whatsappVerified: settingsForm.elements.whatsappVerified.checked,
    whatsappEnabled: settingsForm.elements.whatsappEnabled.checked,
    whatsappMessage: settingsForm.elements.whatsappMessage.value,
    facebookPageUrl: settingsForm.elements.facebookPageUrl.value.trim() || null,
    facebookPageVerified: settingsForm.elements.facebookPageVerified.checked,
    socialButtonsVisible: settingsForm.elements.socialButtonsVisible.checked,
    contactLinksVisible: settingsForm.elements.contactLinksVisible.checked,
  };
  try {
    const settings = await requestAdminSettings("PUT", body);
    fillSettings(settings);
    showStatus("Social media settings saved.");
  } catch (error) {
    console.error("KPOU social settings save failed:", error);
    showStatus(error.message, true);
  }
});

signOutButton.addEventListener("click", async () => {
  try {
    await request("/api/auth/logout", "POST", {});
    await initializeAdmin();
  } catch (error) {
    console.error("KPOU administrator sign-out failed:", error);
    showStatus("Sign-out failed. Reload the page and try again.", true);
  }
});

async function initializeAdmin() {
  currentUser = null; clearApplicationReview(); settingsPanel.hidden = true; signOutButton.hidden = true; loginSection.hidden = false;
  try {
    const { user } = await request("/api/auth/session");
    if (user?.roles.includes("administrator")) await loadAdminSettings(user);
    else showStatus(user ? "Your account does not have administrator access. Open the university portal for your role." : "Sign in with an administrator account to continue.");
  } catch (error) { showStatus(error.message, true); }
}
initializeAdmin();
