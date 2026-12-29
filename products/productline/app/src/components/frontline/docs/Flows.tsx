import { cueOf, flowsOf } from "@/lib/frontline-play";
import type { Shown } from "@/lib/frontline";

/** The example's flow as its text has it, and the stops Play makes of it. */
export const Flows = ({ shown, text }: { shown: Shown; text: string }) => {
  const [flow] = flowsOf(shown);
  const [lines] = text.match(/^flow [^]*?^\}/m)!;
  return (
    <>
      <h2 id="flows">Playing a flow</h2>
      <p>A flow is one path through your model, from start to end. It has a name, a sentence that says what happens, and its steps in order. Each step is the name of a command or a read model:</p>
      <pre className="shell" tabIndex={0} role="group" aria-label="The flow in the tool library">{lines}</pre>
      <p>Press <strong>Play</strong> in the app to walk it screen by screen. Steps on the same screen are one stop, up to the button you press there. This flow has {flow.stops.length} stops:</p>
      <ol className="stops">{flow.stops.map((s) => { const { says, press } = cueOf(s, "wire"); return <li key={s.at}>{says}{press && <> Press <code>{press}</code>.</>}</li>; })}</ol>
      <p>When a step has no screen, or needs something no earlier step gives, Play says so at that stop.</p>
    </>
  );
};
