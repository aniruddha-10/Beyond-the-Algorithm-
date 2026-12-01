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
const interests = await d3.json("data/interests.json"); // each person's locked interest list, P1–P5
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
  categories: [["Technology"], ["Food/Drink"], ["Finance"], ["__other__"], ["Gambling/Betting"]].map(focusOn("categories")),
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
once([$(".finale")], 0.3, (finale) => finale.classList.add("is-playing"));
once([$(".answer-twist")], 0.5, (twist) => {
  twist.classList.add("is-in");
  if (reduceMotion) return;
  const target = tooPersonalIn(HIGH);
  const to = $('[data-twist="to"]');
  d3.select(to).text(pct(0)).transition().delay(700).duration(1400).ease(d3.easeCubicOut)
    .textTween(() => (t) => pct(target * t));
});
once($$(".takeaway, .scorecard"), 0.4, (node) => node.classList.add("is-in"));

// The dead heat: the share of each app's ads that matched our interests. Both count up
// together and land on the same number; the zoom shows the two decimals.
const appRows = (app) => ads.filter((d) => d.platform === app);
const matchShare = (app) => appRows(app).filter((d) => d.interestMatch).length / appRows(app).length;
const appMean = (app) => d3.mean(appRows(app), (d) => d.relevance);
const HEAT = { ig: matchShare("Instagram"), yt: matchShare("YouTube") };
const coarse = d3.format(".1%");
const fine = d3.format(".2%");
$('[data-dh="ig"]').textContent = coarse(HEAT.ig);
$('[data-dh="yt"]').textContent = coarse(HEAT.yt);
$('[data-dh="igFine"]').textContent = fine(HEAT.ig);
$('[data-dh="ytFine"]').textContent = fine(HEAT.yt);
$('[data-dh="gap"]').textContent = Math.abs(HEAT.ig - HEAT.yt) * 100 < 0.005 ? "0.00" : (Math.abs(HEAT.ig - HEAT.yt) * 100).toFixed(2);
$('[data-dh="igRel"]').textContent = appMean("Instagram").toFixed(2);
$('[data-dh="ytRel"]').textContent = appMean("YouTube").toFixed(2);
for (const [key, app] of [["ig", "Instagram"], ["yt", "YouTube"]]) {
  $(`[data-dh-count="${key}"]`).textContent = `${appRows(app).filter((d) => d.interestMatch).length} of ${appRows(app).length} ads`;
}
once([$(".deadheat")], 0.45, (heat) => {
  heat.classList.add("is-in");
  if (reduceMotion) return;
  for (const key of ["ig", "yt"]) {
    d3.select(`[data-dh="${key}"]`).text(coarse(0)).transition().delay(400).duration(1500).ease(d3.easeCubicOut)
      .textTween(() => (t) => coarse(HEAT[key] * t));
  }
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
  annotate(section, step);
  if (!reduceMotion) {
    const panel = $(".panel", section);
    panel.classList.remove("is-pinged");
    void panel.offsetWidth; // restart the animation
    panel.classList.add("is-pinged");
  }
}

// ---------------------------------------------------------------------------
// Timeline: one segment per act (from data-act), each filling as you read through it.
const actParts = d3.groups($$("main [data-act]"), (node) => node.dataset.act)
  .map(([key, nodes]) => ({ key, nodes, label: nodes[0].dataset.actLabel }));
$(".timeline ol").innerHTML = actParts.map((a) => `<li><a href="#${a.nodes[0].id}"><span>${a.label}</span><i></i></a></li>`).join("");
const actLinks = $$(".timeline a");
function showTimeline() {
  const line = window.scrollY + window.innerHeight * 0.5;
  const tops = actParts.map((a) => a.nodes[0].getBoundingClientRect().top + window.scrollY);
  const end = document.documentElement.scrollHeight;
  let current = 0;
  actParts.forEach((a, i) => {
    const start = tops[i];
    const stop = tops[i + 1] ?? end;
    const p = Math.max(0, Math.min(1, (line - start) / (stop - start)));
    actLinks[i].style.setProperty("--p", p.toFixed(3));
    actLinks[i].parentNode.style.setProperty("--w", Math.max(0.6, Math.min(2.2, (stop - start) / window.innerHeight / 3)).toFixed(2));
    if (line >= start) current = i;
  });
  actLinks.forEach((a, i) => {
    a.classList.toggle("is-current", i === current);
    if (i === current) a.setAttribute("aria-current", "step"); else a.removeAttribute("aria-current");
  });
}
window.addEventListener("scroll", showTimeline, { passive: true });
window.addEventListener("resize", debounce(showTimeline, 150));
showTimeline();

// ---------------------------------------------------------------------------
// Glide: arrow keys (and the ↑ ↓ control) move one stop at a time through the story.
// A stop is the opening, each scene, each text step and the finale. Steps land on the
// line that activates them, so their chart changes as you arrive.
const navH = () => $(".site-nav").offsetHeight + $(".timeline").offsetHeight;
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

// ---------------------------------------------------------------------------
// Callouts: on wide screens the story text sits inside the chart, next to the part it is
// about (a step's data-target selector), with a ring around that part and a leader line.
// On phones the text cards stay under the chart.
const fmt1 = d3.format(".1f");
function callout(section) {
  const panel = $(".panel", section);
  if (!panel.querySelector(".anno")) {
    panel.insertAdjacentHTML("beforeend", `<svg class="anno-lines" aria-hidden="true"><path/></svg><div class="anno-ring" aria-hidden="true"></div><div class="anno" aria-hidden="true"></div>`);
  }
  return { panel, box: $(".anno", panel), ring: $(".anno-ring", panel), line: $(".anno-lines path", panel), svg: $(".anno-lines", panel) };
}
// One category, through our interests: who listed it, whether its ads reached them,
// Instagram vs YouTube, and who it did best for.
function versus(category) {
  const rows = ads.filter((d) => d.category === category);
  const listers = PARTICIPANTS.filter((p) => interests[p]?.includes(category));
  const reached = rows.filter((d) => d.interestMatch);
  const chips = PARTICIPANTS.map((p) => `<span class="who${listers.includes(p) ? " is-on" : ""}">${p}</span>`).join("");
  const split = rows.length
    ? `<div class="anno-split"><i style="flex:${reached.length}"></i><b style="flex:${rows.length - reached.length}"></b></div>
       <p class="anno-split-key"><span><i></i>${reached.length} reached people who listed it</span><span><b></b>${rows.length - reached.length} went to others</span></p>`
    : `<p class="anno-split-key">No ads in this category at all.</p>`;
  const apps = ["Instagram", "YouTube"].map((app) => {
    const mine = rows.filter((d) => d.platform === app);
    return `<span><img src="img/${app.toLowerCase()}.svg" alt="${app}"> ${mine.length} ads${mine.length ? ` · fit ${fmt1(d3.mean(mine, (d) => d.relevance))}` : ""}</span>`;
  }).join("");
  const best = d3.greatest(listers.map((p) => {
    const mine = reached.filter((d) => d.participant === p);
    return { p, n: mine.length, fit: d3.mean(mine, (d) => d.relevance) };
  }).filter((d) => d.n >= 3), (d) => d.fit);
  return `<div class="anno-vs">
    <p class="anno-row-label">Listed it as an interest</p><div class="anno-who">${chips}<small>${listers.length} of 5</small></div>
    ${split}<div class="anno-apps">${apps}</div>
    ${best ? `<p class="anno-best">Did best for <b>${best.p}</b>: ${fmt1(best.fit)} out of 5 (${best.n} ads)</p>` : ""}</div>`;
}
let annoTimers = [];
function annotate(section, step) {
  if (narrow.matches) return;
  const { panel, box, ring, line, svg } = callout(section);
  const steps = $$(".step", section);
  const last = step === steps.at(-1);
  const tease = last ? $(".tease", section)?.innerHTML : null;
  box.innerHTML = `<p class="anno-num">${$(".step-num", step).textContent}</p>${$("p:not(.step-num)", step).innerHTML}
    ${step.dataset.cat ? versus(step.dataset.cat) : ""}${tease ? `<p class="anno-tease">${tease}</p>` : ""}`;
  const first = !box.classList.contains("is-placed");
  box.classList.toggle("no-move", first); // the first callout in a chapter appears in place, later ones glide
  place(section, step);
  box.classList.add("is-placed");
  if (!reduceMotion) box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out" });
  annoTimers.forEach(clearTimeout);
  // Some charts glide when a step changes: check the position once they settle.
  annoTimers = [800].map((ms) => setTimeout(() => { box.classList.remove("no-move"); place(section, step); }, ms));
}
function place(section, step) {
  const { panel, box, ring, line, svg } = callout(section);
  const P = panel.getBoundingClientRect();
  const chart = ($(".chart-plot", panel) ?? $(".chart", panel)).getBoundingClientRect();
  const area = { left: chart.left - P.left, top: chart.top - P.top, right: chart.right - P.left, bottom: chart.bottom - P.top };
  const nodes = step.dataset.target ? $$(step.dataset.target, panel).filter((n) => n.getBoundingClientRect().width > 0) : [];
  // Docked chapters (the spinning cloud) keep the callout in its own column beside the chart.
  if (section.dataset.anno === "dock") {
    Object.assign(box.style, { left: `${area.right + 20}px`, top: `${area.top}px` });
    ring.hidden = true;
    line.setAttribute("d", "");
    return;
  }
  const bw = box.offsetWidth;
  const bh = box.offsetHeight;
  const pad = 14;
  let x, y, T = null;
  if (nodes.length) {
    const rects = nodes.map((n) => n.getBoundingClientRect());
    T = {
      left: d3.min(rects, (r) => r.left) - P.left - 6, top: d3.min(rects, (r) => r.top) - P.top - 6,
      right: d3.max(rects, (r) => r.right) - P.left + 6, bottom: d3.max(rects, (r) => r.bottom) - P.top + 6,
    };
    const cy = Math.max(area.top + pad, Math.min(area.bottom - bh - pad, (T.top + T.bottom) / 2 - bh / 2));
    const cx = Math.max(area.left + pad, Math.min(area.right - bw - pad, (T.left + T.right) / 2 - bw / 2));
    // Candidate spots: beside, below and above the target, and the four corners of the chart.
    const inside = (o) => o.x >= area.left + pad - 1 && o.x + bw <= area.right - pad + 1 && o.y >= area.top + pad - 1 && o.y + bh <= area.bottom - pad + 1;
    const toRight = T.right + 28, toLeft = T.left - 28 - bw, below = T.bottom + 24, above = T.top - 24 - bh;
    const options = [
      { x: toRight, y: cy }, { x: toLeft, y: cy }, { x: cx, y: below }, { x: cx, y: above },
      { x: toRight, y: below }, { x: toLeft, y: below }, { x: toRight, y: above }, { x: toLeft, y: above },
      { x: area.left + pad, y: area.top + pad }, { x: area.right - bw - pad, y: area.top + pad },
      { x: area.left + pad, y: area.bottom - bh - pad }, { x: area.right - bw - pad, y: area.bottom - bh - pad },
    ].filter(inside);
    // Score each spot: how much chart text and target it would cover, then how far it is from the target.
    const labels = $$(".chart-plot text, .chart-plot .cloud-word, .chart-plot .treemap-name", panel)
      .filter((n) => n.getBoundingClientRect().width > 0 && !nodes.some((t) => t.contains(n)) && Number(getComputedStyle(n).opacity) > 0.3)
      .map((n) => { const r = n.getBoundingClientRect(); return { left: r.left - P.left, top: r.top - P.top, right: r.right - P.left, bottom: r.bottom - P.top }; });
    const cover = (o, r) => Math.max(0, Math.min(o.x + bw, r.right) - Math.max(o.x, r.left)) * Math.max(0, Math.min(o.y + bh, r.bottom) - Math.max(o.y, r.top));
    const score = (o) => d3.sum(labels, (r) => cover(o, r)) + cover(o, T) * 4
      + 0.6 * Math.hypot(o.x + bw / 2 - (T.left + T.right) / 2, o.y + bh / 2 - (T.top + T.bottom) / 2);
    ({ x, y } = d3.least(options, score) ?? { x: area.right - bw - pad, y: area.top + pad });
  } else {
    // Nothing to point at: the upper-right corner of the chart.
    x = area.right - bw - pad;
    y = area.top + pad;
  }
  Object.assign(box.style, { left: `${Math.round(x)}px`, top: `${Math.round(y)}px` });
  ring.hidden = !T;
  svg.setAttribute("width", P.width);
  svg.setAttribute("height", P.height);
  if (!T) { line.setAttribute("d", ""); return; }
  Object.assign(ring.style, { transform: `translate(${T.left}px, ${T.top}px)`, width: `${T.right - T.left}px`, height: `${T.bottom - T.top}px` });
  // Leader: from the callout's nearest edge to the ring's nearest edge.
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const bx = clamp((T.left + T.right) / 2, x, x + bw);
  const by = clamp((T.top + T.bottom) / 2, y, y + bh);
  const tx = clamp(bx, T.left, T.right);
  const ty = clamp(by, T.top, T.bottom);
  line.setAttribute("d", Math.hypot(tx - bx, ty - by) < 8 ? "" : `M${bx},${by} L${tx},${ty}`);
}
window.addEventListener("resize", debounce(() => {
  $$(".chapter").forEach((section) => { const s = $(".step.is-active", section); if (s) annotate(section, s); });
}, 200));

// ---------------------------------------------------------------------------
// Bets: our gambling numbers on the reels, and Instagram vs YouTube on ads nobody wanted.
{
  const gamble = ads.filter((d) => d.category === "Gambling/Betting");
  const BET = { ads: gamble.length, match: gamble.filter((d) => d.interestMatch).length, clicks: gamble.filter((d) => d.clicked).length };
  $$("[data-bet]").forEach((node) => { node.textContent = BET[node.dataset.bet]; });
  const side = (app) => {
    const rows = gamble.filter((d) => d.platform === app);
    return { n: rows.length, match: rows.filter((d) => d.interestMatch).length, clicks: rows.filter((d) => d.clicked).length, fit: d3.mean(rows, (d) => d.relevance) };
  };
  const ig = side("Instagram");
  const yt = side("YouTube");
  const max = Math.max(ig.n, yt.n, 1);
  const row = (label, a, b, bar) => `<div class="bet-row"><span class="bet-l">${bar ? `<i style="--w:${a / max}"></i>` : ""}<b>${a}</b></span>
    <span class="bet-name">${label}</span><span class="bet-r"><b>${b}</b>${bar ? `<i style="--w:${b / max}"></i>` : ""}</span></div>`;
  $(".bet-vs-rows").innerHTML = row("gambling ads", ig.n, yt.n, true)
    + row("matched our interests", ig.match, yt.match)
    + row("average fit (1–5)", fmt1(ig.fit), fmt1(yt.fit))
    + row("clicks", ig.clicks, yt.clicks);
}

function debounce(fn, ms) {
  let t;
  return () => { clearTimeout(t); t = setTimeout(fn, ms); };
}
