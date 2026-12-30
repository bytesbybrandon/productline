// Stands in the drawing's script for eventline's timeline, lib/diagram/timeline.js and timeline-svg.js, which only its own diagram and an @link to it need:
// until loadTimeline has fetched them, the engine throws NOT_LOADED, as on eventline's site.
type Timeline = typeof import("@/lib/timeline");
let timeline: Timeline | null = null;
export const loadTimeline = () => import("@/lib/timeline").then((got) => (timeline = got));

const loaded = () => {
  if (timeline) return timeline;
  throw Object.assign(new Error("The timeline has not loaded yet."), { code: "NOT_LOADED" });
};
export const buildTimeline: Timeline["buildTimeline"] = (...given) => loaded().buildTimeline(...given);
export const renderTimeline: Timeline["renderTimeline"] = (...given) => loaded().renderTimeline(...given);
