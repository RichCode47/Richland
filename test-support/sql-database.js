"use strict";
// TEST ONLY: execute Prisma's generated SQL against an isolated PostgreSQL WASM engine.
// This never changes the runtime database adapter or claims TCP/service connectivity.
const { PGlite } = require("@electric-sql/pglite");
const { Pool } = require("pg");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const { PrismaPg } = require("@prisma/adapter-pg");
const { PrismaClient } = require("../backend/generated/client");
async function createSqlTestDatabase() {
  const db = new PGlite();
  await db.waitReady;
  const directory = path.join(__dirname, "../backend/prisma/migrations");
  for (const name of fs.readdirSync(directory).filter(n => fs.existsSync(path.join(directory, n, "migration.sql"))).sort()) {
    await db.exec(fs.readFileSync(path.join(directory, name, "migration.sql"), "utf8"));
  }
  class LocalTestPool extends Pool {
    constructor() { super({ max: 1 }); }
    async query(config) {
      const statement = typeof config === "string" ? { text: config, values: [] } : config;
      const parsers = {};
      if (statement.types) for (const oid of [16,17,20,21,23,25,26,114,700,701,1042,1043,1082,1083,1114,1184,1186,1700,2950,3802,1000,1005,1007,1009,1015,1016,1115,1182,1185,1231,199,3807,2951]) parsers[oid] = statement.types.getTypeParser(oid, "text");
      const result = await db.query(statement.text, statement.values || [], { rowMode: statement.rowMode || "array", parsers });
      return { rows: result.rows, fields: result.fields.map(f => ({ name: f.name, dataTypeID: f.dataTypeID })), rowCount: result.affectedRows ?? result.rows.length };
    }
    async connect() {
      const connection = new EventEmitter();
      connection.query = config => this.query(config);
      connection.release = () => {};
      return connection;
    }
    async end() {}
  }
  const pool = new LocalTestPool();
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  return { prisma, db, async close() { await prisma.$disconnect(); await db.close(); } };
}
module.exports = { createSqlTestDatabase };
