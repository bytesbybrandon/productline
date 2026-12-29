// The tokens file's part of frontline's docs page (spec 077): what each name changes, and small files with the engine's answers to them.
// Apart from frontline-docs.ts, so the page loads the design's code only after it is drawn. Pure and type-strippable, as that file is.
import { TOKENS, readTokens, setBy } from "./frontline-design.ts";

/** The commands of the tokens file's section; the test runs each one. */
export const TOKEN_COMMANDS = ["npx -y frontline-axi tokens -o tokens.json", "npx -y frontline-axi tokens tokens.json", "npx -y frontline-axi design model.dsl -o design.html --tokens tokens.json"];

/** What each name changes on a screen. The engine owns the names, their kinds, plain values and limits; the test holds this list to the engine's. */
export const CHANGES: Record<string, string> = {
  "color.canvas": "The page behind the cards.",
  "color.surface": "The cards, and the fields people type in.",
  "color.text": "The text, on the cards and on the page.",
  "color.muted": "Quiet text, such as table heads and notes, and the line around a field.",
  "color.border": "The lines around cards, between table rows and under the top bar.",
  "color.accent": "The buttons.",
  "color.on-accent": "The text on a button.",
  "color.nav": "The bar at the top, with the links to other screens.",
  "color.on-nav": "The text in the top bar.",
  "color.danger": "The text of a refusal, such as \"Someone else has this tool\".",
  "color.danger-soft": "The box behind a refusal.",
  "font.body": "The font of all text but the titles.",
  "font.body-size": "The size of normal text, and of what people type.",
  "font.body-weight": "How bold normal text is.",
  "font.strong-weight": "How bold buttons, field names and table heads are.",
  "font.small-size": "The size of field names, table heads and notes.",
  "font.line-height": "The room between lines of text; 1.5 is one and a half times the text's size.",
  "font.heading": "The font of the titles.",
  "font.heading-weight": "How bold the titles are.",
  "font.title-size": "The size of the screen's title.",
  "font.section-size": "The size of each card's title.",
  "font.title-spacing": "The room between the letters of the screen's title; below 0 brings them closer.",
  "radius.control": "How round the corners of buttons and fields are.",
  "radius.card": "How round the corners of cards are.",
  "border.width": "How thick the lines are. Buttons and fields keep at least 1px.",
  "shadow.card": "The shadow under a card.",
  "size.control": "How high buttons and fields are at least.",
  "size.content": "How wide the content of a screen can get.",
  "space.unit": "The room in and between cards. The other gaps grow and shrink with it.",
};

/** Each kind of value in plain words, with one way to write it. `name` is the token the test tries it on. */
export const KINDS: Record<string, { title: string; write: string; about: string; name: string }> = {
  color: { title: "Color", write: '"#0a6349"', about: "A # and six digits, as color pickers show it.", name: "color.accent" },
  fontFamily: { title: "Font", write: '["Inter", "sans-serif"]', about: "The font you want first, then what to use without it.", name: "font.body" },
  dimension: { title: "Size", write: '"16px"', about: "In `px` or `rem`; `1rem` is 16px.", name: "font.body-size" },
  fontWeight: { title: "Weight", write: "600", about: "400 is normal and 700 is bold. The words `\"normal\"` and `\"bold\"` work too.", name: "font.body-weight" },
  number: { title: "Number", write: "1.5", about: "With no unit and no quotes.", name: "font.line-height" },
  shadow: { title: "Shadow", write: '{ "color": "#c9ced6", "offsetX": "0px", "offsetY": "2px", "blur": "8px", "spread": "0px" }', about: "How far it moves right and down, how soft it is and how much it grows. `\"none\"` takes it away.", name: "shadow.card" },
};

/** A tokens file of these names, as a person would write it by hand. */
const fileOf = (values: Record<string, string>) => {
  const groups = [...new Set(Object.keys(values).map((n) => n.split(".")[0]))];
  const group = (g: string) => Object.entries(values).filter(([n]) => n.startsWith(`${g}.`)).map(([n, v]) => `    "${n.split(".")[1]}": { "$value": ${v} }`).join(",\n");
  return `{\n${groups.map((g) => `  "${g}": {\n${group(g)}\n  }`).join(",\n")}\n}`;
};

export const SMALLEST = fileOf({ "color.accent": '"#0a6349"' });
export const ALIASED = fileOf({ "brand.green": '"#0a6349"', "color.accent": '"{brand.green}"' });

/** What frontline says about a file, in the words the app and the command line use. */
export const saidOf = (file: string): string => {
  const read = readTokens(file);
  return read.ok ? setBy(read) : read.problems.map((p) => p.message).join(" ");
};

/** The files that go a little wrong, each with what the page adds to frontline's own answer. */
export const CASES = [
  { title: "A mistake", file: fileOf({ "color.accent": '"green"' }), note: "Every mistake is listed at once. Until they are fixed, the app keeps the last look that worked, and the command line writes no page." },
  { title: "Text that is hard to read", file: fileOf({ "color.accent": '"#ffd166"' }), note: "White text on this yellow button would be hard to read, with a contrast under 4.5 to 1. frontline draws it in black or white, the one that reads better." },
  { title: "A name frontline does not know", file: fileOf({ "color.accent": '"#0a6349"', "color.button": '"#0a6349"' }), note: "The name is counted and changes nothing, so a file from another tool can hold more than frontline reads." },
  { title: "A font that is not installed", file: fileOf({ "font.body": '["Inter"]' }), note: "frontline names the font and never loads it. A reader who does not have it sees the next one in the list, or the system's own font." },
];

/** The kind of a name in plain words, with its limits. */
const kindOf = (kind: string, range?: [number, number]) => KINDS[kind].title + (range ? `, ${range[0]} to ${range[1]}${kind === "dimension" ? "px" : ""}` : "");
/** Every name a file can set, in the engine's order. */
export const NAMES = (TOKENS as [string, string, string, string, [number, number]?][]).map(([name, kind, plain, , range]) => ({ name, changes: CHANGES[name], kind: kindOf(kind, range), plain }));
