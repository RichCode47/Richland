import { request, formAction } from "/session-client.js";
const status = document.querySelector("#account-status");
const recovery = new URLSearchParams(location.hash.slice(1));
const recoveryToken = recovery.get("token"); const purpose = recovery.get("purpose");
if (location.hash) history.replaceState(null, "", location.pathname);
const login = document.querySelector("#login-form");
formAction(login, async body => { await request("/api/auth/login", "POST", body); location.href = "/portal.html"; }, status);
formAction(document.querySelector("#signup-form"), async body => {
  const result = await request("/api/auth/register", "POST", body);
  status.textContent = result.verificationQueued ? "Account created. Check your email to verify your address." : "Account created. You can now open your university portal.";
  document.querySelector("#portal-link").hidden = false;
}, status);
formAction(document.querySelector("#forgot-form"), async body => { status.textContent = (await request("/api/auth/forgot-password", "POST", body)).message; }, status);
const reset = document.querySelector("#reset-section"); reset.hidden = purpose !== "reset-password" || !recoveryToken;
formAction(document.querySelector("#reset-form"), async body => { status.textContent = (await request("/api/auth/reset-password", "POST", { password: body.password, token: recoveryToken })).message; reset.hidden = true; }, status);
const verify = document.querySelector("#verify-section"); verify.hidden = purpose !== "verify-email" || !recoveryToken;
formAction(document.querySelector("#verify-form"), async () => { status.textContent = (await request("/api/auth/verify-email", "POST", { token: recoveryToken })).message; verify.hidden = true; }, status);
request("/api/auth/session").then(result => {
  if (result.user) document.querySelector("#portal-link").hidden = false;
  if (!result.emailVerificationSupported) document.querySelector("#email-support-note").textContent = "For account recovery, contact university support. Email recovery is currently unavailable.";
}).catch(error => { status.textContent = error.message; });
