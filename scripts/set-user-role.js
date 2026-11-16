require("dotenv").config();

const { createFirebaseServices } = require("../server");

const allowedRoles = new Set(["administrator", "lecturer", "student"]);

async function setUserRole() {
  const uid = process.env.KPOU_USER_UID;
  const role = process.env.KPOU_USER_ROLE;
  if (!uid || !allowedRoles.has(role)) {
    throw new Error("Set KPOU_USER_UID and KPOU_USER_ROLE to a valid Firebase user and KPOU role.");
  }

  const { app, auth } = createFirebaseServices();
  try {
    const user = await auth.getUser(uid);
    await auth.setCustomUserClaims(uid, { ...user.customClaims, role });
    console.log(`Assigned the ${role} role to Firebase UID ${uid}.`);
  } finally {
    await app.delete();
  }
}

setUserRole().catch((error) => {
  console.error("Could not assign the KPOU user role:", error.message);
  process.exitCode = 1;
});
