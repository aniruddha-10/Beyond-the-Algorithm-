// Waffle (unit) chart · Act I / RQ2 · "A Match Doesn't Mean It Matters"
// Owner: TBD
// Contract: see the header of treemap.js.
//
// Every dot is one ad, in two waffles: ads that matched one of the interests we
// listed beforehand, and ads that didn't. One thing is highlighted: the ads that
// felt relevant (we rated them 4 or 5 out of 5). Everything else is grey.
// The count above each waffle says how many of its ads felt relevant.
// Interaction: show both apps or one ("Both apps / Instagram / YouTube"), and click a
// dot to open the ad behind it as a small card.
// Dots carry data-key ("matched" / "unmatched") so story steps can focus one waffle.
// Privacy: tooltips show category, platform, placement, rating and reason only.
import * as d3 from "../d3.js";
import { showTooltip, hideTooltip } from "../tooltip.js";

const GROUPS = [
  { key: "matched", label: "Matched an interest", test: (d) => d.interestMatch },
  { key: "unmatched", label: "Didn't match", test: (d) => !d.interestMatch },
];
const LABEL_TOP = 20;    // room for the count above the tallest stack
const LABEL_BOTTOM = 22; // room for the group name under the baseline
const GAP = 3;           // space between the two waffles, in dot widths
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const relevant = (d) => d.relevance >= 4;
const pct = d3.format(".0%");

export function createWaffle(container) {
  const root = d3.select(container);
  let app = "all";       // which app's ads to show
  let pinned = null;     // the ad whose card is open
  let last = null;

  const controls = root.append("div").attr("class", "chart-controls");
  const toggle = controls.append("div").attr("class", "chart-toggle").attr("role", "radiogroup").attr("aria-label", "Show ads from")
    .selectAll("button").data([["all", "Both apps"], ["Instagram", "Instagram"], ["YouTube", "YouTube"]]).join("button")
    .attr("type", "button").attr("role", "radio")
    .text((d) => d[1])
    .on("click", (event, d) => {
      if (d[0] === app) return;
      app = d[0];
      pin(null);
      if (last) draw(last, "filter");
    });
  controls.append("div").attr("class", "legend").html(`
    <span class="legend-item"><span class="legend-swatch waffle-swatch-on"></span>Felt relevant (we rated it 4 or 5 out of 5)</span>
    <span class="legend-item"><span class="legend-swatch waffle-swatch-off"></span>Didn't</span>`);
  const plot = root.append("div").attr("class", "chart-plot");
  const svg = plot.append("svg").attr("role", "img");
  const labelLayer = svg.append("g");
  const dotLayer = svg.append("g");
  // Clicking a dot opens the real ad behind it as a little card (no person or brand shown).
  const card = plot.append("div").attr("class", "dot-card").attr("hidden", "").attr("aria-live", "polite");

  function pin(d) {
    pinned = d && d !== pinned ? d : null;
    dotLayer.selectAll("circle").classed("is-pinned", (x) => x === pinned);
    if (!pinned) { card.attr("hidden", ""); return; }
    hideTooltip();
    const logo = pinned.platform === "Instagram" ? "img/instagram.svg" : "img/youtube.svg";
    card.attr("hidden", null).html(`
      <button type="button" class="dot-card-close" aria-label="Close">×</button>
      <div class="ad-top"><img class="ad-avatar" src="${logo}" alt=""><span><strong>${pinned.platform}</strong> · ${pinned.placement}</span><span class="ad-sponsored">Sponsored</span></div>
      <div class="dot-card-media">${pinned.category}</div>
      <p><b>We rated it ${pinned.relevance} of 5</b> · ${relevant(pinned) ? "felt relevant" : "didn't feel relevant"}</p>
      <p>${pinned.interestMatch ? "Matched an interest we listed" : "Didn't match an interest we listed"}</p>
      <p class="muted">Why we think we saw it: ${pinned.reason}</p>`);
    card.select(".dot-card-close").on("click", () => pin(null));
  }

  // change: "intro" (first visit), "filter" (data changed) or null (resize, theme).
  function draw({ rows: allRows }, change) {
    toggle.attr("aria-checked", (d) => d[0] === app).classed("is-on", (d) => d[0] === app);
    const rows = app === "all" ? allRows : allRows.filter((d) => d.platform === app);
    // Relevant ads sit at the bottom of each waffle, so the highlighted share reads as a level.
    const groups = GROUPS.map((g) => ({
      ...g,
      rows: rows.filter(g.test).sort((a, b) => relevant(b) - relevant(a) || a.id - b.id),
    }));
    for (const g of groups) g.hits = g.rows.filter(relevant).length;

    const width = plot.node().clientWidth;
    const height = plot.node().clientHeight;
    const g = fit(groups, width, height);
    svg.attr("width", width).attr("height", height).attr("viewBox", [0, 0, width, height])
      .attr("aria-label", groups.map((grp) => `${grp.label}: ${grp.hits} of ${grp.rows.length} felt relevant`).join(". "));

    // Dot positions: each waffle grows up from one shared baseline.
    const pos = new Map();
    const labels = [];
    const baseline = height - LABEL_BOTTOM;
    groups.forEach((grp, i) => {
      const x0 = g.x0 + i * (g.cols * g.s + GAP * g.s);
      grp.rows.forEach((d, k) => pos.set(d.id, {
        x: x0 + (k % g.cols) * g.s + g.s / 2,
        y: baseline - Math.floor(k / g.cols) * g.s - g.s / 2,
      }));
      const mid = x0 + (g.cols * g.s) / 2;
      const top = baseline - Math.ceil(grp.rows.length / g.cols) * g.s;
      labels.push({ key: `name-${grp.key}`, x: mid, y: baseline + 15, text: width < 480 ? grp.label : `${grp.label} · ${grp.rows.length} ads`, cls: "waffle-name" });
      labels.push({
        key: `count-${grp.key}`, x: mid, y: top - 6, cls: "waffle-count",
        text: !grp.rows.length ? "no ads"
          : width < 480 ? `${grp.hits}/${grp.rows.length} relevant · ${pct(grp.hits / grp.rows.length)}`
            : `${grp.hits} of ${grp.rows.length} felt relevant (${pct(grp.hits / grp.rows.length)})`,
      });
    });

    const animate = change && !reduceMotion;
    const t = svg.transition().duration(!animate ? 0 : change === "filter" ? 650 : 1000).ease(d3.easeCubicInOut);
    const intro = animate && change === "intro"; // dots start scattered and grey, then settle into the waffles
    const r = g.s * 0.38;
    const fill = (d) => (relevant(d) ? "var(--accent)" : "var(--neutral)");

    dotLayer.selectAll("circle").data(rows, (d) => d.id).join(
      (enter) => enter.append("circle")
        .attr("cx", (d) => (intro ? Math.random() * width : pos.get(d.id).x))
        .attr("cy", (d) => (intro ? Math.random() * height : pos.get(d.id).y))
        .attr("r", animate && !intro ? 0 : r)
        .style("fill", intro ? "var(--neutral)" : fill)
        .on("mousemove", (event, d) => { if (!pinned) showTooltip(event, tooltipFor(d)); })
        .on("mouseleave", hideTooltip)
        .on("click", (event, d) => pin(d)),
      (update) => update,
      (exit) => exit.transition(t).attr("r", 0).remove()
    )
      .attr("data-key", (d) => (d.interestMatch ? "matched" : "unmatched"))
      .transition(t)
      // The first appearance ripples across the dots; a filter change moves them together.
      .delay((d, i) => (intro ? 900 + (i % 60) * 5 + Math.floor(i / 60) * 22 : 0))
      .attr("cx", (d) => pos.get(d.id).x)
      .attr("cy", (d) => pos.get(d.id).y)
      .attr("r", r)
      .style("fill", fill);

    labelLayer.selectAll("text").data(labels, (d) => d.key).join(
      (enter) => enter.append("text").attr("text-anchor", "middle")
        .attr("x", (d) => d.x).attr("y", (d) => d.y).style("opacity", 0),
      (update) => update,
      (exit) => exit.remove()
    )
      .attr("class", (d) => d.cls)
      .attr("data-key", (d) => d.key.split("-")[1])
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
    /** Show both apps or one ("all" | "Instagram" | "YouTube"); the story's steps reset it to "all". */
    setApp(next) {
      if (next === app) return;
      app = next;
      pin(null);
      if (last) draw(last, "filter");
    },
  };
}

// Largest dot spacing that fits both waffles side by side in the plot.
function fit(groups, width, height) {
  const k = groups.length;
  const tallest = Math.max(1, d3.max(groups, (g) => g.rows.length));
  const plotH = Math.max(20, height - LABEL_TOP - LABEL_BOTTOM);
  let best = { s: 0, cols: 1 };
  for (let cols = 1; cols <= 60; cols++) {
    const s = Math.min(width / (k * cols + (k - 1) * GAP), plotH / Math.ceil(tallest / cols), 22);
    if (s > best.s) best = { s, cols };
  }
  const used = k * best.cols * best.s + (k - 1) * GAP * best.s;
  return { ...best, x0: (width - used) / 2 };
}

function tooltipFor(d) {
  return `<strong>${d.category}</strong><br>${d.platform} · ${d.placement}<br>We rated it ${d.relevance} of 5 · ${d.interestMatch ? "matched an interest" : "didn't match an interest"}
    <br><span class="muted">Why we think we saw it: ${d.reason}</span>`;
}
