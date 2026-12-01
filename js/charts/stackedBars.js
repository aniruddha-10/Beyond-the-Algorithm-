// Stacked bars · Act III / RQ3 · "When Relevant Becomes Uncomfortable"
// Owner: TBD
// Contract: see the header of treemap.js.
//
// One bar per relevance rating we gave (1–5, as logged). Each bar is all the ads with
// that rating, split into the ones we ticked "too personal" (pink, from the bottom)
// and the rest (grey). The pink share climbing from 1/5 to 5/5 is the whole point.
// "Instagram vs YouTube" splits every bar into two (each app's logo underneath), so you
// can see the climb happens on both apps. Counts live in the tooltip.
// Bars carry data-key ("r1" … "r5") so story steps can focus them. Counts every ad once.
// Returns { update, setSplit } for the story's steps.
import * as d3 from "../d3.js";
import { intrusiveColor } from "../theme.js";
import { showTooltip, hideTooltip } from "../tooltip.js";

const RATINGS = [1, 2, 3, 4, 5];
const NOTE = { 1: "not relevant", 3: "general interest", 5: "specific need" };
const APPS = [
  { key: "Instagram", logo: "img/instagram.svg" },
  { key: "YouTube", logo: "img/youtube.svg" },
];
const FEW = 5;
const M = { top: 34, right: 12, bottom: 58, left: 44 };
const pct = d3.format(".0%");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function createStackedBars(container) {
  const root = d3.select(container);
  let split = false;
  let drawn = false;
  let last = null;
  let previous = new Map(); // piece id → { x, w, rate }, so bars split and merge smoothly

  const controls = root.append("div").attr("class", "chart-controls");
  const toggle = controls.append("div").attr("class", "chart-toggle").attr("role", "radiogroup").attr("aria-label", "Show bars");
  toggle.selectAll("button").data([[false, "All ads"], [true, "Instagram vs YouTube"]]).join("button")
    .attr("type", "button").attr("role", "radio")
    .text((d) => d[1])
    .on("click", (event, d) => setSplit(d[0]));
  const legend = controls.append("div").attr("class", "legend");
  const plot = root.append("div").attr("class", "chart-plot");
  const svg = plot.append("svg").attr("role", "group").attr("aria-label", "For each relevance rating, the share of ads that felt too personal");

  const stats = (ads) => {
    const hits = ads.filter((d) => d.intrusive).length;
    return { n: ads.length, hits, rate: ads.length ? hits / ads.length : 0 };
  };

  function draw({ rows }, animate = false) {
    const pink = intrusiveColor(0.85);
    toggle.selectAll("button").attr("aria-checked", (d) => d[0] === split).classed("is-on", (d) => d[0] === split);
    legend.html(`
      <span class="legend-item"><span class="legend-swatch" style="background:${pink}"></span>Felt too personal (we ticked “too personal”)</span>
      <span class="legend-item"><span class="legend-swatch" style="background:var(--neutral)"></span>Didn't</span>`);

    const groups = RATINGS.map((r) => {
      const ads = rows.filter((d) => d.relevance === r);
      return { rating: r, key: `r${r}`, ...stats(ads), apps: APPS.map((a) => ({ ...a, ...stats(ads.filter((d) => d.platform === a.key)) })) };
    });

    const width = plot.node().clientWidth;
    const height = plot.node().clientHeight;
    svg.attr("width", width).attr("height", height).attr("viewBox", [0, 0, width, height]);
    const compact = width < 480;
    const x = d3.scaleBand().domain(RATINGS).range([M.left, width - M.right]).paddingInner(compact ? 0.24 : 0.32).paddingOuter(0.12);
    const y = d3.scaleLinear().domain([0, 1]).range([height - M.bottom, M.top]);
    const bw = x.bandwidth();
    const gap = Math.max(3, bw * 0.08);
    const subW = (bw - gap) / 2;

    // Pieces: one per rating, or one per rating and app.
    const pieces = groups.flatMap((g) => (split
      ? g.apps.map((a, i) => ({ ...a, id: `${g.key}|${a.key}`, group: g, x: x(g.rating) + i * (subW + gap), w: subW }))
      : [{ ...g, id: g.key, group: g, x: x(g.rating), w: bw }]));
    // Where a piece starts: its own last position, or (when it first appears) where its rating's bar was.
    const start = (p) => previous.get(p.id) ?? previous.get(p.group.key)
      ?? previous.get(`${p.group.key}|Instagram`) ?? { x: p.x, w: p.w, rate: drawn ? p.rate : 0 };

    const grow = !drawn && animate && !reduceMotion; // first appearance: pink rises bar by bar
    const t = svg.transition().duration(animate && !reduceMotion ? 800 : 0).ease(d3.easeCubicInOut);
    const delay = (p) => (grow ? 250 + (p.group.rating - 1) * 160 : 0);

    svg.selectAll("*").remove();

    // Grid and y axis (share of that rating's ads).
    const grid = svg.append("g");
    grid.selectAll("line").data([0, 0.25, 0.5, 0.75, 1]).join("line").attr("class", "sb-grid")
      .attr("x1", M.left).attr("x2", width - M.right).attr("y1", y).attr("y2", y);
    grid.selectAll("text").data([0, 0.5, 1]).join("text").attr("class", "sb-tick")
      .attr("x", M.left - 8).attr("y", (v) => y(v) + 4).attr("text-anchor", "end").text(pct);

    const piece = svg.append("g").selectAll("g").data(pieces).join("g")
      .attr("class", "sb-bar")
      .attr("data-key", (p) => p.group.key)
      .classed("is-few", (p) => p.n < FEW)
      .attr("tabindex", 0)
      .attr("aria-label", (p) => `Rated ${p.group.rating} out of 5${p.logo ? ` on ${p.key}` : ""}: ${p.hits} of ${p.n} felt too personal`)
      .on("mousemove", (event, p) => showTooltip(event, tipFor(p)))
      .on("mouseleave", hideTooltip);

    // Grey: every ad with this rating. Pink: the too-personal share, from the bottom.
    piece.append("rect").attr("class", "sb-rest").attr("rx", 6)
      .attr("x", (p) => start(p).x).attr("width", (p) => start(p).w)
      .attr("y", y(1)).attr("height", y(0) - y(1))
      .transition(t).attr("x", (p) => p.x).attr("width", (p) => p.w);
    piece.append("rect").attr("class", "sb-hot").attr("rx", 6).style("fill", pink)
      .attr("x", (p) => start(p).x).attr("width", (p) => start(p).w)
      .attr("y", (p) => y(start(p).rate)).attr("height", (p) => y(0) - y(start(p).rate))
      .transition(t).delay(delay)
      .attr("x", (p) => p.x).attr("width", (p) => p.w)
      .attr("y", (p) => y(p.rate)).attr("height", (p) => y(0) - y(p.rate));

    // The share sits just above the pink level (counts are in the tooltip).
    piece.append("text").attr("class", "sb-pct").attr("text-anchor", "middle")
      .classed("is-small", split)
      .attr("x", (p) => start(p).x + start(p).w / 2).attr("y", (p) => y(start(p).rate) - 10)
      .style("opacity", (p) => (grow || !previous.has(p.id) ? 0 : 1))
      .text((p) => (p.n ? pct(p.rate) : "–"))
      .transition(t).delay(delay)
      .attr("x", (p) => p.x + p.w / 2).attr("y", (p) => y(p.rate) - 10)
      .style("opacity", 1);

    // In split mode, each piece gets its app's logo underneath.
    if (split) {
      piece.append("image").attr("class", "sb-logo").attr("href", (p) => p.logo)
        .attr("width", 14).attr("height", 14)
        .attr("x", (p) => p.x + p.w / 2 - 7).attr("y", y(0) + 6)
        .style("opacity", 0).transition(t).style("opacity", 1);
    }

    // x axis: the rating and what it means (with the ad count when not split).
    const axis = svg.append("g").selectAll("g").data(groups).join("g")
      .attr("transform", (g) => `translate(${x(g.rating) + bw / 2},${y(0) + (split ? 18 : 0)})`);
    axis.append("text").attr("class", "sb-rating").attr("y", 20).attr("text-anchor", "middle").text((g) => `${g.rating}/5`);
    axis.append("text").attr("class", "sb-note").attr("y", 35).attr("text-anchor", "middle")
      // Split mode has logos in that space, so the notes step aside.
      .text((g) => (split ? "" : compact ? `${g.n} ads` : `${g.n} ads${NOTE[g.rating] ? ` · ${NOTE[g.rating]}` : ""}`));
    svg.append("text").attr("class", "sb-axis-title").attr("x", (M.left + width - M.right) / 2).attr("y", height - 2)
      .attr("text-anchor", "middle").text("How relevant we rated the ad →");

    previous = new Map(pieces.map((p) => [p.id, { x: p.x, w: p.w, rate: p.rate }]));
    drawn = drawn || animate || reduceMotion;
  }

  function setSplit(next) {
    if (next === split) return;
    split = next;
    hideTooltip();
    if (last) draw(last, true);
  }

  return {
    update(args) {
      last = args;
      draw(args, args.animate || args.intro);
    },
    /** Split each bar by app, or merge them back (used by the story's steps). */
    setSplit,
  };
}

function tipFor(p) {
  const where = p.logo ? ` · ${p.key}` : "";
  const few = p.n && p.n < FEW ? `<br><span class="muted">Only ${p.n} ads: read with care</span>` : "";
  return `<strong>Rated ${p.group.rating} out of 5${where}</strong><br>${p.hits} of ${p.n} ads felt too personal (${pct(p.rate)})
    <br><span class="muted">${p.n - p.hits} didn't</span>${few}`;
}
