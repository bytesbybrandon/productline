/** Selects a line of a text box, counted from 1, and scrolls it to the middle, which a browser does not do for a selection made by code. */
export function selectLine(box: HTMLTextAreaElement | null, line: number) {
  if (!box) return;
  const lines = box.value.split("\n");
  const start = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
  box.focus();
  box.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
  // Long lines wrap, so a hidden copy that holds the text above measures how far down the line is.
  const ruler = box.cloneNode() as HTMLTextAreaElement;
  ruler.value = box.value.slice(0, start);
  ruler.style.cssText = `position: absolute; visibility: hidden; flex: none; min-height: 0; height: 0; width: ${box.offsetWidth}px`;
  box.after(ruler);
  box.scrollTop = ruler.scrollHeight - box.clientHeight / 2;
  ruler.remove();
}
