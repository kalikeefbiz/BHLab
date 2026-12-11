// BH Lab icon set: 24-unit line icons, 1.5 stroke, square caps softened. One drawing per concept, shared by
// every lab. `icon("play")` returns an SVG element sized by the .bh-icon class.
const PATHS: Record<string, string> = {
  mark: "", // drawn separately (markSvg)
  character: "M12 4.5a2.2 2.2 0 1 1 0 4.4a2.2 2.2 0 0 1 0-4.4ZM8 21v-6.5L6.5 12l2-3h7l2 3L16 14.5V21M10.5 21v-5h3v5",
  vehicle: "M3.5 15.5v-3l2-4.5h9l3 4.5h3v3M7.5 17.5a2 2 0 1 0 0-.01M17 17.5a2 2 0 1 0 0-.01M9.5 15.5h5.5M5.5 12.5h12",
  world: "M3 17.5h18M5 17.5l4.5-7l3 4l2.5-3l4 6M16.5 6.5a1.5 1.5 0 1 1 0 .01",
  simulation: "M6 6.5a2 2 0 1 0 0 .01M18 6.5a2 2 0 1 0 0 .01M12 17.5a2 2 0 1 0 0 .01M7.6 7.6l3.2 8M16.4 7.6l-3.2 8M8 6.5h8",
  performance: "M4.5 16a7.5 7.5 0 1 1 15 0M12 16l3.5-4.5M7 16h.01M17 16h.01M12 9h.01",
  experimental: "M9.5 3.5h5M10.5 3.5v5.5l-5 8.5a1.5 1.5 0 0 0 1.3 2.3h10.4a1.5 1.5 0 0 0 1.3-2.3l-5-8.5V3.5M8 14.5h8",
  play: "M8 5.5v13l10.5-6.5Z",
  pause: "M8.5 5.5v13M15.5 5.5v13",
  frame: "M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15",
  grid: "M4 4h16v16H4ZM4 9.33h16M4 14.66h16M9.33 4v16M14.66 4v16",
  ruler: "M4 16.5L16.5 4L20 7.5L7.5 20ZM8 12.5l1.5 1.5M10.5 10l2.5 2.5M13 7.5l1.5 1.5",
  camera: "M4 8.5h3l1.5-2h7l1.5 2h3v10H4ZM12 11a2.75 2.75 0 1 0 0 5.5a2.75 2.75 0 0 0 0-5.5Z",
  layers: "M12 4l8.5 4.5L12 13L3.5 8.5ZM3.5 12.5L12 17l8.5-4.5M3.5 16.5L12 21l8.5-4.5",
  inspector: "M4 5h16v14H4ZM14.5 5v14M16.5 8.5h1.5M16.5 11.5h1.5",
  list: "M4 6.5h16M4 12h16M4 17.5h10",
  close: "M6 6l12 12M18 6L6 18",
  download: "M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14",
  copy: "M8.5 8.5h11v11h-11ZM15.5 8.5V4.5h-11v11h4",
  sun: "M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
  bones: "M7 4.5a1.8 1.8 0 1 0 0 .01M17 19.5a1.8 1.8 0 1 0 0 .01M8.3 5.8l7.4 12.4",
  gauge: "M4 18a8 8 0 1 1 16 0M12 18l4-5",
  check: "M5 12.5l4.5 4.5L19 7.5",
  arrow: "M5 12h14M13 6l6 6l-6 6",
  external: "M14 4.5h5.5V10M19.5 4.5L11 13M17.5 14v5.5h-13v-13H10",
  chevron: "M9 6l6 6l-6 6",
  speed: "M12 6v6l3.5 2M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17Z",
};

const NS = "http://www.w3.org/2000/svg";
export function icon(name: keyof typeof PATHS | string, cls = "bh-icon"): SVGSVGElement {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", cls);
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(NS, "path");
  p.setAttribute("d", PATHS[name] ?? "");
  svg.append(p);
  return svg;
}

/**
 * The BH Lab mark: the Black House gable reduced to a single line (a house outline whose ridge is an open
 * joint), with the laboratory's datum line beneath. Warm white with a brass datum.
 */
export function markSvg(): SVGSVGElement {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML =
    '<path d="M4.5 19V10.2L11 4.6M13 4.6l6.5 5.6V19" fill="none" stroke="#ece6da" stroke-width="1.6" stroke-linecap="square"/>' +
    '<path d="M9 19v-5.5h6V19" fill="none" stroke="#ece6da" stroke-width="1.6"/>' +
    '<path d="M2.5 21.25h19" stroke="#b8925a" stroke-width="1.5"/>';
  return svg;
}
