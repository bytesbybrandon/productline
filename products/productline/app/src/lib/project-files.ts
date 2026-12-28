import session from "eventline-app/session";
import zipper from "eventline-app/zip";

// The code for files and zips, which the page loads when a file is asked for or dropped (spec 084 FR-043).
export { projectFile, cliFiles, readFiles, exportFiles, isJson, MAX_PROJECT_FILE } from "productline-project/files";
export const { acceptImport } = session;
export const { zip } = zipper;
