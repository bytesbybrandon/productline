// eventline's side of the copy, for the two apps that have its drawing: the checks that are chosen, and one context cut out (spec 100 FR-009, FR-011).
import eventline from "eventline-axi/parser";
import { loadEngine } from "@/lib/eventline-app";
import { inOrder, withoutFront, type Profile } from "@/lib/model/findings";
import type { Drawable } from "@/lib/model/board-view";
import { oneContext, type Model, type Parse } from "./block";
import { orNull, type Source } from "./source";
import type { Said } from "./text";

const parse = eventline.parse as unknown as Parse;

/** The model as the parser reads it, or its error as the only finding. */
function readModel(text: string): { model: Model } | { error: Said } {
  try {
    return { model: parse(text) };
  } catch (e) {
    const { message, line } = e as { message: string; line?: number };
    return { error: { severity: "error", message, line } };
  }
}

export async function modelSide({ model: text, profile, context }: Source) {
  if (!text.trim()) return { found: undefined, context: null };
  const read = readModel(text);
  if ("error" in read) return { found: [read.error], context: null };
  const { model } = read;
  const found = await orNull(async () => {
    const drawable = model as unknown as Drawable;
    return inOrder(withoutFront((await loadEngine()).check(drawable, { profile: profile as Profile }), drawable));
  });
  return { found, context: context ? oneContext(text, model, context, parse) : null };
}
