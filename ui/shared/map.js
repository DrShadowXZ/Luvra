// A flat picture of a device whose lights can be painted one by one.
import { h } from './dom.js'
import { mouseRegions } from './painter.js'
import { clockPhase } from './pulse.js'

const WIDE = 480, ROWS = [16, 17, 17, 13, 13, 11] // the rows of an 87-key keyboard
const BODY = 'M-69 -91 C-86 -28 -56 -28 -78 44 C-91 97 -54 130 0 130 C54 130 91 97 78 44 C56 -28 86 -28 69 -91 C40 -138 -40 -138 -69 -91 Z'

export function lampMap({ app, previews, pulse }) {
  const canvas = h('canvas.map', { tabIndex: 0, role: 'group', 'aria-label': 'Lights of this effect. Use the arrow keys to choose one and Enter to paint it.' })
  let spots = [], outline = [], high = 230, made = '', brushing = false
  const build = () => {
    const p = app.light?.pattern
    if (!p) return
    const n = p.pixels.length, device = app.devices[app.target().ids[0]], zone = app.selected[0] === 'z' ? +app.selected.split('_')[1] : -1
    const sign = [app.selected, p.shape, p.mouseLayout, n].join()
    if (sign === made) return
    made = sign;
    ({ spots, outline, high } = layout(p.shape, n, p.shape === 'Mouse' ? mouseRegions(device, zone, n, p.mouseLayout) : null))
    canvas.style.aspectRatio = WIDE + ' / ' + high
  }
  const place = () => {
    const scale = Math.min(2, devicePixelRatio || 1), w = Math.round(canvas.clientWidth * scale), hh = Math.round(canvas.clientHeight * scale)
    if (canvas.width !== w || canvas.height !== hh) { canvas.width = w; canvas.height = hh }
    const k = Math.min(w / WIDE, hh / high)
    return [k, w / 2, hh / 2]
  }
  previews.every(canvas, now => {
    build()
    const a = app.light, p = a?.pattern
    if (!p || !canvas.clientWidth) return
    const g = canvas.getContext('2d'), [k, x, y] = place(), painter = app.painter
    const action = painter.paused && !painter.travel ? { ...a, pattern: { ...p, pixels: painter.inks, frames: undefined, motion: 'Still' } } : a
    const n = p.pixels.length, c = pulse.simulate(action, n, clockPhase(a, (now - app.started) / 1000))
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, canvas.width, canvas.height)
    g.setTransform(k, 0, 0, k, x, y)
    const ink = getComputedStyle(canvas)
    g.lineWidth = 1.5; g.strokeStyle = ink.getPropertyValue('--line') || '#666'; g.fillStyle = ink.getPropertyValue('--well') || '#0008'
    for (const path of outline) { g.fill(path); g.stroke(path) }
    for (const s of spots) {
      const color = `rgb(${c[s.i * 3] | 0},${c[s.i * 3 + 1] | 0},${c[s.i * 3 + 2] | 0})`
      const chosen = s.i === painter.index && n > 1 && !painter.travel
      if (s.width) { if (chosen) { g.lineWidth = s.width + 4; g.strokeStyle = '#fff'; g.stroke(s.path) } g.lineWidth = s.width; g.strokeStyle = color; g.stroke(s.path) }
      else { g.fillStyle = color; g.fill(s.path); if (chosen) { g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(s.path) } }
    }
  })
  const near = e => {
    const r = canvas.getBoundingClientRect(), k = Math.min(r.width / WIDE, r.height / high), x = (e.clientX - r.left - r.width / 2) / k, y = (e.clientY - r.top - r.height / 2) / k
    let best = -1, far = 26
    for (const s of spots) { const d = Math.hypot(s.x - x, s.y - y) - (s.size || 0); if (d < far) { far = d; best = s.i } }
    return best
  }
  const paint = e => { const i = near(e); if (i >= 0 && !app.painter.travel) app.painter.paint(i) }
  canvas.onpointerdown = e => { brushing = true; canvas.setPointerCapture(e.pointerId); paint(e) }
  canvas.onpointermove = e => { if (brushing) paint(e) }
  canvas.onpointerup = canvas.onpointercancel = () => { brushing = false }
  canvas.onkeydown = e => {
    const { painter } = app, n = painter.pattern?.pixels.length, d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (d) { painter.index = (painter.index + d + n) % n; e.preventDefault() }
    if (e.key === 'Enter' || e.key === ' ') { painter.paint(painter.index); e.preventDefault() }
  }
  return canvas
}

const box = (x, y, w, hh, r = 3) => { const p = new Path2D(); p.roundRect(x - w / 2, y - hh / 2, w, hh, r); return p }
const arc = (x, y, r, a, b) => { const p = new Path2D(); p.arc(x, y, r, a, b); return p }
const disc = (x, y, r) => arc(x, y, r, 0, 7)

// Where every light is, around the middle of the picture.
function layout(shape, n, regions) {
  const spots = [], outline = []
  let high = 220
  const ring = (cx, cy, r, from, count, width) => {
    for (let k = 0; k < count; k++) {
      const a = (k + 0.12) / count * 2 * Math.PI - Math.PI / 2, b = (k + 0.88) / count * 2 * Math.PI - Math.PI / 2, m = (a + b) / 2
      spots.push({ i: from + k, x: cx + r * Math.cos(m), y: cy + r * Math.sin(m), size: width / 2, width, path: arc(cx, cy, r, a, b) })
    }
  }
  const grid = (columns, w, hh, gap = 0.16) => {
    const rows = Math.ceil(n / columns), cell = Math.min(w / columns, hh / rows, 54)
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / columns), x = (i % columns - (columns - 1) / 2) * cell, y = (row - (rows - 1) / 2) * cell
      spots.push({ i, x, y, size: cell / 3, path: box(x, y, cell * (1 - gap), cell * (1 - gap), cell * 0.18) })
    }
    high = rows * cell + 12
  }
  const keys = () => {
    let i = 0
    ROWS.forEach((count, row) => { for (let k = 0; k < count; k++, i++) { const w = 460 / count, x = (k - (count - 1) / 2) * w, y = (row - 2.5) * 27; spots.push({ i, x, y, size: 9, path: box(x, y, w - 4, 23, 4) }) } })
    high = 172
  }
  if (shape === 'Fan') { outline.push(disc(0, 0, 104), disc(0, 0, 26)); ring(0, 0, 90, 0, n, 17) }
  else if (shape === 'Speakers') {
    const half = Math.ceil(n / 2)
    for (const [x, from, count] of [[-105, 0, half], [105, half, n - half]]) if (count) { outline.push(box(x, 0, 170, 200, 18), disc(x, 0, 30)); ring(x, 0, 68, from, count, 14) }
  } else if (shape === 'Headset') {
    const half = Math.ceil(n / 2), band = new Path2D()
    band.arc(0, 8, 118, Math.PI * 1.06, Math.PI * 1.94); band.arc(0, 8, 104, Math.PI * 1.94, Math.PI * 1.06, true); band.closePath()
    outline.push(band)
    for (const [x, from, count] of [[-112, 0, half], [112, half, n - half]]) if (count) { outline.push(disc(x, 54, 56)); ring(x, 54, 42, from, count, 11) }
  } else if (shape === 'Memory') {
    high = 104; outline.push(box(0, 0, 440, 96, 8))
    for (let i = 0; i < n; i++) { const w = 424 / n, x = (i - (n - 1) / 2) * w; spots.push({ i, x, y: -34, size: 14, path: box(x, -34, w * 0.9, 24, 4) }) }
  } else if (shape === 'Mouse') mouse(regions, spots, outline)
  else if (shape === 'Keyboard' && n === 87) keys()
  else if (shape === 'Strip') grid(Math.min(n, 24), 456, 190)
  else grid(Math.max(1, Math.ceil(Math.sqrt(n * (shape === 'Keyboard' ? 3 : 1.65)))), 456, 210)
  return { spots, outline, high }
}

function mouse(regions, spots, outline) {
  outline.push(new Path2D(BODY.replace(/-?\d+(\.\d+)?/g, v => +(v * 0.82).toFixed(1))))
  // Points around the edge, clockwise from the front.
  const edge = Array.from({ length: 129 }, (_, i) => { const a = i / 128 * 2 * Math.PI - Math.PI / 2, slim = 1 - 0.13 * Math.exp(-((Math.sin(a) + 0.15) ** 2) / 0.05); return [Math.cos(a) * 66 * slim, Math.sin(a) * 104] })
  const spans = { 'Side strip': [16, 112], Left: [70, 118], Right: [10, 58], Unmapped: [16, 112] }, groups = {}
  regions.forEach((name, i) => (groups[name] ??= []).push(i))
  for (const [name, list] of Object.entries(groups)) list.forEach((i, k) => {
    const n = list.length
    if (spans[name]) {
      const [a, b] = spans[name], lo = Math.round(a + k * (b - a) / n), hi = Math.round(a + (k + 0.86) * (b - a) / n), path = new Path2D(), m = edge[Math.round((lo + hi) / 2)]
      for (let j = lo; j <= Math.max(lo + 1, hi); j++) path.lineTo(...edge[j])
      spots.push({ i, x: m[0], y: m[1], size: 10, width: 9, path })
    } else if (name === 'Wheel') { const y = -66 + (k - (n - 1) / 2) * 36 / n; spots.push({ i, x: 0, y, size: 8, path: box(0, y, 15, 34 / n, 5) }) }
    else if (name === 'Logo') { const x = (k - (n - 1) / 2) * 44 / n; spots.push({ i, x, y: 52, size: 10, path: n > 1 ? box(x, 52, 38 / n, 26, 4) : disc(x, 52, 17) }) }
    else { // One light behind a honeycomb shell.
      const path = new Path2D()
      for (let row = 0; row < 9; row++) for (let col = -4; col <= 4; col++) {
        const x = 12 * (col + (row % 2 ? 0.5 : 0)), y = -8 + row * 10.4
        if (Math.hypot(x, (y - 38) * 0.95) > 50) continue
        for (let q = 0; q <= 6; q++) path[q ? 'lineTo' : 'moveTo'](x + 5 * Math.sin(q * Math.PI / 3), y - 5 * Math.cos(q * Math.PI / 3))
      }
      path.addPath(box(0, -66, 15, 34, 6))
      spots.push({ i, x: 0, y: 30, size: 60, path })
    }
  })
}
