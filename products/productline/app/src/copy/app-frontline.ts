import model from "./guide/model.md?raw";
import screens from "./guide/screens.md?raw";
import tokens from "./guide/tokens.md?raw";
import { runFrontline } from "@/lib/frontline";
import { screensSide } from "./screens-side";
import type { CopyApp } from "./source";

export const copyApp: CopyApp = {
  app: "frontline",
  guideIs: "a short guide to the language",
  look: { box: "sm:rounded-none", main: "btn btn--ink", other: "btn" },
  gather: async (s) => ({ findings: s.model.trim() ? screensSide(runFrontline, s.model) : {}, guide: { model, screens, tokens } }),
};
