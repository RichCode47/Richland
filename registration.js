const applicationForm = document.querySelector("#application-form");
const applicationFields = document.querySelector("#application-fields");
const applicationProgram = document.querySelector("#application-program");
const applicationIntake = document.querySelector("#application-intake");
const programOverview = document.querySelector("#admissions-program");
const applicationSubmit = document.querySelector("#application-submit");
const applicationAvailability = document.querySelector("#application-availability");
const submissionStatus = document.querySelector("#application-submit-status");
const applicationReceipt = document.querySelector("#application-receipt");
const trackingForm = document.querySelector("#application-tracking-form");
const trackingSubmit = document.querySelector("#tracking-submit");
const trackingStatus = document.querySelector("#tracking-status");
const applicationResult = document.querySelector("#application-result");
const acceptanceLetter = document.querySelector("#acceptance-letter");
const acceptanceActions = document.querySelector("#acceptance-actions");
const statusLabels = { submitted: "Submitted", under_review: "Under review", accepted: "Accepted", rejected: "Not accepted" };
let registrationAvailable = false;
let receiptDetails;

function formStatus(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle("is-error", isError);
}

async function applicationRequest(url, body) {
  const response = await fetch(url, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": (document.cookie || "").split(";").map(x => x.trim()).find(x => x.startsWith("__Host-kpou_csrf=") || x.startsWith("kpou_csrf="))?.split("=").slice(1).join("=") || "" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || result.error?.message || result.error || "The application request could not be completed.");
  return result;
}

function fillApplicationSelect(select, items, label) {
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = label;
  const options = items.map((item) => {
    const option = document.createElement("option");
    option.value = item.slug;
    option.textContent = item.credential_name ? `${item.credential_name} — ${item.name}` : item.title;
    return option;
  });
  select.replaceChildren(placeholder, ...options);
}

async function loadApplicationOptions() {
  registrationAvailable = false;
  applicationSubmit.disabled = true;
  try {
    const [programResponse, intakeResponse] = await Promise.all([
      fetch("/api/programs", { cache: "no-store" }),
      fetch("/api/admission-periods", { cache: "no-store" }),
    ]);
    const [programData, intakeData] = await Promise.all([programResponse.json(), intakeResponse.json()]);
    if (!programResponse.ok || !intakeResponse.ok
      || !Array.isArray(programData.programs) || !Array.isArray(intakeData.intakes)) {
      throw new Error("Available programs and intakes could not be loaded. Please try again later.");
    }
    const today = new Date().toISOString().slice(0, 10);
    const openIntakes = intakeData.intakes.filter((intake) =>
      intake.status === "open" && typeof intake.start_date === "string" && intake.start_date > today,
    );
    fillApplicationSelect(applicationProgram, programData.programs, "Choose your program");
    if (programOverview?.value) applicationProgram.value = programOverview.value;
    fillApplicationSelect(applicationIntake, openIntakes, openIntakes.length ? "Choose an open intake" : "No open intake available");
    applicationFields.disabled = false;
    registrationAvailable = openIntakes.length > 0 && programData.programs.length > 0;
    applicationSubmit.disabled = !registrationAvailable;
    applicationSubmit.textContent = registrationAvailable ? "Submit application →" : "Applications currently closed";
    applicationAvailability.textContent = registrationAvailable
      ? "Applications are open for the intakes listed below. Choose the one you wish to join."
      : "There is no published future intake open for applications. You can review the form and check an existing application while waiting for KPOU to announce an intake.";
  } catch (error) {
    applicationFields.disabled = true;
    applicationSubmit.textContent = "Applications unavailable";
    formStatus(applicationAvailability, error.message, true);
  }
}

function renderApplication(application) {
  applicationResult.hidden = false;
  document.querySelector("#result-status").textContent = statusLabels[application.status] || "Awaiting update";
  document.querySelector("#result-title").textContent = application.fullName;
  document.querySelector("#result-program").textContent = application.programTitle;
  document.querySelector("#result-intake").textContent = `Intake: ${application.intakeTitle}`;
  document.querySelector("#result-reference").textContent = `Reference: ${application.reference}`;
  document.querySelector("#result-message").textContent = application.decisionMessage
    || (application.status === "accepted" ? "Your application has been approved. Your acceptance letter is available below."
      : application.status === "rejected" ? "KPOU has recorded a decision. Contact admissions if you have questions."
        : "Your application is with the admissions team. Check back here for updates.");
  const letter = application.status === "accepted" ? application.letter : null;
  acceptanceLetter.hidden = !letter;
  acceptanceActions.hidden = !letter;
  if (!letter) {
    for (const identifier of ["letter-date", "letter-reference", "letter-applicant", "letter-program", "letter-intake", "letter-message"]) {
      document.querySelector(`#${identifier}`).textContent = "";
    }
    return;
  }
  document.querySelector("#letter-date").textContent = new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lusaka",
  }).format(new Date(letter.issuedAt));
  document.querySelector("#letter-reference").textContent = letter.reference;
  document.querySelector("#letter-applicant").textContent = letter.applicantName;
  document.querySelector("#letter-program").textContent = letter.programTitle;
  document.querySelector("#letter-intake").textContent = letter.intakeTitle;
  document.querySelector("#letter-message").textContent = letter.message || "";
  document.querySelector("#letter-message").hidden = !letter.message;
}

applicationForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!registrationAvailable || applicationSubmit.disabled || !applicationForm.reportValidity()) return;
  applicationSubmit.disabled = true;
  applicationSubmit.textContent = "Submitting...";
  formStatus(submissionStatus, "Registering your application. Please wait...");
  try {
    const formData = new FormData(applicationForm);
    const body = Object.fromEntries(formData.entries());
    body.consent = applicationForm.elements.consent.checked;
    const result = await applicationRequest("/api/applications", body);
    receiptDetails = { reference: result.application.reference, accessCode: result.accessCode };
    document.querySelector("#receipt-reference").value = receiptDetails.reference;
    document.querySelector("#receipt-access-code").value = receiptDetails.accessCode;
    trackingForm.elements.reference.value = receiptDetails.reference;
    trackingForm.elements.accessCode.value = receiptDetails.accessCode;
    applicationReceipt.hidden = false;
    renderApplication(result.application);
    applicationForm.reset();
    formStatus(submissionStatus, "Application registered. Save your reference and private access code below.");
  } catch (error) {
    formStatus(submissionStatus, error.message || "Your application could not be submitted. Please contact admissions.", true);
  } finally {
    applicationSubmit.disabled = !registrationAvailable;
    applicationSubmit.textContent = registrationAvailable ? "Submit application →" : "Applications currently closed";
  }
});

trackingForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (trackingSubmit.disabled || !trackingForm.reportValidity()) return;
  applicationResult.hidden = true;
  acceptanceLetter.hidden = true;
  acceptanceActions.hidden = true;
  trackingSubmit.disabled = true;
  formStatus(trackingStatus, "Looking up your application...");
  try {
    const result = await applicationRequest("/api/applications/status", {
      reference: trackingForm.elements.reference.value.trim().toUpperCase(),
      accessCode: trackingForm.elements.accessCode.value.trim(),
    });
    renderApplication(result.application);
    formStatus(trackingStatus, "Your latest application status is shown below.");
  } catch (error) {
    formStatus(trackingStatus, error.message || "Your application could not be loaded.", true);
  } finally {
    trackingSubmit.disabled = false;
  }
});

programOverview?.addEventListener("change", () => {
  applicationProgram.value = programOverview.value;
});

document.querySelector("#download-tracking").addEventListener("click", () => {
  if (!receiptDetails) return;
  const content = `KPOU application tracking details\n\nReference: ${receiptDetails.reference}\nPrivate access code: ${receiptDetails.accessCode}\n\nCheck your status: ${window.location.origin}/admissions.html#track-application\nKeep this file private. Contact admissions if you lose your tracking details.\n`;
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
  const download = document.createElement("a");
  download.href = url;
  download.download = `${receiptDetails.reference}-tracking.txt`;
  document.body.append(download);
  download.click();
  download.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

document.querySelector("#print-acceptance").addEventListener("click", () => {
  if (acceptanceLetter.hidden) return;
  document.body.classList.add("printing-letter");
  window.print();
});
window.addEventListener("afterprint", () => document.body.classList.remove("printing-letter"));

loadApplicationOptions();
