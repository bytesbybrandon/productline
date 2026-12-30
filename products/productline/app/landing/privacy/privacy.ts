// The switch on the privacy page: Umami's own key, which the script in every published page reads (scripts/build-pages.js).
import { get } from "../shared";
import "./privacy.css";

const KEY = "umami.disabled";
const button = get<HTMLButtonElement>("#switch");
function say() {
  const asked = navigator.doNotTrack === "1" || (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl;
  try {
    const off = localStorage.getItem(KEY);
    get("#counted").textContent = asked ? "Your browser asks not to be tracked, so your visits are not counted." : off ? "Your visits are not counted." : "Your visits are counted.";
    button.textContent = off ? "Count my visits" : "Don't count my visits";
    button.hidden = !!asked;
  } catch {
    get("#counted").textContent = "Your browser blocks storage for this site, so your visits are not counted.";
  }
}
button.addEventListener("click", () => {
  try { if (localStorage.getItem(KEY)) localStorage.removeItem(KEY); else localStorage.setItem(KEY, "1"); } catch { /* say() tells it. */ }
  say();
});
say();
