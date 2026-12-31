/** Puts the focus on the text's part of the page. It takes the focus only then: with a tabindex of -1 to stay, `reading-flow` leaves the part out of the Tab order. */
export function focusText() {
  const part = document.getElementById("model");
  if (!part) return;
  if (!part.hasAttribute("tabindex")) {
    const leave = () => {
      if (document.activeElement === part) return; // only the window lost the focus, and the part has it again when the person comes back
      part.removeAttribute("tabindex");
      part.removeEventListener("blur", leave);
    };
    part.tabIndex = -1;
    part.addEventListener("blur", leave);
  }
  part.focus();
}
