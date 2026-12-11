// The studio shell every BH Lab page shares: the studio bar (navigation and mode), and for a laboratory the
// workspace (subject rail, viewport stage with HUD and tool dock, inspector with tabs). A lab asks for the
// shell, then fills the regions it returns; it never builds its own chrome. Layout per screen size lives in
// components.css: three columns on a wide desktop, a fold-away inspector on a laptop, and on a phone a
// full-bleed viewport with the rail as a slide-over and the inspector as a bottom sheet.
import "@fontsource-variable/inter/wght.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./components.css";
import { icon, markSvg } from "./icons";
import { declareMode, type Mode } from "./mode";
import { MODULES } from "./modules";

export const BASE = import.meta.env.BASE_URL;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};
export { el };

export function studioBar(opts: { mode: Mode; current?: string; crumb?: string }) {
  const bar = el("header", { class: "bh-bar" });
  const mark = el("a", { class: "bh-mark", href: opts.mode === "showcase" ? `${BASE}showcase/` : BASE, "aria-label": "BH Lab home" }, markSvg(), el("b", {}, "BH"), el("span", {}, "LAB"));
  bar.append(mark);
  if (opts.crumb) bar.append(el("span", { class: "bh-bar-sep wide" }), el("span", { class: "bh-crumb wide" }, opts.crumb));
  if (opts.mode === "studio") {
    const nav = el("nav", { class: "bh-modules", "aria-label": "Laboratories" });
    for (const m of MODULES) {
      if (m.status === "active" && m.path) {
        const a = el("a", { href: `${BASE}${m.path}` }, icon(m.icon), m.name.replace(" Lab", ""));
        if (m.id === opts.current) a.setAttribute("aria-current", "page");
        nav.append(a);
      } else {
        nav.append(el("span", { "aria-disabled": "true", title: `${m.name}: planned` }, icon(m.icon), m.name.replace(" Lab", ""), el("em", {}, "Planned")));
      }
    }
    bar.append(nav);
  }
  const end = el("div", { class: "bh-bar-end" });
  end.append(el("span", { class: "bh-mode", "data-mode": opts.mode, title: opts.mode === "studio" ? "Studio Mode: full technical inspection, experimental and validation tools" : "Showcase Mode: validated technology only" }, opts.mode === "studio" ? "Studio" : "Showcase"));
  bar.append(end);
  return { bar, end };
}

export interface InspectorTab { id: string; label: string; icon: string }

export interface LabShell {
  workspace: HTMLElement;
  rail: HTMLElement;
  railBody: HTMLElement;
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  hudTitle: HTMLElement;
  hudTools: HTMLElement;
  state: StateOverlay;
  dock: HTMLElement;
  inspector: HTMLElement;
  panes: Record<string, HTMLElement>;
  selectTab(id: string): void;
  setRail(open: boolean): void;
  setInspector(open: boolean): void;
  barEnd: HTMLElement;
}

/** Builds the studio shell for a laboratory page and returns its regions. */
export function labShell(opts: { module: string; crumb: string; railTitle: string; tabs: InspectorTab[]; canvasLabel: string }): LabShell {
  declareMode("studio");
  document.body.classList.add("bh", "bh-app");
  const { bar, end } = studioBar({ mode: "studio", current: opts.module, crumb: opts.crumb });

  const workspace = el("div", { class: "bh-workspace", "data-rail": "closed", "data-inspector": "closed" });
  // Rail: subject and asset selection.
  const railBody = el("div", { class: "bh-scroll" });
  const railClose = el("button", { type: "button", class: "bh-btn quiet icon bh-only-small", "aria-label": "Close subjects" }, icon("close"));
  const rail = el("aside", { class: "bh-rail", id: "bh-rail", "aria-label": opts.railTitle },
    el("div", { class: "bh-panel-h" }, el("span", { class: "bh-caps" }, opts.railTitle), railClose), railBody);
  // Stage: viewport, overlays, state and dock.
  const canvas = el("canvas", { class: "bh-viewport", "aria-label": opts.canvasLabel, tabindex: "0" }) as HTMLCanvasElement;
  const hudTitle = el("div", { class: "bh-hud-title", "aria-live": "polite" });
  const subjectsBtn = el("button", { type: "button", class: "bh-btn bh-only-small", "aria-controls": "bh-rail", "aria-label": "Subjects" }, icon("list"), "Subjects");
  const tl = el("div", { class: "bh-hud tl" }, subjectsBtn, hudTitle);
  const hudTools = el("div", { class: "bh-hud tr" });
  const dock = el("div", { class: "bh-dock", role: "toolbar", "aria-label": "Tool dock" });
  const stateEl = el("div", { class: "bh-state", role: "status" });
  const stage = el("main", { class: "bh-stage", id: "main" }, canvas, tl, hudTools, stateEl, dock);
  // Inspector: inspection, diagnostics, validation, performance.
  const tabs = el("div", { class: "bh-tabs", role: "tablist", "aria-label": "Inspector" });
  const panes: Record<string, HTMLElement> = {};
  const paneBox = el("div", { class: "bh-scroll" });
  for (const t of opts.tabs) {
    const b = el("button", { type: "button", role: "tab", id: `tab-${t.id}`, "data-tab": t.id, "aria-controls": `pane-${t.id}`, "aria-selected": "false" }, t.label);
    tabs.append(b);
    const p = el("section", { role: "tabpanel", id: `pane-${t.id}`, "data-pane": t.id, "aria-labelledby": `tab-${t.id}` });
    p.hidden = true;
    panes[t.id] = p;
    paneBox.append(p);
  }
  const handle = el("button", { type: "button", class: "bh-handle", "aria-label": "Close inspector" });
  const inspector = el("aside", { class: "bh-inspector", id: "bh-inspector", "aria-label": "Inspector" }, handle, tabs, paneBox);
  const scrim = el("div", { class: "bh-scrim" });
  workspace.append(rail, stage, inspector, scrim);
  document.body.prepend(bar, workspace);

  const shell: LabShell = {
    workspace, rail, railBody, stage, canvas, hudTitle, hudTools, dock, inspector, panes, barEnd: end,
    state: new StateOverlay(stateEl),
    selectTab(id) {
      for (const b of tabs.querySelectorAll<HTMLButtonElement>("[data-tab]")) b.setAttribute("aria-selected", String(b.dataset.tab === id));
      for (const [k, p] of Object.entries(panes)) p.hidden = k !== id;
    },
    setRail(open) { workspace.dataset.rail = open ? "open" : "closed"; subjectsBtn.setAttribute("aria-expanded", String(open)); },
    setInspector(open) { workspace.dataset.inspector = open ? "open" : "closed"; },
  };
  for (const b of tabs.querySelectorAll<HTMLButtonElement>("[data-tab]")) b.addEventListener("click", () => { shell.selectTab(b.dataset.tab!); shell.setInspector(true); });
  subjectsBtn.addEventListener("click", () => shell.setRail(workspace.dataset.rail !== "open"));
  railClose.addEventListener("click", () => shell.setRail(false));
  scrim.addEventListener("click", () => shell.setRail(false));
  handle.addEventListener("click", () => shell.setInspector(false));
  shell.selectTab(opts.tabs[0].id);
  return shell;
}

/** The loading, error and empty states every lab shows in the same place, with the same words. */
export class StateOverlay {
  constructor(private root: HTMLElement) {}
  loading(title: string, detail = "", progress?: number) {
    this.show("loading", title, detail);
    const bar = el("div", { class: `bh-progress${progress === undefined ? " indeterminate" : ""}`, role: "progressbar", "aria-label": title });
    const fill = el("i"); if (progress !== undefined) fill.style.width = `${Math.round(progress * 100)}%`;
    bar.append(fill);
    this.root.firstElementChild!.prepend(bar);
  }
  progress(p: number) { const i = this.root.querySelector<HTMLElement>(".bh-progress > i"); if (i) { this.root.querySelector(".bh-progress")!.classList.remove("indeterminate"); i.style.width = `${Math.round(p * 100)}%`; } }
  error(title: string, detail: string, action?: { label: string; run(): void }) {
    this.show("error", title, detail, action);
  }
  empty(title: string, detail: string, action?: { label: string; run(): void }) { this.show("empty", title, detail, action); }
  hide() { this.root.hidden = true; this.root.replaceChildren(); }
  private show(kind: string, title: string, detail: string, action?: { label: string; run(): void }) {
    this.root.hidden = false;
    this.root.dataset.kind = kind;
    const box = el("div", {}, el("b", {}, title));
    if (detail) box.append(el("p", { class: kind === "error" ? "bh-mono" : "" }, detail));
    if (action) { const b = el("button", { type: "button", class: "bh-btn" }, action.label); b.addEventListener("click", action.run); box.append(b); }
    this.root.replaceChildren(box);
  }
}
