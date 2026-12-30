// Stands in productline's build for eventline's Mermaid and DOT writers, lib/diagram/export.js: the page only draws SVG, and they are 1 kB of the drawing's script.
const no = () => {
  throw new Error("productline's build has no Mermaid or DOT");
};
export { no as toMermaid, no as toDot };
