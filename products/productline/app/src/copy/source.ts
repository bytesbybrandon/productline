// What a page hands to "Copy for your AI" on the press, and what each app's own engines add to it (spec 100).
import type { App } from "./tasks.ts";
import type { Parts } from "./text.ts";

export interface Source {
  /** As it is typed at this moment. */
  model: string;
  /** Only when the project has them. */
  architecture?: string;
  tokens?: string;
  screens?: boolean;
  /** The one context that is chosen. */
  context?: string | null;
  /** Which of eventline's checks run on the page. */
  profile?: string;
}
export type Gathered = Pick<Parts, "findings" | "guide" | "context">;
/** The file that vite.config.ts puts at "@/copy/app": app-<build>.ts. */
export interface CopyApp {
  app: App;
  /** "a short guide to the language" */
  guideIs: string;
  look: { box: string; main: string; other: string };
  gather: (s: Source) => Promise<Gathered>;
  /** "Paste the answer", in the apps that can take one. */
  answer?: () => Promise<typeof import("./AnswerPart.tsx")>;
}
/** The open model for "Paste the answer": its text at this moment, and the step that replaces it. */
export interface Taker {
  now: () => string;
  take: (text: string) => boolean;
}
/** What a page says after the copy, or when the dialog did not load. */
export type Tell = (title: string, about: string, failed?: boolean) => void;

/** A side's findings, or null when its engine did not load or stopped. */
export async function orNull<T>(run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch {
    return null; // The dialog and the copy say it.
  }
}
