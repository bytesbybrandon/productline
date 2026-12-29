import type { Play } from "@/hooks/use-play";
import { cueOf, doneWith } from "@/lib/frontline-play";
import type { Level } from "@/lib/frontline-view";

// Playing a flow (spec 085): the mock's button in the top bar, and its steps, the line that says what to do, Restart and Exit.

/**
 * The button that plays the model's flow, with the flows to pick from when there are more. It says why when it can't play.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(f) per render where f = flows
 * - Cyclomatic Complexity (CC): 10 measured by ESLint's complexity rule; target <= 15
 * - Branch Coverage: e2e-frontline only; not measured by node --test, which does not run the app's TSX; target >= 70%
 * - CRAP Score: 10.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function PlayButton({ play, off, onSay }: { play: Play; off: boolean; onSay: (why: string) => void }) {
  const { flows, flow } = play;
  const why = off ? "Play is off until the model is read again." : flow ? "" : "This model has no flow line, so there is no order to play its screens in.";
  const label = flow ? (flows.length > 1 ? "Play" : <>Play<span className="play__flow"> {flow.name}</span></>) : play.ready ? <>No flow<span className="play__flow"> to play</span></> : "Play";
  return (
    <div className="play">
      {flows.length > 1 && (
        <label className="identity">
          Flow
          <select value={flow!.name} onChange={(e) => play.choose(e.target.value)}>{flows.map((f) => <option key={f.name}>{f.name}</option>)}</select>
        </label>
      )}
      <button type="button" id="play" className="btn btn--ink" aria-disabled={why !== "" || undefined} aria-describedby={why ? "play-why" : undefined} title={why || undefined} onClick={() => (why ? onSay(why) : play.to(0))}>{label}</button>
      <span id="play-why" hidden>{why}</span>
    </div>
  );
}

/**
 * The flow's steps, and the line for the stop with its gaps and the ways on. The line stays in sight while the screen scrolls.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(s) per render where s = the flow's steps
 * - Cyclomatic Complexity (CC): 11 measured by ESLint's complexity rule; target <= 15
 * - Branch Coverage: e2e-frontline only; not measured by node --test, which does not run the app's TSX; target >= 70%
 * - CRAP Score: 11.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function PlayBar({ play, level }: { play: Play; level: Level }) {
  const flow = play.flow!;
  const stop = flow.stops[play.stop!];
  const now = stop ? stop.at : flow.steps.length;
  const cue = stop && cueOf(stop, level);
  return (
    <>
      <ol className="steps" aria-label={`Steps of ${flow.name}`}>
        {flow.steps.map((s, i) => <li key={i} className={i < now ? "is-done" : i === now ? "is-now" : ""} aria-current={i === now ? "step" : undefined}>{s}</li>)}
      </ol>
      <div className="now">
        <div className="cue" tabIndex={-1}>
          <p>{cue ? cue.says : doneWith(flow)}{cue?.press && <> Press <b>{cue.press}</b>.</>}</p>
          {stop && stop.id !== null && stop.gaps.map((g) => <p key={g} className="cue__gap">Not stated: {g}.</p>)}
        </div>
        {stop && !stop.press && <button type="button" className="btn btn--ink" onClick={() => play.to(play.stop! + 1)}>{play.stop! + 1 < flow.stops.length ? "Next stop" : "Finish"}</button>}
        <button type="button" className="btn" onClick={() => play.to(0)}>Restart</button>
        <button type="button" className="btn" onClick={play.exit}>Exit</button>
      </div>
    </>
  );
}

/** What stands in place of a screen at a stop that has none: the engine's reason. */
export const NoScreen = ({ gaps }: { gaps: string[] }) => <div className="noscreen">{gaps.map((g) => <p key={g}>{g[0].toUpperCase() + g.slice(1)}.</p>)}</div>;
