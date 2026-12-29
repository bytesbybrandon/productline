import { useLayoutEffect, useRef } from "react";
import { Prose, Shell } from "@/components/frontline/docs/Example";
import { CSS, drawScreen, readTokens } from "@/lib/frontline-design";
import { ALIASED, CASES, KINDS, NAMES, SMALLEST, TOKEN_COMMANDS, saidOf } from "@/lib/frontline-docs-tokens";
import type { Shown } from "@/lib/frontline";

// The tokens file's section of the docs page (spec 077): the names, limits, answers and drawings are the engine's, the prose is typed here.

const SCREEN = "ToolPage";

/** The form of one screen, drawn by the engine. A shadow root keeps the page's own styles off it. */
function Drawn({ shown, file, label }: { shown: Shown; file: string | null; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = box.current!.shadowRoot ?? box.current!.attachShadow({ mode: "open" });
    const screen = shown.result.screens.find((s) => s.name === SCREEN)!;
    root.innerHTML = `<style>${CSS} .gen--design { padding: 1rem; }</style>${drawScreen(shown.result, { screen, theme: file === null ? null : readTokens(file).theme })}`;
    const design = root.querySelector(".gen--design")!;
    design.replaceChildren(design.querySelector(".g-part:has(.g-form)")!);
  }, [shown, file]);
  return <figure><figcaption>{label}</figcaption><div ref={box} inert /></figure>;
}

const Said = ({ file }: { file: string }) => <p>frontline says: <q>{saidOf(file)}</q></p>;

export const TokensFile = ({ shown }: { shown: Shown }) => (
  <>
    <h2 id="tokens-file">The tokens file</h2>
    <p>A tokens file holds the look of your screens: their colors, fonts, sizes and spacing. Each of those choices is called a design token. The file is plain text, in a format called JSON, and is usually named <code>tokens.json</code>. Without one, frontline draws your screens in a plain gray look. What each choice is called is in <a href="#tokens-names">the table of all {NAMES.length} names</a>.</p>

    <h3 id="tokens-smallest">The smallest file</h3>
    <p>This file makes one choice: the color of the buttons. Everything else stays plain.</p>
    <Shell label="The smallest tokens file">{SMALLEST}</Shell>
    <div className="looks">
      <Drawn shown={shown} file={null} label="Without a file" />
      <Drawn shown={shown} file={SMALLEST} label="With this file" />
    </div>
    <p>To try it, open <strong>Tokens file</strong> in the app's full design, press <strong>Write one here</strong>, and put this text in place of what is there.</p>

    <h3 id="tokens-entry">How to write an entry</h3>
    <p>Every name has two parts with a dot between them. In <code>color.accent</code>, <code>color</code> is the group and <code>accent</code> is the name inside it, and the file nests them the same way. The value goes after <code>$value</code>. Set as many names as you like; a name you leave out keeps its plain value.</p>
    <p>You may see a <code>$type</code> beside a value, such as <code>"$type": "color"</code>. frontline knows the kind of each of its names, so you can leave it out. Other design tools may need it, so the files frontline writes have it.</p>
    <p>This is the short way to write the <a href="https://www.designtokens.org/tr/2025.10/format/">W3C design tokens format</a>, version 2025.10. frontline also reads the long way, which many design tools write, such as <code>{'{ "value": 16, "unit": "px" }'}</code> for a size.</p>

    <h3 id="tokens-kinds">The kinds of value</h3>
    <table className="sum">
      <caption className="sr">The kinds of value, each with an example</caption>
      <thead><tr><th scope="col">Kind</th><th scope="col">Write it as</th></tr></thead>
      <tbody>{Object.entries(KINDS).map(([type, k]) => <tr key={type}><th scope="row">{k.title}<br /><code>{type}</code></th><td><code>{k.write}</code><br /><Prose text={k.about} /></td></tr>)}</tbody>
    </table>

    <h3 id="tokens-names">All {NAMES.length} names</h3>
    <p>A card is the box around one part of a screen, such as a form or a list.</p>
    <table className="sum sum--names">
      <caption className="sr">Every name a tokens file can set</caption>
      <thead><tr><th scope="col">Name</th><th scope="col">What it changes</th><th scope="col">Kind and limits</th><th scope="col">Plain value</th></tr></thead>
      <tbody>{NAMES.map((t) => <tr key={t.name}><th scope="row"><code>{t.name}</code></th><td>{t.changes}</td><td>{t.kind}</td><td data-label="; plain value: "><code>{t.plain}</code></td></tr>)}</tbody>
    </table>

    <h3 id="tokens-alias">Your own color names</h3>
    <p>Give a color a name of your own, and point frontline's names at it with braces. Change it once, and everything that points at it follows. This works for every kind of value and is called an alias.</p>
    <Shell label="A tokens file with an alias">{ALIASED}</Shell>
    <Said file={ALIASED} />

    <h3 id="tokens-wrong">When something is off</h3>
    {CASES.map((c) => (
      <div key={c.title} className="ex">
        <p><strong>{c.title}.</strong> {c.note}</p>
        <Shell label={`A tokens file: ${c.title.toLowerCase()}`}>{c.file}</Shell>
        <Said file={c.file} />
      </div>
    ))}

    <h3 id="tokens-start">A file with every name</h3>
    <p>In the app, <strong>Write one here</strong> starts with all {NAMES.length} names and their plain values, ready to change. In a terminal, the first command writes the same file, the second checks it after you change it, and the third draws your model in its look.</p>
    <Shell label="Commands for a tokens file">{TOKEN_COMMANDS.join("\n")}</Shell>
  </>
);
