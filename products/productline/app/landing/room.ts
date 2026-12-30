// The Room (spec 094 FR-015 to FR-019): eight names of the billing example as blocks, with a wall for Model and for Architecture and a floor for Screens.
// It has no perspective, so every face is a parallelogram: one transform draws a face with its words on a 2D canvas.
// test/landing.test.ts checks the names here against what the engines read in the example.

type Kind = "command" | "event" | "view" | "worker";
interface Block { id: string; kind: Kind; x: number; y: number; z: number; top?: string[] }
type Point = readonly [x: number, y: number];
type Spot = readonly [x: number, y: number, z: number];

// The size of a block, and from the middle of the room to each wall and to the floor. x is time, y is a block's kind, z is where it runs.
const [W, H, D] = [280, 104, 260];
const HALF = 460;
const TALL = 400;
const FAR = 6000; // past every edge of the canvas
const TIER: Record<Kind, number> = { command: -205, event: -50, view: 105, worker: 260 };
// What a block is in the model, how it runs, and its color.
const KIND: Record<Kind, [seen: string, runs: string, color: string]> = {
  command: ["command", "handler", "#86b3ff"],
  event: ["event", "stored fact", "#ffd400"],
  view: ["read model", "table", "#63d69f"],
  worker: ["automation", "worker", "#f4f5f8"],
};
const NAME = "openInvoice";
/** Each block, with the fields that its part of a screen shows on its top. */
export const BLOCKS: Block[] = ([
  [NAME, "command", -290, -165, ["Account", "Amount"]],
  ["refundInvoice", "command", 0, 165, ["Amount"]],
  ["invoice-opened", "event", -180, -165],
  ["invoice-refunded", "event", 200, 165],
  ["OverdueInvoices", "view", 20, -165, ["Invoice", "Days late"]],
  ["InvoiceStatus", "view", 310, 165, ["State"]],
  ["mailer", "worker", -120, -165],
  ["reminder-sender", "worker", 180, 165],
] as [string, Kind, number, number, string[]?][]).map(([id, kind, x, z, top]) => ({ id, kind, x, y: TIER[kind], z, top }));
const CHOSEN = BLOCKS[0];
/** Each screen on the floor: its name, a note, and its place. */
export const PAGES: [name: string, note: string, x: number, z: number, wide: number, deep: number][] = [
  ["InvoicesPage", "Customer", -437, -357, 294, 329],
  ["OverdueInvoicesScreen", "suggested", -127, -357, 294, 329],
  ["InvoiceStatusScreen", "Admin, suggested", -147, -27, 604, 329],
];
/** The services on Architecture's wall, each round the blocks of one kind. */
export const SERVICES: [name: string, kind: Kind][] = [["API Server", "command"], ["Event Store", "event"]];

const over = (kind: Kind) => TIER[kind] - H / 2 - 3;
const under = (kind: Kind) => TIER[kind] + H / 2;
// The arrows on the two walls; the last of the model's is time.
export const MODEL: Point[][] = [
  [[-235, under("command")], [-235, over("event")]],
  [[100, under("command")], [100, over("event")]],
  [[-85, under("event")], [-85, over("view")]],
  [[-60, under("event")], [-60, under("event") + 24], [200, under("event") + 24], [200, over("view")]],
  [[270, under("event")], [270, over("view")]],
  [[-200, under("event")], [-200, over("worker")]],
  [[110, under("view")], [110, over("worker")]],
  [[-415, 352], [415, 352]],
];
export const ARCHITECTURE: Point[][] = [
  [[-165, -340], [-165, -292]],
  [[165, -340], [165, -292]],
  [[0, TIER.command + 62], [0, TIER.event - 83]],
  [[-165, TIER.event + 62], [-165, over("view")]],
  [[165, TIER.event + 62], [165, over("view")]],
  [[-165, under("view")], [-165, under("view") + 24], [165, under("view") + 24], [165, over("worker")]],
  [[-305, TIER.event], [-370, TIER.event], [-370, TIER.worker], [-298, TIER.worker]],
];

const MONO = '"IBM Plex Mono", ui-monospace, monospace';
const DISPLAY = '"Archivo", system-ui, sans-serif';
const SANS = '"IBM Plex Sans", system-ui, sans-serif';

const VIEWS = { Corner: [45, -32], Model: [0, 0], Architecture: [90, 0], Screens: [0, -90] } as const;
export type View = keyof typeof VIEWS;
/** Where the room is looked at from: its turn and tilt in degrees, the scale, and the point in the middle of the canvas; and how much of Architecture is on its wall, from 0 to 1. */
interface Camera { turn: number; tilt: number; scale: number; x: number; y: number; full: number }
/** What a page says about the room: the block it is about, as it is called and runs there, and whether Architecture's wall is blank. */
export interface About { id?: string; name?: string; runs?: string; blank?: boolean; says?: string }

/** Where the room's three directions go on the canvas. */
function axes(turn: number, tilt: number) {
  const [t, l] = [(turn * Math.PI) / 180, (tilt * Math.PI) / 180];
  const [ct, st, cl, sl] = [Math.cos(t), Math.sin(t), Math.cos(l), Math.sin(l)];
  return { ct, st, cl, sl, x: [ct, st * sl], y: [0, cl], z: [st, -ct * sl] };
}

/** The camera that shows the whole room in a place of this size. A strip is too low for that, so it shows the names on the walls and lets the bottom go. */
function look(view: View, width: number, height: number, below: number, strip: boolean): Omit<Camera, "full"> {
  const [turn, tilt] = VIEWS[view];
  const a = axes(turn, tilt);
  const at = (x: number, y: number, z: number): Point => [x * a.x[0] + z * a.z[0], x * a.x[1] + y * a.y[1] + z * a.z[1]];
  const points: Point[] = [at(-440, -TALL, -HALF), at(HALF, -TALL, -440), at(-440, TALL, 305)];
  for (const b of BLOCKS) for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) points.push(at(b.x + (i * W) / 2, b.y + (j * H) / 2, b.z + (k * D) / 2));
  if (view === "Model" || view === "Architecture") points.push(at(440, 372, -HALF), at(HALF, 0, 440));
  if (view === "Screens") points.push(at(0, 0, -450));
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (strip) {
    const scale = Math.min((width * 0.96) / (right - left), height / 600);
    return { turn, tilt, scale, x: (left + right) / 2, y: top + (height / 2 - 6) / scale };
  }
  const scale = Math.min((width * 0.96) / (right - left), ((height - below) * 0.94) / (bottom - top), 0.95);
  return { turn, tilt, scale, x: (left + right) / 2, y: (top + bottom) / 2 + below / 2 / scale };
}

/** The page's own colors, so the walls follow the app's light and dark. */
function colors() {
  const css = getComputedStyle(document.documentElement);
  const get = (name: string) => css.getPropertyValue(name).trim();
  const [ink, soft] = [get("--ink"), get("--soft")];
  return {
    model: { ground: get("--night"), soft, ink },
    architecture: { ground: get("--al-paper"), soft: get("--al-ink-soft"), ink: get("--al-ink") },
    screens: { ground: get("--board"), soft, ink },
    grid: get("--al-grid-major"), box: get("--al-node-bg"), edge: get("--al-node-border"), corner: get("--rule"), print: get("--print"), ring: get("--ring"),
  };
}

/**
 * Draws the room: the walls that the camera sees, the threads of the chosen block, and the blocks from back to front.
 *
 * # Performance & Risk Budget
 * - Tier: P1 (run on each frame while the room turns)
 * - Complexity: O(B log B) where B = blocks, which are 8
 * - Cyclomatic Complexity (CC): 14 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured; e2e-productline/room.spec.ts turns it to every view; target >= 70%
 * - CRAP Score: 14.0 at full coverage; threshold <= 25
 * - Caching: none
 */
function draw(canvas: HTMLCanvasElement, g: CanvasRenderingContext2D, camera: Camera, color: ReturnType<typeof colors>, { block: marked, name, runs: runsAs }: { block: Block; name: string; runs?: string }, human: (name: string) => string, ratio = Math.min(devicePixelRatio, 2)) {
  const { scale, full } = camera;
  const a = axes(camera.turn, camera.tilt);
  const [width, height] = [canvas.clientWidth, canvas.clientHeight];
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const named = (b: Block) => (b === marked ? name : b.id);

  const at = ([x, y, z]: Spot): Point => [width / 2 + scale * (x * a.x[0] + z * a.z[0] - camera.x), height / 2 + scale * (x * a.x[1] + y * a.y[1] + z * a.z[1] - camera.y)];
  /** What is drawn next lies in the plane of two directions, from `origin`. */
  const plane = (across: "x" | "z", down: "y" | "z", origin: Spot) => {
    const [x, y] = at(origin);
    const s = ratio * scale;
    g.setTransform(s * a[across][0], s * a[across][1], s * a[down][0], s * a[down][1], ratio * x, ratio * y);
  };
  const flat = () => g.setTransform(ratio, 0, 0, ratio, 0, 0);
  const word = (text: string, x: number, y: number, size: number, fill: string, { font = MONO, weight = 400, right = false, wide }: { font?: string; weight?: number; right?: boolean; wide?: number } = {}) => {
    if (size * scale < 3.5) return; // too small to read
    g.font = `${weight} ${size}px ${font}`;
    g.fillStyle = fill;
    g.textAlign = right ? "right" : "left";
    g.fillText(text, x, y, wide);
  };
  const rect = (x: number, y: number, w: number, h: number, fill: string | null, stroke?: string, line = 2.5) => {
    if (fill) { g.fillStyle = fill; g.fillRect(x, y, w, h); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = line; g.strokeRect(x, y, w, h); }
  };
  /** The places of the blocks on a wall, with the chosen one framed. */
  const prints = (blocks: Block[], along: "x" | "z", down: "y" | "z", w: number, h: number, fill: string, ring: string) => {
    for (const b of blocks) rect(b[along] - w / 2, b[down] - h / 2, w, h, fill, b === marked ? ring : undefined, 6);
  };
  const arrows = (lines: Point[][], stroke: string) => {
    g.strokeStyle = g.fillStyle = stroke;
    g.lineWidth = 2.5;
    for (const line of lines) {
      g.beginPath();
      for (const [x, y] of line) g.lineTo(x, y);
      g.stroke();
      const [[fromX, fromY], [x, y]] = line.slice(-2);
      const [p, q] = [Math.sign(x - fromX), Math.sign(y - fromY)];
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - p * 14 - q * 7, y - q * 14 - p * 7);
      g.lineTo(x - p * 14 + q * 7, y - q * 14 + p * 7);
      g.fill();
    }
  };
  const title = (text: string, question: string, y: number, { ink, soft }: { ink: string; soft: string }) => {
    word(text, -440, y, 58, ink, { font: DISPLAY, weight: 720 });
    word(question, 440, y - 5, 30, soft, { font: DISPLAY, right: true });
  };

  const modelWall = () => {
    const { ground, soft } = color.model;
    plane("x", "y", [0, 0, -HALF]);
    rect(-FAR, -FAR, FAR + HALF, FAR + TALL, ground);
    title("Model", "What does it do?", -340, color.model);
    prints(BLOCKS, "x", "y", W, H, color.print, color.ring);
    arrows(MODEL, soft);
    word("first", -415, 380, 22, soft);
    word("later", 415, 380, 22, soft, { right: true });
  };
  const architectureWall = () => {
    const { ground, soft } = color.architecture;
    plane("z", "y", [HALF, 0, 0]);
    rect(-HALF, -FAR, FAR, FAR + TALL, ground);
    if (!full) return;
    g.globalAlpha = full;
    g.strokeStyle = color.grid;
    g.lineWidth = 1.5;
    g.beginPath();
    for (let i = -HALF; i < 2400; i += 92) { g.moveTo(i, -2400); g.lineTo(i, TALL); }
    for (let i = -2360; i < TALL; i += 92) { g.moveTo(-HALF, i); g.lineTo(2400, i); }
    g.stroke();
    title("Architecture", "How does it run?", -350, color.architecture);
    for (const [service, kind] of SERVICES) {
      rect(-305, TIER[kind] - 81, 610, 143, color.box, color.edge);
      word(service, -293, TIER[kind] - 59, 20, soft, { weight: 600 });
    }
    word("Customer", -150, -312, 22, soft);
    word("Admin", 180, -312, 22, soft);
    prints(BLOCKS, "z", "y", D, H, color.print, color.ring);
    arrows(ARCHITECTURE, soft);
    g.globalAlpha = 1;
  };
  const screensFloor = () => {
    plane("x", "z", [0, TALL, 0]);
    rect(-FAR, -HALF, FAR + HALF, FAR, color.screens.ground);
    title("Screens", "What do people see?", -385, color.screens);
    // A screen looks the same in light and dark, as in the app.
    for (const [page, note, x, z, wide, deep] of PAGES) {
      rect(x, z, wide, deep, "#f2f5f3");
      rect(x, z, wide, 62, "#0f2a20");
      word(page, x + 14, z + 27, 20, "#fff", { weight: 600, wide: wide - 28 });
      word(note, x + 14, z + 50, 17, "#e6f0eb");
    }
    prints(BLOCKS.filter((b) => b.top), "x", "z", W, D, "rgb(0 0 0 / 0.1)", "#1746a8");
  };
  const segment = (from: Spot, to: Spot, stroke: string, line: number) => {
    flat();
    g.strokeStyle = stroke;
    g.lineWidth = line;
    g.beginPath();
    g.moveTo(...at(from));
    g.lineTo(...at(to));
    g.stroke();
  };
  /** The part of a screen that a command or a read model is. */
  const form = (b: Block, fields: string[]) => {
    const label = human(named(b));
    const command = b.kind === "command";
    word(label, 16, 36, 26, "#12231c", { font: SANS, weight: 600, wide: W - 32 });
    fields.forEach((field, i) => {
      const y = 66 + i * 62;
      word(field, 16, y, 20, "#12231c", { font: SANS, weight: 600 });
      if (command) rect(16, y + 8, W - 32, 30, null, "#4d6058", 1.5);
      else rect(16, y + 12, i ? 70 : 120, 14, "#c9d5cf");
    });
    if (!command) return;
    rect(16, D - 50, 176, 38, "#0a6349");
    word(label, 28, D - 24, 20, "#fff", { font: SANS, weight: 600, wide: 152 });
  };
  const block = (b: Block) => {
    const [seen, runs, front] = KIND[b.kind];
    const event = b.kind === "event";
    const [left, top, near, back] = [b.x - W / 2, b.y - H / 2, b.z + D / 2, b.z - D / 2];
    if (a.sl < -0.01) {
      plane("x", "z", [left, top, back]);
      rect(0, 0, W, D, b.top ? "#fff" : event ? "#ffe566" : "#dfe4ee", "#15171c", 2);
      if (b.top) form(b, b.top);
    }
    if (a.st > 0.01) {
      const ink = event ? "#0b0f1c" : "#fff";
      plane("z", "y", [left, top, back]);
      rect(0, 0, D, H, event ? "#e0b900" : "#0f3789", event ? "#0b0f1c" : "#cfe0ff", 2);
      const alpha = g.globalAlpha;
      g.globalAlpha = alpha * full;
      word(named(b), 14, 50, 26, ink, { weight: 600, wide: D - 28 });
      word((b === marked && runsAs) || runs, 14, 80, 21, ink);
      g.globalAlpha = alpha;
    }
    if (a.ct > 0.01) {
      plane("x", "y", [left, top, near]);
      rect(0, 0, W, H, front, "#0b0f1c", 2);
      word(named(b), 14, 50, 26, "#0b0f1c", { weight: 600, wide: W - 28 });
      word(seen, 14, 80, 21, "#0b0f1c");
    }
  };
  /** The outline of the chosen block, which has six corners from here. */
  const outline = ({ x, y, z }: Block) => {
    const [left, right, top, bottom, near, back] = [x - W / 2, x + W / 2, y - H / 2, y + H / 2, z + D / 2, z - D / 2];
    flat();
    g.lineJoin = "round";
    g.strokeStyle = a.ct > 0.02 ? color.ring : KIND.event[2]; // the blocks on Architecture's side are as dark as the ring
    g.lineWidth = 3;
    g.beginPath();
    for (const corner of [[left, top, back], [right, top, back], [right, top, near], [right, bottom, near], [left, bottom, near], [left, bottom, back]] as Spot[]) g.lineTo(...at(corner));
    g.closePath();
    g.stroke();
  };

  g.setTransform(1, 0, 0, 1, 0, 0);
  rect(0, 0, canvas.width, canvas.height, color.model.ground);
  if (a.ct * a.cl > 0.01) modelWall();
  if (a.st * a.cl > 0.01) architectureWall();
  if (a.sl < -0.01) screensFloor();
  const foot: Spot = [HALF, TALL, -HALF];
  for (const end of [[HALF, -FAR, -HALF], [-FAR, TALL, -HALF], [HALF, TALL, FAR]] as Spot[]) segment(foot, end, color.corner, 1);

  // The threads are behind the blocks, and only where all three sides are in view.
  const corner = Math.min(a.ct, a.st, a.cl, -a.sl) > 0.02;
  const { x, y, z } = marked;
  if (corner) for (const [wall, alpha] of [[[x, y, -HALF], 1], [[HALF, y, z], full], [[x, TALL, z], 1]] as [Spot, number][]) {
    g.globalAlpha = alpha;
    segment([x, y, z], wall, color.ring, 3);
  }

  const depth = (b: Block) => -b.x * a.st * a.cl + b.y * a.sl + b.z * a.ct * a.cl;
  // From above, what is on no screen fades out.
  const seen = 1 - Math.min(1, Math.max(0, (-camera.tilt - 42) / 34));
  for (const b of [...BLOCKS].sort((p, q) => depth(p) - depth(q))) {
    g.globalAlpha = b.top ? 1 : seen;
    if (!g.globalAlpha) continue;
    block(b);
    if (b === marked) outline(b);
  }
  g.globalAlpha = 1;
}

const TIME = 700;
const STRIPS = 24;

/** Puts the room into `box`, and returns what renames its command and what turns it. A turn that nobody asked for says how long it takes, and starts slowly too. `cut` shortens a name for a block, and `human` writes it as frontline does on a screen. */
export async function show(box: HTMLElement, name: string, cut: (name: string) => string, human: (name: string) => string) {
  const canvas = box.querySelector("canvas")!;
  const buttons = [...box.querySelectorAll("button")];
  // Where the room stands, when the canvas goes on behind the page's own words.
  const stand = box.parentElement!.querySelector(".stand");
  const g = canvas.getContext("2d");
  if (!g) throw new Error("this browser draws no canvas");
  const phone = matchMedia("(max-width: 899px)");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  // A canvas does not wait for its fonts by itself. One that fails to load leaves the next font in its list.
  await Promise.allSettled([`600 20px ${MONO}`, `400 20px ${MONO}`, `720 20px ${DISPLAY}`, `600 20px ${SANS}`].map((font) => document.fonts.load(font)));

  let view: View = "Corner";
  let color = colors();
  let about: About = {};
  let camera: Camera | undefined;
  let frame = 0;
  let late = false; // this device was slow in a turn before
  const drawOn = (to: HTMLCanvasElement, on: CanvasRenderingContext2D, ratio?: number) => {
    if (!camera) return;
    const block = BLOCKS.find((b) => b.id === about.id) ?? CHOSEN;
    draw(to, on, camera, color, { block, name: about.name ?? (block === CHOSEN ? cut(name) : block.id), runs: about.runs }, human, ratio);
  };
  // A slow device draws with fewer pixels. When the room stands still, a second canvas over the first gets the sharp picture, a strip at a time so that nothing waits for it.
  const sharp = canvas.cloneNode() as HTMLCanvasElement;
  sharp.removeAttribute("role");
  sharp.ariaHidden = "true";
  const idle = window.requestIdleCallback ?? ((run: () => void) => setTimeout(run, 16)); // Safari has none
  let picture = 0; // counts the pictures, so an old one is not finished
  function sharpen(mine: number, strip = 0) {
    if (mine !== picture) return;
    if (strip === STRIPS) { sharp.style.visibility = "visible"; return; }
    const on = sharp.getContext("2d")!;
    on.save();
    on.setTransform(1, 0, 0, 1, 0, 0);
    on.beginPath();
    on.rect(0, Math.floor((strip * sharp.height) / STRIPS), sharp.width, Math.ceil(sharp.height / STRIPS) + 1);
    on.clip();
    drawOn(sharp, on);
    on.restore();
    idle(() => sharpen(mine, strip + 1));
  }
  const paint = (moving = false) => {
    picture++;
    sharp.style.visibility = "hidden";
    drawOn(canvas, g, late ? 1 : undefined);
    if (!late || moving || devicePixelRatio <= 1) return;
    if (!sharp.isConnected) canvas.after(sharp);
    const mine = picture;
    [sharp.width, sharp.height] = [canvas.clientWidth, canvas.clientHeight].map((size) => Math.round(size * Math.min(devicePixelRatio, 2)));
    idle(() => sharpen(mine));
  };
  const target = (): Camera => {
    const full = about.blank ? 0 : 1;
    if (!stand) return { full, ...look(view, canvas.clientWidth, canvas.clientHeight, view === "Corner" || phone.matches ? 0 : 72, phone.matches) }; // the buttons stand under a flat wall
    const [all, own] = [canvas.getBoundingClientRect(), stand.getBoundingClientRect()];
    const to = look(view, own.width, own.height, 0, false);
    const off = (from: number, size: number, ownFrom: number, ownSize: number) => (ownFrom + ownSize / 2 - from - size / 2) / to.scale;
    return { ...to, full, x: to.x - off(all.left, all.width, own.left, own.width), y: to.y - off(all.top, all.height, own.top, own.height) };
  };
  const stay = () => { cancelAnimationFrame(frame); camera = target(); paint(); };
  const tell = () => canvas.setAttribute("aria-label", about.says ?? `The billing example as a room of blocks. ${name} records a fact on the Model wall, is part of the API Server on the Architecture wall, and is a form on the Screens floor.`);
  function turn(to: View, time?: number) {
    view = to;
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.textContent === to));
    if (calm.matches || !camera) return stay();
    cancelAnimationFrame(frame);
    const [from, end] = [camera, target()];
    let start: number | undefined;
    let last = Infinity;
    const step = (now: number) => {
      start ??= now;
      const part = Math.min(1, (now - start) / (time ?? TIME));
      const eased = time ? part * part * (3 - 2 * part) : 1 - (1 - part) ** 3;
      const between = (key: keyof Camera) => from[key] + (end[key] - from[key]) * eased;
      camera = part === 1 ? end : { turn: between("turn"), tilt: between("tilt"), scale: between("scale"), x: between("x"), y: between("y"), full: between("full") };
      // Filling the pixels takes most of a frame.
      late ||= now - last > 25;
      last = now;
      paint(part < 1);
      if (part < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }
  buttons.forEach((button, i) => {
    button.addEventListener("click", () => turn(button.textContent as View));
    button.addEventListener("keydown", (e) => {
      const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!by) return;
      e.preventDefault();
      const next = buttons[(i + by + buttons.length) % buttons.length];
      next.focus();
      next.click();
    });
  });
  tell();
  new ResizeObserver(stay).observe(canvas);
  new MutationObserver(() => { color = colors(); paint(); }).observe(document.documentElement, { attributeFilter: ["data-mode"] });
  /** Shows what a part of a page says. The next turn takes the blank wall with it. */
  const tellAbout = (to: About) => { about = to; tell(); paint(); };
  return { turn, about: tellAbout, rename: (to: string) => { name = to; tell(); paint(); } };
}
