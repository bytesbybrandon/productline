// The storage key of a display preference: archline's own keys in archline's build, productline's in productline's,
// so productline never writes archline's keys (spec 071 FR-042, research R4).
export type Preference = "animate" | "drawer.left" | "drawer.right" | "looseEnds" | "lightBoard" | "mode" | "split" | "splitScreens" | "textHidden";

// eventline's split is the key today's app writes (spec 099).
const KEYS: Record<string, string> = { productline: "productline.v1.ui", eventline: "eventline.app" };

export const prefKey = (name: Preference) =>
  `${KEYS[import.meta.env.MODE] ?? "archline"}.${name}`;
