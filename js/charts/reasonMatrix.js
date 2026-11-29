// Relevance–intrusiveness matrix · RQ3 · "When Personalization Gets Too Personal"
// Owner: TBD
// Contract: see the header of treemap.js.
//
// Rows = the connection we believed an ad had to us, columns = relevance 1–5
// (plus an "All" column), colour = share of those ads that felt too personal.
// Cells with fewer than 5 ads are hatched and show raw counts, not a %.
// Click a cell to list the ad categories behind it. Counts every ad once:
// the cells are too small to average per person.
import * as d3 from "../d3.js";
import { intrusiveColor, inkOn } from "../theme.js";
import { showTooltip, hideTooltip } from "../tooltip.js";

const ROWS = [
  { label: "No obvious connection", reasons: ["No obvious connection"] },
  { label: "Recent search/interest", reasons: ["Recent search or interest"] },
  { label: "Product I already use", reasons: ["Product already used"] },
  { label: "Past shopping", reasons: ["Shopping or previous purchase"] },
  { label: "After liking similar", reasons: ["Right after I liked or followed similar content"] },
  { label: "After a conversation", reasons: ["Right after I talked or messaged about it"] },
  { label: "Other reasons", reasons: null }, // everything else, listed in the tooltip
];
const LISTED = new Set(ROWS.flatMap((r) => r.reasons ?? []));
const COLS = [1, 2, 3, 4, 5, "All"];
const FEW = 5;       // fewer ads than this → hatched, counts instead of a %
const HEADER = 20;
const pct = d3.format(".0%");

export function createReasonMatrix(container) {
  const root = d3.select(container);
  let selected = null; // { row, col } of the clicked cell
  let last = null;
  let previous = new Map(); // cell key → last fill, so colours fade on filter changes

  const controls = root.append("div").attr("class", "chart-controls");
  const legend = controls.append("div").attr("class", "legend");
  const plot = root.append("div").attr("class", "chart-plot");
  const svg = plot.append("svg").attr("role", "group").attr("aria-label", "Share of ads that felt too personal, by perceived reason and relevance rating");
  const detail = root.append("p").attr("class", "chart-note matrix-detail");

  function draw({ rows }, animate = false) {
    const stops = d3.range(0, 1.01, 0.25).map((v) => `${intrusiveColor(v)} ${v * 100}%`);
    legend.html(`
      <span class="legend-item">Too personal
        <span class="legend-ramp-wrap"><span class="legend-ramp" style="width:90px;background:linear-gradient(to right, ${stops.join(", ")})"></span>
        <span class="legend-ramp-labels"><span>0%</span><span>100%</span></span></span></span>
      <span class="legend-item"><span class="legend-swatch hatch-swatch"></span>under ${FEW} ads</span>`);

    const otherReasons = d3.rollups(rows.filter((d) => !LISTED.has(d.reason)), (v) => v.length, (d) => d.reason)
      .sort((a, b) => b[1] - a[1]);
    const cells = ROWS.flatMap((row, r) => {
      const inRow = rows.filter((d) => (row.reasons ? row.reasons.includes(d.reason) : !LISTED.has(d.reason)));
      return COLS.map((col, c) => {
        const ads = col === "All" ? inRow : inRow.filter((d) => d.relevance === col);
        const hits = ads.filter((d) => d.intrusive).length;
        return { row, r, col, c, ads, n: ads.length, hits, rate: ads.length ? hits / ads.length : NaN };
      });
    });
    if (selected && !cells.find((d) => d.r === selected.r && d.c === selected.c)?.n) selected = null;

    // Below the matrix: the clicked cell's categories, or the reading note (set before measuring).
    const pick = selected && cells.find((d) => d.r === selected.r && d.c === selected.c);
    detail.classed("has-pick", Boolean(pick));
    if (pick) {
      const cats = d3.rollups(pick.ads, (v) => v.length, (d) => d.category).sort((a, b) => b[1] - a[1]);
      detail.html(`<button type="button" class="matrix-clear" aria-label="Clear the selected cell">×</button>
        <strong>${pick.row.label} · ${colName(pick.col)}</strong>: ${pick.hits} of ${pick.n} felt too personal.
        Categories: ${cats.map(([c, n]) => `${c} ${n}`).join(" · ")}`);
      detail.select(".matrix-clear").on("click", () => choose(pick));
    } else {
      detail.text("Believed reasons, not proof of targeting · click a cell for its categories");
    }

    const width = plot.node().clientWidth;
    const height = plot.node().clientHeight;
    const rowH = Math.max(13, Math.min(60, (height - HEADER) / ROWS.length));
    const small = rowH < 20 || width < 360;

    svg.attr("width", width).attr("height", height).attr("viewBox", [0, 0, width, height]);
    svg.selectAll("*").remove();

    // Row labels first, so the cells start right after the longest one.
    const labels = svg.append("g").selectAll("text").data(ROWS).join("text")
      .attr("x", 0).attr("y", (d, r) => HEADER + r * rowH + rowH / 2 + 4)
      .style("font-size", small ? "11px" : "12px").style("fill", "var(--text-primary)")
      .text((d) => d.label);
    const labelW = Math.ceil(d3.max(labels.nodes(), (n) => n.getComputedTextLength())) + 10;
    const allGap = 8;
    const cellW = Math.max(18, (width - labelW - allGap) / COLS.length);
    const colX = (c) => labelW + c * cellW + (COLS[c] === "All" ? allGap : 0);
    svg.append("defs").append("pattern")
      .attr("id", "matrix-hatch").attr("width", 5).attr("height", 5)
      .attr("patternUnits", "userSpaceOnUse").attr("patternTransform", "rotate(45)")
      .append("line").attr("x1", 0).attr("y1", 0).attr("x2", 0).attr("y2", 5)
      .style("stroke", "var(--text-muted)").style("stroke-width", 1.2).style("opacity", 0.45);

    // Column headers: relevance 1 (not relevant) → 5 (specific need), then All.
    svg.append("text").attr("x", labelW - 8).attr("y", HEADER - 7).attr("text-anchor", "end")
      .style("font-size", "11px").style("fill", "var(--text-muted)").text("Relevance →");
    svg.append("g").selectAll("text").data(COLS).join("text")
      .attr("x", (d, c) => colX(c) + cellW / 2).attr("y", HEADER - 7).attr("text-anchor", "middle")
      .style("font-size", "11px").style("font-weight", (d) => (d === "All" ? 600 : 500))
      .style("fill", (d) => (d === "All" ? "var(--text-primary)" : "var(--text-secondary)"))
      .text((d) => d);

    // Cells.
    const keyOf = (d) => `${d.r}|${d.c}`;
    const fillOf = (d) => (!d.n ? "transparent" : d.n < FEW ? "url(#matrix-hatch)" : intrusiveColor(d.rate));
    const cell = svg.append("g").selectAll("g").data(cells).join("g")
      .attr("class", "matrix-cell")
      .attr("transform", (d) => `translate(${colX(d.c)},${HEADER + d.r * rowH})`)
      .attr("tabindex", (d) => (d.n ? 0 : null))
      .attr("role", (d) => (d.n ? "button" : null))
      .attr("aria-label", (d) => (d.n ? `${d.row.label}, ${colName(d.col)}: ${d.hits} of ${d.n} ads felt too personal` : null))
      .attr("aria-pressed", (d) => (d.n ? isSelected(d) : null))
      .style("cursor", (d) => (d.n ? "pointer" : "default"))
      .on("mousemove", (event, d) => showTooltip(event, tooltipFor(d, otherReasons)))
      .on("mouseleave", hideTooltip)
      .on("click", (event, d) => choose(d))
      .on("keydown", (event, d) => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); choose(d); }
      });
    const fades = (d) => animate && d.n >= FEW && previous.has(keyOf(d)); // colour fades from its last value
    const rect = cell.append("rect")
      .attr("x", 1).attr("y", 1).attr("rx", 3)
      .attr("width", Math.max(0, cellW - 2)).attr("height", Math.max(0, rowH - 2))
      .style("fill", (d) => (fades(d) ? previous.get(keyOf(d)) : fillOf(d)))
      .style("stroke", (d) => (isSelected(d) ? "var(--text-primary)" : !d.n || d.n < FEW ? "var(--border)" : "none"))
      .style("stroke-width", (d) => (isSelected(d) ? 2 : 1));
    rect.filter(fades).transition().duration(500).style("fill", fillOf);
    previous = new Map(cells.filter((d) => d.n >= FEW).map((d) => [keyOf(d), intrusiveColor(d.rate)]));

    cell.filter((d) => d.n && cellW >= 26).append("text")
      .attr("x", cellW / 2).attr("y", rowH / 2 + 4).attr("text-anchor", "middle")
      .style("font-size", small ? "10.5px" : "11.5px").style("font-variant-numeric", "tabular-nums")
      .style("font-weight", (d) => (d.n >= FEW ? 600 : 500))
      .style("pointer-events", "none")
      .style("fill", (d) => (d.n >= FEW ? inkOn(intrusiveColor(d.rate)) : "var(--text-secondary)"))
      .text((d) => (d.n >= FEW ? pct(d.rate) : `${d.hits}/${d.n}`));

    function isSelected(d) {
      return Boolean(selected && selected.r === d.r && selected.c === d.c);
    }
  }

  function choose(d) {
    if (!d.n) return;
    selected = selected && selected.r === d.r && selected.c === d.c ? null : { r: d.r, c: d.c };
    if (last) draw(last, false);
  }

  return {
    update(args) {
      last = args;
      draw(args, args.animate);
    },
  };
}

const colName = (col) => (col === "All" ? "all ratings" : `rated ${col}`);

function tooltipFor(d, otherReasons) {
  const head = `<strong>${d.row.label} · ${colName(d.col)}</strong>`;
  if (!d.n) return `${head}<br>No ads`;
  const body = `${d.hits} of ${d.n} ads felt too personal${d.n >= FEW ? ` (${pct(d.rate)})` : ""}`;
  const few = d.n < FEW ? `<br><span class="muted">Fewer than ${FEW} ads: read with care</span>` : "";
  const other = d.row.reasons ? "" : `<br><span class="muted">${otherReasons.map(([r, n]) => `${r} (${n})`).join(" · ")}</span>`;
  return `${head}<br>${body}${few}${other}<br><span class="muted">Click for its categories</span>`;
}
