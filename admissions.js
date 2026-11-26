const admissionsStatus = document.querySelector("#admissions-status");
const intakeList = document.querySelector("#admissions-intake-list");
const programSelect = document.querySelector("#admissions-program");
const selectedProgram = document.querySelector("#selected-program");
const programDetailLink = document.querySelector("#program-detail-link");

function isProgram(program) {
  return program !== null
    && typeof program === "object"
    && typeof program.slug === "string"
    && typeof program.name === "string"
    && typeof program.credential_name === "string";
}

function isIntake(intake) {
  return intake !== null
    && typeof intake === "object"
    && typeof intake.title === "string"
    && typeof intake.status === "string"
    && ["open", "closed", "archived"].includes(intake.status);
}

function fillPrograms(programs) {
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select a program";
  const options = programs.map((program) => {
    const option = document.createElement("option");
    option.value = program.slug;
    option.textContent = `${program.credential_name} — ${program.name}`;
    return option;
  });
  programSelect.replaceChildren(placeholder, ...options);
}

function renderIntakes(intakes) {
  intakeList.replaceChildren(...intakes.map((intake) => {
    const item = document.createElement("li");
    item.className = "intake-item";
    const title = document.createElement("span");
    title.textContent = intake.title;
    const state = document.createElement("span");
    state.className = "intake-state";
    state.textContent = intake.status.toUpperCase();
    item.append(title, state);
    return item;
  }));
  admissionsStatus.textContent = intakes.some((intake) => intake.status === "open")
    ? "An intake is open. Complete the application form below to apply."
    : "No future intake is open for applications.";
}

async function loadAdmissions() {
  try {
    const [programResponse, intakeResponse] = await Promise.all([
      fetch("/api/programs", { cache: "no-store" }),
      fetch("/api/admission-periods", { cache: "no-store" }),
    ]);
    const [programResult, intakeResult] = await Promise.all([
      programResponse.json(),
      intakeResponse.json(),
    ]);
    if (!programResponse.ok || !intakeResponse.ok) {
      throw new Error(programResult.message || programResult.error?.message || programResult.error || intakeResult.message || intakeResult.error?.message || intakeResult.error || "Admissions information is unavailable.");
    }
    if (!Array.isArray(programResult.programs) || !programResult.programs.every(isProgram)
      || !Array.isArray(intakeResult.intakes) || !intakeResult.intakes.every(isIntake)) {
      throw new Error("Admissions information has an invalid format.");
    }

    fillPrograms(programResult.programs);
    renderIntakes(intakeResult.intakes);
  } catch (error) {
    console.error("Could not load KPOU admissions information:", error);
    admissionsStatus.textContent = "Admissions information could not be loaded. Please contact the university.";
    intakeList.replaceChildren();
    programSelect.replaceChildren();
  }
}

programSelect.addEventListener("change", () => {
  const option = programSelect.options[programSelect.selectedIndex];
  if (!programSelect.value || !option) {
    selectedProgram.textContent = "Select a program to view its published details.";
    programDetailLink.hidden = true;
    return;
  }
  selectedProgram.textContent = `Program selected: ${option.textContent}.`;
  programDetailLink.href = `/program.html?slug=${encodeURIComponent(programSelect.value)}`;
  programDetailLink.hidden = false;
});

loadAdmissions();
