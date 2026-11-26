export function csrfToken() {
  const entry = document.cookie.split(";").map(x => x.trim()).find(x => x.startsWith("__Host-kpou_csrf=") || x.startsWith("kpou_csrf="));
  return entry ? entry.slice(entry.indexOf("=") + 1) : "";
}
export function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (!["GET", "HEAD", "OPTIONS"].includes((options.method || "GET").toUpperCase())) headers.set("X-CSRF-Token", csrfToken());
  return fetch(url, { ...options, headers, credentials: "same-origin", cache: "no-store" });
}
export async function request(url, method = "GET", body) {
  const response = await apiFetch(url, { method, ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || data.error?.message || data.error || "The request could not be completed.");
  return data;
}
export function formAction(form, action, status) {
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const buttons = [...form.querySelectorAll("button")]; buttons.forEach(b => b.disabled = true);
    status.textContent = "Please wait..."; status.classList.remove("is-error");
    try { await action(Object.fromEntries(new FormData(form)), form); }
    catch (error) { status.textContent = error.message || "The service is unavailable. Please try again."; status.classList.add("is-error"); }
    finally { buttons.forEach(b => b.disabled = false); }
  });
}
