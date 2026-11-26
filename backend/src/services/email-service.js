"use strict";
// Optional transport: a trusted HTTPS delivery endpoint configured only on the server.
// Tokens never appear in API responses or logs. Tests inject a capture-only transport.
function createEmailService(environment = process.env) {
  if (!environment.EMAIL_DELIVERY_URL) return null;
  const target = new URL(environment.EMAIL_DELIVERY_URL);
  if (target.protocol !== "https:" || target.username || target.password) throw new Error("EMAIL_DELIVERY_URL must use HTTPS without embedded credentials.");
  if (!environment.EMAIL_DELIVERY_KEY || !environment.APP_ORIGIN) throw new Error("Email delivery requires EMAIL_DELIVERY_KEY and APP_ORIGIN.");
  return async ({ email, purpose, token }) => {
    const link = new URL("/account.html", environment.APP_ORIGIN);
    link.hash = new URLSearchParams({ purpose, token }).toString();
    const result = await fetch(target, { method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${environment.EMAIL_DELIVERY_KEY}` },
      body: JSON.stringify({ to: email, template: purpose, actionUrl: link.href }),
    });
    if (!result.ok) throw new Error("Email delivery is unavailable.");
  };
}
module.exports = { createEmailService };
