import { Drawer } from "/vendor/bootstrap/bootstrap.bundle.min.js";

const navigationDrawer = document.querySelector("#site-menu");
const navigationToggle = document.querySelector(".site-navbar .navbar-toggler");

navigationDrawer?.addEventListener("click", (event) => {
  if (!event.target.closest("a[href]") || !navigationDrawer.open) return;

  Drawer.getOrCreateInstance(navigationDrawer).hide();
});

if (navigationDrawer && navigationToggle) {
  const navbarObserver = new ResizeObserver(() => {
    if (navigationDrawer.open && getComputedStyle(navigationToggle).display === "none") {
      Drawer.getOrCreateInstance(navigationDrawer).hide();
    }
  });
  navbarObserver.observe(navigationToggle.closest(".site-navbar"));
}
