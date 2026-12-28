// The font that tool-library.tokens.json names, for the landing page only (spec 076 FR-029); loaded late, with the design's code.
import "eventline-fonts/OFL-bricolage-grotesque.txt?url"; // publishes the licence beside the font
import bricolage from "eventline-fonts/bricolage-grotesque.woff2?url";

export const face = new FontFace("Bricolage Grotesque", `url(${bricolage})`, { weight: "200 800" });

/** Resolves when the font is there, or did not come within two seconds: the design is drawn once, and its text never changes font after that. */
export const ready = Promise.race([face.load(), new Promise((done) => setTimeout(done, 2000))]).catch(() => {});
