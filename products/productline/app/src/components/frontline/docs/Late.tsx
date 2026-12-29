import { useEffect } from "react";
import { Flows } from "@/components/frontline/docs/Flows";
import { TokensFile } from "@/components/frontline/docs/Look";
import type { Shown } from "@/lib/frontline";

/** The page's last two sections, which need the full design's code; the page loads them after it is drawn. */
export default function Late({ shown, text }: { shown: Shown; text: string }) {
  // The address can ask for a place in here, which was not there when the page looked for it.
  useEffect(() => {
    const id = location.hash.slice(1);
    if (id.startsWith("tokens-") || id === "flows") document.getElementById(id)?.scrollIntoView();
  }, []);
  return <><Flows shown={shown} text={text} /><TokensFile shown={shown} /></>;
}
