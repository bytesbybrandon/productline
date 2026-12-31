// Type declarations for productline's project store (the workspace package productline-project, plain JavaScript):
// only what src/lib/project.ts re-exports (spec 071 research R10).
declare module "productline-project" {
  type ArchDocument = import("archline-axi").ArchDocument;

  export interface TimelineEntry {
    id: string;
    [key: string]: unknown;
  }
  export interface ArchitecturePart {
    on: boolean;
    rev: number;
    text: string;
    positions?: Record<string, { x: number; y: number }>;
    timeline?: TimelineEntry[];
  }
  /** Spec 086: whether the side is shown, and the design tokens file as it was given. */
  export interface ScreensPart {
    on: boolean;
    tokens?: string;
    /** Goes up by one with each change of `tokens`, removing it included; missing means 0. */
    rev?: number;
  }
  export interface ProjectPart {
    v: number;
    architecture?: ArchitecturePart;
    screens?: ScreensPart;
    drawn?: string;
    [key: string]: unknown;
  }
  /** A practice attempt, as eventline's practice.js makes it. */
  export type Practice = import("eventline-app/practice").Practice;
  export interface ProjectRecord {
    id: string;
    name: string;
    text: string;
    rev: number;
    createdAt: number;
    updatedAt: number;
    project?: ProjectPart;
    practice?: Practice;
    [key: string]: unknown;
  }
  export type Part = "model" | "architecture" | "screens" | "positions";
  export type Failure =
    | { ok: false; reason: "storage" | "deleted" | "practice" | "newer" | "damaged" }
    | { ok: false; reason: "conflict"; parts: Part[]; current: ProjectRecord };
  export type WriteResult = { ok: true; record: ProjectRecord; mine?: ProjectRecord } | Failure;
  export type OpenResult =
    | { ok: true; record: ProjectRecord; readOnly: boolean; project: { ok: true } | { ok: false; reason: "newer" | "damaged" } | null }
    | Failure;
  export interface Summary {
    id: string;
    name: string;
    rev: number;
    updatedAt: number;
    practice?: ProjectRecord["practice"];
  }
  export interface Storage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
    key(index: number): string | null;
    readonly length: number;
  }
  export interface StoreDeps {
    parse: (text: string) => unknown;
    now: () => number;
    uuid: () => string;
  }
  export interface ProjectStore {
    get(id: string): ProjectRecord | null;
    list(): Summary[];
    open(id: string): OpenResult;
    create(fields: { name?: string; text: string; project?: ProjectPart; practice?: Practice }): WriteResult;
    duplicate(id: string): WriteResult;
    remove(id: string): { ok: true; restore: () => WriteResult } | Failure;
    write(base: ProjectRecord, next: ProjectRecord): WriteResult;
    practise(id: string, change: (practice: Practice) => Practice | null): WriteResult;
    lost(base: ProjectRecord, heard?: ProjectRecord | null): Part[];
    apply(from: ProjectRecord, to: ProjectRecord, base: ProjectRecord): WriteResult;
    keepMine(next: ProjectRecord): WriteResult;
    loadTheirs(id: string): OpenResult;
    findSame(shared: Shared): ProjectRecord | null;
    records(): ProjectRecord[];
    archlineDocument(): string | null;
    raw(id: string): string | null;
    discardProject(id: string): WriteResult;
    meta(): Record<string, unknown>;
    setMeta(fields: Record<string, unknown>): { ok: true; meta: Record<string, unknown> } | Failure;
  }
  export function createProjectStore(storage: Storage, deps: StoreDeps, options?: { attempts?: boolean }): ProjectStore;

  export interface Step {
    before: ProjectRecord;
    after: ProjectRecord;
  }
  export interface History {
    edit(before: ProjectRecord, after: ProjectRecord, held?: boolean): void;
    change(before: ProjectRecord, after: ProjectRecord): void;
    flush(): WriteResult | null;
    undo(): [ProjectRecord, ProjectRecord] | null;
    redo(): [ProjectRecord, ProjectRecord] | null;
    external(record: ProjectRecord, changedParts: Part[]): void;
    size(): number;
  }
  export function createHistory(options: {
    schedule: (fn: () => void, ms: number) => () => void;
    onEnd: (step: Step) => WriteResult;
    limit?: number;
  }): History;
  export function writeBurst(store: ProjectStore, deps: StoreDeps, drawn?: () => (string | undefined)[]): (step: Step) => WriteResult;
  export const BURST_MS: number;

  export function turnOn(record: ProjectRecord): ProjectRecord;
  export function hide(record: ProjectRecord): ProjectRecord;
  export function addScreens(record: ProjectRecord): ProjectRecord;
  export function hideScreens(record: ProjectRecord): ProjectRecord;
  export function fileBase(name: string): string;
  export function setTokens(record: ProjectRecord, tokens: string | null): ProjectRecord;
  export function screensOn(record: { project?: ProjectPart }): boolean;
  export function modelName(text: string): string;
  /** The design saved in archline's app, while there is one to bring in (spec 069 FR-038). */
  export function archlineOffer(store: ProjectStore): { name: string; fingerprint: string } | null;

  export interface Diagnostic {
    severity: string;
    rule: string;
    message: string;
    source?: { line?: number };
  }
  export type Opened =
    | { ok: true; from: "text" | "drawn"; diagnostics: Diagnostic[]; unplaced: string[]; doc: ArchDocument }
    | { ok: false; from: "text" | "drawn" | null; diagnostics: Diagnostic[] };
  export function openArchitecture(record: ProjectRecord, deps: { parse: (text: string) => unknown }): Opened | null;
  export function withoutErrors(record: ProjectRecord, deps: { parse: (text: string) => unknown }): string;
  /** A project that is not saved: what a link holds. */
  export type Shared = Pick<ProjectRecord, "name" | "text" | "project">;
  export type ReadLink =
    | { kind: "play" | "share" | "archline"; record: Shared }
    | { kind: "project"; id: string }
    | { kind: "none" }
    | { kind: "invalid"; reason?: string };
  export function readLink(hash: string, deps: { parse: (text: string) => unknown }): ReadLink;
  export function shareLink(
    record: Shared,
    deps: { parse: (text: string) => unknown; view?: string },
  ): { ok: true; hash: string; long: boolean } | { ok: false; reason: "empty" | "too-large" };
  export function translate(text: string, parse: (text: string) => unknown): { ok: true; [key: string]: unknown } | { ok: false; message: string };
}

declare module "productline-project/files" {
  type Shared = import("productline-project").Shared;
  export interface TextFile {
    name: string;
    text: string;
  }
  /** The most bytes of a .json file that is opened. */
  export const MAX_PROJECT_FILE: number;
  export function isJson(name: string): boolean;
  export function projectFile(record: Shared): TextFile;
  export function cliFiles(record: Shared): TextFile[];
  export function readFiles(
    files: TextFile[],
    deps: { parse: (text: string) => unknown },
  ): { opened: { file: string; record: Shared }[]; refused: { file: string; reason: string; message?: string }[]; tokens: string[] };
  /** `added`: the design went to a saved project with the same model; `text`: what archline cannot open (spec 069 FR-039, FR-040). */
  export type BroughtIn =
    | { ok: true; record: import("productline-project").ProjectRecord; added: boolean }
    | (import("productline-project").Failure & { text?: undefined })
    | { ok: false; reason: "archline-refused"; message: string; text: string | null };
  export function bringIn(store: import("productline-project").ProjectStore, deps: { parse: (text: string) => unknown }): BroughtIn;
  export function exportFiles(records: Shared[], folder?: string, prompts?: import("eventline-app/practice").Prompt[]): { files: TextFile[]; unreadable: string[] };
}
