import { KIND_LABELS, type Reason, type View } from "@/lib/archline";

// What the Trace panel shows of a box, in words: the panel writes them, and the page's live region says them when a box is pressed.

type Node = View["nodes"][number];

export const kindWords = (n: Node) => n.detail ?? KIND_LABELS[n.kind] ?? n.kind;

/** What follows the statement in a reason. */
export const afterStatement = ({ why, line, more, note }: Reason) =>
  `${line ? `, line ${line}` : ""}${more ? `, and ${more} more ${more === 1 ? "line" : "lines"}` : ""}${note ? `: ${note}` : ""}${why.endsWith(".") ? "" : "."}`;

/** What follows a name of the model whose boxes are lit. */
export const representedBy = (count: number) => ` is represented by ${count} node${count === 1 ? "" : "s"}, highlighted below and in the diagram.`;

const whyHere = (n: Node) =>
  n.reasons ? `Why it is here: ${n.reasons.map((r) => `${r.why}${r.statement ? ` ${r.statement}` : ""}${afterStatement(r)}`).join(" ")}` : n.sourceRefs.length ? `Stands for ${n.sourceRefs.join(", ")}.` : "";

/** A pressed box, and the name whose boxes are lit; empty when nothing is chosen. */
export const pressedWords = (node: Node | undefined, ref: string | null, lit: number) =>
  [node && `${node.label}, ${kindWords(node)}.`, node && whyHere(node), ref && `${ref}${representedBy(lit)}`].filter(Boolean).join(" ");
