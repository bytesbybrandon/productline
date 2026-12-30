// The words of productline's app. The parts it shares with eventline's take theirs from here; vite.config.ts puts
// eventline-words.ts in this file's place in the build of that app (spec 099).
export const APP = "productline";
/** The name in its two colours, and what its link to the start is called. */
export const WORDMARK: [string, string] = ["product", "line"];
export const HOME = "productline home";
/** Where that link leads when it leaves the app. */
export const HOME_HREF: string | null = null;
export const DOCS_HREF = `${__SITE_BASE__}docs/`;
/** The app shows a record's model and none of its other parts, and sends none of them (spec 099 FR-003, FR-004, FR-007). */
export const MODEL_ONLY: boolean = false;
/** The app opens and saves practice attempts; the other one leads to it (spec 099, practice). */
export const ATTEMPTS: boolean = false;
/** Why an address opened nothing, and a record was not changed. */
export const NOT_HERE = "it is a practice attempt, or it is not saved in this browser";
export const WHY_PRACTICE = "it is a practice attempt";
/** A key under which another app noted the model it had open last, for a browser that never opened this one (spec 099 FR-011). */
export const LAST_NOTED: string | null = null;
/** A display choice that the app at this address kept before this one, for a browser that has not chosen here (spec 099). */
export const CHOSEN_BEFORE = (_name: string, _get: (key: string) => string | null): string | null => null;
/** A page that opens a #play= link of any size (spec 099 FR-012). */
export const BIG_LINKS: string | null = null;
/** What a saved record is called; the plural adds an s. */
export const THING = "project";
export const THINGS = "Projects";
/** The file to keep or to send. */
export const FILE = "project file";
export const FILE_BUTTON = "Project file";
export const ZIP = "productline-projects.zip";
export const DROP = "Drop project files, or .dsl and .arch files, to open them as new projects";
/** What saved or made something that this version cannot read. */
export const NEWER = "a newer productline";
/** Why a file does not open, where that depends on what the app opens. */
export const WRONG_FILE = {
  "arch-alone": "a .arch file opens with the .dsl file of the same name",
  unreadable: "it is not a project file, a .dsl or .arch file, or archline's file",
  "archline-refused": "archline cannot open it",
};
// Spec 086 FR-020: a tokens file is for the screens in sight, and never changes a side that is not.
export const TOKENS = {
  away: "it is a design tokens file. Open Screens in a project you can change, and drop it there",
  many: "a project has one tokens file. Drop one of them alone",
  mixed: "it is a design tokens file. Drop it alone, once the project it is for is open",
};
