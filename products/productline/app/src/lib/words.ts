// The words of productline's app. The parts it shares with eventline's take theirs from here (spec 099).
export const APP = "productline";
/** The name in its two colours, and what its link to the start is called. */
export const WORDMARK: [string, string] = ["product", "line"];
export const HOME = "productline home";
/** What a saved record is called; the plural adds an s. */
export const THING = "project";
export const THINGS = "Projects";
/** The file to keep or to send. */
export const FILE = "project file";
export const FILE_BUTTON = "Project file";
export const ZIP = "productline-projects.zip";
export const DROP = "Drop project files, or .dsl and .arch files, to open them as new projects";
/** Why a file does not open, where that depends on what the app opens. */
export const WRONG_FILE = {
  "arch-alone": "a .arch file opens with the .dsl file of the same name",
  unreadable: "it is not a project file, a .dsl or .arch file, or archline's file",
};
// Spec 086 FR-020: a tokens file is for the screens in sight, and never changes a side that is not.
export const TOKENS = {
  away: "it is a design tokens file. Open Screens in a project you can change, and drop it there",
  many: "a project has one tokens file. Drop one of them alone",
  mixed: "it is a design tokens file. Drop it alone, once the project it is for is open",
};
