// 3D word cloud · Act II · "The Brands That Followed Us"
// Owner: TBD
//
// Brands that showed us at least two ads, on a slowly turning sphere.
// It opens on our top 3 brands only (circling like a carousel); "All 57" grows every
// other brand in from the centre and spreads them over the sphere.
// Word size = number of ads, in four clear steps (2 · 3–4 · 5–7 · 8+; hover or click a
// brand for its exact count). Colour = which app showed it more (Instagram
// purple, YouTube red, grey when it was close). Depth only fades words (it barely changes
// their size), so size keeps meaning "more ads". Drag to spin; click a brand to bring it
// to the front and see its counts.
// Ties in ad count go to the brand that reached us through more kinds of ads (categories).
// Brands are aggregate only (data/brands.json): never tied to a person.
// Returns { update, highlight, setView } — the story calls setView("top" | "all") and
// highlight("instagram" | "youtube" | "gambling" | "all") from its steps.
import * as d3 from "../d3.js";
import { showTooltip, hideTooltip } from "../tooltip.js";

const MIN_ADS = 2;          // brands with a single ad would crowd the sphere
const TOP_N = 3;
// Word size comes in four clear steps (not a smooth scale) so anyone can tell them apart.
const TIERS = [
  { max: 2, px: 12, phone: 10 },
  { max: 4, px: 17, phone: 12.5 },
  { max: 7, px: 26, phone: 16 },
  { max: Infinity, px: 38, phone: 21 },
];
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const AUTO_SPIN = 0.0035;   // radians per frame when nobody is dragging
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function createWordCloud(container, { brands }) {
  // One entry per brand: ads on each platform and its categories.
  const words = d3.rollups(brands, (rows) => ({
    ig: d3.sum(rows.filter((r) => r.platform === "Instagram"), (r) => r.count),
    yt: d3.sum(rows.filter((r) => r.platform === "YouTube"), (r) => r.count),
    categories: [...new Set(rows.map((r) => r.category))],
  }), (r) => r.brand)
    .map(([name, d]) => ({ name, ...d, n: d.ig + d.yt }))
    .filter((d) => d.n >= MIN_ADS && d.name !== "Unknown")
    .sort((a, b) => b.n - a.n || b.categories.length - a.categories.length || d3.ascending(a.name, b.name));
  const N = words.length;
  const top = words.slice(0, TOP_N);
  for (const w of words) {
    const share = w.ig / w.n;
    w.lean = share >= 2 / 3 ? "instagram" : share <= 1 / 3 ? "youtube" : "both";
    w.gambling = w.categories.includes("Gambling/Betting");
    w.tier = TIERS.find((t) => w.n <= t.max);
    w.top = top.includes(w);
  }
  // "All" positions: spread evenly over a sphere (Fibonacci lattice). Stepping through the
  // lattice with a stride scatters the biggest words instead of stacking them at one pole.
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  let stride = Math.round(N * 0.38);
  while (gcd(stride, N) !== 1) stride += 1;
  words.forEach((w, k) => {
    const i = (k * stride) % N;
    const y = 1 - (2 * (i + 0.5)) / N;
    const r = Math.sqrt(1 - y * y);
    w.p = [Math.cos(i * GOLDEN) * r, y, Math.sin(i * GOLDEN) * r];
  });
  // "Top 3" positions: a spiral staircase around the middle, one brand per level, so they
  // circle each other without ever overlapping.
  top.forEach((w, i) => {
    const a = (i * 2 * Math.PI) / TOP_N;
    w.pTop = [Math.sin(a) * 0.62, (i - (TOP_N - 1) / 2) * 0.72, Math.cos(a) * 0.62];
  });

  let view = "top";

  const root = d3.select(container);
  const controls = root.append("div").attr("class", "chart-controls");
  const toggle = controls.append("div").attr("class", "chart-toggle").attr("role", "radiogroup").attr("aria-label", "Show brands")
    .selectAll("button").data([["top", `Top ${TOP_N}`], ["all", `All ${N}`]]).join("button")
    .attr("type", "button").attr("role", "radio")
    .text((d) => d[1])
    .on("click", (event, d) => setView(d[0]));
  controls.append("div").attr("class", "legend").html(`
    <span class="legend-item"><span class="legend-swatch" style="background:var(--instagram)"></span>Instagram</span>
    <span class="legend-item"><span class="legend-swatch" style="background:var(--text-secondary)"></span>Both</span>
    <span class="legend-item"><span class="legend-swatch" style="background:var(--youtube)"></span>YouTube</span>`);
  const plot = root.append("div").attr("class", "chart-plot cloud").attr("role", "group")
    .attr("aria-label", `A spinning cloud of the ${N} brands that showed us two or more ads. Most ads: ${top.map((w) => `${w.name} (${w.n})`).join(", ")}.`);
  const detail = root.append("p").attr("class", "chart-note chart-note-wrap cloud-detail").attr("aria-live", "polite");
  const spans = plot.selectAll("span").data(words).join("span")
    .attr("class", (w) => `cloud-word lean-${w.lean}`)
    .attr("tabindex", 0)
    .attr("role", "button")
    .attr("aria-label", (w) => `${w.name}: ${w.n} ads, ${w.ig} on Instagram, ${w.yt} on YouTube`)
    .text((w) => w.name)
    .on("mouseenter", () => { hovering = true; })
    .on("mousemove", (event, w) => showTooltip(event,
      `<strong>${w.name}</strong><br>${w.n} ads · ${w.ig} on Instagram, ${w.yt} on YouTube<br><span class="muted">${w.categories.join(", ")} · click to bring it to the front</span>`))
    .on("mouseleave", () => { hovering = false; hideTooltip(); })
    .on("keydown", (event, w) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); pick(w); } });

  // Rotation state. ax tilts, ay spins; vx/vy carry a flick on after a drag.
  let ax = -0.3, ay = 0, vx = 0, vy = reduceMotion ? 0 : AUTO_SPIN;
  let width = 0, height = 0;
  let spread = 1;            // 0 → 1 when the cloud first appears (words burst out from the centre)
  let mix = 0, mixTarget = 0; // 0 = top 3 only, 1 = every brand; eases between the two
  let hovering = false, dragging = null, running = false, visible = false, frame = null;
  let picked = null;         // a clicked brand: the sphere turns it to the front and holds still
  let aim = null;            // { ax, ay } the sphere is turning towards

  function measure() {
    width = plot.node().clientWidth;
    height = plot.node().clientHeight;
    const phone = width < 480;
    const k = phone ? 1 : Math.max(0.75, Math.min(1.3, Math.min(width, height) / 460));
    spans.style("font-size", (w) => `${(phone ? w.tier.phone : w.tier.px) * k}px`);
  }

  // Where a word sits on the unit sphere right now (top words glide between their two spots).
  const pointOf = (w) => (w.top ? w.pTop.map((v, i) => v + (w.p[i] - v) * mix) : w.p.map((v) => v * mix));

  function render() {
    const Ry = Math.min(width, height) * 0.4 * spread;
    const Rx = Math.min(width * 0.44 * spread, Ry * 1.5);
    const [sx, cx] = [Math.sin(ax), Math.cos(ax)];
    const [sy, cy] = [Math.sin(ay), Math.cos(ay)];
    spans.each(function (w) {
      const [x0, y0, z0] = pointOf(w);
      const x1 = x0 * cy + z0 * sy;          // spin around the vertical axis
      const z1 = -x0 * sy + z0 * cy;
      const y2 = y0 * cx - z1 * sx;          // then tilt
      const z2 = y0 * sx + z1 * cx;
      const depth = (Math.max(-1, Math.min(1, z2)) + 1) / 2; // 0 at the back, 1 at the front
      const appear = w.top ? 1 : mix;        // other brands fade in as they grow out
      const s = (0.88 + depth * 0.17) * (w.top ? 1 : 0.4 + 0.6 * mix);
      this.style.transform = `translate(-50%, -50%) translate3d(${width / 2 + x1 * Rx}px, ${height / 2 + y2 * Ry}px, 0) scale(${s})`;
      this.style.zIndex = String(Math.round(depth * 100));
      this.style.opacity = ((0.22 + depth * 0.78) * appear).toFixed(3);
      this.style.visibility = appear < 0.02 ? "hidden" : "";
    });
  }

  function tick() {
    frame = null;
    if (Math.abs(mixTarget - mix) > 0.001) mix += (mixTarget - mix) * 0.07;
    else mix = mixTarget;
    if (aim && !dragging) {
      // Turn towards the picked brand, then hold it there.
      ax += (aim.ax - ax) * 0.12;
      ay += (aim.ay - ay) * 0.12;
    } else if (!dragging) {
      if (!hovering) {
        ay += vy;
        ax += vx;
      }
      // A flick slows back down to the gentle auto-spin.
      vy += ((reduceMotion ? 0 : AUTO_SPIN) - vy) * 0.03;
      vx *= 0.94;
    }
    render();
    if (running && visible) frame = requestAnimationFrame(tick);
  }
  function play() {
    if (!frame && running && visible) frame = requestAnimationFrame(tick);
  }

  // Click a brand: spin the sphere so it faces you, and describe it below. Click it again
  // (or empty space) to let the cloud spin freely.
  function pick(w) {
    if (!w || w === picked) {
      picked = null;
      aim = null;
      vy = reduceMotion ? 0 : AUTO_SPIN;
    } else {
      picked = w;
      const [x0, y0, z0] = view === "top" && w.top ? w.pTop : w.p;
      const targetY = Math.atan2(-x0, z0);              // brings it to the middle, facing front
      const z1 = Math.hypot(x0, z0);
      const turn = ((targetY - ay + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      aim = { ay: ay + turn, ax: Math.atan2(y0, z1) };
      if (reduceMotion) { ax = aim.ax; ay = aim.ay; }
    }
    spans.classed("is-picked", (d) => d === picked);
    describe();
    play();
  }

  const where = (w) => (!w.yt ? `all ${w.n} on Instagram` : !w.ig ? `all ${w.n} on YouTube` : `${w.ig} on Instagram, ${w.yt} on YouTube`);
  function describe() {
    if (picked) {
      detail.html(`<strong>${picked.name}</strong>: ${picked.n} ads, ${where(picked)} · ${picked.categories.join(", ")}`);
    } else if (view === "top") {
      const tied = words.filter((w) => !w.top && w.n === top[TOP_N - 1].n);
      detail.html(`Most ads in our feeds: ${top.map((w) => `<strong>${w.name}</strong> (${w.n})`).join(", ")}.${tied.length ? ` ${tied.map((w) => w.name).join(", ")} also had ${top[TOP_N - 1].n}.` : ""} Try “All ${N}”.`);
    } else {
      detail.html("Drag to spin it. Click a brand to bring it to the front.");
    }
  }

  /** Show only our top brands ("top") or every brand ("all"). */
  function setView(next) {
    toggle.attr("aria-checked", (d) => d[0] === next).classed("is-on", (d) => d[0] === next);
    spans.classed("is-gone", (w) => next === "top" && !w.top)
      .attr("tabindex", (w) => (next === "top" && !w.top ? -1 : 0));
    if (next === view) return;
    view = next;
    mixTarget = view === "all" ? 1 : 0;
    if (reduceMotion) mix = mixTarget;
    if (picked && view === "top" && !picked.top) pick(null);
    else describe();
    render();
    play();
  }

  // Drag to spin.
  // A press that barely moves is a click (pick the brand under it, or clear); otherwise it's a drag.
  plot.on("pointerdown", (event) => {
    const word = event.target.closest?.(".cloud-word:not(.is-gone)");
    dragging = { x: event.clientX, y: event.clientY, moved: 0, word: word ? d3.select(word).datum() : null };
    plot.node().setPointerCapture(event.pointerId);
    plot.classed("is-dragging", true);
    hideTooltip();
  });
  plot.on("pointermove", (event) => {
    if (!dragging) return;
    const dx = event.clientX - dragging.x, dy = event.clientY - dragging.y;
    dragging.moved += Math.abs(dx) + Math.abs(dy);
    dragging.x = event.clientX;
    dragging.y = event.clientY;
    if (dragging.moved < 5) return;
    aim = null; // dragging takes over from a picked brand
    ay += dx * 0.006;
    ax = Math.max(-1.2, Math.min(1.2, ax - dy * 0.006));
    vy = dx * 0.0012;
    vx = -dy * 0.0006;
    render();
  });
  plot.on("pointerup", () => {
    if (dragging && dragging.moved < 5) pick(dragging.word);
    dragging = null;
    plot.classed("is-dragging", false);
  });
  plot.on("pointercancel", () => { dragging = null; plot.classed("is-dragging", false); });

  // Only animate while the cloud is on screen.
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    play();
  }).observe(plot.node());

  /** Dim every word except one group ("all" | "instagram" | "youtube" | "gambling"). */
  function highlight(group = "all") {
    spans.classed("is-unfocused", (w) => group !== "all" && (group === "gambling" ? !w.gambling : w.lean !== group));
  }
  highlight("all");
  view = null;
  setView("top");
  mix = mixTarget;

  return {
    update({ intro }) {
      measure();
      running = true;
      if (intro && !reduceMotion) {
        // Burst out from the centre the first time it appears.
        const start = performance.now();
        const grow = (now) => {
          const t = Math.min(1, (now - start) / 1300);
          spread = d3.easeCubicOut(t);
          if (t < 1) requestAnimationFrame(grow);
        };
        spread = 0;
        requestAnimationFrame(grow);
      }
      render();
      play();
    },
    /** Dim every word except one group (used by the story's steps). */
    highlight,
    /** Top brands only, or every brand (used by the story's steps and the toggle). */
    setView,
  };
}
