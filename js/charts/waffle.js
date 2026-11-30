// Waffle (unit) chart · RQ2 · "Matching interests ≠ matching needs"
// Owner: TBD
// Contract: see the header of treemap.js.
//
// Every dot is one ad. Four views rearrange the same dots:
//   Interest match: two waffles (matched one of our listed interests / didn't),
//                   each sorted and coloured by relevance. This is the RQ2 answer.
//   Relevance:      one column per rating, matched ads highlighted.
//   Too personal:   one column per rating, ads that felt too personal highlighted.
//   Clicked:        one column per rating, clicked ads highlighted.
// Follows the people/platform/category/date filters. Each dot is one ad, so the
// Count switch does not apply here.
// Privacy: tooltips show category, platform, placement, rating and reason only.
import * as d3 from "../d3.js";
import { relevanceColor } from "../theme.js";
import { showTooltip, hideTooltip } from "../tooltip.js";

const RATINGS = [1, 2, 3, 4, 5];
const VIEWS = {
  match: {
    button: "Interest match",
    groups: () => [
      { key: "yes", label: "Matched an interest", test: (d) => d.interestMatch },
      { key: "no", label: "Didn't match", test: (d) => !d.interestMatch },
    ],
    sort: (a, b) => b.relevance - a.relevance || a.id - b.id, // most relevant at the bottom
    fill: (d) => relevanceColor(d.relevance),
    count: (rows) => (rows.length ? `${pct(share(rows, high))} rated 4–5` : ""),
    caption: (rows) => {
      const [m, n] = [rows.filter((d) => d.interestMatch), rows.filter((d) => !d.interestMatch)];
      if (!m.length || !n.length) return "Each dot is one ad. Hover a dot for the ad behind it.";
      return `Matching an interest helped, but only ${pct(share(m, high))} of matched ads were rated 4–5 (vs ${pct(share(n, high))} of the rest).`;
    },
    legend: () => `<span class="legend-item">Relevance
        <span class="legend-ramp-wrap"><span class="legend-ramp" style="width:96px;background:linear-gradient(to right, ${RATINGS.map(relevanceColor).join(", ")})"></span>
        <span class="legend-ramp-labels"><span>1</span><span>5</span></span></span></span>`,
  },
  relevance: flagView("Relevance", "Matched an interest", "Didn't match", (d) => d.interestMatch,
    (rows) => {
      const fives = rows.filter((d) => d.relevance === 5);
      return `${fives.filter((d) => d.interestMatch).length} of ${fives.length} ads rated 5 matched an interest we listed.`;
    }),
  intrusive: flagView("Too personal", "Felt too personal", "Didn't", (d) => d.intrusive,
    (rows) => `${rows.filter((d) => d.intrusive).length} ads felt too personal, ${rows.filter((d) => d.intrusive && high(d)).length} of them rated 4 or 5.`),
  clicked: flagView("Clicked", "Clicked", "Didn't", (d) => d.clicked,
    (rows) => `We clicked ${rows.filter((d) => d.clicked).length} of ${rows.length} ads; ${rows.filter((d) => d.clicked && high(d)).length} of those were rated 4 or 5.`),
};
const LABEL_TOP = 18;    // room for the count above the tallest stack
const LABEL_BOTTOM = 20; // room for the group name under the baseline
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const high = (d) => d.relevance >= 4;
const share = (rows, test) => (rows.length ? rows.filter(test).length / rows.length : 0);
const pct = d3.format(".0%");

// A view with one column per rating and one kind of ad highlighted.
function flagView(button, on, off, flag, caption) {
  return {
    button,
    groups: () => RATINGS.map((r) => ({ key: `r${r}`, label: r === 1 ? "1 · not" : r === 5 ? "5 · need" : String(r), test: (d) => d.relevance === r })),
    sort: (a, b) => flag(b) - flag(a) || a.id - b.id, // highlighted ads at the bottom
    fill: (d) => (flag(d) ? "var(--text-primary)" : "var(--neutral)"),
    count: (rows) => (rows.length ? `${rows.filter(flag).length}/${rows.length}` : ""),
    caption: (rows) => (rows.length ? caption(rows) : ""),
    legend: () => `<span class="legend-item"><span class="legend-swatch" style="background:var(--text-primary);border-radius:50%"></span>${on}</span>
      <span class="legend-item"><span class="legend-swatch" style="background:var(--neutral);border-radius:50%"></span>${off}</span>`,
  };
}

export function createWaffle(container, { view: startView = "match" } = {}) {
  const root = d3.select(container);
  let view = startView;
  let last = null;

  const controls = root.append("div").attr("class", "chart-controls");
  const switcher = controls.append("div").attr("class", "seg seg-mini").attr("role", "radiogroup").attr("aria-label", "Arrange the dots by");
  switcher.selectAll("button").data(Object.keys(VIEWS)).join("button")
    .attr("type", "button").attr("role", "radio")
    .text((key) => VIEWS[key].button)
    .on("click", (event, key) => {
      if (view === key) return;
      view = key;
      if (last) draw(last, "view");
    });
  const legend = controls.append("div").attr("class", "legend");
  const plot = root.append("div").attr("class", "chart-plot");
  const svg = plot.append("svg").attr("role", "img");
  const labelLayer = svg.append("g");
  const dotLayer = svg.append("g");
  const caption = root.append("p").attr("class", "chart-note chart-note-wrap").attr("aria-live", "polite");

  // change: "intro" (first visit), "view" (button), "filter" (data changed) or null (resize, theme).
  function draw({ rows }, change) {
    const spec = VIEWS[view];
    switcher.selectAll("button").attr("aria-checked", (k) => k === view).classed("is-on", (k) => k === view);
    legend.html(spec.legend());
    caption.text(spec.caption(rows)); // set before measuring: it takes room below the plot

    const groups = spec.groups().map((g) => ({ ...g, rows: rows.filter(g.test).sort(spec.sort) }));
    const width = plot.node().clientWidth;
    const height = plot.node().clientHeight;
    const g = fit(groups, width, height, view === "match" ? 3 : 1.6);
    svg.attr("width", width).attr("height", height).attr("viewBox", [0, 0, width, height])
      .attr("aria-label", `${rows.length} ads as dots. ${spec.caption(rows)}`);

    // Dot positions: each group is a waffle that grows up from one shared baseline.
    const pos = new Map();
    const labels = [];
    const baseline = height - LABEL_BOTTOM;
    groups.forEach((grp, i) => {
      const x0 = g.x0 + i * (g.cols * g.s + g.gap * g.s);
      grp.rows.forEach((d, k) => pos.set(d.id, {
        x: x0 + (k % g.cols) * g.s + g.s / 2,
        y: baseline - Math.floor(k / g.cols) * g.s - g.s / 2,
      }));
      const mid = x0 + (g.cols * g.s) / 2;
      const top = baseline - Math.ceil(grp.rows.length / g.cols) * g.s;
      labels.push({ key: `name-${grp.key}`, x: mid, y: baseline + 14, text: view === "match" ? `${grp.label} · ${grp.rows.length}` : grp.label, cls: "waffle-name" });
      labels.push({ key: `count-${grp.key}`, x: mid, y: top - 5, text: grp.rows.length ? spec.count(grp.rows) : "no ads", cls: "waffle-count" });
    });

    const animate = change && !reduceMotion;
    const t = svg.transition().duration(!animate ? 0 : change === "filter" ? 650 : 1000).ease(d3.easeCubicInOut);
    const intro = animate && change === "intro"; // dots start scattered and grey, then settle into the waffles
    const r = g.s * 0.38;

    dotLayer.selectAll("circle").data(rows, (d) => d.id).join(
      (enter) => enter.append("circle")
        .attr("cx", (d) => (intro ? Math.random() * width : pos.get(d.id).x))
        .attr("cy", (d) => (intro ? Math.random() * height : pos.get(d.id).y))
        .attr("r", animate && !intro ? 0 : r)
        .style("fill", intro ? "var(--neutral)" : spec.fill)
        .on("mousemove", (event, d) => showTooltip(event, tooltipFor(d)))
        .on("mouseleave", hideTooltip),
      (update) => update,
      (exit) => exit.transition(t).attr("r", 0).remove()
    )
      .transition(t)
      // A view change ripples across the dots, like the old intro; a filter change moves them together.
      .delay((d, i) => (intro ? 900 : 0) + (animate && change !== "filter" ? (i % 60) * 5 + Math.floor(i / 60) * 22 : 0))
      .attr("cx", (d) => pos.get(d.id).x)
      .attr("cy", (d) => pos.get(d.id).y)
      .attr("r", r)
      .style("fill", spec.fill);

    labelLayer.selectAll("text").data(labels, (d) => d.key).join(
      (enter) => enter.append("text").attr("text-anchor", "middle")
        .attr("x", (d) => d.x).attr("y", (d) => d.y).style("opacity", 0),
      (update) => update,
      (exit) => exit.remove()
    )
      .attr("class", (d) => d.cls)
      .text((d) => d.text)
      .transition(t)
      .attr("x", (d) => d.x).attr("y", (d) => d.y)
      .style("opacity", 1);
  }

  return {
    update(args) {
      last = args;
      draw(args, args.intro ? "intro" : args.animate ? "filter" : null);
    },
    /** Rearrange the dots into another view (used by the story's steps). */
    setView(key) {
      if (key === view || !VIEWS[key]) return;
      view = key;
      if (last) draw(last, "view");
    },
  };
}

// Largest dot spacing that fits every group side by side in the plot.
function fit(groups, width, height, gapUnits) {
  const k = groups.length;
  const tallest = Math.max(1, d3.max(groups, (g) => g.rows.length));
  const plotH = Math.max(20, height - LABEL_TOP - LABEL_BOTTOM);
  let best = { s: 0, cols: 1 };
  for (let cols = 1; cols <= 60; cols++) {
    const s = Math.min(width / (k * cols + (k - 1) * gapUnits), plotH / Math.ceil(tallest / cols), 22);
    if (s > best.s) best = { s, cols };
  }
  const used = k * best.cols * best.s + (k - 1) * gapUnits * best.s;
  return { ...best, gap: gapUnits, x0: (width - used) / 2 };
}

function tooltipFor(d) {
  const flags = [d.interestMatch ? "matched an interest" : "didn't match an interest", d.intrusive && "felt too personal", d.clicked && "clicked"]
    .filter(Boolean).join(" · ");
  return `<strong>${d.category}</strong><br>${d.platform} · ${d.placement}<br>Relevance ${d.relevance} of 5 · ${flags}
    <br><span class="muted">Why: ${d.reason}</span>`;
}
