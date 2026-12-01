// The story page, "Who knows you better?":
//   1. a guessing game (which app targets you better; how many of 10 ads feel made for you),
//   2. five acts that alternate animated scenes with chapters (a pinned chart whose
//      highlights change as text steps scroll past the middle of the screen),
//   3. reveals of your guesses along the way, a "which one of us are you?" quiz,
//   4. a finale with your scorecard.
import * as d3 from "./d3.js";
import { getState, onChange, filterAds, PARTICIPANTS } from "./state.js";
import { renderFeed } from "./feed.js";
import { createTreemap } from "./charts/treemap.js";
import { createWordCloud } from "./charts/wordCloud.js";
import { createWaffle } from "./charts/waffle.js";
import { createSankey } from "./charts/sankey.js";
import { createDumbbell } from "./charts/dumbbell.js";

const ads = await d3.json("data/ads.json");
const brands = await d3.json("data/brands.json");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const el = (id) => document.getElementById(id);
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const pct = d3.format(".0%");

// ---------------------------------------------------------------------------
// Facts the reveals compare your guesses with (computed, not typed in).
const madeForUs = ads.filter((d) => d.relevance >= 4).length / ads.length; // rated 4–5: 26%
const people = PARTICIPANTS.map((p) => {
  const rows = ads.filter((d) => d.participant === p);
  return {
    id: p,
    n: rows.length,
    missed: rows.filter((d) => d.relevance <= 2).length / rows.length,
    useful: rows.filter((d) => d.relevance >= 4).length / rows.length,
  };
});
const byMissed = [...people].sort((a, b) => a.missed - b.missed);
const TWIN = { often: byMissed[0], sometimes: byMissed[2], rarely: byMissed[4] };
const TWIN_WORDS = { often: "pretty often", sometimes: "sometimes", rarely: "almost never" };

// ---------------------------------------------------------------------------
// Your guesses: kept for this visit (and in this browser, if storage is allowed).
const KEY = "bta-guesses";
let guesses = { app: null, count: null, twin: null };
try { guesses = { ...guesses, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { /* storage unavailable */ }
function saveGuesses() {
  try { localStorage.setItem(KEY, JSON.stringify(guesses)); } catch { /* storage unavailable: guesses last this visit */ }
  renderReveals();
}

// Guess 1: which app.
const appOptions = $$("#guess-app .guess-option");
appOptions.forEach((button) => button.addEventListener("click", () => {
  const first = !guesses.app;
  guesses.app = button.dataset.value;
  if (!reduceMotion) button.animate([{ transform: "scale(.94)" }, { transform: "scale(1.03)" }, { transform: "none" }], { duration: 320 });
  saveGuesses();
  // The second guess slides in after the first; bring it into view on small screens.
  if (first) $("#guess-count").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
}));

// Guess 2: how many of 10. Ten little "ads" light up as the slider moves, with a reaction.
const slider = $("#guess-count input");
const ten = $("#guess-count .ten");
ten.innerHTML = '<i><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></i>'.repeat(10);
slider.addEventListener("input", () => {
  guesses.count = Number(slider.value);
  saveGuesses();
});
const REACTIONS = [
  [0, "Zero? Brutal. Let's see."],
  [2, "A realist."],
  [4, "A fair guess."],
  [6, "Optimistic."],
  [8, "You trust the algorithm."],
  [10, "Wow. They really know you."],
];
const reactionFor = (n) => REACTIONS.find(([max]) => n <= max)[1];

function renderGame() {
  appOptions.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.value === guesses.app)));
  $("#guess-app .guess-options").classList.toggle("has-pick", Boolean(guesses.app));
  $("#guess-count").classList.toggle("is-waiting", !guesses.app && guesses.count === null);
  const count = guesses.count ?? Number(slider.value);
  slider.value = count;
  slider.style.setProperty("--fill", `${count * 10}%`);
  $(".slider-value").textContent = count;
  $(".reaction-text").textContent = guesses.count === null ? "Drag to guess." : reactionFor(count);
  $$("i", ten).forEach((box, i) => box.classList.toggle("is-on", i < count));
  const status = $(".game-status");
  $("#lock-in").classList.toggle("is-ready", Boolean(guesses.app && guesses.count !== null));
  if (guesses.app && guesses.count !== null) status.textContent = "Locked in. We'll check you as the story goes.";
  else if (guesses.app) status.textContent = "One more guess.";
  else status.textContent = "Pick an app to start.";
}

// ---------------------------------------------------------------------------
// Reveals: lines in the story that react to your guesses.
const APP_NAME = { Instagram: "Instagram", YouTube: "YouTube", Tie: "“about the same”" };
const verdict = (kind, text) => `<span class="verdict is-${kind}">${text}</span>`;

function countVerdict() {
  if (guesses.count === null) return null;
  const off = Math.abs(guesses.count - madeForUs * 10);
  return off <= 1 ? ["right", "Spot on"] : off <= 3 ? ["half", "Close"] : ["wrong", "Not quite"];
}
function appVerdict() {
  return { Instagram: ["half", "Half right"], Tie: ["half", "Half right"], YouTube: ["wrong", "Not this time"] }[guesses.app] ?? null;
}

function renderReveals() {
  renderGame();
  const reality = `only ${pct(madeForUs)}, about 1 in 4, felt made for us (rated 4–5).`;

  const count = countVerdict();
  $('[data-reveal="count"]').innerHTML = count
    ? `${verdict(...count)} You guessed ${guesses.count} of 10. Reality: ${reality}`
    : `Only <mark class="hl">${pct(madeForUs)}</mark>, about 1 in 4, felt made for us (rated 4–5).`;

  $('[data-reveal="app-pick"]').innerHTML = guesses.app
    ? (guesses.app === "Tie" ? "You think they're <b>about the same</b>. Let's see." : `You picked <b>${guesses.app}</b>. Let's see if you're right.`)
    : "You haven't picked yet. Judge for yourself.";

  const app = appVerdict();
  const appText = {
    Instagram: "You picked Instagram: it <b>felt</b> more personal, but it didn't aim any better.",
    YouTube: "You picked YouTube, but Instagram felt more personal, and both aimed the same.",
    Tie: "You said “about the same”: they aimed the same, but Instagram felt more personal.",
  };
  $('[data-reveal="app"]').innerHTML = app
    ? `${verdict(...app)} ${appText[guesses.app]}`
    : "Instagram felt more personal, without aiming any better.";

  const twin = TWIN[guesses.twin];
  $('[data-reveal="twin"]').innerHTML = twin
    ? `You said ads ${TWIN_WORDS[guesses.twin]} get you, like <b>${twin.id}</b>.`
    : "";

  renderTwin();
  renderScorecard();
}

// ---------------------------------------------------------------------------
// Act IV: the five of us, and "which one are you?"
const AVATAR = { P1: "#2a78d6", P2: "#199e70", P3: "#c98500", P4: "#d55181", P5: "#d95926" };
$(".avatars").innerHTML = people.map((p, i) => `
  <li data-person="${p.id}" style="--i:${i}; --miss:${p.missed.toFixed(3)}">
    <span class="avatar" style="--av:${AVATAR[p.id]}">${p.id}</span>
    <span class="avatar-miss" aria-hidden="true"><i></i></span>
    <span class="avatar-label"><b>${pct(p.missed)}</b> missed</span>
  </li>`).join("");
$$(".twin-options button").forEach((button) => button.addEventListener("click", () => {
  guesses.twin = button.dataset.answer;
  saveGuesses();
  // If the "you" step is already showing, light up your twin there too.
  if ($$("#ch-people .step").at(-1).classList.contains("is-active")) STEPS.people.at(-1)();
}));
function renderTwin() {
  const twin = TWIN[guesses.twin];
  $$(".twin-options button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.answer === guesses.twin)));
  $(".avatars").classList.toggle("has-twin", Boolean(twin));
  $$(".avatars li").forEach((li) => li.classList.toggle("is-twin", li.dataset.person === twin?.id));
  $(".twin-result").innerHTML = twin
    ? `You scroll like <b>${twin.id}</b>: ${pct(twin.missed)} of their ${twin.n} ads missed, and ${pct(twin.useful)} felt made for them.`
    : "";
}

// ---------------------------------------------------------------------------
// Act V: the scorecard.
function renderScorecard() {
  const app = appVerdict();
  const count = countVerdict();
  const twin = TWIN[guesses.twin];
  // One short line each: the answer itself is already on screen above.
  const rows = [
    {
      q: "Who knows you better?",
      a: app ? `${verdict(...app)} You said <b>${APP_NAME[guesses.app]}</b>.` : "You didn't guess.",
    },
    {
      q: "Ads out of 10 that feel made for you",
      a: (count ? `${verdict(...count)} You said <b>${guesses.count}</b>. ` : "")
        + `We found <b>${(madeForUs * 10).toFixed(1)}</b>.`,
    },
    {
      q: "Which of us are you?",
      a: twin ? `You scroll like <b>${twin.id}</b>.` : "You skipped this one.",
    },
  ];
  $(".score-rows").innerHTML = rows.map((r) => `<div class="score-row"><p class="score-q">${r.q}</p><p class="score-a">${r.a}</p></div>`).join("");
}

$("#replay").addEventListener("click", () => {
  guesses = { app: null, count: null, twin: null };
  saveGuesses();
  slider.value = 5;
  renderGame();
  window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
});
renderReveals();

// ---------------------------------------------------------------------------
// Charts and their steps.
renderFeed(el("feed"), ads);

// The story always shows every ad. Only the treemap reacts to its own clicks
// (highlighting a category), so later chapters are never silently filtered.
const EVERYTHING = getState();
const chapters = {
  categories: { view: createTreemap(el("chart-treemap"), { brands }), live: true },
  interests: { view: createWaffle(el("chart-waffle")), waitForReveal: true },
  brands: { view: createWordCloud(el("chart-cloud"), { brands }), waitForReveal: true },
  privacy: { view: createSankey(el("chart-sankey")), waitForReveal: true },
  people: { view: createDumbbell(el("chart-dumbbell")) },
};
for (const [key, chapter] of Object.entries(chapters)) {
  chapter.section = $(`[data-chapter="${key}"]`);
  chapter.focus = null;
}

// What each step shows, in the same order as the step cards in dashboard.html.
const focusOn = (key) => (keys) => () => setFocus(key, keys);
const STEPS = {
  categories: [["Finance"], null].map(focusOn("categories")),
  // Dots: back to both apps (the step numbers count every ad), then focus one waffle.
  interests: [null, ["matched"], ["unmatched"]].map((keys) => () => {
    chapters.interests.view.setApp("all");
    setFocus("interests", keys);
  }),
  // Step 1 shows our top 3 brands only; from step 2 on, every brand is on the sphere.
  brands: ["all", "instagram", "youtube", "all"].map((group, i) => () => {
    chapters.brands.view.setView(i === 0 ? "top" : "all");
    chapters.brands.view.highlight(group);
  }),
  // Sankey: back to both apps (the step numbers count every ad), then trace one group or
  // every ribbon that ends in "too personal". The last step adds why those ads showed up.
  privacy: [
    null,
    ["low", "low-tp", "low-fine", "tp", "fine"],
    ["high", "high-tp", "high-fine", "tp", "fine"],
    ["tp", "high", "high-tp", "mid-tp", "low-tp"],
    ["tp", "high-tp", "mid-tp", "low-tp", ...["search", "talk", "shop", "other"].flatMap((r) => [`tp-${r}`, `why-${r}`])],
  ].map((keys, i) => () => {
    chapters.privacy.view.setApp("all");
    chapters.privacy.view.setWhy(i === 4);
    setFocus("privacy", keys);
  }),
  people: [() => ["P4"], () => ["P2"], () => ["all", TWIN[guesses.twin]?.id].filter(Boolean)].map((keys) => () => {
    chapters.people.view.setMetric("avgRelevance");
    setFocus("people", keys());
  }),
};

function draw(key, { animate = false, intro = false } = {}) {
  const chapter = chapters[key];
  if (chapter.waitForReveal && !chapter.revealed) return; // its dots fly in when it first appears
  const state = chapter.live ? getState() : EVERYTHING;
  chapter.view.update({ rows: filterAds(ads, state), ads, state, animate: animate && !reduceMotion, intro: intro && !reduceMotion });
  applyFocus(key);
}
const drawAll = () => Object.keys(chapters).forEach((key) => draw(key));

// Dim everything in a chart except the elements whose data-key is in the list.
function setFocus(key, keys) {
  chapters[key].focus = keys;
  applyFocus(key);
}
function applyFocus(key) {
  const { section, focus } = chapters[key];
  $$(".chart [data-key]", section).forEach((node) => {
    node.classList.toggle("is-unfocused", Boolean(focus) && !focus.includes(node.dataset.key));
  });
}

drawAll();
onChange(() => draw("categories", { animate: true }));
window.addEventListener("resize", debounce(drawAll, 150));
window.addEventListener("themechange", drawAll); // fired by site.js (toggle or OS change)

// ---------------------------------------------------------------------------
// Scroll choreography.
const once = (targets, threshold, fn) => {
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      fn(entry.target);
      io.unobserve(entry.target);
    }
  }, { threshold });
  targets.forEach((t) => io.observe(t));
};

// Chapters: the chart sweeps in (CSS) the first time; the dot chart's dots fly in.
once(Object.values(chapters).map((c) => c.section), 0.2, (section) => {
  const key = section.dataset.chapter;
  section.classList.add("is-revealed");
  chapters[key].revealed = true;
  if (chapters[key].waitForReveal) draw(key, { intro: true });
});

// Scenes play their animation once, when they're well into view.
once($$(".scene"), 0.35, (scene) => scene.classList.add("is-playing"));

// The answer plays in once: "Neither." lands, then the twist counts from the ads we
// found not relevant (rated 1–2) to the relevant ones (rated 4–5), the Act III groups.
const ratedIn = ([lo, hi]) => ads.filter((d) => d.relevance >= lo && d.relevance <= hi);
const tooPersonalIn = (range) => {
  const rows = ratedIn(range);
  return rows.filter((d) => d.intrusive).length / rows.length;
};
const LOW = [1, 2], HIGH = [4, 5];
$('[data-twist="from"]').textContent = pct(tooPersonalIn(LOW));
$('[data-twist="to"]').textContent = pct(tooPersonalIn(HIGH));
$$("[data-twist-count]").forEach((node) => {
  const rows = ratedIn(node.dataset.twistCount.split("-").map(Number));
  node.textContent = `${rows.filter((d) => d.intrusive).length} of ${rows.length} ads`;
});
once([$(".finale")], 0.3, (finale) => {
  finale.classList.add("is-playing");
  if (reduceMotion) return;
  const target = tooPersonalIn(HIGH);
  const to = $('[data-twist="to"]');
  d3.select(to).text(pct(0)).transition().delay(1500).duration(1400).ease(d3.easeCubicOut)
    .textTween(() => (t) => pct(target * t));
});

// The background mood follows whichever act is in the middle of the screen.
const moods = new IntersectionObserver((entries) => {
  for (const entry of entries) if (entry.isIntersecting) document.body.dataset.mood = entry.target.dataset.mood;
}, { rootMargin: "-45% 0px -45% 0px" });
$$("[data-mood]:not(body)").forEach((section) => moods.observe(section));

// A step becomes active when it crosses a line across the screen: the middle on wide
// screens, lower down on phones (where the chart sits on top and text scrolls below it).
const narrow = window.matchMedia("(max-width: 899px)");
let stepper = null;
function watchSteps() {
  stepper?.disconnect();
  stepper = new IntersectionObserver((entries) => {
    for (const entry of entries) if (entry.isIntersecting) activate(entry.target);
  }, { rootMargin: narrow.matches ? "-72% 0px -26% 0px" : "-48% 0px -50% 0px" });
  $$(".step").forEach((step) => stepper.observe(step));
}
narrow.addEventListener("change", watchSteps);
watchSteps();

function activate(step) {
  const section = step.closest(".chapter");
  const steps = $$(".step", section);
  if (step.classList.contains("is-active")) return;
  steps.forEach((s) => s.classList.toggle("is-active", s === step));
  STEPS[section.dataset.chapter][steps.indexOf(step)]?.();
}

// ---------------------------------------------------------------------------
// Glide: arrow keys (and the ↑ ↓ control) move one stop at a time through the story.
// A stop is the opening, each scene, each text step and the finale. Steps land on the
// line that activates them, so their chart changes as you arrive.
const navH = () => $(".site-nav").offsetHeight;
const stops = [
  { el: $(".opening"), label: "Your guesses" },
  ...$$(".scene, .chapter .step, .finale").map((node) => ({
    el: node,
    label: node.dataset.glide ?? (node.matches(".step")
      ? node.closest(".chapter").querySelector(".rq").textContent.split(" · ")[0]
      : node.querySelector(".act-label").textContent),
  })),
];
function stopTop(stop) {
  const box = stop.el.getBoundingClientRect();
  if (!stop.el.matches(".step")) return window.scrollY + box.top - navH();
  // Put the step's text card on the activation line: the middle, or ~73% down on phones.
  const card = stop.el.querySelector("p:not(.step-num)").getBoundingClientRect();
  const line = narrow.matches ? 0.73 : 0.49;
  return window.scrollY + card.top + card.height / 2 - window.innerHeight * line;
}
function currentStop() {
  const y = window.scrollY;
  let best = 0;
  stops.forEach((stop, i) => { if (Math.abs(stopTop(stop) - y) < Math.abs(stopTop(stops[best]) - y)) best = i; });
  return best;
}
let gliding = null; // { index, until }: keeps fast key presses moving forward while a glide runs
function glide(dir) {
  const from = gliding && performance.now() < gliding.until ? gliding.index : currentStop();
  const y = window.scrollY;
  // From where we are, the next stop is the first one below (or above) the current position.
  let index = from + dir;
  if (!gliding || performance.now() >= gliding.until) {
    index = dir > 0
      ? stops.findIndex((stop) => stopTop(stop) > y + 8)
      : stops.findLastIndex((stop) => stopTop(stop) < y - 8);
  }
  if (index < 0 || index >= stops.length) return;
  gliding = { index, until: performance.now() + 700 };
  window.scrollTo({ top: Math.max(0, stopTop(stops[index])), behavior: reduceMotion ? "auto" : "smooth" });
  showWhere(index);
}
function showWhere(index = currentStop()) {
  $(".glide-where b").textContent = stops[index].label;
  $(".glide-btn[data-dir='-1']").disabled = index === 0;
  $(".glide-btn[data-dir='1']").disabled = index === stops.length - 1;
}
const KEYS = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
document.addEventListener("keydown", (event) => {
  const dir = KEYS[event.key];
  if (!dir || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  // Leave arrow keys alone where they already do something (slider, selects, text fields).
  if (event.target.closest("input, select, textarea, [contenteditable]")) return;
  event.preventDefault();
  glide(dir);
  document.body.classList.add("has-glided");
});
$$(".glide-btn").forEach((button) => button.addEventListener("click", () => glide(Number(button.dataset.dir))));
window.addEventListener("scroll", debounce(() => showWhere(), 120), { passive: true });
showWhere();

function debounce(fn, ms) {
  let t;
  return () => { clearTimeout(t); t = setTimeout(fn, ms); };
}
