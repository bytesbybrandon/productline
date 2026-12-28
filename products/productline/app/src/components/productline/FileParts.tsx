import { DropFile } from "@/components/DropFile";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ProjectFiles } from "@/hooks/use-project-files";

/** The parts of the page that files need on both sides: the file picker, the drop, and what could not be opened or read (spec 084 FR-022, User Story 3.6). */
export function FileParts({ files, screens }: { files: ProjectFiles; screens: boolean }) {
  const { input, open, report, close } = files;
  return (
    <>
      {/* No `accept`: phones grey out endings they do not know, and each file is checked anyway. */}
      <input
        ref={input}
        type="file"
        multiple
        hidden
        data-testid="open-files"
        onChange={(e) => {
          const chosen = [...(e.target.files ?? [])];
          e.target.value = ""; // the same files can be chosen again
          if (chosen.length) open(chosen);
        }}
      />
      <DropFile onFiles={open}>Drop project files, or .dsl and .arch files, to open them as new projects{screens && ", or a design tokens file for these screens"}</DropFile>
      <Dialog open={report !== null} onOpenChange={(o) => !o && close()}>
        <DialogContent className="rounded-2xl" data-testid="file-report">
          <DialogHeader>
            <DialogTitle>{report?.title}</DialogTitle>
            <DialogDescription>{report?.about}</DialogDescription>
          </DialogHeader>
          {!!report?.lines.length && (
            <ul className="max-h-80 space-y-2 overflow-y-auto break-words p-1 text-sm" tabIndex={0} aria-label="Details">
              {report.lines.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          )}
          <DialogFooter>
            {report?.download && (
              <Button variant="outline" className="rounded-xl" onClick={report.download}>
                Download
              </Button>
            )}
            <Button className="rounded-xl" onClick={close}>
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
