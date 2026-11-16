"use strict";

function loadConfiguration(environment = process.env) {
  const port = Number(environment.API_PORT || 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("API_PORT must be an integer between 1 and 65535.");
  }

  const databaseUrl = environment.DATABASE_URL;
  if (typeof databaseUrl !== "string" || databaseUrl.length === 0) {
    throw new Error("DATABASE_URL must be configured for the PostgreSQL API.");
  }

  let parsedDatabaseUrl;
  try {
    parsedDatabaseUrl = new URL(databaseUrl);
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL.");
  }

  if (!["postgres:", "postgresql:"].includes(parsedDatabaseUrl.protocol)
    || !parsedDatabaseUrl.hostname
    || !parsedDatabaseUrl.pathname.slice(1)) {
    throw new Error("DATABASE_URL must identify a PostgreSQL host and database.");
  }

  const nodeEnvironment = environment.NODE_ENV || "development";
  const host = environment.API_HOST
    || (nodeEnvironment === "production" ? "0.0.0.0" : "127.0.0.1");

  return Object.freeze({
    port,
    host,
    nodeEnvironment,
    databaseUrl,
  });
}

module.exports = { loadConfiguration };
