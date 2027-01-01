// What is printed on things in the room: posters of the profiles, the backs of the records, the face of the thermostat.
import { mixHex, rgb } from '../../shared/color.js'

const hash = text => [...text].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261)
const PALETTES = [['#ff5e62', '#ff9966', '#33214e'], ['#22d1c3', '#5c6cf2', '#0d1b3e'], ['#f7c948', '#e8505b', '#2b2d5b'], ['#b388ff', '#ff80ab', '#1a1036'], ['#7bd88f', '#2f9e8f', '#10312b']]

// A picture made from the colors of a profile. The same profile always looks the same.
export function poster(g, x, y, w, h, name, colors = []) {
  g.save()
  g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y)
  if (!name) {
    g.fillStyle = '#d9d8d4'; g.fillRect(0, 0, w, h)
    g.strokeStyle = '#8c8b88'; g.lineWidth = 9; g.lineCap = 'round'
    g.beginPath(); g.moveTo(w / 2 - 34, h / 2); g.lineTo(w / 2 + 34, h / 2); g.moveTo(w / 2, h / 2 - 34); g.lineTo(w / 2, h / 2 + 34); g.stroke()
    return g.restore()
  }
  const seed = hash(name), own = PALETTES[seed % 5], given = colors.length ? colors : own.slice(0, 2)
  const ink = i => given[i % given.length], dark = mixHex(given[0], '#0c0d16', 0.8), high = h - 74, rand = i => ((seed >>> (i * 3 % 24)) % 97) / 97
  const sky = g.createLinearGradient(0, 0, 0, high)
  sky.addColorStop(0, dark); sky.addColorStop(1, mixHex(ink(1), dark, 0.45))
  g.fillStyle = sky; g.fillRect(0, 0, w, h)
  const style = seed % 4
  if (style === 0) {                                  // sun behind bars
    const r = w * 0.31, cy = high * 0.5, sun = g.createLinearGradient(0, cy - r, 0, cy + r)
    sun.addColorStop(0, ink(1)); sun.addColorStop(1, ink(0))
    g.fillStyle = sun; g.beginPath(); g.arc(w / 2, cy, r, 0, 7); g.fill()
    g.fillStyle = mixHex(ink(1), dark, 0.62)
    for (let i = 0; i < 6; i++) g.fillRect(0, cy + r * (0.05 + i * 0.17), w, 4 + i * 2.6)
    g.fillStyle = dark; g.fillRect(0, cy + r * 1.06, w, high)
  } else if (style === 1) {                           // hills
    g.fillStyle = mixHex(ink(2), '#ffffff', 0.55); g.beginPath(); g.arc(w * (0.28 + rand(1) * 0.44), high * 0.27, w * 0.11, 0, 7); g.fill()
    for (let k = 0; k < 5; k++) {
      g.fillStyle = mixHex(ink(k), dark, 0.12 + k * 0.17)
      g.beginPath(); g.moveTo(0, h)
      for (let i = 0; i <= 40; i++) g.lineTo(i / 40 * w, high * (0.42 + k * 0.13) + Math.sin(i / 40 * (5 + k) + k * 2 + rand(k) * 6) * 30 * (1 - k * 0.1) + Math.sin(i / 3 + k) * 7)
      g.lineTo(w, h); g.fill()
    }
  } else if (style === 2) {                           // rings of quarter circles
    const n = 3, c = w / n
    for (let i = 0; i < n * 4; i++) {
      const cx = i % n * c, cy = Math.floor(i / n) * c, turn = (seed >>> i) % 4
      for (let k = 0; k < 3; k++) { g.fillStyle = k === 1 ? dark : ink(i + k); g.beginPath(); g.moveTo(cx + (turn & 1) * c, cy + (turn >> 1) * c); g.arc(cx + (turn & 1) * c, cy + (turn >> 1) * c, c * (0.94 - k * 0.3), [0, 1, 3, 2][turn] * Math.PI / 2, ([0, 1, 3, 2][turn] + 1) * Math.PI / 2); g.fill() }
    }
  } else {                                            // curtains of light
    g.globalCompositeOperation = 'lighter'
    for (let k = 0; k < 26; k++) {
      const px = (k + rand(k)) / 26 * w, top = high * (0.12 + 0.3 * Math.abs(Math.sin(k * 0.6 + rand(2) * 6))), [r, b, u] = rgb(ink(Math.floor(k / 26 * given.length)))
      const glow = g.createLinearGradient(0, top, 0, high)
      glow.addColorStop(0, `rgba(${r},${b},${u},0)`); glow.addColorStop(0.3, `rgba(${r},${b},${u},.42)`); glow.addColorStop(1, `rgba(${r},${b},${u},0)`)
      g.fillStyle = glow; g.fillRect(px - 16, top, 32, high)
    }
    g.globalCompositeOperation = 'source-over'
  }
  g.fillStyle = '#efeee9'; g.fillRect(0, high, w, h - high)
  g.fillStyle = '#23242a'; g.textAlign = 'center'; g.textBaseline = 'middle'
  let size = 40
  do g.font = `700 ${size}px Outfit`; while (g.measureText(name).width > w - 36 && --size > 14)
  g.fillText(name, w / 2, high + 39)
  g.restore()
}

// The back of a record. The space is 3 cm wide and 31 cm high, but the picture has more pixels across.
export function spines(g, x, y, title, i) {
  const tone = ['#e4572e', '#17a398', '#f0b429', '#3d5a98', '#e8e4da', '#7a4988', '#2b2d34', '#5aa469'][i * 3 % 8], light = ['#f0b429', '#e8e4da'].includes(tone)
  g.save(); g.translate(x, y)
  g.fillStyle = tone; g.fillRect(0, 0, 128, 512)
  g.fillStyle = light ? '#23242a' : '#f6f4ee'
  g.fillRect(0, 26, 128, 5); g.fillRect(0, 481, 128, 5)
  g.scale(42.67 / 16.52, 1); g.translate(25, 462); g.rotate(-Math.PI / 2)
  g.textBaseline = 'middle'
  let size = 32
  do g.font = `700 ${size}px Outfit`; while (g.measureText(title).width > 410 && --size > 12)
  g.fillText(title, 0, 0)
  g.restore()
}

export function dial(g, size, { value, name, at, accent }) {
  const c = size / 2
  g.fillStyle = '#0b0c10'; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill()
  g.lineCap = 'round'; g.lineWidth = 20
  const from = 0.75 * Math.PI, arc = 1.5 * Math.PI
  g.strokeStyle = '#2b2e38'; g.beginPath(); g.arc(c, c, c - 44, from, from + arc); g.stroke()
  g.strokeStyle = accent; g.beginPath(); g.arc(c, c, c - 44, from, from + arc * Math.max(0.01, at || 0)); g.stroke()
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillStyle = '#fff'; g.font = '700 150px Outfit'; g.fillText(value, c + 10, c - 14)
  g.fillStyle = '#b9bdc9'; g.font = '400 58px Outfit'; g.fillText(name, c, c + 98)
}

// What is outside the window: [sky from top to bottom, sun or moon [x, y, size, color], land, what moves].
const OUTSIDE = {
  Aurora: [['#030a1c', '#0a2a3c', '#1c5a5a'], [0.8, 0.2, 13, '#e8f4ff'], 'pines', { stars: 90, aurora: ['#3dffb0', '#38c8ff', '#9a6bff'] }],
  Iris: [['#150b33', '#54286f', '#d0689a'], [0.3, 0.3, 17, '#ffd9f2'], 'city', { stars: 60 }],
  Ember: [['#3a1230', '#b83a2a', '#ffb04a'], [0.52, 0.6, 46, '#fff0b8'], 'city', { clouds: '#ff9060' }],
  Glacier: [['#08162e', '#1d4a7a', '#8fc4e8'], [0.72, 0.24, 15, '#f4fbff'], 'peaks', { snow: '#ffffff' }],
  Forest: [['#16302a', '#4f7a56', '#d8dc9a'], [0.35, 0.5, 26, '#fff8d0'], 'pines', { clouds: '#e8f0c8', flies: '#d8ff7a' }],
  Midnight: [['#010208', '#04060e', '#0c1222'], null, 'city', { rain: '#9ab4e0' }],
  Porcelain: [['#4a94e8', '#8fc4f4', '#dff0fc'], [0.22, 0.2, 24, '#ffffff'], 'hills', { clouds: '#ffffff' }],
  Rose: [['#a8a4e8', '#f4b8cc', '#ffe4d4'], [0.6, 0.55, 34, '#fffaf0'], 'peaks', { clouds: '#fff2f4', snow: '#ff9ec0' }],
  Lagoon: [['#1f8fd8', '#66c8ec', '#d4f6f6'], [0.7, 0.2, 24, '#ffffff'], 'sea', { clouds: '#ffffff' }],
}
const W = 560, H = 464, noise = (i, k = 1) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v) }

// Paints the view into a picture of any size. Slow parts are kept until the theme changes.
export function outside(g, w, h, theme, now) {
  const [sky, orb, land, moves] = OUTSIDE[theme] || OUTSIDE.Aurora, t = now / 1000
  const back = outside.back ??= new OffscreenCanvas(W * 2, H * 2)
  g.save(); g.scale(w / W, h / H)
  if (outside.of !== theme) { outside.of = theme; const b = back.getContext('2d'); b.setTransform(2, 0, 0, 2, 0, 0); b.clearRect(0, 0, W, H); scenery(b, land, sky) }
  const air = g.createLinearGradient(0, 0, 0, H * 0.86)
  sky.forEach((c, i) => air.addColorStop(i / 2, c))
  g.fillStyle = air; g.fillRect(0, 0, W, H)
  for (let i = 0; i < (moves.stars || 0); i++) { g.globalAlpha = (0.35 + 0.65 * noise(i, 3)) * (0.7 + 0.3 * Math.sin(t * (1 + noise(i, 4) * 2) + i)); g.fillStyle = '#fff'; g.beginPath(); g.arc(noise(i) * W, noise(i, 2) * H * 0.62, 0.7 + noise(i, 5) * 1.3, 0, 7); g.fill() }
  g.globalAlpha = 1
  if (moves.aurora) {
    g.globalCompositeOperation = 'lighter'
    moves.aurora.forEach((c, k) => { for (let x = 0; x < W; x += 7) {
      const y = 90 + k * 34 + 34 * Math.sin(x / 95 + t * 0.22 + k * 2) + 16 * Math.sin(x / 37 - t * 0.31 + k), tall = 100 + 50 * Math.sin(x / 60 + t * 0.4 + k * 3), a = 0.22 + 0.16 * Math.sin(x / 23 + t * 0.9 + k * 5), [r, b, u] = rgb(c)
      const beam = g.createLinearGradient(0, y - tall, 0, y + 16)
      beam.addColorStop(0, `rgba(${r},${b},${u},0)`); beam.addColorStop(0.85, `rgba(${r},${b},${u},${a})`); beam.addColorStop(1, `rgba(${r},${b},${u},0)`)
      g.fillStyle = beam; g.fillRect(x, y - tall, 7.5, tall + 16)
    } })
    g.globalCompositeOperation = 'source-over'
  }
  if (orb) {
    const [x, y, r, c] = orb, [a, b, u] = rgb(c), glow = g.createRadialGradient(x * W, y * H, r * 0.8, x * W, y * H, r * 5)
    glow.addColorStop(0, `rgba(${a},${b},${u},.5)`); glow.addColorStop(1, `rgba(${a},${b},${u},0)`)
    g.fillStyle = glow; g.fillRect(0, 0, W, H); g.fillStyle = c; g.beginPath(); g.arc(x * W, y * H, r, 0, 7); g.fill()
  }
  if (moves.clouds) { g.fillStyle = moves.clouds; for (let i = 0; i < 7; i++) { const x = (noise(i, 7) * (W + 260) + t * (3 + noise(i, 8) * 4)) % (W + 260) - 130, y = 50 + noise(i, 9) * 190; g.globalAlpha = 0.28 + 0.3 * noise(i, 10); for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(x + (k - 2.5) * 22, y - 9 * Math.sin(k / 5 * Math.PI) * (1 + noise(k, i)), 26, 11 + 9 * Math.sin(k / 5 * Math.PI), 0, 0, 7); g.fill() } } g.globalAlpha = 1 }
  g.drawImage(back, 0, 0, W, H)
  if (moves.snow) { g.fillStyle = moves.snow; for (let i = 0; i < 110; i++) { const s = 0.6 + noise(i, 3), y = (noise(i, 2) * H + t * 26 * s) % H; g.globalAlpha = 0.35 + 0.5 * noise(i, 4); g.beginPath(); g.arc((noise(i) * W + 14 * Math.sin(t * 0.7 + i) + W) % W, y, 1.5 * s + 0.5, 0, 7); g.fill() } }
  if (moves.rain) { g.strokeStyle = moves.rain; g.lineWidth = 1.1; g.beginPath(); for (let i = 0; i < 130; i++) { const s = 0.7 + noise(i, 3) * 0.6, y = (noise(i, 2) * H + t * 620 * s) % (H + 40) - 20, x = noise(i) * W; g.moveTo(x, y); g.lineTo(x - 2.5, y + 20 * s) } g.globalAlpha = 0.34; g.stroke() }
  if (moves.flies) { g.fillStyle = moves.flies; for (let i = 0; i < 26; i++) { g.globalAlpha = Math.max(0, Math.sin(t * (0.6 + noise(i, 6)) + i * 3)); g.beginPath(); g.arc(noise(i) * W + 24 * Math.sin(t * 0.3 + i), H * (0.62 + 0.3 * noise(i, 2)) + 12 * Math.sin(t * 0.5 + i * 2), 2.1, 0, 7); g.fill() } }
  g.restore()
}

function scenery(g, land, sky) {
  const far = mixHex(sky[2], sky[0], 0.42), near = mixHex(sky[0], '#02030a', land === 'hills' || land === 'sea' ? 0.1 : 0.55)
  const ridge = (color, y, tall, rough, seed) => { g.fillStyle = color; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 4) g.lineTo(x, y - tall * (0.5 + 0.5 * Math.sin(x / 70 + seed) * Math.cos(x / 131 + seed * 2)) - rough * noise(Math.floor(x / 4), seed)); g.lineTo(W, H); g.fill() }
  if (land === 'city') {
    for (let k = 0; k < 3; k++) for (let x = -10, i = k * 40; x < W; i++) {
      const w = 22 + noise(i, 1) * 32, y = H * (0.5 + k * 0.13) - noise(i, 2) * (150 - k * 34) + 60
      g.fillStyle = mixHex(far, near, k / 2); g.fillRect(x, y, w, H)
      if (noise(i, 6) > 0.7) g.fillRect(x + w / 2 - 1, y - 24, 2, 24)
      for (let a = x + 4; a < x + w - 4; a += 6) for (let b = y + 6; b < H; b += 9) if (noise(a * 7 + b, i) > 0.7) { g.fillStyle = ['#ffd890', '#ffe9c0', '#a8d0ff'][Math.floor(noise(b, a) * 3)]; g.globalAlpha = 0.35 + k * 0.28; g.fillRect(a, b, 3, 4.5) }
      g.globalAlpha = 1; x += w + 2
    }
  } else if (land === 'pines') {
    ridge(far, H * 0.74, 70, 3, 1)
    for (let k = 0; k < 3; k++) for (let i = 0; i < 26; i++) {
      const x = (i + noise(i, k)) * W / 25 - 10, tall = 70 + noise(i, k + 4) * 60 + k * 14, y = H * (0.84 + k * 0.09)
      g.fillStyle = mixHex(far, near, 0.35 + k * 0.32)
      for (let s = 0; s < 5; s++) { const a = y - tall * (1 - s * 0.17), half = 5 + s * 4.6 + tall * 0.03; g.beginPath(); g.moveTo(x, a - 6); g.lineTo(x + half, a + tall * 0.24); g.lineTo(x - half, a + tall * 0.24); g.fill() }
      g.fillRect(-10, y - 6, W + 20, H)
    }
  } else if (land === 'peaks') {
    for (let k = 0; k < 3; k++) { const c = mixHex(far, near, k / 2.2); g.fillStyle = c; for (let i = -1; i < 6; i++) { const x = (i + noise(i + 9, k)) * W / 4.5, tall = 130 - k * 34 + noise(i + 5, k) * 90, y = H * (0.82 + k * 0.08); g.fillStyle = c; g.beginPath(); g.moveTo(x - tall, y); g.lineTo(x, y - tall); g.lineTo(x + tall, y); g.fill(); g.fillStyle = mixHex(c, '#ffffff', 0.62 - k * 0.2); g.beginPath(); g.moveTo(x, y - tall); g.lineTo(x + tall * 0.27, y - tall * 0.73); g.lineTo(x + tall * 0.08, y - tall * 0.79); g.lineTo(x - tall * 0.06, y - tall * 0.68); g.lineTo(x - tall * 0.27, y - tall * 0.73); g.fill() } g.fillStyle = c; g.fillRect(0, H * (0.82 + k * 0.08) - 1, W, H) }
  } else if (land === 'hills') {
    ridge('#9cc8b0', H * 0.76, 60, 0, 1); ridge('#6cae7c', H * 0.84, 50, 0, 3); ridge('#4a9460', H * 0.94, 44, 0, 5)
  } else {
    const sea = g.createLinearGradient(0, H * 0.64, 0, H); sea.addColorStop(0, '#2fa8cc'); sea.addColorStop(1, '#0a6a96')
    g.fillStyle = sea; g.fillRect(0, H * 0.64, W, H); g.fillStyle = '#e8ffff'
    for (let i = 0; i < 160; i++) { g.globalAlpha = 0.12 + 0.4 * noise(i, 3); const y = H * (0.65 + 0.33 * noise(i, 2) ** 1.6); g.fillRect(noise(i) * W, y, 6 + (y / H - 0.6) * 90, 1.4) }
    g.globalAlpha = 1; ridge('#3a8a78', H * 0.665, 26, 0, 4.4)
  }
}
