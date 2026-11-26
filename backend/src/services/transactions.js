"use strict";
async function serializable(prisma, work) {
  for (let attempt = 0; ; attempt++) {
    try { return await prisma.$transaction(work, { isolationLevel: "Serializable", maxWait: 5000, timeout: 15000 }); }
    catch (error) { if (error.code !== "P2034" || attempt >= 2) throw error; }
  }
}
module.exports = { serializable };
