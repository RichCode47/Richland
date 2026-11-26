const searchInput = document.querySelector("#listing-search");
const categoryButtons = [...document.querySelectorAll(".category-button")];
const listingGrid = document.querySelector("#listing-grid");
const programStatus = document.querySelector("#program-status");
const retryButton = document.querySelector("#retry-programs");
const emptyState = document.querySelector("#empty-state");
const admissionsProgram = document.querySelector("#admissions-program");
const selectedProgramStatus = document.querySelector("#selected-program");
const intakeStatus = document.querySelector("#intake-status");
const intakeList = document.querySelector("#intake-list");
const admissionsNote = document.querySelector("#admissions-note");

let activeCategory = "all";
let programs = [];
let listingCards = [];

function updateListings() {
  const query = searchInput.value.trim().toLowerCase();
  let visibleCount = 0;

  for (const card of listingCards) {
    const matchesCategory = activeCategory === "all" || card.dataset.category === activeCategory;
    const matchesSearch = card.dataset.search.includes(query);
    const isVisible = matchesCategory && matchesSearch;

    card.hidden = !isVisible;
    if (isVisible) visibleCount += 1;
  }

  emptyState.hidden = visibleCount > 0;
}

function appendTextElement(parent, tagName, className, value) {
  const element = document.createElement(tagName);
  element.className = className;
  element.textContent = value;
  parent.append(element);
  return element;
}

function updateSelectedProgram() {
  const program = programs.find((item) => item.slug === admissionsProgram.value);
  selectedProgramStatus.textContent = program
    ? `Program selected: ${program.name} (${program.credential_name}).`
    : "Select a program to include it in your enquiry.";
}

function createProgramCard(program) {
  const card = document.createElement("article");
  card.className = "listing-card";
  card.dataset.category = program.credential_level;
  card.dataset.search = [
    program.name,
    program.description,
    program.credential_level,
    program.credential_name,
  ].join(" ").toLowerCase();

  const art = document.createElement("div");
  art.className = `listing-art listing-art-${program.credential_level}`;
  appendTextElement(art, "span", "listing-badge", program.credential_name.toUpperCase());
  card.append(art);

  const info = document.createElement("div");
  info.className = "listing-info";
  appendTextElement(info, "span", "program-qualification", program.credential_name);
  appendTextElement(info, "h3", "", program.name);
  if (program.description) appendTextElement(info, "p", "", program.description);
  const actions = document.createElement("div");
  actions.className = "program-actions";
  const detailLink = appendTextElement(actions, "a", "program-detail-link", "View program details");
  detailLink.href = `/program.html?slug=${encodeURIComponent(program.slug)}`;
  const interestLink = appendTextElement(actions, "a", "program-interest-link", "Ask about this program");
  interestLink.href = "#admissions";
  interestLink.addEventListener("click", () => {
    admissionsProgram.value = program.slug;
    updateSelectedProgram();
  });
  info.append(actions);
  card.append(info);

  return card;
}

function isProgram(program) {
  return program !== null
    && typeof program === "object"
    && typeof program.slug === "string"
    && typeof program.name === "string"
    && typeof program.description === "string"
    && typeof program.credential_name === "string"
    && typeof program.delivery === "string"
    && ["diploma", "bachelor", "master"].includes(program.credential_level)
    && typeof program.is_preview === "boolean";
}

function isIntake(intake) {
  return intake !== null
    && typeof intake === "object"
    && typeof intake.slug === "string"
    && typeof intake.title === "string"
    && (intake.start_date === null || typeof intake.start_date === "string")
    && ["open", "closed", "archived"].includes(intake.status);
}

function fillAdmissionsProgramSelect() {
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select a program";
  const options = programs.map((program) => {
    const option = document.createElement("option");
    option.value = program.slug;
    option.textContent = `${program.credential_name} — ${program.name}`;
    return option;
  });
  admissionsProgram.replaceChildren(placeholder, ...options);
  updateSelectedProgram();
}

async function loadPrograms() {
  retryButton.hidden = true;
  emptyState.hidden = true;
  programStatus.hidden = false;
  programStatus.textContent = "Loading programs...";

  try {
    const response = await fetch("/api/programs", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.message || result.error?.message || result.error || `Program request failed (${response.status}).`);
    }
    if (!result || !Array.isArray(result.programs) || !result.programs.every(isProgram)) {
      throw new Error("The program catalog response has an invalid format.");
    }

    programs = result.programs;
    listingCards = programs.map(createProgramCard);
    listingGrid.replaceChildren(...listingCards);
    fillAdmissionsProgramSelect();
    programStatus.hidden = true;
    updateListings();
  } catch (error) {
    console.error("Could not load the KPOU program catalog:", error);
    programs = [];
    listingCards = [];
    listingGrid.replaceChildren();
    admissionsProgram.replaceChildren();
    emptyState.hidden = true;
    programStatus.hidden = false;
    programStatus.textContent = "The program catalog is unavailable. Check your connection and try again.";
    retryButton.hidden = false;
  }
}

async function loadAdmissionPeriods() {
  try {
    const response = await fetch("/api/admission-periods", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.message || result.error?.message || result.error || `Admission period request failed (${response.status}).`);
    }
    if (!result || !Array.isArray(result.intakes) || !result.intakes.every(isIntake)) {
      throw new Error("The admission period response has an invalid format.");
    }

    const intakes = result.intakes;
    intakeList.replaceChildren(...intakes.map((intake) => {
      const item = document.createElement("li");
      item.className = "intake-item";
      appendTextElement(item, "span", "", intake.title);
      appendTextElement(item, "span", "intake-state", intake.status.toUpperCase());
      return item;
    }));

    const hasOpenIntake = intakes.some((intake) => intake.status === "open");
    intakeStatus.textContent = hasOpenIntake
      ? "An intake is open. Apply through the admissions page."
      : "No future intake is open for applications.";
    admissionsNote.textContent = hasOpenIntake
      ? "Complete your online application on the admissions page for a published open intake."
      : "Applications are not being accepted while no future intake is open. Call the university to ask about future intake announcements.";
  } catch (error) {
    console.error("Could not load KPOU admission periods:", error);
    intakeList.replaceChildren();
    intakeStatus.textContent = "Intake information could not be loaded. Please contact the university.";
  }
}

searchInput.addEventListener("input", updateListings);

for (const button of categoryButtons) {
  button.addEventListener("click", () => {
    activeCategory = button.dataset.category;

    for (const categoryButton of categoryButtons) {
      const isActive = categoryButton === button;
      categoryButton.classList.toggle("is-active", isActive);
      categoryButton.setAttribute("aria-pressed", String(isActive));
    }

    updateListings();
  });
}

for (const link of document.querySelectorAll("[data-program-category]")) {
  link.addEventListener("click", () => {
    const categoryButton = categoryButtons.find((button) =>
      button.dataset.category === link.dataset.programCategory,
    );
    if (!categoryButton) return;

    searchInput.value = "";
    categoryButton.click();
  });
}

admissionsProgram.addEventListener("change", updateSelectedProgram);
retryButton.addEventListener("click", loadPrograms);

document.addEventListener("keydown", (event) => {
  const activeElement = document.activeElement;
  const isEditing = activeElement.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(activeElement.tagName);

  if (event.key !== "/" || isEditing) return;

  event.preventDefault();
  searchInput.focus();
});

loadPrograms();
loadAdmissionPeriods();
