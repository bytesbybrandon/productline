import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveFile } from "@/lib/save-file";

export const UNSAVED = "This text is not saved while it has an error.";

/** Says that archline cannot save a text with an error, with a way to keep it (spec 091 FR-010). */
export const UnsavedText = ({ file, text }: { file: string; text: string }) => (
  <div className="space-y-2 rounded-xl border border-destructive/30 bg-[var(--al-error-bg)] px-3 py-2 text-xs text-destructive" data-testid="unsaved-text">
    <p>{UNSAVED}</p>
    <Button variant="outline" size="sm" className="rounded-xl" onClick={() => saveFile(file, text, "text/plain")}>
      <Download className="mr-1.5 h-4 w-4" />
      Download the text
    </Button>
  </div>
);
