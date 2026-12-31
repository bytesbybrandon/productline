import model from "./guide/model.md?raw";
import architecture from "./guide/architecture.md?raw";
import { importEventline } from "@/lib/archline";
import { archSide } from "./arch-side";
import { LOOK } from "./look";
import { orNull, type CopyApp } from "./source";
import type { Said } from "./text";

/** The parser's error, the only thing that archline says of the model itself. */
function modelError(text: string): Said[] | undefined {
  const read = importEventline(text);
  return read.ok ? undefined : [{ severity: "error", message: read.error.message }];
}

export const copyApp: CopyApp = {
  app: "archline",
  guideIs: "a short guide to both languages",
  look: LOOK,
  gather: async (s) => {
    const written = s.model.trim() !== "";
    const arch = written && s.architecture ? await orNull(async () => archSide(s.model, s.architecture!)) : undefined;
    return { findings: { model: written ? modelError(s.model) : undefined, architecture: arch }, guide: { model, architecture } };
  },
};
