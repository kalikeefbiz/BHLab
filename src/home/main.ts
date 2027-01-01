// BH Lab studio home: the laboratories, the projects that supply subjects, and the standard every lab
// inherits. Studio Mode.
import { BASE, el, studioBar } from "../platform/shell";
import { declareMode } from "../platform/mode";
import { icon } from "../platform/icons";
import { MODULES } from "../platform/modules";
import { loadProjects, loadManifest } from "../providers/manifest";
import "./home.css";

declareMode("studio");
document.body.classList.add("bh");
const { bar } = studioBar({ mode: "studio" });

const hero = el("header", { class: "home-hero" },
  el("p", { class: "bh-caps" }, "Black House · Studio technology"),
  el("h1", {}, "BH Lab"),
  el("p", { class: "home-lede" }, "Where Black House develops, tests and demonstrates its technology on its own terms, with no finished game required. Each laboratory owns one discipline. Every project supplies subjects through the same interface."),
);

const motion = el("a", {class:"home-motion", href: BASE + "character/3/"},
  el("span", {class:"bh-caps"}, "Character Lab"),
  el("strong", {}, "Motion Lab III"),
  el("span", {}, "The Human Standard"),
  el("span", {class:"home-open"}, "Open showroom", icon("arrow")),
);

const library = el("a", {class:"home-motion", href: BASE + "library/"},
  el("span", {class:"bh-caps"}, "Library"),
  el("strong", {}, "Bodies, characters and animations"),
  el("span", {}, "What is approved, and what is still in review"),
  el("span", {class:"home-open"}, "Open library", icon("arrow")),
);

const labs = el("section", { class: "home-section", "aria-labelledby": "labs-h" },
  el("div", { class: "home-section-h" }, el("h2", { id: "labs-h" }, "Laboratories"), el("p", { class: "bh-prose" }, "Three active laboratories. The others set the architectural direction and share its shell, viewport and validation model.")));
const grid = el("div", { class: "home-labs" });
for (const m of MODULES) {
  const active = m.status === "active" && m.path;
  const card = el(active ? "a" : "article", { class: `home-lab${active ? " active" : ""}`, ...(active ? { href: `${BASE}${m.path}` } : {}), "data-lab": m.id });
  card.append(
    el("div", { class: "home-lab-top" }, icon(m.icon, "bh-icon lg"), el("span", { class: `bh-tag${active ? " ok" : ""}` }, active ? "Active" : "Planned")),
    el("h3", {}, m.name),
    el("p", {}, m.scope),
  );
  if (m.precedent) card.append(el("p", { class: "home-precedent" }, m.precedent));
  if (active) card.append(el("span", { class: "home-open" }, "Open laboratory", icon("arrow")));
  grid.append(card);
}
labs.append(grid);

const projectsBox = el("div", { class: "home-projects" }, el("p", { class: "bh-prose bh-muted" }, "Reading project manifests…"));
const projects = el("section", { class: "home-section", "aria-labelledby": "proj-h" },
  el("div", { class: "home-section-h" }, el("h2", { id: "proj-h" }, "Subject providers"), el("p", { class: "bh-prose" }, "Projects plug in with a manifest. The laboratory never imports game code. Hood Hero supplies the first test subjects.")),
  projectsBox);

const standard = el("section", { class: "home-section", "aria-labelledby": "std-h" },
  el("div", { class: "home-section-h" }, el("h2", { id: "std-h" }, "What every laboratory inherits")),
  el("ol", { class: "home-standard" }, ...[
    ["Studio navigation", "One bar across every lab, with the current mode always visible."],
    ["Subject selection", "Projects and their subjects, from manifests."],
    ["Interactive viewport", "Neutral studio light, contact shadows, grid, ruler and framed views."],
    ["Tool dock", "The lab's tests and playback, close to the thumb."],
    ["Inspection", "View modes that reveal structure without changing it."],
    ["Diagnostics", "Measured indicators, each marked ok, watch or high."],
    ["Performance", "Live frame timing and the subject's cost, measured on the device."],
    ["Validation", "A reviewer's verdict per test, exported as the gate record."],
    ["States", "The same loading, error and empty presentation everywhere."],
  ].map(([h, p]) => el("li", {}, el("b", {}, h), el("span", {}, p)))));

const footer = el("footer", { class: "home-footer" },
  el("span", {}, "BH Lab · Black House"),
  el("a", { href: `${BASE}showcase/` }, "Showcase", icon("arrow")),
  el("span", { class: "bh-mono", id: "build" }, ""),
);

document.body.append(bar, el("main", { class: "home", id: "main" }, hero, library, motion, labs, projects, standard), footer);

fetch(`${BASE}build-info.json`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.commit) document.getElementById("build")!.textContent = `build ${String(j.commit).slice(0, 7)}`; }).catch(() => {});

loadProjects(`${BASE}projects/index.json`).then(async (list) => {
  const rows = await Promise.all(list.map(async (p) => {
    const lab = MODULES.find((m) => m.id === p.discipline);
    let count = "manifest unavailable";
    let commit = "";
    try {
      const m = await loadManifest(new URL(p.manifest, new URL(BASE, location.href)).href);
      count = `${m.manifest.subjects.length} subjects`;
      commit = m.manifest.source?.commit ? `${m.manifest.source.repository ?? ""} @ ${m.manifest.source.commit.slice(0, 7)}` : "";
    } catch { /* shown as unavailable */ }
    const href = lab?.path ? `${BASE}${lab.path}?p=${encodeURIComponent(p.id)}` : null;
    return el(href ? "a" : "div", { class: "home-project", ...(href ? { href } : {}) },
      el("div", {}, el("b", {}, p.name), el("span", { class: "bh-caps" }, lab?.name ?? p.discipline)),
      el("p", { class: "bh-prose" }, p.summary ?? ""),
      el("div", { class: "home-project-meta bh-mono" }, el("span", {}, count), el("span", {}, commit)));
  }));
  projectsBox.replaceChildren(...rows);
}).catch(() => projectsBox.replaceChildren(el("p", { class: "bh-prose" }, "The project index couldn't be read.")));
