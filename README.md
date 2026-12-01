# Beyond the Algorithm

CPSC 482 Group 10 final project: how personalized are the Instagram and YouTube ads we actually see?
356 ads logged by five participants (P1–P5), October 10 – November 2, 2026.

**Live site:** <https://aniruddha-10.github.io/Beyond-the-Algorithm-/> (intro) · [story](https://aniruddha-10.github.io/Beyond-the-Algorithm-/dashboard.html)
**Due:** December 1, noon (live link + PDF report)

## Run it locally

No build step. Plain HTML + ES modules + [D3 v7](https://d3js.org/) from a CDN.
From the repo root:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000> (intro) or <http://localhost:8000/dashboard.html> (the story). (Opening `index.html` directly won't work, because browsers block module and JSON loading from `file://`.)

## Project layout

```
index.html              intro: the question, how we collected the data, the four research questions (text and icons, no charts)
dashboard.html          the story "Who knows you better?": a guessing game, five acts (animated scenes + chapters where a pinned chart changes as text steps scroll past), ending on the answer and your scorecard
css/site.css            shared theme for all pages: colours (light + dark), fonts, nav, buttons, tooltip, story-page layout
css/style.css           story page layout + shared chart styles
data/ads.json           cleaned ads, one record per ad (generated, committed)
data/brands.json        brand counts by category + platform, never by person (generated, committed)
data/interests.json     each person's locked interest list (P1–P5), from the spreadsheet's Participants sheet; used by the treemap tour
data/raw/               original spreadsheet, NOT committed (gitignored)
img/                    Instagram and YouTube logos (simple SVGs, used to label the platforms)
scripts/prepare_data.py spreadsheet → JSON
scripts/brand_aliases.csv  brand spelling fixes, edit and re-run the script
js/site.js              every page: theme toggle, nav, reveal-on-scroll, count-up numbers
js/landing.js           intro page: draws the phone feed
js/feed.js              the scrolling phone feed of real (anonymous) ads, used on the intro and in the story
js/main.js              story page: the guessing game and its reveals, the which-one-are-you quiz, the scorecard, the five charts and each chapter's scroll steps (STEPS), scene animations, the background mood, and arrow-key gliding between stops
js/state.js             filter state + filterAds() (the story shows every ad; only the treemap's own click uses it)
js/metrics.js           metric definitions + pooled/balanced computation
js/theme.js             platform colours, relevance colour ramp, fixed category orders
js/tooltip.js           shared tooltip
js/charts/*.js          one file per chart, one owner per file
```

## Who builds what

| Chart | File | RQ | Owner |
|---|---|---|---|
| Treemap: ad categories | `js/charts/treemap.js` | RQ1 | TBD |
| 3D word cloud: brands, sized by ads and coloured by which app showed them more (opens on our top 3) | `js/charts/wordCloud.js` | RQ1 | TBD |
| Dumbbell: each person, both platforms | `js/charts/dumbbell.js` | RQ4 | TBD |
| Waffle: every ad as a dot, by interest match and relevance | `js/charts/waffle.js` | RQ2 | TBD |
| Sankey: how relevant we rated an ad → whether it felt too personal → why (for the too-personal ones) | `js/charts/sankey.js` | RQ3 | TBD |
| Story shell: chapters, steps, cards, styling | `js/main.js`, `js/*.js`, `css/` | n/a | TBD |

All five charts are built. Story order: Act I treemap → waffle, Act II word cloud, then the gambling scene ("the ads nobody asked for"), Act III Sankey, Act IV dumbbell, then Act V: the answer to the opening question and your scorecard.

## The chart contract

Every chart exports one function that `main.js` calls once:

```js
export function createMyChart(container) {
  const root = d3.select(container);
  // one-time setup, top to bottom: optional controls (+ legend), then the plot
  const controls = root.append("div").attr("class", "chart-controls");
  const plot = root.append("div").attr("class", "chart-plot");
  const svg = plot.append("svg");
  return {
    update({ rows, ads, state, animate }) {
      // runs on first draw, theme toggle and window resize (and, for the treemap, its own clicks)
      // rows    = ads after all filters
      // ads     = all 356 ads (use filterAds(ads, state, { ignore: [...] }) for a different view)
      // state   = { participants, platforms, category, dateFrom, dateTo, weighting }
      // animate = true only when the data changed: glide marks to their new values (~650 ms).
      //           false for resize/theme/first draw: draw instantly.
    },
  };
}
```

- **Import D3 from `../d3.js`**, not from the CDN, so the version stays pinned in one place.
- **Size:** inside `update`, size the svg from `plot.node().clientWidth` and `plot.node().clientHeight`, not once in setup. Each chart fills its chapter's pinned card (most of the screen on a laptop, about half a phone screen), so let rows and bars grow and shrink. Update controls and legend *before* measuring the plot.
- **Story steps:** a step can dim everything except some elements: give them a `data-key` attribute (a category, a metric key, a participant) and list the keys in `STEPS` in `main.js`. For anything else, return a method from your chart (like `wordCloud.setView`) and call it from `STEPS`. The text for each step lives in `dashboard.html`.
- **Animation:** when `animate` is true, transition from the previous values to the new ones (see `dumbbell.js`: it keeps a `previous` map and starts each marker from its old position). Nothing should move on its own, and `main.js` already turns `animate` off for visitors with reduced motion.
- **Fonts:** body text and small uppercase labels are Inter, headings and big numbers Fraunces (`var(--font-sans)`, `--font-label`, `--font-serif` in `site.css`). SVG text inherits Inter from `.chart text`.
- **Colours:** `platformColor(p)` and `relevanceColor(v)` from `theme.js`. Set them with `.style("fill", ...)`, not `.attr`, so the CSS variables (and dark mode) work. Don't introduce new colours without checking with the team.
- **Metrics:** use `computeMetric(key, rows, state.weighting)` from `metrics.js` so "click rate" means the same thing everywhere and the "Each person equally" toggle works.
- **Clicks:** the treemap highlights a category with `setState({ category })`; in the story only the treemap redraws, so later chapters always show every ad.
- **Tooltips:** `showTooltip(event, html)` / `hideTooltip()` from `tooltip.js`. Always include the number of ads behind a value.

## Data

Regenerate the JSON after editing `scripts/brand_aliases.csv` or getting a new export:

```bash
python3 -m venv .venv && .venv/bin/pip install -r scripts/requirements.txt
.venv/bin/python scripts/prepare_data.py data/raw/ad_personalization_20261103.xlsx
```

It prints totals to check against the proposal: 356 ads (208 Instagram, 148 YouTube), average relevance 2.53.

Each record in `ads.json`:

| field | example | notes |
|---|---|---|
| `participant` | `"P1"` | P1–P5 only; no names on the public site |
| `platform`, `placement`, `category` | `"Instagram"`, `"Reels"`, `"Finance"` | |
| `relevance`, `highRelevance` | `4`, `true` | 1–5; high = 4 or 5 |
| `reason`, `response`, `clicked` | | self-reported reason; response is one of four labels |
| `seenBefore` | `"Yes"` / `"No"` / `"Unsure"` | |
| `intrusive`, `interestMatch` | `true` | interest match = category is in that person's locked interest list |
| `date`, `hour`, `weekday` | `"2026-10-10"`, `18`, `"Sat"` | participant's local time |
| `minutesIntoSession` | `1.3` | |

**Pooled vs balanced.** P1 logged 115 ads, about twice anyone else. We don't trim them. Instead, the "Count: Each person equally" toggle averages each person's result. Pooled vs balanced barely differs (relevance 2.53 vs 2.47, click rate 7.9% vs 9.0%, intrusive 11.2% vs 11.4%), and showing both is one of our design decisions.

**Privacy rules for the public site:** P1–P5 only, never names; brands only in aggregate (that's why `brands.json` has no participant field); no network or place data.

## Git workflow

1. `git pull` on `main`, then `git switch -c your-name/chart-name`.
2. Only edit your chart file (plus `css/style.css` for chart-specific classes, prefixed with your chart name).
3. Push and open a pull request; someone else checks it in the browser before merging.
4. Changes to shared files (`state.js`, `metrics.js`, `theme.js`, `main.js`) are announced in the group chat first.

## Deploy (GitHub Pages)

Already enabled: Pages serves `main` / `/ (root)`. The site updates a minute or two after each merge to `main`.

## Schedule

| Date | Goal |
|---|---|
| Wed Nov 25 | Repo, data, shell, contract (this commit) |
| Thu 26 – Fri 27 | Build charts on branches; draft your report section; screenshot before/after for each design decision |
| Sat 28 | Integrate: linked filters, consistent style, responsive. Deploy |
| Sun 29 | Outside tester; check totals against the spreadsheet |
| Mon 30 | Assemble report: intro, integration, contributions, GenAI statement |
| Tue Dec 1 | Code freeze 9 am, submit link + PDF by noon |

## GenAI note for the report

The repo scaffold (data-prep script, filter bar, summary cards, shared state/metrics/theme modules, chart placeholders and this README) was generated with Claude Code, as were the intro page, the site theme and the scrolling story page. All five charts (treemap, 3D word cloud, dumbbell, waffle and the Sankey) were also generated with Claude Code, the waffle and Sankey from designs written by the team. List any other GenAI use in the Contributions section.
