"use strict";
const { scrypt, randomBytes, timingSafeEqual, createHash } = require("node:crypto");
const { promisify } = require("node:util");
const derive = promisify(scrypt);
const { fail } = require("./validation");
function validatePassword(password) {
  if (typeof password !== "string" || password.length < 12 || Buffer.byteLength(password, "utf8") > 256) fail(400, "Use a password of at least 12 characters and at most 256 UTF-8 bytes.");
  return password;
}
async function hashPassword(password) {
  validatePassword(password);
  const salt = randomBytes(16).toString("hex");
  const hash = await derive(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$16384$8$1$${salt}$${hash.toString("hex")}`;
}
async function verifyPassword(password, stored) {
  if (typeof password !== "string" || Buffer.byteLength(password) > 256) return false;
  const parts = typeof stored === "string" ? stored.split("$") : [];
  const valid = parts.length === 6 && parts[0] === "scrypt" && parts[1] === "16384" && parts[2] === "8" && parts[3] === "1" && /^[a-f0-9]{32}$/.test(parts[4]) && /^[a-f0-9]{128}$/.test(parts[5]);
  const actual = await derive(password, valid ? parts[4] : "00000000000000000000000000000000", 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return valid && timingSafeEqual(actual, Buffer.from(parts[5], "hex"));
}
function token() { return randomBytes(32).toString("base64url"); }
function digest(value) { return createHash("sha256").update(value).digest("hex"); }
function equalDigest(value, expected) {
  return typeof value === "string" && typeof expected === "string" && /^[a-f0-9]{64}$/.test(expected) && timingSafeEqual(Buffer.from(digest(value), "hex"), Buffer.from(expected, "hex"));
}
module.exports = { validatePassword, hashPassword, verifyPassword, token, digest, equalDigest };
