const programStatus = document.querySelector("#program-status");
const programContent = document.querySelector("#program-content");
const retryButton = document.querySelector("#program-retry");
const programSlug = new URLSearchParams(window.location.search).get("slug");

function isProgram(program) {
  return program !== null
    && typeof program === "object"
    && typeof program.name === "string"
    && typeof program.credential_name === "string"
    && typeof program.description === "string"
    && typeof program.admission_requirements === "string"
    && (program.duration === null || typeof program.duration === "string")
    && (program.tuition_fees === null || typeof program.tuition_fees === "string");
}

async function loadProgram() {
  retryButton.hidden = true;
  programContent.hidden = true;

  if (!programSlug) {
    programStatus.textContent = "Choose a program from the KPOU academic catalogue.";
    return;
  }

  programStatus.hidden = false;
  programStatus.textContent = "Loading program details...";

  try {
    const response = await fetch(`/api/programs/${encodeURIComponent(programSlug)}`, {
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.message || result.error?.message || result.error || `Program request failed (${response.status}).`);
    }
    if (!result || !isProgram(result.program)) {
      throw new Error("The program details response has an invalid format.");
    }

    const { program } = result;
    document.querySelector("#program-qualification").textContent = program.credential_name;
    document.querySelector("#program-title").textContent = `${program.credential_name} in ${program.name}`;
    document.querySelector("#program-description").textContent = program.description
      || "A program description has not been published by KPOU.";
    document.querySelector("#admission-requirements").textContent = program.admission_requirements
      || "Not published by KPOU.";
    document.querySelector("#program-duration").textContent = program.duration || "Not published by KPOU.";
    document.querySelector("#program-tuition").textContent = program.tuition_fees || "Not published by KPOU.";
    document.title = `${program.credential_name} in ${program.name} | KPOU`;
    programStatus.hidden = true;
    programContent.hidden = false;
  } catch (error) {
    console.error("Could not load KPOU program details:", error);
    programStatus.hidden = false;
    programStatus.textContent = "Program details are unavailable. Try again or contact the university.";
    retryButton.hidden = false;
  }
}

retryButton.addEventListener("click", loadProgram);
loadProgram();
