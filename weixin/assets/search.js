"use strict";

// The shared menu also works without script using the native details control.
const menus = Array.from(document.querySelectorAll(".mast details"));
document.addEventListener("pointerdown", (event) => {
  for (const menu of menus) {
    if (!menu.contains(event.target)) menu.open = false;
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  for (const menu of menus) {
    if (menu.open) {
      menu.open = false;
      menu.querySelector("summary").focus();
    }
  }
});

// All chat entry points share the GPT conversation page.
const askForm = document.getElementById("ask");
if (askForm) {
  const input = askForm.elements.namedItem("q");
  for (const chip of document.querySelectorAll("[data-query]")) {
    chip.addEventListener("click", () => {
      input.value = chip.dataset.query;
      if (askForm.requestSubmit) askForm.requestSubmit();
      else askForm.submit();
    });
  }
}
