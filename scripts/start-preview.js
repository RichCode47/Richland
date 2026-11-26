"use strict";
const path = require("node:path");
const fs = require("node:fs/promises");
const express = require("express");
const helmet = require("helmet");
const { createPreviewApp, publicFiles } = require("../server");
const root = path.resolve(__dirname, "..");
function createLocalPreviewApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  const notice = '<aside role="status" style="padding:14px 20px;background:#fff3cd;color:#624a00;text-align:center">Website preview. Online applications and account access are currently unavailable.</aside>';
  for (const [route, filename] of Object.entries(publicFiles)) {
    app.get(route, async (_request, response) => {
      response.set("Cache-Control", "no-store");
      if (filename.endsWith(".html")) {
        const html = await fs.readFile(path.join(root, filename), "utf8");
        response.type("html").send(html.replace(/<body([^>]*)>/i, `<body$1>${notice}`));
      } else {
        response.sendFile(path.join(root, filename));
      }
    });
  }
  app.use("/assets", express.static(path.join(root, "assets")));
  app.use(createPreviewApp());
  return app;
}
function start() {
  const port = Number(process.env.PREVIEW_PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PREVIEW_PORT must be between 1 and 65535.");
  const server = createLocalPreviewApp().listen(port, "127.0.0.1", () => {
    console.log(`KPOU website preview: http://127.0.0.1:${port}`);
  });
  server.on("error", (error) => {
    console.error("KPOU preview could not start:", error.code || error.message);
    process.exitCode = 1;
  });
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.close());
  return server;
}
if (require.main === module) start();
module.exports = { createLocalPreviewApp, start };
