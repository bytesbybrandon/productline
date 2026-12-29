import { ANNOTATIONS } from "frontline-axi/annotations";
import { ANNOTATED } from "@/lib/frontline-docs";

// The annotations' section of the docs page (spec 077).

const ON: Record<string, string> = { command: "a command", view: "a read model" };

export const Annotations = () => (
  <>
    <h2 id="annotations">The @front annotations</h2>
    <p>An annotation is a note in your model that tells frontline what the model alone does not say, such as the words for an empty list. Write it on a line of its own, under the first line of the command or read model it is about.</p>
    <table className="sum">
      <caption className="sr">The front annotations</caption>
      <thead><tr><th scope="col">Write</th><th scope="col">What it says</th></tr></thead>
      <tbody>{ANNOTATIONS.map((a) => <tr key={a.name}><th scope="row"><code>{ANNOTATED[a.name]}</code></th><td>{a.about} It goes on {a.on.map((k) => ON[k]).join(" or ")}.</td></tr>)}</tbody>
    </table>
  </>
);
