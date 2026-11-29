// Diverging stacked bars · RQ2 · "Matching Interests ≠ Matching Needs"
// Owner: TBD
// Contract: see the header of treemap.js.
//
// Two bars: ads that matched one of our listed interests vs ads that didn't.
// Each bar is split by relevance rating and centred on the neutral rating (3),
// so "not relevant" grows left and "relevant" grows right. A toggle switches
// between three groups (Low 1–2 / Moderate 3 / High 4–5) and all five ratings.
// Follows the people/platform/category/date filters and the Count switch.
import * as d3 from "../d3.js";
import { divergingColor, inkOn } from "../theme.js";
import { PARTICIPANTS } from "../state.js";
import { showTooltip, hideTooltip } from "../tooltip.js";

const BARS = [
  { key: true, label: "Matched an interest" },
  { key: false, label: "Didn't match" },
];
const MODES = {
  grouped: [
    { key: "low", label: "Low", detail: "1–2", title: "Low (rated 1–2)", test: (r) => r <= 2 },
    { key: "mid", label: "Moderate", detail: "3", title: "Moderate (rated 3)", test: (r) => r === 3 },
    { key: "high", label: "High", detail: "4–5", title: "High (rated 4–5)", high: true, test: (r) => r >= 4 },
  ],
  all: [1, 2, 3, 4, 5].map((r) => ({ key: r, label: String(r), title: `Rated ${r}`, high: r >= 4, test: (v) => v === r })),
};
const BOTTOM = 22; // axis labels
const pct = d3.format(".0%");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function createLikert(container) {
  const root = d3.select(container);
  let mode = "grouped";
  let last = null;
  let previous = new Map(); // "bar|segment" → [x0, x1] in share units, so segments glide

  const controls = root.append("div").attr("class", "chart-controls");
  const toggle = controls.append("div").attr("class", "seg seg-mini").attr("role", "radiogroup").attr("aria-label", "Ratings shown");
  toggle.selectAll("button").data([["grouped", "Low · Moderate · High"], ["all", "All five ratings"]]).join("button")
    .attr("type", "button").attr("role", "radio")
    .text((d) => d[1])
    .on("click", (event, d) => {
      if (mode === d[0]) return;
      mode = d[0];
      if (last) draw(last, !reduceMotion);
    });
  const legend = controls.append("div").attr("class", "legend");
  const plot = root.append("div").attr("class", "chart-plot");
  const svg = plot.append("svg").attr("role", "group").attr("aria-label", "Relevance ratings for ads that matched an interest versus ads that didn't");
  const note = root.append("p").attr("class", "chart-note");

  function draw({ rows, state }, animate = false) {
    const segments = MODES[mode];
    toggle.selectAll("button").attr("aria-checked", (d) => d[0] === mode).classed("is-on", (d) => d[0] === mode);
    legend.html(segments.map((s) =>
      `<span class="legend-item"><span class="legend-swatch" style="background:${divergingColor(s.key)}"></span>${s.label}${s.detail ? ` <span class="muted">${s.detail}</span>` : ""}</span>`).join(""));

    // Share of each bar in each segment; "each person equally" averages each person's shares.
    const data = BARS.map((bar) => {
      const barRows = rows.filter((d) => d.interestMatch === bar.key);
      const shares = segments.map((s) => shareOf(barRows, s, state.weighting));
      const counts = segments.map((s) => barRows.filter((d) => s.test(d.relevance)).length);
      return { ...bar, n: barRows.length, people: new Set(barRows.map((d) => d.participant)).size, shares, counts };
    });

    // Lay each bar out around the middle of its neutral segment.
    const mid = Math.floor(segments.length / 2);
    for (const bar of data) {
      const start = -(d3.sum(bar.shares.slice(0, mid)) + bar.shares[mid] / 2);
      let x = start;
      bar.segs = segments.map((s, i) => {
        const seg = { bar, seg: s, i, share: bar.shares[i], count: bar.counts[i], x0: x, x1: x + bar.shares[i] };
        x += bar.shares[i];
        return seg;
      });
    }

    // The takeaway in one line (set before measuring, since it takes room below the plot).
    const high = data.map((b) => (b.n ? d3.sum(b.segs.filter((s) => s.seg.high), (s) => s.share) : NaN));
    note.text(high.every(Number.isFinite)
      ? `Rated 4–5: ${pct(high[0])} of matched ads vs ${pct(high[1])} of the rest${state.weighting === "balanced" ? " (each person counted equally)" : ""}.`
      : "");

    const width = plot.node().clientWidth;
    const height = plot.node().clientHeight;
    const labelW = width < 380 ? 96 : 128;
    const reach = Math.max(0.5, d3.max(data.flatMap((b) => b.n ? [-b.segs[0].x0, b.segs.at(-1).x1] : [0])));
    const extent = Math.min(1, Math.ceil(reach * 4) / 4);
    const x = d3.scaleLinear().domain([-extent, extent]).range([labelW + 8, width - 6]);
    const rowH = Math.max(28, Math.min(130, (height - BOTTOM) / BARS.length));
    const barH = Math.min(46, Math.round(rowH * 0.56));

    svg.attr("width", width).attr("height", height).attr("viewBox", [0, 0, width, height]);
    svg.selectAll("*").remove();

    // Grid and axis: distance from the neutral middle, both ways.
    const step = extent > 0.5 ? 0.5 : 0.25;
    const half = d3.range(step, extent + 0.001, step);
    const ticks = [...half.map((v) => -v).reverse(), 0, ...half];
    const axisY = BARS.length * rowH;
    const grid = svg.append("g");
    grid.selectAll("line").data(ticks).join("line")
      .attr("x1", (v) => x(v)).attr("x2", (v) => x(v)).attr("y1", 2).attr("y2", axisY + 4)
      .style("stroke", (v) => (v === 0 ? "var(--text-muted)" : "var(--grid)"))
      .style("stroke-dasharray", (v) => (v === 0 ? "2 3" : null));
    grid.selectAll("text").data(ticks).join("text")
      .attr("x", (v) => x(v)).attr("y", axisY + 17).attr("text-anchor", "middle")
      .style("font-size", "11px").style("fill", "var(--text-muted)")
      .text((v) => pct(Math.abs(v)));

    const row = svg.append("g").selectAll("g").data(data).join("g")
      .attr("transform", (d, i) => `translate(0,${i * rowH})`);
    row.append("text").attr("x", 0).attr("y", rowH / 2 - 2)
      .style("fill", "var(--text-primary)").style("font-weight", 600).style("font-size", width < 380 ? "11.5px" : "12.5px")
      .text((d) => d.label);
    row.append("text").attr("x", 0).attr("y", rowH / 2 + 13)
      .style("fill", "var(--text-muted)").style("font-size", "11px")
      .text((d) => `${d.n} ads`);

    // Segments with a 2px surface gap; on a filter or mode change they glide from where they were.
    const barY = (rowH - barH) / 2;
    const keyOf = (d) => `${d.bar.key}|${d.seg.key}`;
    const from = (d) => (animate && previous.has(keyOf(d)) ? previous.get(keyOf(d)) : [d.x0, d.x1]);
    const segX = ([a]) => x(a) + 1;
    const segW = ([a, b]) => Math.max(0, x(b) - x(a) - 2);
    const seg = row.append("g").selectAll("g").data((d) => (d.n ? d.segs : [])).join("g")
      .on("mousemove", (event, d) => showTooltip(event, tooltipFor(d, state)))
      .on("mouseleave", hideTooltip);
    const rect = seg.append("rect")
      .attr("y", barY).attr("height", barH).attr("rx", 3)
      .attr("x", (d) => segX(from(d))).attr("width", (d) => segW(from(d)))
      .style("fill", (d) => divergingColor(d.seg.key));
    const text = seg.append("text")
      .attr("y", barY + barH / 2 + 4).attr("text-anchor", "middle")
      .style("font-size", "11px").style("font-weight", 600).style("pointer-events", "none")
      .style("fill", (d) => inkOn(divergingColor(d.seg.key)))
      .attr("x", (d) => (x(d.x0) + x(d.x1)) / 2)
      .text((d) => (x(d.x1) - x(d.x0) > 30 ? pct(d.share) : ""));
    if (animate) {
      const t = svg.transition().duration(650).ease(d3.easeCubicInOut);
      rect.transition(t).attr("x", (d) => segX([d.x0, d.x1])).attr("width", (d) => segW([d.x0, d.x1]));
      text.style("opacity", 0).transition(t).style("opacity", 1);
    } else {
      rect.attr("x", (d) => segX([d.x0, d.x1])).attr("width", (d) => segW([d.x0, d.x1]));
    }
    previous = new Map(data.flatMap((b) => b.segs.map((d) => [keyOf(d), [d.x0, d.x1]])));
    row.filter((d) => !d.n).append("text").attr("x", x(0)).attr("y", rowH / 2 + 4).attr("text-anchor", "middle")
      .style("fill", "var(--text-muted)").text("no ads with these filters");

  }

  return {
    update(args) {
      last = args;
      draw(args, args.animate);
    },
  };
}

function shareOf(rows, segment, weighting) {
  if (!rows.length) return 0;
  if (weighting !== "balanced") return rows.filter((d) => segment.test(d.relevance)).length / rows.length;
  const byPerson = d3.group(rows, (d) => d.participant);
  return d3.mean(PARTICIPANTS.filter((p) => byPerson.has(p)), (p) => {
    const own = byPerson.get(p);
    return own.filter((d) => segment.test(d.relevance)).length / own.length;
  });
}

function tooltipFor(d, state) {
  const head = `<strong>${d.bar.label} · ${d.seg.title}</strong>`;
  const pooled = `${d.count} of ${d.bar.n} ads · ${pct(d.count / d.bar.n)}`;
  if (state.weighting !== "balanced") return `${head}<br>${pooled}`;
  return `${head}<br>${pct(d.share)} averaged over ${d.bar.people} ${d.bar.people === 1 ? "person" : "people"}<br><span class="muted">Every ad once: ${pooled}</span>`;
}
