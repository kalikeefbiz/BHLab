// Select once per page, before constructing FK, contact cache or replay buffers.
export const heavy = new URLSearchParams(globalThis.location?.search).get('body') === 'H01'
  || globalThis.document?.querySelector?.('meta[name=body]')?.content === 'H01'
export const stanceWidth = heavy ? 0.163 : 0.145
export const hipWidth = heavy ? 0.11 : 0.094
export function shift(name) {
  if (!name.includes('.') || name.startsWith('clavicle')) return 0
  return (name.endsWith('.L') ? 1 : -1) * (/^(thigh|shin|foot|toe|tip)/.test(name) ? 0.016 : 0.032)
}

// Recover the extra channels from recorded A01 inputs, including during scrubbing.
export function tissue(w) {
  w[13] = w[6]
  w[14] = w[12]
  w[15] = w[0]
}
