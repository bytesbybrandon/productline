import model from "./guide/model.md?raw";
import architecture from "./guide/architecture.md?raw";
import screens from "./guide/screens.md?raw";
import tokens from "./guide/tokens.md?raw";
import { archSide } from "./arch-side";
import { LOOK } from "./look";
import { modelSide } from "./model-side";
import { screensSide } from "./screens-side";
import { orNull, type CopyApp } from "./source";

export const copyApp: CopyApp = {
  app: "productline",
  guideIs: "a short guide to the language",
  look: LOOK,
  answer: () => import("./AnswerPart"),
  gather: async (s) => {
    const written = s.model.trim() !== "";
    const [own, arch, drawn] = await Promise.all([
      modelSide(s),
      written && s.architecture ? orNull(async () => archSide(s.model, s.architecture!)) : undefined,
      written && s.screens ? orNull(async () => screensSide((await import("@/lib/frontline")).runFrontline, s.model).screens) : undefined,
    ]);
    return { findings: { model: own.found, architecture: arch, screens: drawn }, context: own.context, guide: { model, architecture, tokens, screens: s.screens ? screens : undefined } };
  },
};
