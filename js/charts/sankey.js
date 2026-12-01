// Sankey · Act III / RQ3 · "When Relevant Becomes Uncomfortable"
// Owner: TBD
// Contract: see the header of treemap.js.
//
// Two columns, one idea. Left: the relevance rating we gave each ad, all five kept apart
// (5 = a specific need at the top, down to 1 = not relevant), since each means something
// different. Right: whether it felt too personal. Ribbon thickness = number of ads; pink
// ribbons end in "too personal". The point you should see at once: the pink ribbons come
// from the top of the column. Each left box says what share of it felt too personal.
// "Why we think we saw them" adds a third column for the too-personal ads only: why we think we saw them
// (a search or interest, a conversation, shopping, something else), from the "reason"
// we logged for each ad. The rest of the chart slides left to make room.
// Interaction: hover a box or ribbon to trace it (counts in the tooltip); show both apps
// or one ("Both apps / Instagram / YouTube"), and the ribbons re-flow.
// Boxes, ribbons and labels carry data-key ("r5", "r5-tp", "tp", "tp-search",
// "why-search", …) for story steps. Counts every ad once.
// Returns { update, setApp, setWhy }.
import * as d3 from "../d3.js";
import { intrusiveColor } from "../theme.js";
import { showTooltip, hideTooltip } from "../tooltip.js";

// The ratings exactly as we logged them, 5 at the top. Notes are the scale's own anchors.
const NOTE = { 5: "specific need", 3: "general interest", 1: "not relevant" };
const SOURCES = [5, 4, 3, 2, 1].map((r) => ({ key: `r${r}`, rating: r, name: `Rated ${r}/5`, note: NOTE[r], test: (v) => v === r }));
const TARGETS = [
  { key: "tp", name: "Too personal" },
  { key: "fine", name: "Felt fine" },
];
// Why we think we saw each ad, simplified to four groups (tooltips say what each holds).
const REASONS = [
  { key: "search", name: "A search or interest", short: "Search", about: "something we'd searched for or shown interest in", logged: ["Recent search or interest", "Right after I searched for it"] },
  { key: "talk", name: "A conversation", short: "Talk", about: "something we'd just talked or messaged about", logged: ["Right after I talked or messaged about it"] },
  { key: "shop", name: "Shopping", short: "Shopping", about: "something we'd bought or already used", logged: ["Shopping or previous purchase", "Product already used"] },
  { key: "other", name: "Something else", short: "Other", about: "anything else (liked content, school or work, location, age, no obvious link)", logged: null },
];
const REASON_OF = new Map(REASONS.flatMap((r) => (r.logged ?? []).map((l) => [l, r.key])));
const reasonOf = (d) => REASON_OF.get(d.reason) ?? "other";
const APPS = [["all", "Both apps"], ["Instagram", "Instagram"], ["YouTube", "YouTube"]];
const NODE_W = 12;
const GAP = 12;      // space between boxes in a column
const COMPACT = 520; // narrower plots use shorter labels
const pct = d3.format(".0%");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function createSankey(container) {
  const root = d3.select(container);
  let app = "all";
  let why = false;
  let last = null;

  const controls = root.append("div").attr("class", "chart-controls");
  const toggle = controls.append("div").attr("class", "chart-toggle").attr("role", "radiogroup").attr("aria-label", "Show ads from")
    .selectAll("button").data(APPS).join("button")
    .attr("type", "button").attr("role", "radio")
    .text((d) => d[1])
    .on("click", (event, d) => setApp(d[0]));
  const whyButton = controls.append("div").attr("class", "chart-toggle")
    .append("button").attr("type", "button").text("Why we think we saw them")
    .on("click", () => setWhy(!why));
  const legend = controls.append("div").attr("class", "legend");
  const plot = root.append("div").attr("class", "chart-plot");
  const svg = plot.append("svg").attr("role", "img");
  const ribbonLayer = svg.append("g");
  const nodeLayer = svg.append("g");
  const labelLayer = svg.append("g");

  function draw({ rows: allRows }, animate = false) {
    const hot = intrusiveColor(0.85);
    toggle.attr("aria-checked", (d) => d[0] === app).classed("is-on", (d) => d[0] === app);
    whyButton.attr("aria-pressed", why).classed("is-on", why);
    legend.html(`
      <span class="legend-item"><span class="legend-swatch" style="background:${hot}"></span>Felt too personal</span>
      <span class="legend-item"><span class="legend-swatch" style="background:var(--neutral)"></span>Felt fine</span>`);

    const rows = app === "all" ? allRows : allRows.filter((d) => d.platform === app);
    const total = rows.length;
    const sources = SOURCES.map((s) => {
      const ads = rows.filter((d) => s.test(d.relevance));
      const tp = ads.filter((d) => d.intrusive).length;
      return { ...s, side: "left", n: ads.length, tp, rate: ads.length ? tp / ads.length : 0 };
    });
    const targets = TARGETS.map((t) => ({ ...t, side: "mid", n: d3.sum(sources, (s) => (t.key === "tp" ? s.tp : s.n - s.tp)) }));
    const tpRows = rows.filter((d) => d.intrusive);
    const reasons = why ? REASONS.map((r) => {
      const all = rows.filter((d) => reasonOf(d) === r.key).length;
      const n = tpRows.filter((d) => reasonOf(d) === r.key).length;
      return { ...r, key: `why-${r.key}`, reason: r.key, side: "right", n, all };
    }) : [];

    const width = plot.node().clientWidth;
    const height = plot.node().clientHeight;
    const compact = width < COMPACT;
    svg.attr("width", width).attr("height", height).attr("viewBox", [0, 0, width, height])
      .attr("aria-label", `${sources.map((s) => `${s.name}: ${s.tp} of ${s.n} felt too personal`).join(". ")}.${why ? ` Why the ${tpRows.length} too-personal ads showed up: ${reasons.map((r) => `${r.name} ${r.n}`).join(", ")}.` : ""}`);

    // Geometry: one scale for every column, so a ribbon is as thick at both ends.
    const leftW = compact ? 116 : 168;
    const rightW = why ? (compact ? 62 : 150) : (compact ? 92 : 112);
    const top = why ? 30 : 8; // with "why", the "Too personal" label sits above its box
    const usable = Math.max(40, height - top - 8);
    const k = total ? (usable - GAP * (SOURCES.length - 1)) / total : 0;
    const xL = leftW;
    const xR = width - rightW - NODE_W;
    const xM = why ? xL + (xR - xL) * 0.56 : xR;
    let y = top;
    for (const s of sources) { s.x = xL; s.y0 = y; s.y1 = y + s.n * k; y = s.y1 + GAP; }
    // Left labels sit beside their box, but small boxes (24 ads rated 5) are shorter than a
    // label, so labels keep a minimum distance: push down, then back up from the bottom.
    const minSep = compact ? 38 : 52;
    sources.forEach((s) => { s.labelY = (s.y0 + s.y1) / 2; });
    sources[0].labelY = Math.max(sources[0].labelY, top + (compact ? 10 : 22)); // keep the top label inside the chart
    for (let i = 1; i < sources.length; i++) sources[i].labelY = Math.max(sources[i].labelY, sources[i - 1].labelY + minSep);
    for (let i = sources.length - 1; i >= 0; i--) {
      const cap = i === sources.length - 1 ? height - (compact ? 22 : 28) : sources[i + 1].labelY - minSep;
      sources[i].labelY = Math.min(sources[i].labelY, cap);
    }
    // The middle column has one gap, so it gets the left column's spare gap too: both columns line up.
    y = top;
    for (const t of targets) { t.x = xM; t.y0 = y; t.y1 = y + t.n * k; y = t.y1 + GAP * (SOURCES.length - 1); }
    // Reasons hang from the top of the "too personal" box, spaced so each label fits.
    const tpNode = targets[0];
    y = tpNode.y0;
    for (const r of reasons) { r.x = xR; r.y0 = y; r.y1 = y + r.n * k; y = r.y1 + (compact ? 24 : 30); }

    // Ribbons: each box sends its "too personal" ads out of its top, the rest below; each
    // box stacks what arrives in order, so nothing crosses needlessly.
    const links = [];
    const into = new Map([...targets, ...reasons].map((t) => [t.key, t.y0]));
    const link = (s, t, value, out, kind) => {
      const h = value * k;
      links.push({ key: `${s.key}-${t.reason ?? t.key}`, source: s, target: t, value, kind, sy0: out, sy1: out + h, ty0: into.get(t.key), ty1: into.get(t.key) + h });
      into.set(t.key, into.get(t.key) + h);
      return out + h;
    };
    for (const s of sources) {
      let out = s.y0;
      out = link(s, targets[0], s.tp, out, "hot");
      link(s, targets[1], s.n - s.tp, out, "fine");
    }
    let out = tpNode.y0;
    for (const r of reasons) out = link(tpNode, r, r.n, out, "why");

    const ribbon = (l) => {
      const sx = l.source.x + NODE_W, tx = l.target.x, xm = (sx + tx) / 2;
      return `M${sx},${l.sy0}C${xm},${l.sy0} ${xm},${l.ty0} ${tx},${l.ty0}L${tx},${l.ty1}C${xm},${l.ty1} ${xm},${l.sy1} ${sx},${l.sy1}Z`;
    };

    const t = svg.transition().duration(animate && !reduceMotion ? 750 : 0).ease(d3.easeCubicInOut);

    ribbonLayer.selectAll("path").data(links, (l) => l.key).join(
      (enter) => enter.append("path").attr("d", ribbon).style("opacity", 0),
      (update) => update,
      (exit) => exit.transition(t).style("opacity", 0).remove()
    )
      .attr("class", (l) => `sankey-ribbon${l.kind !== "fine" ? " is-hot" : ""}`)
      .attr("data-key", (l) => l.key)
      .style("fill", (l) => (l.kind !== "fine" ? hot : "var(--neutral)"))
      .on("mouseenter", (event, l) => trace((d) => d === l))
      .on("mousemove", (event, l) => showTooltip(event, tipForLink(l)))
      .on("mouseleave", () => { trace(null); hideTooltip(); })
      .transition(t).attr("d", ribbon).style("opacity", null);

    const nodes = [...sources, ...targets, ...reasons];
    nodeLayer.selectAll("rect").data(nodes, (d) => d.key).join(
      (enter) => enter.append("rect").attr("x", (d) => d.x).attr("y", (d) => d.y0).attr("height", (d) => Math.max(1, d.y1 - d.y0)).style("opacity", 0),
      (update) => update,
      (exit) => exit.transition(t).style("opacity", 0).remove()
    )
      .attr("class", (d) => `sankey-node${d.key === "tp" || d.side === "right" ? " is-hot" : ""}`)
      .attr("data-key", (d) => d.key)
      .attr("rx", 3)
      .attr("width", NODE_W)
      .style("fill", (d) => (d.key === "tp" || d.side === "right" ? hot : null))
      .on("mouseenter", (event, d) => trace((l) => l.source.key === d.key || l.target.key === d.key))
      .on("mousemove", (event, d) => showTooltip(event, tipForNode(d, total, tpRows.length)))
      .on("mouseleave", () => { trace(null); hideTooltip(); })
      .transition(t).style("opacity", null)
      .attr("x", (d) => d.x).attr("y", (d) => d.y0).attr("height", (d) => Math.max(1, d.y1 - d.y0));

    // Labels: left boxes say what they are and how many felt too personal (the big number);
    // the others say their name and count.
    const place = (d) => {
      if (d.side === "left") return { x: d.x - 10, y: d.labelY, anchor: "end" };
      if (d.side === "right") return { x: d.x + NODE_W + 8, y: (d.y0 + d.y1) / 2, anchor: "start" };
      // Middle boxes: beside the box, except "Too personal" with reasons showing, which sits above it.
      if (why && d.key === "tp") return { x: d.x + NODE_W, y: d.y0 - 22, anchor: "end" };
      return { x: d.x + NODE_W + 10, y: (d.y0 + d.y1) / 2, anchor: "start" };
    };
    const labels = labelLayer.selectAll("g").data(nodes, (d) => d.key).join(
      (enter) => {
        const g = enter.append("g").attr("class", "sankey-label").style("opacity", 0)
          .attr("transform", (d) => `translate(${place(d).x},${place(d).y})`);
        g.append("text").attr("class", "sankey-name");
        g.append("text").attr("class", "sankey-sub");
        g.append("text").attr("class", "sankey-stat");
        return g;
      },
      (update) => update,
      (exit) => exit.transition(t).style("opacity", 0).remove()
    );
    labels.attr("data-key", (d) => d.key)
      .transition(t).style("opacity", null).attr("transform", (d) => `translate(${place(d).x},${place(d).y})`);
    labels.each(function (d) {
      const g = d3.select(this);
      const p = place(d);
      let lines, dy;
      if (d.side === "left") {
        // Phones fold the label into two lines ("5/5 · 24 ads", then the share) so five fit.
        lines = compact ? [`${d.rating}/5 · ${d.n} ads`, ""] : [d.name, d.note ? `${d.note} · ${d.n} ads` : `${d.n} ads`];
        dy = compact ? [-7, 0, 12] : [-20, -5, 20]; // the share that felt too personal is the big number
      } else if (d.side === "right") {
        lines = [compact ? d.short : d.name, `${d.n} ads`];
        dy = [-6, 8, 0];
      } else if (why && d.key === "tp") {
        lines = [`${d.name} · ${d.n} ads`, ""];
        dy = [0, 0, 0];
      } else {
        lines = [d.name, `${d.n} ads`];
        dy = [-7, 9, 0];
      }
      g.selectAll("text").attr("x", 0).attr("text-anchor", p.anchor).attr("y", (line, i) => dy[i] + 4);
      g.select(".sankey-name").text(lines[0]).style("fill", d.key === "tp" || d.side === "right" ? hot : null)
        .classed("is-small", d.side === "right");
      g.select(".sankey-sub").text(lines[1]);
      const stat = g.select(".sankey-stat").style("fill", hot).text(null);
      if (d.side === "left") {
        stat.append("tspan").attr("class", "sankey-pct").text(pct(d.rate));
        stat.append("tspan").attr("class", "sankey-pct-label").text(" too personal");
      }
    });
  }

  // Hovering a box or ribbon fades every ribbon that isn't part of it.
  function trace(test) {
    ribbonLayer.selectAll("path").classed("is-dim", (l) => Boolean(test) && !test(l));
  }

  /** Show both apps or one ("all" | "Instagram" | "YouTube"); the story's steps reset it to "all". */
  function setApp(next) {
    if (next === app) return;
    app = next;
    hideTooltip();
    if (last) draw(last, true);
  }

  /** Show (true) or hide the third column: why the too-personal ads showed up. */
  function setWhy(next) {
    if (next === why) return;
    why = next;
    hideTooltip();
    if (last) draw(last, true);
  }

  return {
    update(args) {
      last = args;
      draw(args, args.animate);
    },
    setApp,
    setWhy,
  };
}

function tipForLink(l) {
  if (l.kind === "why") {
    return `<strong>Too personal → ${l.target.name}</strong><br>${l.value} of the ${l.source.n} too-personal ads
      <br><span class="muted">We think we saw them because of ${l.target.about}</span>`;
  }
  return `<strong>${l.source.name} → ${l.target.name}</strong><br>${l.value} of ${l.source.n} ads (${pct(l.source.n ? l.value / l.source.n : 0)})`
    + (l.source.note ? `<br><span class="muted">${l.source.rating} out of 5 means ${l.source.note}</span>` : "");
}

function tipForNode(d, total, tpTotal) {
  if (d.side === "left") return `<strong>Rated ${d.rating} out of 5</strong>${d.note ? ` · ${d.note}` : ""}<br>${d.n} ads · ${d.tp} felt too personal (${pct(d.rate)})`;
  if (d.side === "right") {
    return `<strong>${d.name}</strong><br>${d.n} of the ${tpTotal} too-personal ads
      <br>${d.n} of the ${d.all} ads that came from ${d.about} felt too personal (${pct(d.all ? d.n / d.all : 0)})`;
  }
  return `<strong>${d.name}</strong><br>${d.n} of ${total} ads`;
}
