import { useId, useMemo, useRef } from "react";
import { AlertCircle, AlertTriangle, Download, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveFile } from "@/lib/save-file";
import { cn } from "@/lib/utils";
import { ArchReference } from "./ArchReference";
import { archReferences, parseArch, type ArchDocument } from "@/lib/archline";

interface Props {
  doc: ArchDocument;
  /** What is in the box; the document follows it after a pause. */
  text: string;
  /** The text is saved nowhere while it has an error. */
  unsaved?: boolean;
  onType: (text: string) => void;
  onLeave: () => void;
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
 * - Cyclomatic Complexity (CC): 4 counted by hand (1, plus the problems list, the unsaved notice and the file's name); its handlers are counted apart; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e arch-text.spec.ts edits and shows problems, and reflow.spec.ts opens it at 320 px; target >= 70%
 * - CRAP Score: 4.0 at full coverage; threshold <= 25
 * - Caching: archReferences and parseArch through useMemo
 */
export function ArchPanel({ doc, text, unsaved, onType, onLeave }: Props) {
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);

  const refs = useMemo(() => archReferences(doc.draft), [doc.draft]);
  const { services } = refs;
  const diagnostics = useMemo(() => parseArch(text, refs).diagnostics, [text, refs]);
  const errors = diagnostics.filter((d) => d.severity === "error").length;

  // Where the line Add put in goes, selected once the flyout has closed.
  const addedRange = useRef<[number, number] | null>(null);
  const add = (code: string) => {
    const before = text && !text.endsWith("\n") ? `${text}\n` : text;
    addedRange.current = [before.length, before.length + code.length];
    onType(`${before}${code}\n`);
  };
  const selectAdded = () => {
    const el = area.current;
    if (!el || !addedRange.current) return;
    el.focus();
    el.setSelectionRange(...addedRange.current);
    addedRange.current = null;
  };

  const goTo = (line: number) => {
    const el = area.current;
    if (!el) return;
    const lines = text.split("\n");
    const start = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
    el.focus();
    el.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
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
        <Textarea
          id={`${id}-text`}
          ref={area}
          value={text}
          onChange={(e) => onType(e.target.value)}
          onBlur={onLeave}
          spellCheck={false}
          rows={12}
          aria-invalid={errors > 0}
          aria-describedby={`${id}-problems`}
          className="shrink-0 grow rounded-xl bg-card font-mono text-xs leading-relaxed"
          data-testid="arch-text"
        />
      </div>

      <div id={`${id}-problems`} aria-live="polite">
        {diagnostics.length > 0 ? (
          <ul className="space-y-1.5" data-testid="arch-diagnostics">
            {diagnostics.map((d, i) => {
              const { Icon, style } = SEVERITY[d.severity];
              return (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => d.source.line && goTo(d.source.line)}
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
          <p className="text-xs text-muted-foreground">No problems found.</p>
        )}
      </div>

      {unsaved && (
        <div role="status" className="space-y-2 rounded-xl border border-destructive/30 bg-[var(--al-error-bg)] px-3 py-2 text-xs text-destructive" data-testid="arch-unsaved">
          <p>This text is not saved while it has an error.</p>
          <Button variant="outline" size="sm" className="rounded-xl" onClick={() => saveFile(`${doc.draft?.source.name ?? "architecture"}.arch`, text, "text/plain")}>
            <Download className="mr-1.5 h-4 w-4" />
            Download the text
          </Button>
        </div>
      )}
    </div>
  );
}
