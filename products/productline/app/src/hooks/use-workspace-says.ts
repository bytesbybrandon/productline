import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { DocumentController } from "@/components/archline/Workspace";
import { UNSAVED } from "@/components/archline/UnsavedText";
import { NO_PROBLEMS, useRested } from "@/hooks/use-rested";
import type { View } from "@/lib/archline";
import { inShort } from "@/lib/in-short";
import { pressedWords } from "@/lib/node-words";

// A held key and quick presses of one are one move.
const LET_GO_MS = 400;

export const behind = (text: "architecture" | "model") => `Behind the ${text} text: the diagram shows the last text without an error.`;

interface Options extends Pick<DocumentController, "model" | "archProblem"> {
  drawn: View;
  selectedNodeId: string | null;
  selectedRef: string | null;
  /** How many nodes that name lights. */
  lit: number;
}

/**
 * What archline's workspace says in its one live region (#496): what a press chose, a move once it is over, and what is wrong in a text
 * once nobody types in it. What a toast says is not said here again.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view hook)
 * - Complexity: O(N) per press where N = nodes
 * - Cyclomatic Complexity (CC): 5 at most, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's hooks; e2e heard.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 5.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function useWorkspaceSays({ model, archProblem, drawn, selectedNodeId, selectedRef, lit }: Options) {
  const [announcement, setAnnouncement] = useState("");
  // A move that waits to be said is over once there is something else to say.
  const moved = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(moved.current), []);
  const announce = useCallback((words: string) => {
    clearTimeout(moved.current);
    setAnnouncement(words);
  }, []);

  // A name chosen on another side or by the caret in the text was not pressed here, so it is not said.
  const [pressed, press] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (pressed) announce(pressedWords(drawn.nodes.find((n) => n.id === selectedNodeId), selectedRef, lit));
    // Once for each press.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pressed]);

  const problem = model?.problem;
  const modelTyped = useRested(model?.text ?? "", problem ? `${behind("model")} ${inShort(problem).replace(/\.?$/, ".")} ${UNSAVED}` : NO_PROBLEMS, announce);

  const hush = useCallback(() => announce(""), [announce]);
  const letGo = (id: string) => {
    clearTimeout(moved.current);
    const node = drawn.nodes.find((n) => n.id === id);
    moved.current = setTimeout(() => announce(`Moved ${node!.label}.`), LET_GO_MS);
  };

  return { announcement, announce, press, hush, letGo, modelTyped, archRests: (words: string) => announce(archProblem ? `${behind("architecture")} ${words}` : words) };
}
