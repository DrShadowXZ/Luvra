// Color conversions for the pickers. Hue is 0..1, like saturation and value.
import { clamp, mix } from './math.js'
import { hex, rgb } from './pulse.js'

export { hex, rgb }
export const validHex = text => /^#[0-9a-f]{6}$/i.test(text)
export const mixHex = (a, b, w) => { const p = rgb(a), q = rgb(b); return hex(p.map((v, i) => v * (1 - w) + q[i] * w)) }
export const linear = color => rgb(color).map(v => (v / 255) ** 2.2)

export function fromHsv(h, s, v) {
  return hex([5, 3, 1].map(n => { const k = (n + h * 6) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) }))
}

export function toHsv(color) {
  const [r, g, b] = rgb(color).map(v => v / 255), v = Math.max(r, g, b), d = v - Math.min(r, g, b)
  const h = !d ? 0 : v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d
  return [((h / 6) + 1) % 1, v ? d / v : 0, v]
}

// Temperatures (°C) as light: blue, green, orange, red.
const HEAT = [[35, 0.02, 0.3, 0.9], [55, 0.02, 0.75, 0.35], [70, 1, 0.45, 0.02], [85, 1, 0.05, 0.02]]
export const heat = t => {
  const i = Math.max(1, HEAT.findIndex(s => s[0] >= t)), a = HEAT[t >= 85 ? 2 : i - 1], b = HEAT[t >= 85 ? 3 : i], k = clamp((t - a[0]) / (b[0] - a[0]))
  return [1, 2, 3].map(n => mix(a[n], b[n], k))
}
