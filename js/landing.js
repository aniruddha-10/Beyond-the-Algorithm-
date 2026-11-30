// Intro page: the scrolling phone feed of real ads from our log (see feed.js).
import * as d3 from "./d3.js";
import { renderFeed } from "./feed.js";

renderFeed(document.getElementById("feed"), await d3.json("data/ads.json"));
