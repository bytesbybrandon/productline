import { useEffect, useId, useMemo, useRef, type ReactNode, type RefObject } from "react";
import { AlertCircle, AlertTriangle, Info } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NO_PROBLEMS, useRested } from "@/hooks/use-rested";
import { selectLine } from "@/lib/select-line";
import { cn } from "@/lib/utils";
import { ArchReference } from "./ArchReference";
import { UNSAVED, UnsavedText } from "./UnsavedText";
import { archReferences, parseArch, type ArchDocument } from "@/lib/archline";

/** What a page puts around the text box, such as marks under its lines. */
export type ArchFrame = (box: ReactNode, area: RefObject<HTMLTextAreaElement | null>) => ReactNode;

interface Props {
  doc: ArchDocument;
  /** What is in the box; the document follows it after a pause. */
  text: string;
  /** The text is saved nowhere while it has an error. */
  unsaved?: boolean;
  frame?: ArchFrame;
  onType: (text: string) => void;
  onLeave: () => void;
  /** What the text has to say once nobody types in it. */
  onRest: (words: string) => void;
  /** A line to select, and that it was. */
  selectsLine?: number | null;
  onSelected?: () => void;
}

const SEVERITY = {
  error: { Icon: AlertCircle, style: "border-destructive/30 bg-[var(--al-error-bg)] text-destructive hover:border-destructive/60" },
  warn: { Icon: AlertTriangle, style: "border-[var(--al-trace)]/30 bg-[var(--al-trace-bg)] text-[var(--al-trace)] hover:border-[var(--al-trace)]/60" },
  info: { Icon: Info, style: "border-primary/30 bg-accent/50 text-accent-foreground hover:border-primary/60" },
};

/**
 * The Arch tab: the architecture text, and its problems. Its header row wraps on a narrow panel, so it never scrolls sideways (#289).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(L + D) per render where L = .arch lines parsed, D = diagnostics
 * - Cyclomatic Complexity (CC): 8 measured with ESLint's complexity rule; its handlers are counted apart; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e arch-text.spec.ts edits and shows problems, and reflow.spec.ts opens it at 320 px; target >= 70%
 * - CRAP Score: 8.0 at full coverage; threshold <= 25
 * - Caching: archReferences and parseArch through useMemo
 */
export function ArchPanel({ doc, text, unsaved, frame = (box) => box, onType, onLeave, onRest, selectsLine, onSelected }: Props) {
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);

  const refs = useMemo(() => archReferences(doc.draft), [doc.draft]);
  const { services } = refs;
  const diagnostics = useMemo(() => parseArch(text, refs).diagnostics, [text, refs]);
  const errors = diagnostics.filter((d) => d.severity === "error").length;

  const words = [...diagnostics.map((d) => `${d.source.line ? `Line ${d.source.line}: ` : ""}${d.message.replace(/\.?$/, ".")}`), ...(unsaved ? [UNSAVED] : [])].join(" ");
  const rests = useRested(text, words || NO_PROBLEMS, onRest);
  const type = (typed: string) => {
    rests(typed);
    onType(typed);
  };

  useEffect(() => {
    if (!selectsLine) return;
    selectLine(area.current, selectsLine);
    onSelected?.();
    // Once for each line asked for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectsLine]);

  // Where the line Add put in goes, selected once the flyout has closed.
  const addedRange = useRef<[number, number] | null>(null);
  const add = (code: string) => {
    const before = text && !text.endsWith("\n") ? `${text}\n` : text;
    addedRange.current = [before.length, before.length + code.length];
    type(`${before}${code}\n`);
  };
  const selectAdded = () => {
    const el = area.current;
    if (!el || !addedRange.current) return;
    el.focus();
    el.setSelectionRange(...addedRange.current);
    addedRange.current = null;
  };

  return (
    <div className="flex grow flex-col space-y-4" data-testid="arch-panel">
      <p className="text-sm text-muted-foreground">
        The architecture as text. The style toggles and the Load, Services and Data tabs write here, and what you type here sets them.
        The eventline model stays the source of what the system does.
      </p>

      <div className="flex grow flex-col space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label htmlFor={`${id}-text`}>Architecture text</Label>
          <div className="flex items-center gap-2">
            <ArchReference services={services.map((sv) => sv.label)} onAdd={add} onAdded={selectAdded} />
          </div>
        </div>
        {frame(
          <Textarea
            id={`${id}-text`}
            ref={area}
            value={text}
            onChange={(e) => type(e.target.value)}
            onBlur={onLeave}
            spellCheck={false}
            rows={12}
            aria-invalid={errors > 0}
            aria-describedby={`${id}-problems`}
            className="shrink-0 grow rounded-xl bg-card font-mono text-xs leading-relaxed"
            data-testid="arch-text"
          />,
          area,
        )}
      </div>

      <div id={`${id}-problems`}>
        {diagnostics.length > 0 ? (
          <ul className="space-y-1.5" data-testid="arch-diagnostics">
            {diagnostics.map((d, i) => {
              const { Icon, style } = SEVERITY[d.severity];
              return (
                <li key={i}>
                  <button
                    type="button"
                    // The text keeps the focus: leaving it can show a notice, which would move this button away during the press.
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => d.source.line && selectLine(area.current, d.source.line)}
                    className={cn(
                      "flex w-full gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      style,
                    )}
                    data-testid="arch-diagnostic"
                    data-severity={d.severity}
                  >
                    <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {d.source.line && <span className="mr-1.5 font-mono font-semibold">line {d.source.line}</span>}
                      {d.message}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">{NO_PROBLEMS}</p>
        )}
      </div>

      {unsaved && <UnsavedText file={`${doc.draft?.source.name ?? "architecture"}.arch`} text={text} />}
    </div>
  );
}
