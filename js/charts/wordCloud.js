// 3D word cloud · Act II · "Who was chasing us?"
// Owner: TBD
//
// Every brand that showed us at least two ads, placed on a slowly turning sphere.
// Word size = number of ads; colour = which app showed it more (Instagram purple,
// YouTube red, grey when it was close). Drag to spin it; hover a word for counts.
// Brands are aggregate only (data/brands.json): never tied to a person.
// Returns { update, highlight } — the story calls highlight("instagram" | "youtube" |
// "gambling" | "all") from its steps.
import * as d3 from "../d3.js";
import { showTooltip, hideTooltip } from "../tooltip.js";

const MIN_ADS = 2;          // brands with a single ad would crowd the sphere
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
    .sort((a, b) => b.n - a.n);
  for (const w of words) {
    const share = w.ig / w.n;
    w.lean = share >= 2 / 3 ? "instagram" : share <= 1 / 3 ? "youtube" : "both";
    w.gambling = w.categories.includes("Gambling/Betting");
  }
  // Spread the words evenly over a sphere (Fibonacci lattice). Stepping through the
  // lattice with a stride scatters the biggest words instead of stacking them at one pole.
  const N = words.length;
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  let stride = Math.round(N * 0.38);
  while (gcd(stride, N) !== 1) stride += 1;
  words.forEach((w, k) => {
    const i = (k * stride) % N;
    const y = 1 - (2 * (i + 0.5)) / N;
    const r = Math.sqrt(1 - y * y);
    w.p = [Math.cos(i * GOLDEN) * r, y, Math.sin(i * GOLDEN) * r];
  });

  const root = d3.select(container);
  root.append("div").attr("class", "chart-controls").append("div").attr("class", "legend").html(`
    <span class="legend-item"><span class="legend-swatch" style="background:var(--instagram)"></span>Mostly Instagram</span>
    <span class="legend-item"><span class="legend-swatch" style="background:var(--text-secondary)"></span>Both</span>
    <span class="legend-item"><span class="legend-swatch" style="background:var(--youtube)"></span>Mostly YouTube</span>
    <span class="legend-item muted">Drag to spin</span>`);
  const plot = root.append("div").attr("class", "chart-plot cloud").attr("role", "img")
    .attr("aria-label", `A spinning cloud of the ${words.length} brands that showed us two or more ads. The biggest: ${words.slice(0, 5).map((w) => w.name).join(", ")}.`);
  const size = d3.scaleSqrt().domain([MIN_ADS, d3.max(words, (w) => w.n)]).range([13, 40]);
  const spans = plot.selectAll("span").data(words).join("span")
    .attr("class", (w) => `cloud-word lean-${w.lean}`)
    .text((w) => w.name)
    .on("mouseenter", () => { hovering = true; })
    .on("mousemove", (event, w) => showTooltip(event,
      `<strong>${w.name}</strong><br>${w.n} ads · ${w.ig} on Instagram, ${w.yt} on YouTube<br><span class="muted">${w.categories.join(", ")}</span>`))
    .on("mouseleave", () => { hovering = false; hideTooltip(); });

  // Rotation state. ax tilts, ay spins; vx/vy carry a flick on after a drag.
  let ax = -0.35, ay = 0, vx = 0, vy = reduceMotion ? 0 : AUTO_SPIN;
  let width = 0, height = 0, scale = 1;
  let spread = 1;            // 0 → 1 when the cloud first appears (words burst out from the centre)
  let hovering = false, dragging = null, running = false, visible = false, frame = null;

  function measure() {
    width = plot.node().clientWidth;
    height = plot.node().clientHeight;
    scale = Math.min(width, height) / 520;
    spans.style("font-size", (w) => `${size(w.n) * Math.max(0.7, Math.min(1.4, scale))}px`);
  }

  function render() {
    const R = Math.min(width, height) * 0.4 * spread;
    const [sx, cx] = [Math.sin(ax), Math.cos(ax)];
    const [sy, cy] = [Math.sin(ay), Math.cos(ay)];
    spans.each(function (w) {
      const [x0, y0, z0] = w.p;
      const x1 = x0 * cy + z0 * sy;          // spin around the vertical axis
      const z1 = -x0 * sy + z0 * cy;
      const y2 = y0 * cx - z1 * sx;          // then tilt
      const z2 = y0 * sx + z1 * cx;
      const depth = (z2 + 1) / 2;            // 0 at the back, 1 at the front
      const s = 0.55 + depth * 0.65;
      this.style.transform = `translate(-50%, -50%) translate3d(${width / 2 + x1 * R}px, ${height / 2 + y2 * R}px, 0) scale(${s})`;
      this.style.zIndex = String(Math.round(depth * 100));
      this.style.setProperty("--depth", depth.toFixed(3));
    });
  }

  function tick() {
    frame = null;
    if (!dragging) {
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

  // Drag to spin.
  plot.on("pointerdown", (event) => {
    dragging = { x: event.clientX, y: event.clientY };
    plot.node().setPointerCapture(event.pointerId);
    plot.classed("is-dragging", true);
    hideTooltip();
  });
  plot.on("pointermove", (event) => {
    if (!dragging) return;
    const dx = event.clientX - dragging.x, dy = event.clientY - dragging.y;
    dragging = { x: event.clientX, y: event.clientY };
    ay += dx * 0.006;
    ax = Math.max(-1.2, Math.min(1.2, ax - dy * 0.006));
    vy = dx * 0.0012;
    vx = -dy * 0.0006;
    render();
  });
  const endDrag = () => { dragging = null; plot.classed("is-dragging", false); };
  plot.on("pointerup", endDrag).on("pointercancel", endDrag);

  // Only animate while the cloud is on screen.
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    play();
  }).observe(plot.node());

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
    highlight(group = "all") {
      spans.classed("is-unfocused", (w) => group !== "all" && (group === "gambling" ? !w.gambling : w.lean !== group));
    },
  };
}
