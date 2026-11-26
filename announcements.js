import { request } from "/session-client.js";
const status = document.querySelector("#announcement-status"); const list = document.querySelector("#announcement-list");
request("/api/announcements").then(({ announcements }) => {
  for (const item of announcements) {
    const article = document.createElement("article"); article.className = "admin-card";
    const title = document.createElement("h2"); title.textContent = item.title;
    const date = document.createElement("p"); date.textContent = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lusaka", dateStyle: "long" }).format(new Date(item.publishedAt));
    const content = document.createElement("p"); content.className = "preserve-lines"; content.textContent = item.content;
    article.append(title, date, content); list.append(article);
  }
  status.textContent = announcements.length ? "" : "There are no announcements for your audience yet.";
}).catch(error => { status.textContent = error.message; status.classList.add("is-error"); });
