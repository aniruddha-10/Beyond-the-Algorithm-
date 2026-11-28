// Filter bar: people, platform, days, category, count, reset.
// Controls write to the shared state and re-sync whenever anything changes it
// (including a chart, e.g. clicking a treemap tile sets the category).
import * as d3 from "./d3.js";
import { PARTICIPANTS, PLATFORMS, getState, setState, resetState, onChange, filterAds } from "./state.js";
import { platformColor } from "./theme.js";
import { showTooltip, hideTooltip } from "./tooltip.js";

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const parseDay = d3.utcParse("%Y-%m-%d");
const isoDay = d3.utcFormat("%Y-%m-%d");
const shortDay = d3.utcFormat("%b %-d");
const sameList = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

export function createFilters(container, ads) {
  const root = d3.select(container);
  const syncs = [];

  // A labelled group in the bar. The label is small and mono, like the panel "RQ" lines.
  function group(label) {
    const g = root.append("div").attr("class", "filter-group");
    if (label) g.append("span").attr("class", "filter-label").attr("aria-hidden", "true").text(label);
    return g;
  }

  // ---- People: toggle pills with a small bar for how many ads each person has ----
  {
    const g = group("People").classed("people", true).attr("role", "group").attr("aria-label", "People");
    let counts = new Map();
    const pills = g.selectAll("button").data(PARTICIPANTS).join("button")
      .attr("type", "button")
      .attr("class", "person")
      .on("click", function (event, p) {
        const chosen = getState().participants;
        let next;
        if (event.shiftKey || event.altKey) {
          next = chosen.length === 1 && chosen[0] === p ? [...PARTICIPANTS] : [p];
        } else {
          const set = new Set(chosen);
          set.has(p) ? set.delete(p) : set.add(p);
          if (set.size === 0) return animate(this, "shake"); // at least one person stays on
          next = PARTICIPANTS.filter((v) => set.has(v));
        }
        animate(this, "pop");
        setState({ participants: next });
      })
      .on("mousemove", (event, p) => showTooltip(event,
        `<strong>${p}</strong> · ${counts.get(p) ?? 0} ads with these filters<br><span class="muted">Shift-click to show only ${p}</span>`))
      .on("mouseleave", hideTooltip);
    pills.append("span").text((d) => d);
    pills.append("span").attr("class", "person-meter").attr("aria-hidden", "true");

    syncs.push((s) => {
      counts = d3.rollup(filterAds(ads, s, { ignore: ["participants"] }), (v) => v.length, (d) => d.participant);
      const most = d3.max(counts.values()) || 1; // bars are relative to the busiest person, so the spread stays readable
      pills
        .attr("aria-pressed", (p) => s.participants.includes(p))
        .attr("aria-label", (p) => `${p}, ${counts.get(p) ?? 0} ads`)
        .style("--share", (p) => (counts.get(p) ?? 0) / most);
    });
  }

  // ---- Platform: one segmented switch ----
  segmented({ aria: "Platform" }, [
    { label: "Both", value: PLATFORMS },
    { label: "Instagram", value: ["Instagram"], swatch: platformColor("Instagram") },
    { label: "YouTube", value: ["YouTube"], swatch: platformColor("YouTube") },
  ], (d, s) => sameList(d.value, s.platforms), (d) => setState({ platforms: [...d.value] }));

  // ---- Days: ads per day; drag across it to pick a date range ----
  {
    const extent = d3.extent(ads, (d) => d.date);
    const days = d3.utcDay.range(parseDay(extent[0]), d3.utcDay.offset(parseDay(extent[1]), 1)).map(isoDay);
    const W = 156, H = 26, step = W / days.length;
    const y = d3.scaleLinear().range([0, H - 4]);
    const rangeOf = (s) => [s.dateFrom ? days.indexOf(s.dateFrom) : 0, s.dateTo ? days.indexOf(s.dateTo) : days.length - 1];
    let perDay = new Map();
    let dragging = false;

    const g = group("Days").classed("timeline", true);
    const svg = g.append("svg")
      .attr("class", "timeline-svg")
      .attr("viewBox", `0 0 ${W} ${H}`) // CSS sets the size; brush and pointer work in these units
      .attr("preserveAspectRatio", "none")
      .attr("role", "img")
      .attr("aria-label", "Ads per day. Drag across the days to filter to a date range; click outside the range to clear it.");
    const bars = svg.append("g").selectAll("rect").data(days).join("rect")
      .attr("class", "timeline-bar")
      .attr("x", (d, i) => i * step + 1)
      .attr("width", step - 2)
      .attr("rx", 1.5)
      .attr("y", H - 1.5)
      .attr("height", 1.5);

    const toIndexRange = ([x0, x1]) => {
      const i0 = Math.max(0, Math.min(days.length - 1, Math.round(x0 / step)));
      const i1 = Math.max(i0, Math.min(days.length - 1, Math.round(x1 / step) - 1));
      return [i0, i1];
    };
    const brush = d3.brushX()
      .extent([[0, 0], [W, H]])
      .on("start", (event) => { if (event.sourceEvent) { dragging = true; hideTooltip(); } })
      .on("brush", (event) => {
        if (!event.sourceEvent || !event.selection) return;
        paint(toIndexRange(event.selection)); // live preview while dragging; the charts update on release
      })
      .on("end", (event) => {
        if (!event.sourceEvent) return; // moved by sync(), not the user
        dragging = false;
        if (!event.selection) return setState({ dateFrom: null, dateTo: null });
        const [i0, i1] = toIndexRange(event.selection);
        const all = i0 === 0 && i1 === days.length - 1;
        setState({ dateFrom: all ? null : days[i0], dateTo: all ? null : days[i1] });
      });
    const brushG = svg.append("g").attr("class", "timeline-brush").call(brush);
    svg.on("mousemove", (event) => {
      if (dragging) return;
      const day = days[Math.min(days.length - 1, Math.floor(d3.pointer(event)[0] / step))];
      showTooltip(event, `<strong>${shortDay(parseDay(day))}</strong> · ${perDay.get(day) ?? 0} ads<br><span class="muted">Drag to pick days</span>`);
    }).on("mouseleave", hideTooltip);

    // The range label opens a small panel with the same range as date inputs (keyboard friendly).
    const pop = g.append("details").attr("class", "date-pop");
    const label = pop.append("summary").attr("class", "date-label");
    const panel = pop.append("div").attr("class", "date-panel");
    const dateInput = (text, key) => {
      const row = panel.append("label");
      row.append("span").text(text);
      return row.append("input").attr("type", "date").attr("min", extent[0]).attr("max", extent[1])
        .on("change", (event) => setState({ [key]: event.target.value || null }));
    };
    const from = dateInput("From", "dateFrom");
    const to = dateInput("To", "dateTo");
    document.addEventListener("click", (event) => {
      if (!pop.node().contains(event.target)) pop.property("open", false);
    });

    function paint([i0, i1]) {
      const filtered = i0 > 0 || i1 < days.length - 1;
      bars.classed("is-out", (d, i) => filtered && (i < i0 || i > i1))
          .classed("is-in", (d, i) => filtered && i >= i0 && i <= i1);
      label.text(`${shortDay(parseDay(days[i0]))} – ${shortDay(parseDay(days[i1]))}`).classed("is-active", filtered);
    }

    syncs.push((s, animated) => {
      perDay = d3.rollup(filterAds(ads, s, { ignore: ["date"] }), (v) => v.length, (d) => d.date);
      y.domain([0, Math.max(3, d3.max(perDay.values()) ?? 0)]); // scaled to the busiest day under the other filters
      const height = (d) => Math.max(1.5, y(perDay.get(d) ?? 0));
      (animated ? bars.transition().duration(450).ease(d3.easeCubicOut) : bars)
        .attr("y", (d) => H - height(d))
        .attr("height", height);
      const range = rangeOf(s);
      paint(range);
      const filtered = s.dateFrom || s.dateTo;
      brushG.call(brush.move, filtered ? [range[0] * step, (range[1] + 1) * step] : null);
      from.property("value", s.dateFrom ?? "").attr("max", s.dateTo ?? extent[1]);
      to.property("value", s.dateTo ?? "").attr("min", s.dateFrom ?? extent[0]);
    });
  }

  // ---- Category: a select that lights up (with a clear button) when one is chosen ----
  {
    const categories = d3.groupSort(ads, (v) => -v.length, (d) => d.category);
    const g = group(null).classed("category", true);
    const wrap = g.append("div").attr("class", "select-wrap");
    const select = wrap.append("select")
      .attr("aria-label", "Category")
      .on("change", (event) => setState({ category: event.target.value || null }));
    select.append("option").attr("value", "").text("All categories");
    select.selectAll("option.cat").data(categories).join("option").attr("class", "cat")
      .attr("value", (d) => d).text((d) => d);
    const clear = wrap.append("button").attr("type", "button").attr("class", "select-clear")
      .attr("aria-label", "Clear category").text("×")
      .on("click", () => setState({ category: null }));
    let last = null;

    syncs.push((s) => {
      select.property("value", s.category ?? "");
      wrap.classed("is-active", s.category !== null);
      clear.attr("hidden", s.category === null ? "" : null);
      if (s.category && s.category !== last) animate(wrap.node(), "glow"); // e.g. set by a treemap click
      last = s.category;
    });
  }

  // ---- Count: how ads are weighted ----
  segmented({ label: "Count" }, [
    { label: "Every ad", value: "pooled", tip: "<strong>Every ad once</strong><br>Pool all ads together." },
    { label: "Each person", value: "balanced", tip: "<strong>Each person equally</strong><br>Average each person's result, so P1's 115 ads don't outweigh P4's 52." },
  ], (d, s) => d.value === s.weighting, (d) => setState({ weighting: d.value }));

  // ---- Reset: shows how many filters are on, and is off when there is nothing to reset ----
  {
    const button = root.append("button").attr("type", "button").attr("class", "reset-btn")
      .on("click", function () {
        animate(this.querySelector("svg"), "spin");
        resetState();
      });
    button.append("svg").attr("viewBox", "0 0 24 24").attr("aria-hidden", "true")
      .html('<path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>');
    button.append("span").text("Reset");
    const badge = button.append("span").attr("class", "reset-badge");

    syncs.push((s) => {
      const active = [
        s.participants.length < PARTICIPANTS.length,
        s.platforms.length < PLATFORMS.length,
        s.category !== null,
        Boolean(s.dateFrom || s.dateTo),
      ].filter(Boolean).length;
      badge.text(active || "").attr("hidden", active ? null : "");
      button.property("disabled", active === 0 && s.weighting === "pooled")
        .attr("aria-label", active ? `Reset ${active} filter${active > 1 ? "s" : ""}` : "Reset")
        .attr("title", active ? `Reset ${active} filter${active > 1 ? "s" : ""}` : "Nothing to reset");
    });
  }

  // Segmented switch: a row of buttons with a thumb that slides to the chosen one.
  // label is shown; aria names the switch when there is no visible label.
  function segmented({ label = null, aria = label }, options, isOn, pick) {
    const g = group(label);
    const seg = g.append("div").attr("class", "seg").attr("role", "radiogroup").attr("aria-label", aria);
    const thumb = seg.append("span").attr("class", "seg-thumb").attr("aria-hidden", "true");
    const buttons = seg.selectAll("button").data(options).join("button")
      .attr("type", "button")
      .attr("role", "radio")
      .html((d) => `${d.swatch ? `<span class="swatch" style="background:${d.swatch}"></span>` : ""}${d.label}`)
      .on("click", (event, d) => { if (!isOn(d, getState())) pick(d); });
    buttons.filter((d) => d.tip)
      .on("mousemove", (event, d) => showTooltip(event, d.tip))
      .on("mouseleave", hideTooltip);

    const place = () => {
      const on = buttons.filter((d) => isOn(d, getState())).node();
      if (on) thumb.style("width", `${on.offsetWidth}px`).style("transform", `translateX(${on.offsetLeft}px)`);
    };
    syncs.push((s) => {
      buttons.attr("aria-checked", (d) => isOn(d, s)).classed("is-on", (d) => isOn(d, s));
      place();
    });
    // Widths change when the web font arrives or the window resizes.
    document.fonts?.ready.then(place);
    window.addEventListener("resize", place);
    requestAnimationFrame(() => seg.classed("is-ready", true)); // slide only after the first placement
  }

  function sync(animated) {
    const s = getState();
    for (const fn of syncs) fn(s, animated && !reduceMotion);
  }
  sync(false);
  onChange(() => sync(true));
}

// Small feedback animations (Web Animations API), skipped for reduced motion.
const KEYFRAMES = {
  pop: [{ transform: "scale(1)" }, { transform: "scale(.88)" }, { transform: "scale(1.06)" }, { transform: "scale(1)" }],
  shake: [{ transform: "translateX(0)" }, { transform: "translateX(-3px)" }, { transform: "translateX(3px)" }, { transform: "translateX(-2px)" }, { transform: "translateX(0)" }],
  spin: [{ transform: "rotate(0)" }, { transform: "rotate(-360deg)" }],
};
function animate(el, name) {
  if (reduceMotion || !el?.animate) return;
  if (name === "glow") { // a CSS animation, so it can use the theme's accent colour
    el.classList.remove("is-glowing");
    void el.offsetWidth;
    el.classList.add("is-glowing");
    return;
  }
  el.animate(KEYFRAMES[name], { duration: name === "spin" ? 500 : 260, easing: "cubic-bezier(.2,.7,.2,1)" });
}
