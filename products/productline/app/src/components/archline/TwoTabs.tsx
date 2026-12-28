import { useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { useArchlineDocument } from "@/hooks/use-archline-document";
import type { Texts } from "@/lib/document-tab";
import { saveFile } from "@/lib/save-file";

const FILES = { arch: [".arch text", "arch"], model: ["model's text", "dsl"] } as const;

/** A button for each text with an error, which no document can hold. */
const TextDownloads = ({ texts, file, earlier = "" }: { texts: Texts; file: string; earlier?: "earlier " | "" }) =>
  (["arch", "model"] as const).map((box) => {
    const [name, ending] = FILES[box];
    const text = texts[box];
    return text === undefined ? null : (
      <Button key={box} size="sm" variant="outline" className="rounded-xl" onClick={() => saveFile(`${file}.${ending}`, text, "text/plain")}>
        {`Download the ${earlier}${name}`}
      </Button>
    );
  });

/**
 * The question when two tabs changed the document. Only an answer closes it, and it lies over the links that leave the page (spec 014 FR-003).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render
 * - Cyclomatic Complexity (CC): 5 counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e two-tabs.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 5.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function ClashDialog({ d }: { d: ReturnType<typeof useArchlineDocument> }) {
  const keep = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog open={d.clash}>
      <AlertDialogContent
        className="rounded-2xl"
        // The question can open while someone types, so Enter must be on the answer that changes nothing on screen.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          keep.current?.focus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Two versions of this document</AlertDialogTitle>
          <AlertDialogDescription>Another tab changed this document too. The one you don't choose is kept as a copy.</AlertDialogDescription>
        </AlertDialogHeader>
        {!d.storageOk && (
          <p role="alert" className="text-sm text-destructive">
            This browser couldn't save (storage is full or unavailable), so nothing was replaced. Download this tab's document, then reload to open the other one.
          </p>
        )}
        {!d.storageOk && Object.keys(d.held).length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <p>A text with an error is not in that download.</p>
            <TextDownloads texts={d.held} file="archline-this-tab" />
          </div>
        )}
        {d.other !== null && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <p>A copy from an earlier question is still kept. Your answer replaces it.</p>
            <Button size="sm" variant="outline" className="rounded-xl" onClick={d.downloadOther}>
              Download the earlier copy
            </Button>
            <TextDownloads texts={d.otherTexts} file="archline-other-copy" earlier="earlier " />
          </div>
        )}
        <AlertDialogFooter>
          {!d.storageOk && (
            <Button variant="outline" className="mt-2 rounded-xl sm:mt-0" onClick={d.exportDocument}>
              Download
            </Button>
          )}
          <AlertDialogCancel className="rounded-xl" onClick={d.loadOther}>
            Load the other
          </AlertDialogCancel>
          <AlertDialogAction ref={keep} className="rounded-xl" onClick={d.keepMine}>
            Keep mine
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * The document that was not chosen, offered as a file (spec 014 FR-004).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render
 * - Cyclomatic Complexity (CC): 1 counted by hand; target <= 15
 * - Branch Coverage: 100% (no branches); target >= 70%
 * - CRAP Score: 1.0; threshold <= 25
 * - Caching: none
 */
export function OtherCopy({ texts, onDownload, onHide, onDelete }: { texts: Texts; onDownload: () => void; onHide: () => void; onDelete: () => void }) {
  return (
    <div role="status" className="px-4 pt-3" data-testid="other-copy">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-accent/50 px-3 py-2 text-sm text-accent-foreground">
        <p>
          Two tabs changed the document. The one that was not chosen is kept as a copy
          {Object.keys(texts).length > 0 && ", and its text with an error beside it"}.
        </p>
        <Button size="sm" variant="outline" className="rounded-xl" onClick={onDownload}>
          Download the copy
        </Button>
        <TextDownloads texts={texts} file="archline-other-copy" />
        <Button size="sm" variant="ghost" className="rounded-xl" onClick={onHide}>
          Hide
        </Button>
        <Button size="sm" variant="ghost" className="rounded-xl" onClick={onDelete}>
          Delete the copy
        </Button>
      </div>
    </div>
  );
}
