// Editing a tokens file's text in the app. Pure and type-strippable, so test/frontline-tokens.test.js runs it in node.

/** Where a member of an object is in the text: the space before its name, and its value. */
interface Member { gap: string; from: number; to: number }

/** The member `key` of the object that opens at `open`, and its last member. As in JSON.parse, the last of two with one name counts. */
function members(text: string, open: number, key: string): { found?: Member; last?: Member } {
  // A name with its colon, a string, a mark, or a number or word.
  const part = /("[^"\\]*(?:\\.[^"\\]*)*")(\s*:\s*)?|[{}[\],]|[^\s{}[\],"]+/g;
  part.lastIndex = open + 1;
  let [depth, end, found, last]: [number, number, Member | undefined, Member | undefined] = [1, open + 1, undefined, undefined];
  for (let m = part.exec(text); m && depth > 0; m = part.exec(text)) {
    if (depth === 1 && m[2]) {
      last = { gap: text.slice(end, m.index), from: part.lastIndex, to: part.lastIndex };
      if (JSON.parse(m[1]) === key) found = last;
    }
    if ("{[".includes(m[0])) depth++;
    if ("}]".includes(m[0])) depth--;
    end = part.lastIndex;
    if (last && depth > 0 && !(depth === 1 && m[0] === ",")) last.to = end;
  }
  return { found, last };
}

/**
 * The file's text with one color set, and every other character as it was. `name` is one of frontline's, such as "color.accent", and `set`
 * the group that holds its names, if any. The text must be a file that readTokens accepts.
 */
export function withColor(text: string, set: string | null, name: string, hex: string): string {
  const path = [...(set === null ? [] : [set]), ...name.split("."), "$value"];
  let open = text.indexOf("{");
  for (const [i, key] of path.entries()) {
    const { found, last } = members(text, open, key);
    if (found && i < path.length - 1 && text[found.from] === "{") {
      open = found.from;
      continue;
    }
    const value = path.slice(i + 1).reduceRight((v, k) => `{ ${JSON.stringify(k)}: ${v} }`, JSON.stringify(hex));
    if (found) return text.slice(0, found.from) + value + text.slice(found.to);
    const member = `${JSON.stringify(key)}: ${value}`;
    return last ? `${text.slice(0, last.to)},${last.gap}${member}${text.slice(last.to)}` : `${text.slice(0, open + 1)} ${member} ${text.slice(open + 1).trimStart()}`;
  }
  return text;
}
