// Findings page: each big number opens a card with the story behind it.
// The card grows out of the tile that was clicked (and shrinks back into it),
// using one <dialog> filled from the <template> named in the tile's data-detail.
const dialog = document.querySelector(".detail-card");
const body = dialog.querySelector(".detail-body");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE = "cubic-bezier(.2, .8, .2, 1)";
let openTile = null;

for (const tile of document.querySelectorAll(".number-tile")) {
  tile.addEventListener("click", () => open(tile));
}
dialog.querySelector(".detail-close").addEventListener("click", close);
dialog.addEventListener("click", (event) => { if (event.target === dialog) close(); }); // backdrop
dialog.addEventListener("cancel", (event) => { event.preventDefault(); close(); });    // Esc

function open(tile) {
  body.replaceChildren(document.getElementById(tile.dataset.detail).content.cloneNode(true));
  // Carry the tile's big number into the card, just under its tag.
  const number = tile.querySelector(".tile-number").cloneNode(true);
  number.classList.add("detail-number");
  number.setAttribute("aria-hidden", "true");
  body.querySelector(".kicker").after(number);
  openTile = tile;
  for (const el of [dialog, body]) el.getAnimations().forEach((a) => a.cancel()); // clear the last close
  dialog.showModal();
  if (reduceMotion) return;
  tile.classList.add("is-lifted");
  dialog.animate(fromTile(tile), { duration: 460, easing: EASE });
  body.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }],
    { duration: 300, delay: 180, easing: "ease-out", fill: "backwards" });
}

function close() {
  if (!dialog.open) return;
  const tile = openTile;
  openTile = null;
  if (reduceMotion || !tile) {
    dialog.close();
    tile?.classList.remove("is-lifted");
    tile?.focus();
    return;
  }
  const shrink = dialog.animate(fromTile(tile).reverse(), { duration: 320, easing: EASE });
  body.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" });
  shrink.onfinish = () => {
    dialog.close();
    tile.classList.remove("is-lifted");
    tile.focus();
  };
}

// Keyframes that move the card from the tile's box to its own centred box.
function fromTile(tile) {
  const a = tile.getBoundingClientRect();
  const b = dialog.getBoundingClientRect();
  return [
    { transformOrigin: "top left", transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})`, borderRadius: "18px" },
    { transformOrigin: "top left", transform: "none", borderRadius: "22px" },
  ];
}
