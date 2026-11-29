// Shared colours and fixed category orders. Use these instead of picking
// colours per chart so the dashboard reads as one piece.
import * as d3 from "./d3.js";

/** Platform colour as a CSS variable; use with .style("fill", ...) so it follows dark mode. */
export const platformColor = (platform) =>
  platform === "Instagram" ? "var(--instagram)" : "var(--youtube)";

export function isDark() {
  const forced = document.documentElement.dataset.theme;
  if (forced) return forced === "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

// One-hue blue ramp for relevance (1 = not relevant ... 5 = specific current need).
// Light mode: low recedes toward the light surface; dark mode: low recedes toward the dark surface.
const RELEVANCE_LIGHT = ["#b7d3f6", "#86b6ef", "#5598e7", "#256abf", "#104281"];
const RELEVANCE_DARK  = ["#184f95", "#256abf", "#3987e5", "#6da7ec", "#b7d3f6"];

/** Colour for a relevance value in [1, 5] (average or single rating). Call at render time. */
export function relevanceColor(value) {
  const steps = isDark() ? RELEVANCE_DARK : RELEVANCE_LIGHT;
  return d3.scaleLinear().domain([1, 2, 3, 4, 5]).range(steps).interpolate(d3.interpolateLab).clamp(true)(value);
}

// Diverging relevance for the RQ2 bars: orange (not relevant) ← grey (3, neutral) → blue (relevant).
// Blue keeps "relevant" the same colour as the treemap; orange is not a platform colour.
const DIVERGING_LIGHT = { 1: "#c4501f", 2: "#f0a07a", 3: "#d6d4ce", 4: "#6da7ec", 5: "#1c5cab" };
const DIVERGING_DARK  = { 1: "#eb6834", 2: "#8a4426", 3: "#4a4945", 4: "#256abf", 5: "#6da7ec" };
const GROUP_STEP = { low: 1, mid: 3, high: 5 };

/** Colour for a rating 1–5, or a group "low" | "mid" | "high". Call at render time. */
export function divergingColor(key) {
  const steps = isDark() ? DIVERGING_DARK : DIVERGING_LIGHT;
  return steps[GROUP_STEP[key] ?? key];
}

// One magenta hue for "% felt too personal" (RQ3), so it never reads as relevance (blue)
// or a platform. Light mode: pale → deep; dark mode: dim → bright.
const INTRUSIVE_LIGHT = ["#fbeaf1", "#a3215a"];
const INTRUSIVE_DARK  = ["#352730", "#f08cb4"];

/** Colour for an intrusive share in [0, 1]. Call at render time. */
export function intrusiveColor(rate) {
  const [lo, hi] = isDark() ? INTRUSIVE_DARK : INTRUSIVE_LIGHT;
  return d3.interpolateLab(lo, hi)(Math.max(0, Math.min(1, rate)));
}

/** Readable text colour on top of a fill. */
export const inkOn = (fill) => (d3.lab(fill).l < 58 ? "#ffffff" : "#1b1b1a");

// Fixed orders from the proposal's data dictionary.
export const PLACEMENTS = {
  Instagram: ["Feed", "Reels", "Stories"],
  YouTube: ["Feed", "Shorts", "Pre-roll", "Mid-roll"],
};
export const RESPONSES = ["Skipped", "Ignored", "Watched without clicking", "Clicked"];
export const REASONS = [
  "No obvious connection",
  "Recent search or interest",
  "Product already used",
  "Shopping or previous purchase",
  "Right after I liked or followed similar content",
  "Right after I searched for it",
  "Right after I talked or messaged about it",
  "Location",
  "Demographic connection",
  "School or work",
  "Hobby",
];
export const RELEVANCE_LABELS = {
  1: "1 · Not relevant",
  2: "2",
  3: "3 · General interest",
  4: "4",
  5: "5 · Specific current need",
};
