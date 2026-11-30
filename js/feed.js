// The scrolling "phone feed" of real ads from our log, used on the intro and in the story.
// Privacy: no participant or brand is shown; only platform, placement, category,
// the reason given, the rating and the response.
import * as d3 from "./d3.js";
import { platformColor } from "./theme.js";

const LOGO = { Instagram: "img/instagram.svg", YouTube: "img/youtube.svg" };

/** Fill `el` with a fixed spread of real ads, drawn twice so the CSS scroll loop is seamless. */
export function renderFeed(el, ads, { start = 3, every = 27, count = 12 } = {}) {
  const sample = d3.range(start, ads.length, every).map((i) => ads[i]).slice(0, count);
  const card = (d) => `<article class="ad-card" style="--plat:${platformColor(d.platform)}">
      <div class="ad-top"><img class="ad-avatar" src="${LOGO[d.platform]}" alt=""><span><strong>${d.platform}</strong> · ${d.placement}</span><span class="ad-sponsored">Sponsored</span></div>
      <div class="ad-media">${d.category}</div>
      <div class="ad-why"><b>Why we think we saw it:</b> ${d.reason}</div>
      <div class="ad-foot">
        <span class="ad-rating">Rated ${d.relevance} of 5</span>
        ${d.intrusive ? '<span class="ad-flag">felt too personal</span>' : d.clicked ? '<span class="ad-flag">clicked</span>' : ""}
      </div>
    </article>`;
  const half = sample.map(card).join("");
  el.innerHTML = `<div class="feed-half">${half}</div><div class="feed-half" aria-hidden="true">${half}</div>`;
}
