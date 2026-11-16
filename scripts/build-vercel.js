"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { publicFiles } = require("../server");

const root = path.resolve(__dirname, "..");
const output = path.join(root, "public");
fs.mkdirSync(output, { recursive: true });

const notice = '<aside class="deployment-notice" role="status">Website preview. Online applications and account access are currently unavailable. Please contact admissions for assistance.</aside>';

for (const [route, source] of Object.entries(publicFiles)) {
  if (route === "/") continue;
  const destination = path.join(output, route.slice(1));
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  if (source.endsWith(".html")) {
    const html = fs.readFileSync(path.join(root, source), "utf8");
    fs.writeFileSync(destination, html.replace(/<body([^>]*)>/i, `<body$1>${notice}`));
  } else {
    fs.copyFileSync(path.join(root, source), destination);
  }
}

fs.cpSync(path.join(root, "assets"), path.join(output, "assets"), { recursive: true });
fs.appendFileSync(path.join(output, "styles.css"), "\n.deployment-notice{padding:14px 20px;background:#fff3cd;color:#624a00;text-align:center;font:600 14px/1.5 system-ui,sans-serif;}\n");
console.log("Prepared the KPOU website preview and public assets.");
