// Alluvial flow · RQ3 · "From relevant to invasive"
// Owner: TBD
// Contract: see the header of treemap.js.
//
// Every ad flows through three columns: the connection we believed it had to us,
// the relevance rating we gave it (1–5, as logged), and whether it felt too personal.
// Ribbon thickness = number of ads on that path; colour = how the path ends.
// Hover a ribbon or a box for counts; click a box to follow it (click again to stop).
// Counts every ad once: most paths are too small to average per person.
import * as d3 from "../d3.js";
import { intrusiveColor } from "../theme.js";
import { showTooltip, hideTooltip } from "../tooltip.js";

// Reasons are simplified so the flow stays readable; tooltips list what each group holds.
const CONNECTIONS = [
  { key: "search", label: "Search or interest", short: "Search", reasons: ["Recent search or interest", "Right after I searched for it"] },
  { key: "talk", label: "A conversation", short: "Conversation", reasons: ["Right after I talked or messaged about it"] },
  { key: "bought", label: "Product or shopping", short: "Product/shop", reasons: ["Product already used", "Shopping or previous purchase"] },
  { key: "other", label: "Other reasons", short: "Other", reasons: null }, // everything not listed
  { key: "none", label: "No connection", short: "None", reasons: ["No obvious connection"] },
];
const LISTED = new Map(CONNECTIONS.flatMap((c) => (c.reasons ?? []).map((r) => [r, c.key])));
// The ratings exactly as we logged them: 5 (a specific need) at the top, 1 (not relevant) at the bottom.
const RELEVANCE = [5, 4, 3, 2, 1].map((r) => ({
  key: `r${r}`,
  label: `${r}/5`,
  title: `Rated ${r} out of 5`,
  detail: `rated ${r} out of 5`,
  test: (v) => v === r,
}));
const OUTCOME = [
  { key: "yes", label: "Too personal", short: "Yes" },
  { key: "no", label: "Not", short: "No" },
];
const COLUMN_TITLES = ["Connection we saw", "Relevance rating", "Felt too personal?"];
const SHORT_TITLES = ["Connection", "Rating", "Too personal?"];
const COMPACT = 440; // narrower plots use the short labels
const HEADER = 18;
const NODE_W = 8;
const FEW = 5;
const pct = d3.format(".0%");
const connectionOf = (d) => LISTED.get(d.reason) ?? "other";
const relevanceOf = (d) => RELEVANCE.find((r) => r.test(d.relevance)).key;
const outcomeOf = (d) => (d.intrusive ? "yes" : "no");

export function createFlow(container) {
  const root = d3.select(container);
  let hovered = null; // { col, key } of a box, or { path } of a ribbon
  let pinned = null;  // { col, key } of a clicked box
  let last = null;
  let previous = { strands: new Map(), nodes: new Map() }; // for gliding on filter changes

  const controls = root.append("div").attr("class", "chart-controls");
  controls.append("div").attr("class", "legend").html(`
    <span class="legend-item"><span class="legend-swatch flow-swatch-yes"></span>Ends in too personal</span>
    <span class="legend-item"><span class="legend-swatch flow-swatch-no"></span>Didn't</span>`);
  const plot = root.append("div").attr("class", "chart-plot");
  const svg = plot.append("svg").attr("role", "group").attr("aria-label", "Ads flowing from perceived connection to relevance to whether they felt too personal");
  const caption = root.append("p").attr("class", "chart-note chart-note-wrap").attr("aria-live", "polite");

  function draw({ rows }, animate = false) {
    controls.select(".flow-swatch-yes").style("background", intrusiveColor(0.85));

    // Paths: one strand per (connection, relevance, outcome) with at least one ad.
    const strands = d3.flatRollup(rows, (v) => v, connectionOf, relevanceOf, outcomeOf)
      .map(([c, r, o, ads]) => ({ c, r, o, ads, n: ads.length, path: `${c}|${r}|${o}` }));
    const columns = [
      CONNECTIONS.map((d) => ({ ...d, col: 0, n: d3.sum(strands.filter((s) => s.c === d.key), (s) => s.n) })),
      RELEVANCE.map((d) => ({ ...d, col: 1, n: d3.sum(strands.filter((s) => s.r === d.key), (s) => s.n) })),
      OUTCOME.map((d) => ({ ...d, col: 2, n: d3.sum(strands.filter((s) => s.o === d.key), (s) => s.n) })),
    ].map((nodes) => nodes.filter((d) => d.n > 0));
    if (pinned && !columns[pinned.col].some((d) => d.key === pinned.key)) pinned = null;

    caption.text(captionFor(rows, strands, pinned)); // before measuring: it takes room below the plot

    const width = plot.node().clientWidth;
    const height = plot.node().clientHeight;
    svg.attr("width", width).attr("height", height).attr("viewBox", [0, 0, width, height]);
    svg.selectAll("*").remove();
    if (!rows.length) {
      svg.append("text").attr("x", width / 2).attr("y", height / 2).attr("text-anchor", "middle")
        .style("fill", "var(--text-muted)").text("No ads match these filters");
      return;
    }

    // Labels first, so the flow fills the space between the longest ones.
    const compact = width < COMPACT;
    const labelText = (d) => (compact && d.short) || d.label;
    const left = svg.append("g").selectAll("text").data(columns[0]).join("text").attr("text-anchor", "end").attr("class", "flow-label");
    left.append("tspan").text(labelText);
    left.append("tspan").attr("class", "flow-count").attr("dx", 5).text((d) => d.n);
    const right = svg.append("g").selectAll("text").data(columns[2]).join("text").attr("class", "flow-label");
    right.append("tspan").text(labelText);
    right.append("tspan").attr("class", "flow-count").attr("dx", 5).text((d) => d.n);
    const leftW = Math.ceil(d3.max(left.nodes(), (n) => n.getComputedTextLength())) + 8;
    const rightW = Math.ceil(d3.max(right.nodes(), (n) => n.getComputedTextLength())) + 8;
    const colX = [leftW, (leftW + width - rightW - NODE_W) / 2, width - rightW - NODE_W];

    // Box heights share one scale across columns; small gaps between boxes.
    const total = rows.length;
    const space = height - HEADER - 2;
    const pad = Math.min(8, space * 0.06);
    const ky = d3.min(columns, (nodes) => (space - pad * (nodes.length - 1)) / total);
    for (const nodes of columns) {
      let y = HEADER + (space - (total * ky + pad * (nodes.length - 1))) / 2;
      for (const node of nodes) {
        node.x = colX[node.col];
        node.y = y;
        node.h = node.n * ky;
        y += node.h + pad;
      }
    }
    const nodeOf = (col, key) => columns[col].find((d) => d.key === key);
    const order = (list) => (key) => list.findIndex((d) => d.key === key);
    const [ci, ri, oi] = [order(CONNECTIONS), order(RELEVANCE), order(OUTCOME)];

    // Stack strands inside each box, ordered to keep crossings down.
    const stack = (col, key, sorter, field) => {
      let y = nodeOf(col, key).y;
      for (const s of strands.filter((s) => s[["c", "r", "o"][col]] === key).sort(sorter)) {
        s[field] = y;
        y += s.n * ky;
      }
    };
    columns[0].forEach((d) => stack(0, d.key, (a, b) => ri(a.r) - ri(b.r) || oi(a.o) - oi(b.o), "y0"));
    columns[1].forEach((d) => stack(1, d.key, (a, b) => ci(a.c) - ci(b.c) || oi(a.o) - oi(b.o), "y1"));
    columns[2].forEach((d) => stack(2, d.key, (a, b) => ri(a.r) - ri(b.r) || ci(a.c) - ci(b.c), "y2"));
    for (const s of strands) s.d = ribbon(s, s.n * ky, colX);

    // Column titles.
    svg.append("g").selectAll("text").data(compact ? SHORT_TITLES : COLUMN_TITLES).join("text")
      .attr("class", "flow-title")
      .attr("x", (d, i) => (i === 0 ? colX[0] + NODE_W : i === 1 ? colX[1] + NODE_W / 2 : width))
      .attr("y", HEADER - 7)
      .attr("text-anchor", (d, i) => (i === 1 ? "middle" : "end"))
      .text((d) => d);

    // Ribbons (under the boxes). On a filter change they glide from their last shape.
    const ribbons = svg.insert("g", ":first-child").selectAll("path").data(strands, (s) => s.path).join("path")
      .attr("class", (s) => `flow-ribbon${s.o === "yes" ? " is-yes" : ""}`)
      .attr("d", (s) => (animate && previous.strands.has(s.path) ? previous.strands.get(s.path) : s.d))
      .style("fill", (s) => (s.o === "yes" ? intrusiveColor(0.85) : "var(--neutral)"))
      .on("mouseenter", (event, s) => { hovered = { path: s.path }; highlight(); })
      .on("mousemove", (event, s) => showTooltip(event, strandTip(s)))
      .on("mouseleave", () => { hovered = null; highlight(); hideTooltip(); });
    if (animate) ribbons.transition().duration(650).ease(d3.easeCubicInOut).attr("d", (s) => s.d);

    // Boxes: hover for totals, click to follow.
    const all = columns.flat();
    const boxes = svg.append("g").selectAll("rect").data(all).join("rect")
      .attr("class", "flow-node")
      .attr("x", (d) => d.x).attr("width", NODE_W).attr("rx", 2)
      .attr("y", (d) => (animate && previous.nodes.has(`${d.col}|${d.key}`) ? previous.nodes.get(`${d.col}|${d.key}`)[0] : d.y))
      .attr("height", (d) => Math.max(1.5, animate && previous.nodes.has(`${d.col}|${d.key}`) ? previous.nodes.get(`${d.col}|${d.key}`)[1] : d.h))
      .attr("tabindex", 0).attr("role", "button")
      .attr("aria-label", (d) => `${d.label}: ${d.n} ads. Click to follow.`)
      .on("mouseenter", (event, d) => { hovered = { col: d.col, key: d.key }; highlight(); })
      .on("mousemove", (event, d) => showTooltip(event, nodeTip(d, strands, rows)))
      .on("mouseleave", () => { hovered = null; highlight(); hideTooltip(); })
      .on("click", (event, d) => follow(d))
      .on("keydown", (event, d) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); follow(d); } });
    if (animate) boxes.transition().duration(650).ease(d3.easeCubicInOut).attr("y", (d) => d.y).attr("height", (d) => Math.max(1.5, d.h));
    previous = {
      strands: new Map(strands.map((s) => [s.path, s.d])),
      nodes: new Map(all.map((d) => [`${d.col}|${d.key}`, [d.y, d.h]])),
    };

    // Place the labels measured above; middle labels sit beside their box with a halo.
    for (const nodes of columns) spreadLabels(nodes, HEADER + 6, height - 2);
    left.attr("x", colX[0] - 6).attr("y", (d) => d.ly);
    right.attr("x", colX[2] + NODE_W + 6).attr("y", (d) => d.ly);
    const middle = svg.append("g").selectAll("text").data(columns[1]).join("text")
      .attr("class", "flow-label flow-label-mid")
      .attr("x", colX[1] + NODE_W + 5).attr("y", (d) => d.ly);
    middle.append("tspan").text((d) => d.label);
    middle.append("tspan").attr("class", "flow-count").attr("dx", 5).text((d) => d.n);

    function highlight() {
      const active = hovered ?? pinned;
      const on = (s) => !active || (active.path ? s.path === active.path : s[["c", "r", "o"][active.col]] === active.key);
      ribbons.classed("is-dim", (s) => !on(s)).classed("is-on", (s) => Boolean(active) && on(s));
      boxes.classed("is-pinned", (d) => Boolean(pinned && pinned.col === d.col && pinned.key === d.key))
        .attr("aria-pressed", (d) => Boolean(pinned && pinned.col === d.col && pinned.key === d.key));
    }
    highlight();
  }

  function follow(d) {
    pinned = pinned && pinned.col === d.col && pinned.key === d.key ? null : { col: d.col, key: d.key };
    if (last) draw(last, false);
  }

  return {
    update(args) {
      last = args;
      draw(args, args.animate);
    },
    /** Follow one box, e.g. follow("relevance", "high"); follow(null) stops (used by the story's steps). */
    follow(column, key) {
      const col = ["connection", "relevance", "outcome"].indexOf(column);
      const next = col >= 0 && key ? { col, key } : null;
      if (pinned?.col === next?.col && pinned?.key === next?.key) return;
      pinned = next;
      if (last) draw(last, false);
    },
  };
}

// Label baselines at each box's middle, nudged apart so thin neighbouring boxes don't overlap.
function spreadLabels(nodes, top, bottom, gap = 13) {
  nodes.forEach((d) => { d.ly = d.y + d.h / 2 + 4; });
  for (let i = 0; i < nodes.length; i++) nodes[i].ly = Math.max(nodes[i].ly, i ? nodes[i - 1].ly + gap : top);
  for (let i = nodes.length - 1; i >= 0; i--) {
    nodes[i].ly = Math.min(nodes[i].ly, i < nodes.length - 1 ? nodes[i + 1].ly - gap : bottom);
  }
}

// One ribbon through all three columns: left box → middle box → right box.
function ribbon(s, h, colX) {
  const x0 = colX[0] + NODE_W, x1 = colX[1], x1b = colX[1] + NODE_W, x2 = colX[2];
  const m0 = (x0 + x1) / 2, m1 = (x1b + x2) / 2;
  return `M${x0},${s.y0}C${m0},${s.y0} ${m0},${s.y1} ${x1},${s.y1}L${x1b},${s.y1}C${m1},${s.y1} ${m1},${s.y2} ${x2},${s.y2}`
    + `L${x2},${s.y2 + h}C${m1},${s.y2 + h} ${m1},${s.y1 + h} ${x1b},${s.y1 + h}L${x1},${s.y1 + h}C${m0},${s.y1 + h} ${m0},${s.y0 + h} ${x0},${s.y0 + h}Z`;
}

const labelOf = (list, key) => { const d = list.find((x) => x.key === key); return d.title ?? d.label; };

function strandTip(s) {
  const rel = RELEVANCE.find((d) => d.key === s.r);
  const end = s.o === "yes" ? "felt too personal" : "didn't feel too personal";
  return `<strong>${labelOf(CONNECTIONS, s.c)} → rated ${rel.label} → ${s.o === "yes" ? "Too personal" : "Not"}</strong>
    <br>${s.n} ${s.n === 1 ? "ad" : "ads"} ${rel.detail} that ${end}${s.n < FEW ? `<br><span class="muted">Fewer than ${FEW} ads: read with care</span>` : ""}`;
}

function nodeTip(d, strands, rows) {
  const field = ["c", "r", "o"][d.col];
  const mine = strands.filter((s) => s[field] === d.key);
  const yes = d3.sum(mine.filter((s) => s.o === "yes"), (s) => s.n);
  const lines = [`<strong>${d.title ?? d.label}</strong>`, `${d.n} ads${d.col < 2 ? ` · ${yes} felt too personal (${pct(yes / d.n)})` : ""}`];
  if (d.col === 0) {
    const reasons = d3.rollups(rows.filter((a) => connectionOf(a) === d.key), (v) => v.length, (a) => a.reason).sort((a, b) => b[1] - a[1]);
    lines.push(`<span class="muted">${reasons.map(([r, n]) => `${r} (${n})`).join(" · ")}</span>`);
  }
  lines.push(`<span class="muted">Click to follow these ads</span>`);
  return lines.join("<br>");
}

function captionFor(rows, strands, pinned) {
  if (!rows.length) return "";
  if (pinned) {
    const field = ["c", "r", "o"][pinned.col];
    const mine = strands.filter((s) => s[field] === pinned.key);
    const n = d3.sum(mine, (s) => s.n);
    const yes = d3.sum(mine.filter((s) => s.o === "yes"), (s) => s.n);
    const name = labelOf([CONNECTIONS, RELEVANCE, OUTCOME][pinned.col], pinned.key);
    return `Following “${name}”: ${n} ads${pinned.col < 2 ? `, ${yes} felt too personal (${pct(yes / n)})` : ""}. Click it again to stop.`;
  }
  const rate = (key) => {
    const g = rows.filter((d) => relevanceOf(d) === key);
    return g.length ? pct(g.filter((d) => d.intrusive).length / g.length) : "–";
  };
  return `Rated 5/5: ${rate("r5")} felt too personal. Rated 1/5: ${rate("r1")}. Click a box to follow it.`;
}
