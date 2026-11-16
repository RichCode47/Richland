"use strict";

const http = require("node:http");
const { Duplex, PassThrough } = require("node:stream");

const testOrigin = "http://kpou.test";

// Run the real HTTP parser, Express middleware, and routes over memory streams.
// No server.listen(), DNS lookup, or TCP connection is needed.
function createTestFetch(app) {
  return async function fetch(input, options = {}) {
    const url = new URL(input, testOrigin);
    if (url.origin !== testOrigin) {
      throw new TypeError(`Test requests must use ${testOrigin}.`);
    }

    const clientToServer = new PassThrough();
    const serverToClient = new PassThrough();
    const clientSocket = Duplex.from({ readable: serverToClient, writable: clientToServer });
    const serverSocket = Duplex.from({ readable: clientToServer, writable: serverToClient });
    serverSocket.remoteAddress = "127.0.0.1";
    const server = http.createServer({ noDelay: false }, app);
    let timeout;

    try {
      return await new Promise((resolve, reject) => {
        timeout = setTimeout(() => reject(new Error("In-memory HTTP request timed out.")), 5000);
        clientSocket.on("error", reject);
        serverSocket.on("error", reject);
        server.on("clientError", reject);
        server.emit("connection", serverSocket);

        const headers = new Headers(options.headers);
        headers.set("Connection", "close");
        const request = http.request(url, {
          method: options.method || "GET",
          headers: Object.fromEntries(headers),
          signal: options.signal,
          createConnection: () => clientSocket,
        }, (response) => {
          const chunks = [];
          response.on("data", (chunk) => chunks.push(chunk));
          response.on("error", reject);
          response.on("end", () => {
            const responseHeaders = new Headers();
            for (let index = 0; index < response.rawHeaders.length; index += 2) {
              responseHeaders.append(response.rawHeaders[index], response.rawHeaders[index + 1]);
            }
            const emptyBody = request.method === "HEAD"
              || [204, 205, 304].includes(response.statusCode);
            resolve(new Response(emptyBody ? null : Buffer.concat(chunks), {
              status: response.statusCode,
              statusText: response.statusMessage,
              headers: responseHeaders,
            }));
          });
        });
        request.on("error", reject);
        request.end(options.body);
      });
    } finally {
      clearTimeout(timeout);
      clientSocket.destroy();
      serverSocket.destroy();
      server.closeAllConnections();
    }
  };
}

module.exports = { createTestFetch };
