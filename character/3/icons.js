import { icon, markSvg } from '../../src/platform/icons'
const glyph = {
  move: 'M14.5 3a1.7 1.7 0 1 0 .01 3.4A1.7 1.7 0 0 0 14.5 3ZM4 10.5l4-3 4.5.6 3 4 4 1M12.5 8.1 10 14l4.4 2.8L16 22M10 14l-2.5 4-5 .6',
  stairs: 'M2 19h5v-5h5V9h5V4h5M4 12V6h6M4 6l5 5',
  vault: 'M3 20v-6h7v6m4 0V9h7v11M3 10q5-12 14-6m-4 2 4-2-2-3',
  balance: 'M3 19h18M12 18l-4 3M12 18l4 3M2 12l20-4M12 3a2 2 0 1 0 .01 4A2 2 0 0 0 12 3ZM12 10v8',
  hand: 'M7 12V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v8c0 5-2 8-7 8-3 0-4.5-1-6-3l-4-6c-1-2 1-3 2.5-1.5L7 14z',
  target: 'M12 1v6m0 10v6M1 12h6m10 0h6M12 4a8 8 0 1 0 .01 16A8 8 0 0 0 12 4Zm0 7v2',
  body: 'M12 2a2 2 0 1 0 .01 4A2 2 0 0 0 12 2ZM3 7l9 2 9-2M10 9v5l-3 8m7-13v5l3 8m-7-8h4',
  bones:
    'M12 3a2 2 0 1 0 .01 4A2 2 0 0 0 12 3ZM12 7v8M5 9h14M5 9l-2 6m16-6 2 6M8 21l4-6 4 6M9 12h6M5 8v2m14-2v2M7 21h2m6 0h2',
  pulse: 'M2 12h5l3-8 4 16 3-8h5',
  replay: 'M4 4v6h6M4.5 10a8 8 0 1 1 1 7M12 8v5l3 2',
  jump: 'M3 20h18M12 16V3m-6 6 6-6 6 6',
  mouse: 'M5.5 9a6.5 6.5 0 1 1 13 0v6a6.5 6.5 0 1 1-13 0zM12 6v4',
  expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6M3 15v6h6',
  settings:
    'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11M8 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0zm6 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0zm-8 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0z',
  help: 'M12 2a10 10 0 1 0 .01 20A10 10 0 0 0 12 2ZM9 9a3 3 0 1 1 5.3 2c-1.5 1.3-2.3 1.4-2.3 3m0 3v.1',
  reset: 'M3 4v6h6M3.8 10A8.5 8.5 0 1 1 5 17',
  down: 'M5 9l7 7 7-7',
  up: 'M5 15l7-7 7 7',
}
export function svg(name) {
  if (name === 'mark') return markSvg().outerHTML
  const node = icon(name)
  if (glyph[name]) node.firstElementChild.setAttribute('d', glyph[name])
  return node.outerHTML
}
