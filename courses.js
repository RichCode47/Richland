import { request } from "/session-client.js";
const status = document.querySelector("#course-status"); const list = document.querySelector("#course-list");
const id = new URLSearchParams(location.search).get("id");
const add = (tag, text, parent = list) => { const node = document.createElement(tag); node.textContent = text; parent.append(node); return node; };
(async () => {
  try {
    if (id) {
      const result = await request("/api/courses/" + encodeURIComponent(id));
      document.querySelector("#course-heading").textContent = result.course.title;
      add("p", result.course.description || "A course description has not yet been published.");
      if (!result.canAccessMaterials) add("p", "Sign in with an enrolled student or assigned lecturer account to view learning materials.");
      for (const item of result.materials) {
        const article = add("article", ""); article.className = "admin-card";
        add("h2", item.title, article); add("p", item.description || "", article);
        if (item.externalUrl) { const a = add("a", "Open learning material", article); a.href = item.externalUrl; a.rel = "noopener noreferrer"; a.target = "_blank"; }
      }
      if (result.canAccessMaterials && !result.materials.length) add("p", "No learning materials have been published for this course.");
    } else {
      const result = await request("/api/courses");
      for (const course of result.courses) {
        const article = add("article", ""); article.className = "admin-card";
        const a = add("a", course.code + " — " + course.title, article); a.href = "/courses.html?id=" + encodeURIComponent(course.id);
        add("p", course.description || "Course details will be published by KPOU.", article);
      }
      if (!result.courses.length) add("p", "No courses are currently published.");
    }
    status.textContent = "";
  } catch (error) { status.textContent = error.message; status.classList.add("is-error"); }
})();
