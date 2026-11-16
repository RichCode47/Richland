require("dotenv").config();

const { createFirebaseServices } = require("../server");
const { programs } = require("../programs");

async function seedFirebase() {
  const { app, firestore } = createFirebaseServices();
  const programReferences = programs.map((program) => (
    firestore.collection("academicPrograms").doc(program.slug)
  ));
  const intakeReference = firestore.collection("admissionPeriods").doc("july-2026");

  try {
    await firestore.runTransaction(async (transaction) => {
      const existingPrograms = await transaction.getAll(...programReferences);
      const existingIntake = await transaction.get(intakeReference);

      programs.forEach((program, index) => {
        const existing = existingPrograms[index].exists
          ? existingPrograms[index].data()
          : {};
        transaction.set(programReferences[index], {
          name: program.name,
          credentialLevel: program.credentialLevel,
          credentialName: program.credentialName,
          description: existing.description || "",
          admissionRequirements: existing.admissionRequirements || "",
          duration: existing.duration ?? null,
          tuitionFees: existing.tuitionFees ?? null,
          isActive: true,
          displayOrder: index + 1,
        }, { merge: true });
      });

      transaction.set(intakeReference, {
        title: "July 2026",
        startDate: "2026-07-06",
        status: "archived",
        updatedAt: new Date().toISOString(),
      }, { merge: true });
    });

    console.log(`Seeded ${programs.length} academic programs and archived the July 2026 intake.`);
  } finally {
    await app.delete();
  }
}

seedFirebase().catch((error) => {
  console.error("Firebase seed failed:", error);
  process.exitCode = 1;
});
