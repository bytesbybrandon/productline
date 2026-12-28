// Editing a tokens file's text in the app. Pure and type-strippable, so test/frontline-tokens.test.js runs it in node.

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Group = { [key: string]: Json };
const isGroup = (v: Json | undefined): v is Group => typeof v === "object" && v !== null && !Array.isArray(v);

/** A value on one line. */
function line(v: Json): string {
  if (Array.isArray(v)) return `[${v.map(line).join(", ")}]`;
  if (!isGroup(v)) return JSON.stringify(v);
  const entries = Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${line(x)}`);
  return entries.length ? `{ ${entries.join(", ")} }` : "{}";
}

/** One token a line, as frontline's starter file is written. */
function lay(v: Json, pad = ""): string {
  if (!isGroup(v) || "$value" in v || !Object.keys(v).length) return line(v);
  const inner = `${pad}  `;
  return `{\n${Object.entries(v).map(([k, x]) => `${inner}${JSON.stringify(k)}: ${lay(x, inner)}`).join(",\n")}\n${pad}}`;
}

const child = (at: Group, key: string): Group => {
  if (!Object.keys(at).includes(key) || !isGroup(at[key])) at[key] = {};
  return at[key] as Group;
};

/**
 * The file's text with one color set. `name` is one of frontline's, such as "color.accent", and `set` the group that holds its names, if any.
 * The text must be a file that readTokens accepts.
 */
export function withColor(text: string, set: string | null, name: string, hex: string): string {
  const file = JSON.parse(text.replace(/^\uFEFF/, "")) as Group;
  const [group, key] = name.split(".");
  const token = child(child(set === null ? file : child(file, set), group), key);
  token.$value = hex;
  return `${lay(file)}\n`;
}
