import { Carousel } from "/vendor/bootstrap/bootstrap.bundle.min.js";

const graduationCarousel = document.querySelector("#myCarousel");

if (graduationCarousel) {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  Carousel.getOrCreateInstance(graduationCarousel, {
    autoplay: !reducedMotion.matches,
    interval: 6000,
    ends: "wrap",
  });

  reducedMotion.addEventListener("change", (event) => {
    if (!event.matches) return;

    const playbackToggle = graduationCarousel.querySelector(".carousel-control-play-pause");
    if (playbackToggle?.getAttribute("aria-label") === "Pause slideshow") {
      playbackToggle.click();
    }
  });
}
