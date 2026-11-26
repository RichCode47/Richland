"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { publicFiles } = require("../backend/src/runtime");
const root = path.resolve(__dirname, ".."); const output = path.join(root, "public");
fs.mkdirSync(output, { recursive: true });
for (const [route, source] of Object.entries(publicFiles)) {
  if (route === "/") continue;
  const target = path.join(output, route.slice(1)); fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(root, source), target);
}
fs.cpSync(path.join(root, "assets"), path.join(output, "assets"), { recursive: true });
console.log("Built the KPOU public website, portal, academic pages and original assets. Runtime API requires PostgreSQL.");
