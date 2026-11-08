const searchInput = document.querySelector("#listing-search");
const categoryButtons = [...document.querySelectorAll(".filter-button")];
const listingCards = [...document.querySelectorAll(".listing-card")];
const emptyState = document.querySelector("#empty-state");

let activeCategory = "all";

function updateListings() {
  const query = searchInput.value.trim().toLowerCase();
  let visibleCount = 0;

  for (const card of listingCards) {
    const matchesCategory = activeCategory === "all" || card.dataset.category === activeCategory;
    const matchesSearch = card.dataset.search.includes(query);
    const isVisible = matchesCategory && matchesSearch;

    card.hidden = !isVisible;
    if (isVisible) visibleCount += 1;
  }

  emptyState.hidden = visibleCount > 0;
}

searchInput.addEventListener("input", updateListings);

for (const button of categoryButtons) {
  button.addEventListener("click", () => {
    activeCategory = button.dataset.category;

    for (const categoryButton of categoryButtons) {
      const isActive = categoryButton === button;
      categoryButton.classList.toggle("is-active", isActive);
      categoryButton.setAttribute("aria-pressed", String(isActive));
    }

    updateListings();
  });
}

document.addEventListener("keydown", (event) => {
  const activeElement = document.activeElement;
  const isEditing = activeElement.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(activeElement.tagName);

  if (event.key !== "/" || isEditing) return;

  event.preventDefault();
  searchInput.focus();
});
