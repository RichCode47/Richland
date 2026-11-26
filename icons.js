"use strict";
(() => {
  function selectIcon(element) {
    const href = element.getAttribute("href") || "";
    const label = element.textContent.trim().toLowerCase();
    if (element.matches(".brand,.btn-close,.btn-icon,.navbar-toggler,[data-bs-slide]") || element.querySelector("img,svg,.kpou-icon")) return null;
    if (href.startsWith("tel:")) return "phone";
    if (href.startsWith("mailto:")) return "mail";
    if (/^\/(?:index\.html)?(?:#home)?$/.test(href)) return "home";
    if (/\/portal\.html/.test(href)) return "grid";
    if (/\/account\.html/.test(href)) return "user";
    if (/\/announcements\.html/.test(href)) return "bell";
    if (/\/courses\.html|\/program\.html|#programs/.test(href)) return "book";
    if (/\/admissions\.html/.test(href)) return "file";
    if (/track-application/.test(href)) return "search";
    if (/sign out|log out/.test(label)) return "logout";
    if (/sign in|log in/.test(label)) return "login";
    if (/delete/.test(label)) return "trash";
    if (/edit /.test(label)) return "edit";
    if (/refresh|retry/.test(label)) return "refresh";
    if (/print/.test(label)) return "printer";
    if (/download/.test(label)) return "download";
    if (/create |new /.test(label)) return "plus";
    if (/save |update |verify |approve/.test(label)) return "check";
    if (/submit |apply |register /.test(label) || href === "#apply") return "send";
    if (/calendar|semester|intake/.test(label)) return "calendar";
    if (/program|course|learning material/.test(label)) return "book";
    if (/profile|lecturer|student/.test(label)) return "user";
    return null;
  }
  function decorate(element) {
    const name = selectIcon(element);
    if (!name) return;
    const icon = document.createElement("span");
    icon.className = "kpou-icon kpou-icon-" + name;
    icon.setAttribute("aria-hidden", "true");
    element.prepend(icon);
  }
  function scan(root) {
    if (root.nodeType !== 1) return;
    if (root.matches("a,button")) decorate(root);
    root.querySelectorAll("a,button").forEach(decorate);
  }
  scan(document.body);
  new MutationObserver(records => {
    for (const record of records) {
      record.addedNodes.forEach(scan);
      if (record.target.nodeType === 1 && record.target.matches("a,button")) decorate(record.target);
    }
  }).observe(document.body, { childList: true, subtree: true });
})();
