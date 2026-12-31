/** Puts the focus on the text's part of the page. It takes the focus only then: with a tabindex of -1 to stay, `reading-flow` leaves the part out of the Tab order. */
export function focusText() {
  const part = document.getElementById("model");
  if (!part) return;
  part.tabIndex = -1;
  part.addEventListener("blur", () => part.removeAttribute("tabindex"), { once: true });
  part.focus();
}
