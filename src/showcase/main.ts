// BH Lab Showcase: the curated public presentation of validated Black House technology.
//
// A separate entry point by design (platform/mode.ts): it imports no laboratory, no diagnostics and no
// experimental tool, so none of them ship in this bundle. It shows only entries from showcase/entries.json
// that pass `showcaseEligible` (validated, with a committed validation record and a stated scope).
import { BASE, el, studioBar } from "../platform/shell";
import { declareMode, showcaseEligible, type ShowcaseEntry } from "../platform/mode";
import { moduleById } from "../platform/modules";
import "../home/home.css";

declareMode("showcase");
document.body.classList.add("bh");
const { bar } = studioBar({ mode: "showcase" });
const list = el("div", { class: "show-grid", "aria-live": "polite" });
const main = el("main", { class: "home", id: "main" },
  el("header", { class: "home-hero" },
    el("p", { class: "bh-caps" }, "Black House · Technology showcase"),
    el("h1", {}, "Showcase"),
    el("p", { class: "home-lede" }, "Black House technology that has passed validation, presented as validated, with what was tested and when. Work in progress stays in the studio.")),
  el("section", { class: "home-section" }, list));
document.body.append(bar, main);

fetch(`${BASE}showcase/entries.json`).then((r) => r.json()).then((j: { entries: ShowcaseEntry[] }) => {
  const shown = j.entries.filter(showcaseEligible);
  if (!shown.length) {
    list.replaceWith(el("div", { class: "show-empty" },
      el("span", { class: "bh-caps" }, "Nothing published yet"),
      el("b", {}, "No technology has completed validation for public presentation."),
      el("p", { class: "bh-prose" }, "An entry appears here only after its laboratory report has been reviewed and approved. Unfinished work is never shown as production-ready.")));
    return;
  }
  list.replaceChildren(...shown.map((e) => {
    const kv = el("dl", { class: "bh-kv" });
    kv.append(el("dt", {}, "Laboratory"), el("dd", {}, moduleById(e.lab)?.name ?? e.lab), el("dt", {}, "Project"), el("dd", {}, e.project),
      el("dt", {}, "Validated"), el("dd", {}, `${e.validation!.date} · ${e.validation!.reviewer}`), el("dt", {}, "Scope"), el("dd", {}, e.validation!.scope));
    return el("article", { class: "show-card", "data-entry": e.id }, el("span", { class: "bh-tag ok" }, "Validated"), el("h3", {}, e.title), el("p", { class: "bh-prose" }, e.summary), kv);
  }));
}).catch(() => list.replaceChildren(el("p", { class: "bh-prose" }, "The showcase couldn't be loaded.")));
