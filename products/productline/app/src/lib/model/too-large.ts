/** How long a model's text is, where it is long enough to stop the page for seconds. */
export interface Large {
  lines: number;
  bytes: number;
}

// The browser's own text box takes about a second from here on, and longer with each line (#401).
const LINES = 8_000;
const BYTES = 400_000;

/** The size of a text that is too large to open without a question, else null. */
export function tooLarge(text: string): Large | null {
  const large = { lines: text.split("\n").length, bytes: new Blob([text]).size };
  return large.lines > LINES || large.bytes > BYTES ? large : null;
}

/** The size in words, rounded: "30,600 lines" and "1.4 MB". */
export const inWords = ({ lines, bytes }: Large) => ({
  lines: `${Number(lines.toPrecision(3)).toLocaleString("en")} ${lines === 1 ? "line" : "lines"}`,
  size: bytes < 100_000 ? `${Math.round(bytes / 1000)} kB` : `${(bytes / 1_000_000).toPrecision(2)} MB`,
});
