// Butterfly chart · RQ1 · "Which platform targets us better?"
// Owner: TBD
// Contract: see the header of treemap.js.
//
// Instagram grows left, YouTube grows right, on one shared 0–100% scale.
// The chart always compares both platforms, so it ignores the platform filter
// and fades the side that is filtered out elsewhere on the dashboard.
import * as d3 from "../d3.js";
import { filterAds, PLATFORMS } from "../state.js";
import { computeMetric, METRICS } from "../metrics.js";
import { platformColor } from "../theme.js";
import { showTooltip, hideTooltip } from "../tooltip.js";

const ROWS = [
  { key: "highRelevanceShare", arrow: "↑" }, // ↑ higher is better, ↓ lower is better (explained in the ⓘ)
  { key: "interestMatchRate", arrow: "↑" },
  { key: "clickRate", arrow: "↑" },
  { key: "seenBeforeRate", arrow: "" },
  { key: "intrusiveRate", arrow: "↓" },
];

const TOP = 34;     // room for the platform headers
const BOTTOM = 26;  // room for the axis labels
const VALUE_W = 44; // room for the value label past the end of a bar
const FADED = 0.3;

export function createButterfly(container) {
  const root = d3.select(container);
  const plot = root.append("div").attr("class", "chart-plot");
  const svg = plot.append("svg").attr("role", "group").attr("aria-label", "Instagram versus YouTube on five measures");
  let previous = new Map(); // "metric|platform" → last value, so bars grow from where they were

  return {
    update({ ads, state, animate }) {
      const base = filterAds(ads, state, { ignore: ["platforms"] });
      const faded = (p) => !state.platforms.includes(p);
      const width = plot.node().clientWidth;
      const narrow = width < 440;
      const labelW = Math.round(Math.min(170, Math.max(narrow ? 146 : 150, width * 0.32)));
      const side = Math.max(40, (width - labelW) / 2 - VALUE_W);
      // Rows share whatever height the panel gives the plot.
      const ROW_H = Math.max(18, Math.min(96, (plot.node().clientHeight - TOP - BOTTOM) / ROWS.length));
      const BAR_H = Math.min(26, Math.round(ROW_H * 0.42));
      const height = TOP + ROWS.length * ROW_H + BOTTOM;

      // x positions: left bars end at leftEdge, right bars start at rightEdge.
      const leftEdge = VALUE_W + side;
      const rightEdge = leftEdge + labelW;
      const x = d3.scaleLinear().domain([0, 1]).range([0, side]);

      const byPlatform = new Map(PLATFORMS.map((p) => [p, base.filter((d) => d.platform === p)]));
      const data = ROWS.flatMap((row, i) =>
        PLATFORMS.map((platform) => {
          const rows = byPlatform.get(platform);
          const m = computeMetric(row.key, rows, state.weighting);
          return { ...row, i, platform, ...m, hits: Math.round(m.value * m.n) };
        })
      );
      svg.attr("width", width).attr("height", height).attr("viewBox", [0, 0, width, height]);
      svg.selectAll("*").remove();

      // Platform headers with n.
      const header = svg.append("g").attr("class", "butterfly-header");
      PLATFORMS.forEach((p) => {
        const isLeft = p === "Instagram";
        const g = header.append("g").style("opacity", faded(p) ? FADED : 1);
        const cx = isLeft ? leftEdge - 6 : rightEdge + 6;
        g.append("rect")
          .attr("x", isLeft ? cx - 10 : cx).attr("y", 6).attr("width", 10).attr("height", 10).attr("rx", 3)
          .style("fill", platformColor(p));
        g.append("text")
          .attr("x", isLeft ? cx - 16 : cx + 16).attr("y", 15)
          .attr("text-anchor", isLeft ? "end" : "start")
          .style("fill", "var(--text-primary)").style("font-weight", 600)
          .text(p);
        g.append("text")
          .attr("x", isLeft ? cx - 16 : cx + 16).attr("y", 29)
          .attr("text-anchor", isLeft ? "end" : "start")
          .style("font-size", "11px").style("fill", "var(--text-muted)")
          .text(`${byPlatform.get(p).length} ads`);
      });

      // Grid at 0 / 50 / 100% on both sides.
      const ticks = side < 110 ? [0, 1] : [0, 0.5, 1];
      const grid = svg.append("g").attr("class", "butterfly-grid");
      const gridX = (v, isLeft) => (isLeft ? leftEdge - x(v) : rightEdge + x(v));
      for (const isLeft of [true, false]) {
        grid.selectAll(null).data(ticks).join("line")
          .attr("x1", (v) => gridX(v, isLeft)).attr("x2", (v) => gridX(v, isLeft))
          .attr("y1", TOP).attr("y2", height - BOTTOM + 4)
          .style("stroke", "var(--grid)");
        grid.selectAll(null).data(ticks).join("text")
          .attr("x", (v) => gridX(v, isLeft)).attr("y", height - 6)
          .attr("text-anchor", "middle")
          .style("font-size", "11px").style("fill", "var(--text-muted)")
          .text((v) => d3.format(".0%")(v));
      }

      // Row labels in the middle column.
      const label = svg.append("g").selectAll("g").data(ROWS).join("g")
        .attr("data-key", (d) => d.key) // the story can focus rows by metric
        .attr("transform", (d, i) => `translate(${leftEdge + labelW / 2},${TOP + i * ROW_H + ROW_H / 2})`)
        .attr("text-anchor", "middle");
      label.append("text").attr("y", 4).style("fill", "var(--text-primary)").style("font-size", narrow ? "11.5px" : "13px")
        .text((d) => METRICS[d.key].label)
        .append("tspan").attr("dx", 5).style("fill", "var(--text-muted)").text((d) => d.arrow);

      // Bars, value labels and a full-width hover target per side.
      const cell = svg.append("g").selectAll("g").data(data).join("g")
        .attr("class", "butterfly-cell")
        .attr("data-key", (d) => d.key)
        .attr("transform", (d) => `translate(0,${TOP + d.i * ROW_H})`)
        .style("opacity", (d) => (faded(d.platform) ? FADED : 1));

      // On a filter change, bars and labels start at their previous value and glide to the new one.
      const barY = (ROW_H - BAR_H) / 2;
      const keyOf = (d) => `${d.key}|${d.platform}`;
      const from = (d) => (animate && Number.isFinite(previous.get(keyOf(d))) ? previous.get(keyOf(d)) : d.value);
      const barPath = (d, v) => {
        const w = Number.isFinite(v) ? Math.max(0.01, x(v)) : 0.01;
        return d.platform === "Instagram"
          ? bar(leftEdge - w, barY, w, BAR_H, "left")
          : bar(rightEdge, barY, w, BAR_H, "right");
      };
      const labelX = (d, v) => {
        const w = Number.isFinite(v) ? x(v) : 0;
        return d.platform === "Instagram" ? leftEdge - w - 6 : rightEdge + w + 6;
      };
      const t = svg.transition().duration(animate ? 650 : 0).ease(d3.easeCubicInOut);

      const bars = cell.append("path")
        .attr("d", (d) => barPath(d, from(d)))
        .style("fill", (d) => platformColor(d.platform))
        .style("opacity", (d) => (Number.isFinite(d.value) && d.value > 0 ? 1 : 0));
      const values = cell.append("text")
        .attr("x", (d) => labelX(d, from(d)))
        .attr("y", ROW_H / 2 + 4)
        .attr("text-anchor", (d) => (d.platform === "Instagram" ? "end" : "start"))
        .style("font-variant-numeric", "tabular-nums")
        .style("fill", "var(--text-secondary)")
        .text((d) => (Number.isFinite(d.value) ? METRICS[d.key].format(from(d)) : "no ads"));
      if (animate) {
        bars.transition(t).attr("d", (d) => barPath(d, d.value));
        values.transition(t)
          .attr("x", (d) => labelX(d, d.value))
          .textTween((d) => {
            if (!Number.isFinite(d.value)) return () => "no ads";
            const i = d3.interpolateNumber(from(d), d.value);
            return (tt) => METRICS[d.key].format(i(tt));
          });
      }
      previous = new Map(data.map((d) => [keyOf(d), d.value]));

      cell.append("rect")
        .attr("x", (d) => (d.platform === "Instagram" ? 0 : rightEdge))
        .attr("width", (d) => (d.platform === "Instagram" ? leftEdge : Math.max(0, width - rightEdge)))
        .attr("height", ROW_H)
        .style("fill", "transparent")
        .on("mousemove", (event, d) => showTooltip(event, tooltipFor(d, state)))
        .on("mouseleave", hideTooltip);
    },
  };
}

function tooltipFor(d, state) {
  const title = `<strong>${d.platform} · ${METRICS[d.key].label}</strong>`;
  if (!Number.isFinite(d.value)) return `${title}<br>No ${d.platform} ads match the filters.`;
  const value = METRICS[d.key].format(d.value);
  if (state.weighting === "pooled") return `${title}<br>${value} (${d.hits} of ${d.n} ads)`;
  const people = d.byParticipant.map((p) => `${p.participant} ${METRICS[d.key].format(p.value)} (${p.n})`).join(" · ");
  return `${title}<br>${value}: average of ${d.people} ${d.people === 1 ? "person" : "people"}, ${d.n} ads
    <br><span class="muted">${people}</span>`;
}

/** Horizontal bar with 4px rounded corners on the outer end only. */
function bar(x, y, w, h, roundSide) {
  const r = Math.min(4, w / 2, h / 2);
  if (roundSide === "right") {
    return `M${x},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + h - r}A${r},${r} 0 0 1 ${x + w - r},${y + h}H${x}Z`;
  }
  return `M${x + w},${y}H${x + r}A${r},${r} 0 0 0 ${x},${y + r}V${y + h - r}A${r},${r} 0 0 0 ${x + r},${y + h}H${x + w}Z`;
}
