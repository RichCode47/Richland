"use strict";
const { HttpError } = require("../errors/http-error");
function fail(status, message, code = "INVALID_REQUEST") { throw new HttpError(status, code, message); }
function object(body, allowed) {
  if (!body || typeof body !== "object" || Array.isArray(body)) fail(400, "Provide a JSON object.");
  if (Object.keys(body).some(k => !allowed.includes(k))) fail(400, "The request contains unsupported fields.");
  return body;
}
function text(value, name, max = 240, required = true) {
  if ((value === undefined || value === null || value === "") && !required) return "";
  if (typeof value !== "string" || (required && !value.trim()) || value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) fail(400, `Provide a valid ${name} (maximum ${max} characters).`);
  return value.trim();
}
function email(value) { const v = text(value, "email", 254).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) fail(400, "Provide a valid email."); return v; }
function slug(value) { const v = text(value, "identifier", 160); if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v)) fail(400, "Use a lowercase hyphenated identifier."); return v; }
function uuid(value) { if (typeof value !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)) fail(400, "Provide a valid record ID."); return value; }
function boolean(value, name) { if (typeof value !== "boolean") fail(400, `${name} must be true or false.`); return value; }
function date(value, name) { const d = new Date(value); if (typeof value !== "string" || !Number.isFinite(d.getTime())) fail(400, `Provide a valid ${name}.`); return d; }
function url(value) { const v = text(value, "material URL", 2048); let u; try { u = new URL(v); } catch { fail(400, "Provide a valid HTTPS URL."); } if (u.protocol !== "https:" || u.username || u.password) fail(400, "Provide a public HTTPS URL without credentials."); return u.href; }
module.exports = { fail, object, text, email, slug, uuid, boolean, date, url };
