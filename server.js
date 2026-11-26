"use strict";
require("dotenv").config();
// Retain isolated legacy exports for regression tests; production uses PostgreSQL only.
const { createRuntimeApp, publicFiles } = require("./backend/src/runtime");
module.exports = { createRuntimeApp, publicFiles };
if (require.main !== module && process.env.NODE_ENV !== "production") Object.assign(module.exports, require("./legacy-server"), { publicFiles });
if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be between 1 and 65535.");
  const app = createRuntimeApp();
  const server = app.listen(port, process.env.HOST || "127.0.0.1", () => console.log(`KPOU PostgreSQL application: http://${process.env.HOST || "127.0.0.1"}:${port}`));
  server.on("error", error => { console.error("KPOU startup failed:", error.code); process.exitCode = 1; });
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.close(async () => { await app.locals.prisma.$disconnect(); }));
}
