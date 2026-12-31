import guide from "./guide/model.md?raw";
import { LOOK } from "./look";
import { modelSide } from "./model-side";
import type { CopyApp } from "./source";

export const copyApp: CopyApp = {
  app: "eventline",
  guideIs: "a short guide to the language",
  look: LOOK,
  answer: () => import("./AnswerPart"),
  gather: async (s) => {
    const { found, context } = await modelSide(s);
    return { findings: { model: found }, context, guide: { model: guide } };
  },
};
