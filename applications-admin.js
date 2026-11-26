import { apiFetch as fetch } from "/session-client.js";
const reviewStatus = document.querySelector("#review-status");
const applicationSelect = document.querySelector("#review-application");
const reviewDetail = document.querySelector("#review-detail");
const decisionForm = document.querySelector("#application-decision-form");
const saveDecision = document.querySelector("#save-application-decision");
const intakeForm = document.querySelector("#intake-settings-form");
const saveIntake = document.querySelector("#save-intake");
const decisionLabels = { submitted: "Submitted", under_review: "Under review", accepted: "Accepted", rejected: "Not accepted" };
let administratorUser;
let applications = [];

function showReviewStatus(message, error = false) {
  reviewStatus.textContent = message;
  reviewStatus.classList.toggle("is-error", error);
}

async function admissionsAdminRequest(url, method = "GET", body) {
  if (!administratorUser) throw new Error("Sign in as an administrator to continue.");
  const response = await fetch(url, {
    method,
    cache: "no-store",
    headers: { ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || result.error?.message || result.error || "The admissions request could not be completed.");
  return result;
}

function updateConfirmation() {
  const accepting = decisionForm.elements.status.value === "accepted";
  document.querySelector("#acceptance-confirmation-label").hidden = !accepting;
  decisionForm.elements.confirmAcceptance.required = accepting;
  if (!accepting) decisionForm.elements.confirmAcceptance.checked = false;
}

function renderReviewApplication() {
  const application = applications.find((item) => item.reference === applicationSelect.value);
  reviewDetail.hidden = !application;
  if (!application) return;
  document.querySelector("#review-applicant-name").textContent = application.fullName;
  document.querySelector("#review-current-status").textContent = decisionLabels[application.status] || application.status;
  const facts = [
    ["Reference", application.reference], ["Program", application.programTitle], ["Intake", application.intakeTitle],
    ["Email", application.email], ["Telephone", application.phone],
    ["Location", `${application.city}, ${application.country}`],
    ["Highest qualification", application.highestQualification], ["Institution", application.institution || "Not supplied"],
  ];
  const entries = facts.map(([label, value]) => {
    const entry = document.createElement("div");
    const term = document.createElement("dt");
    const definition = document.createElement("dd");
    term.textContent = label;
    definition.textContent = value;
    entry.append(term, definition);
    return entry;
  });
  document.querySelector("#review-facts").replaceChildren(...entries);
  document.querySelector("#review-statement").textContent = application.personalStatement || "No personal statement supplied.";
  const finalDecision = ["accepted", "rejected"].includes(application.status);
  decisionForm.hidden = finalDecision;
  document.querySelector("#review-final-notice").hidden = !finalDecision;
  decisionForm.elements.status.value = "under_review";
  decisionForm.elements.message.value = application.decisionMessage || "";
  decisionForm.elements.confirmAcceptance.checked = false;
  updateConfirmation();
}

export async function loadApplicationReview(user) {
  administratorUser = user;
  showReviewStatus("Loading applications...");
  try {
    const result = await admissionsAdminRequest("/api/admin/applications");
    if (!administratorUser || administratorUser !== user) return;
    if (!Array.isArray(result.applications)) throw new Error("The applications list has an invalid format.");
    applications = result.applications;
    const selected = applicationSelect.value;
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = applications.length ? "Choose an application to review" : "No applications received yet";
    const options = applications.map((application) => {
      const option = document.createElement("option");
      option.value = application.reference;
      option.textContent = `${application.fullName} · ${decisionLabels[application.status] || application.status} · ${application.reference}`;
      return option;
    });
    applicationSelect.replaceChildren(placeholder, ...options);
    if (applications.some((application) => application.reference === selected)) applicationSelect.value = selected;
    renderReviewApplication();
    showReviewStatus(`${applications.length} application${applications.length === 1 ? "" : "s"} loaded. Showing the latest 100 at most.`);
  } catch (error) {
    showReviewStatus(error.message, true);
  }
}

export function clearApplicationReview() {
  administratorUser = null;
  applications = [];
  applicationSelect.replaceChildren();
  reviewDetail.hidden = true;
  document.querySelector("#review-facts").replaceChildren();
  document.querySelector("#review-applicant-name").textContent = "";
  document.querySelector("#review-statement").textContent = "";
  decisionForm.reset();
  showReviewStatus("");
}

applicationSelect.addEventListener("change", renderReviewApplication);
decisionForm.elements.status.addEventListener("change", updateConfirmation);
document.querySelector("#refresh-applications").addEventListener("click", () => {
  if (administratorUser) loadApplicationReview(administratorUser);
});

decisionForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (saveDecision.disabled || !decisionForm.reportValidity()) return;
  const application = applications.find((item) => item.reference === applicationSelect.value);
  if (!application) return;
  saveDecision.disabled = true;
  try {
    const result = await admissionsAdminRequest(`/api/admin/applications/${encodeURIComponent(application.reference)}/decision`, "PUT", {
      status: decisionForm.elements.status.value,
      message: decisionForm.elements.message.value,
      confirmAcceptance: decisionForm.elements.confirmAcceptance.checked,
    });
    applications = applications.map((item) => item.reference === application.reference ? result.application : item);
    const selectedOption = applicationSelect.options[applicationSelect.selectedIndex];
    if (selectedOption) selectedOption.textContent = `${result.application.fullName} · ${decisionLabels[result.application.status]} · ${application.reference}`;
    renderReviewApplication();
    showReviewStatus(result.application.status === "accepted"
      ? "Acceptance recorded. The applicant can now access and print their acceptance letter using their private tracking details."
      : "Application decision saved.");
  } catch (error) {
    showReviewStatus(error.message, true);
  } finally {
    saveDecision.disabled = false;
  }
});

intakeForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (saveIntake.disabled || !intakeForm.reportValidity()) return;
  saveIntake.disabled = true;
  try {
    await admissionsAdminRequest(`/api/admin/admission-periods/${encodeURIComponent(intakeForm.elements.slug.value.trim())}`, "PUT", {
      title: intakeForm.elements.title.value.trim(),
      startDate: intakeForm.elements.startDate.value,
      status: intakeForm.elements.status.value,
    });
    showReviewStatus("Intake saved. Open future intakes are now available on the registration form.");
  } catch (error) {
    showReviewStatus(error.message, true);
  } finally {
    saveIntake.disabled = false;
  }
});
