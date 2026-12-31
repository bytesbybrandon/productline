import { useId, useRef, useState } from "react";
import { AlertCircle, Copy, FileUp, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EXAMPLES, type SourceInfo } from "@/lib/archline";
import { reportError } from "@/lib/report-error";
import { selectLine } from "@/lib/select-line";
import { ImportIllustration } from "./ImportIllustration";
import { UnsavedText } from "./UnsavedText";

interface Props {
  /** What is in the box; the document follows it after a pause (spec 091 FR-006). */
  text: string;
  /** Why the document is behind that text, or null. */
  problem: string | null;
  type: (text: string) => void;
  leave: () => void;
  current: SourceInfo | null;
  /** Puts an example or a file in the box. */
  onLoad: (text: string, name: string) => void;
  onCopyForAi?: () => void;
}

/** The parser's message, and the line it names, which a press selects in the text. It is said at once only for a file: the workspace says what is wrong in the text, once nobody types. */
function Problem({ id, role, message, text, onLine }: { id: string; role?: "alert"; message: string; text: string; onLine: (line: number) => void }) {
  const line = Number(/\(line (\d+)\)/.exec(message)?.[1]);
  return (
    <div
      id={id}
      role={role}
      className="space-y-1 rounded-xl border border-destructive/30 bg-[var(--al-error-bg)] px-3 py-2 text-sm text-destructive"
      data-testid="import-error"
    >
      <div className="flex gap-2">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="font-mono text-xs">{message}</span>
      </div>
      {line > 0 && (
        <button
          type="button"
          onClick={() => onLine(line)}
          className="block min-h-6 w-full overflow-x-auto whitespace-pre rounded-lg bg-card px-2 py-1 text-left font-mono text-2xs text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="sr-only">Show line </span>
          <span className="text-muted-foreground">{line} │ </span>
          {text.split("\n")[line - 1]}
        </button>
      )}
    </div>
  );
}

/** archline's Model tab: the model's text, with an example or a file to start from. */
export function ImportPanel({ text, problem, type, leave, current, onLoad, onCopyForAi }: Props) {
  const [example, setExample] = useState(EXAMPLES[0].id);
  const [unread, setUnread] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const id = useId();

  const loadExample = () => {
    setUnread(null);
    onLoad(EXAMPLES.find((e) => e.id === example)!.text, example);
  };

  const openFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUnread(null);
    try {
      onLoad(await file.text(), file.name.replace(/\.(dsl|txt)$/i, ""));
    } catch (error) {
      reportError(error, "an eventline file couldn't be read");
      setUnread(`Couldn't read ${file.name}.`);
    }
  };

  const message = unread ?? problem;

  return (
    <div className="flex grow flex-col space-y-4" data-testid="import-panel">
      <p className="text-sm text-muted-foreground">
        Start from an{" "}
        <a
          href="https://bytesbybrandon.github.io/productline/eventline/"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-primary underline underline-offset-2"
        >
          eventline
        </a>{" "}
        event model. Actors, commands, events, read models, policies and workers become architecture you can trace.
      </p>

      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-32 flex-1 space-y-1.5">
          <Label htmlFor={`${id}-example`}>Example</Label>
          <Select value={example} onValueChange={setExample}>
            <SelectTrigger id={`${id}-example`} className="h-10 rounded-xl bg-card font-mono text-sm" data-testid="example-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              {EXAMPLES.map((ex) => (
                <SelectItem key={ex.id} value={ex.id} className="rounded-lg font-mono">
                  {ex.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button variant="secondary" className="h-10 rounded-xl" onClick={loadExample}>
          <Sparkles className="mr-1.5 h-4 w-4" />
          Load
        </Button>
        <Button variant="outline" className="h-10 rounded-xl" onClick={() => fileRef.current?.click()}>
          <FileUp className="mr-1.5 h-4 w-4" />
          Open .dsl
        </Button>
        <input ref={fileRef} type="file" accept=".dsl,.txt,text/plain" className="sr-only" tabIndex={-1} onChange={openFile} aria-hidden="true" />
      </div>

      {/* On a phone the Document menu has it (spec 100 FR-001). */}
      {onCopyForAi && (
        <Button variant="outline" className="h-10 self-start rounded-xl max-md:hidden" onClick={onCopyForAi}>
          <Copy className="mr-1.5 h-4 w-4" aria-hidden="true" />
          Copy for your AI
        </Button>
      )}

      <div className="flex grow flex-col space-y-1.5">
        <div className="flex items-baseline justify-between">
          <Label htmlFor={`${id}-text`}>eventline model</Label>
          {current && <span className="font-mono text-2xs text-muted-foreground">{current.name}</span>}
        </div>
        {!text && <ImportIllustration className="mx-auto h-24 w-full max-w-illustration" />}
        <Textarea
          id={`${id}-text`}
          ref={area}
          value={text}
          onChange={(e) => type(e.target.value)}
          onBlur={leave}
          placeholder={"actor User { auth: session }\n\nuser -> placeOrder(orderId)\n  --[default]--> [order-placed { orderId }]"}
          spellCheck={false}
          rows={text ? 14 : 6}
          aria-invalid={Boolean(problem)}
          aria-describedby={message ? `${id}-error` : undefined}
          className="shrink-0 grow rounded-xl bg-card font-mono text-xs leading-relaxed"
          data-testid="eventline-text"
        />
      </div>

      {problem && <UnsavedText file={`${current?.name ?? "model"}.dsl`} text={text} />}

      {message && <Problem key={unread} role={unread ? "alert" : undefined} id={`${id}-error`} message={message} text={text} onLine={(line) => selectLine(area.current, line)} />}

      <p className="text-xs text-muted-foreground">
        The diagram follows this text. Positions and the choices in the Load, Services and Data tabs are kept.
        {current && !current.text && " This model was imported before its text was kept, so the box starts empty."}
      </p>
    </div>
  );
}
