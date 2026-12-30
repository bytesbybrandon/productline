// The words of eventline's app, in the place of words.ts, which says what each is (spec 099).
export const APP = "eventline";
export const WORDMARK: [string, string] = ["event", "line"];
export const HOME = "eventline home";
export const HOME_HREF: string | null = __EVENTLINE_BASE__;
export const DOCS_HREF = `${__EVENTLINE_BASE__}docs/`;
export const MODEL_ONLY: boolean = true;
export const LAST_NOTED: string | null = "eventline.app.v1.meta";
export const BIG_LINKS: string | null = __EVENTLINE_BASE__;
export const THING = "model";
export const THINGS = "Models";
export const FILE = "model file";
export const FILE_BUTTON = "Model file";
export const ZIP = "eventline-models.zip";
export const DROP = "Drop .dsl files or model files to open them as new models";
const OPENS = "this app opens .dsl files and model files";
export const WRONG_FILE = { "arch-alone": OPENS, unreadable: `it is neither; ${OPENS}` };
export const TOKENS = { away: OPENS, many: OPENS, mixed: OPENS };
