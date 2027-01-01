// Works out what every LED of the 3D models shows: the drafts being edited, the saved effects, or the plain colors of a device.
import { clockPhase } from './pulse.js'

const HEADER = /header|d_?led|addressable|rainbow|jargb|argb|cooler|fan|cpu|gen.?2|strip/i
const FANS = ['side0', 'side1', 'side2', 'floor0', 'floor1', 'floor2', 'roof0', 'roof1', 'roof2', 'rear']
const FANS_FIRST = ['rear', 'side0', 'side1', 'side2', 'roof0', 'roof1', 'roof2', 'floor0', 'floor1', 'floor2']
const SLOTS = [[], ['ram1'], ['ram1', 'ram3'], ['ram0', 'ram1', 'ram3'], ['ram0', 'ram1', 'ram2', 'ram3']]
const RINGS = /^(cooler|pump|fan|side|floor|roof|rear|headset|speaker|mousemat)/
const PARTS = { keyboard: ['keyboard'], mouse: ['mouse'], pad: ['pad'], headset: ['headset'], speakers: ['speaker', 'speaker2'], gpu: ['gpu', 'spin:gpu0', 'spin:gpu1', 'spin:gpu2'], strip: ['strip'] }

export class Lights {
  constructor(app, pulse, scene) {
    Object.assign(this, { app, pulse, scene, cache: new Map(), sources: {}, mouse: null })
    app.on('state stats', () => this.remap())
    this.remap()
  }

  zone(i, j) {
    const zones = this.app.devices[i].zones
    return { name: zones[j].name, count: zones[j].leds_count, from: zones.slice(0, j).reduce((n, z) => n + z.leds_count, 0) }
  }

  // Which LEDs of which device light each strip of the models.
  remap() {
    const { app } = this, { devices } = app, to = this.sources = {}
    const all = type => devices.flatMap((d, i) => d.type === type ? [i] : [])
    const whole = (name, i, from = 0, count = devices[i].colors.length) => { to[name] = { i, j: -1, from, count } }
    const headers = []
    for (const i of all(0)) devices[i].zones.forEach((z, j) => {
      if (!z.leds_count) return
      if (HEADER.test(z.name)) headers.push({ i, j, from: 0, count: z.leds_count, name: z.name })
      else to.motherboard ??= { i, j, from: 0, count: z.leds_count }
    })
    const take = test => { const at = headers.findIndex(h => test.test(h.name)); return at < 0 ? null : headers.splice(at, 1)[0] }
    const [cooler] = all(3), [strip] = all(4)
    if (cooler !== undefined) whole('cooler', cooler)
    else { const h = take(/cpu|cooler|pump|aio/i) || (headers.length > 1 ? headers.shift() : null); if (h) to.cooler = h }
    if (strip !== undefined) whole('strip', strip)
    else { const h = take(/strip/i); if (h) to.strip = h }

    const sticks = all(1)
    SLOTS[Math.min(4, sticks.length)].forEach((name, k) => whole(name, sticks[k]))
    for (const [name, ...types] of [['gpu', 2], ['keyboard', 5, 18], ['mouse', 6], ['mousemat', 7], ['headset', 8, 9]]) {
      const i = types.flatMap(all)[0]
      if (i !== undefined) whole(name, i)
    }
    const [box] = all(12)
    if (box !== undefined) {
      const half = devices[box].colors.length >> 1
      whole('speaker', box, 0, half || 1)
      whole('speaker2', box, half, half || 1)
    }

    // How many case fans there are is known only roughly: from their LEDs or from their speed sensors.
    const lit = headers.reduce((n, h) => n + h.count, 0)
    const heard = (app.stats.fans || []).filter(([chip, label, speed]) => speed > 0 && !/cpu|pump|gpu/i.test(label) && !/amdgpu|nouveau|nvidia/i.test(chip)).length
    const count = Math.min(10, Math.max(Math.round(lit / 8), heard))
    this.fans = FANS.filter(name => FANS_FIRST.indexOf(name) < count)
    headers.forEach((h, k) => {
      const mine = this.fans.filter((_, f) => Math.floor(f * headers.length / this.fans.length) === k), each = h.count / mine.length
      mine.forEach((name, f) => { to[name] = each < 4 ? h : { ...h, from: Math.floor(f * each), count: Math.floor(each) } })
    })
    // What is connected but not ready stays dark.
    for (const s of Object.values(to)) s.dark = !!app.blocked(String(s.i))
    this.cache.clear()
  }

  // The parts of the models that stand for something this computer has.
  visible() {
    const { found } = this.app, list = {}
    for (const [kind, names] of Object.entries(PARTS)) for (const name of names) list[name] = !!found[kind] || kind === 'strip' && !!this.sources.strip
    for (let i = 0; i < 4; i++) list['ram' + i] = SLOTS[Math.min(4, found.memory)].includes('ram' + i)
    for (const name of FANS) list['fan:' + name] = list['spin:' + name] = this.fans.includes(name)
    return list
  }

  // The lighting that a zone shows now.
  action(i, j) {
    const { app } = this, draft = app.drafts[app.selected]
    if (draft && app.target()?.ids.includes(i) && (!/^z/.test(app.selected) || app.selected === `z${i}_${j}`)) return draft
    const own = app.state.editor?.[`z${i}_${j}`]
    return own?.effect ? own : app.state.editor?.[i]?.effect ? app.state.editor[i] : null
  }

  // Colors (0..255) of one zone at this moment.
  zoneColors(i, j) {
    const key = i * 64 + j, kept = this.cache.get(key)
    if (kept) return kept
    const { count, from } = this.zone(i, j), action = this.action(i, j), live = this.liveMouse(i)
    let out
    if (live) out = this.pulse.simulate(live.action, count, live.phase).slice()
    else if (action?.led && this.app.devices[i].zones.length > 1 && this.app.selected[0] !== 'z') {
      out = this.pulse.simulate(action, this.app.devices[i].colors.length, 0).slice(from * 3, (from + count) * 3)
    } else if (action) out = this.pulse.simulate(action, count, clockPhase(action, this.elapsed)).slice()
    else {
      out = new Float32Array(count * 3)
      const raw = this.app.devices[i].colors
      for (let k = 0; k < count; k++) { const c = raw[from + k] || 0; out[k * 3] = c & 255; out[k * 3 + 1] = c >> 8 & 255; out[k * 3 + 2] = c >> 16 & 255 }
    }
    this.cache.set(key, out)
    return out
  }

  deviceColors(i) {
    const key = i * 64 + 63, kept = this.cache.get(key)
    if (kept) return kept
    const zones = this.app.devices[i].zones, out = new Float32Array(this.app.devices[i].colors.length * 3)
    let at = 0
    zones.forEach((z, j) => { if (z.leds_count) { out.set(this.zoneColors(i, j), at); at += z.leds_count * 3 } })
    this.cache.set(key, out)
    return out
  }

  begin(now) {
    this.elapsed = Math.max(0, now - this.app.started) / 1000
    this.cache.clear()
    this.askMouse(now)
  }

  // Fills the LED colors of the scene. Strips that no device feeds stay dark.
  update(colors) {
    for (const [name, [base, count]] of Object.entries(this.scene.strips)) {
      const s = this.sources[name]
      if (!s || s.dark) { if (!this.own?.(name)) colors.fill(0, base * 3, (base + count) * 3); continue }
      const all = s.j < 0 ? this.deviceColors(s.i) : this.zoneColors(s.i, s.j)
      colors.set(this.pulse.lay(all.subarray(s.from * 3, (s.from + s.count) * 3), count, RINGS.test(name)), base * 3)
    }
  }

  // The lighting of a target spread over `count` lamps, as linear light. The result is only valid until the next call.
  sample(key, count, ring = false, later = 0) {
    const { app, pulse } = this, target = app.target(key)
    if (!target) return new Float32Array(count * 3)
    const draft = app.selected === key ? app.drafts[key] : null, action = draft || app.state.editor?.[key]
    if (action?.effect) {
      const n = Math.max(1, Math.min(512, target.pattern_count || count))
      pulse.simulate(action, n, clockPhase(action, Math.max(0, this.elapsed - later)))
      return pulse.spread(n, count, ring)
    }
    if (/^z/.test(key)) { const [i, j] = key.slice(1).split('_').map(Number); return pulse.lay(this.zoneColors(i, j), count, ring) }
    // Different effects are active: every device gets its share.
    const out = new Float32Array(count * 3), ids = target.ids
    ids.forEach((i, k) => {
      const a = Math.floor(k * count / ids.length), b = Math.floor((k + 1) * count / ids.length)
      if (b > a && app.devices[i].colors.length) out.set(pulse.lay(this.deviceColors(i), b - a), a * 3)
    })
    return out
  }

  // Mice with built-in motion report what they really show.
  askMouse(now) {
    const { app } = this, key = app.selected
    if (!app.canTravel() || app.busy || app.timer || app.drafts[key] && !app.live) { this.mouse = null; return }
    if (now - (this.asked || 0) < 90) return
    this.asked = now
    app.host.mouseFrame(key, raw => { const frame = JSON.parse(raw); this.mouse = frame && { key: +key, frame, at: performance.now() } })
  }
  liveMouse(i) {
    const m = this.mouse
    if (!m || m.key !== i || performance.now() - m.at > 600) return null
    const f = m.frame, base = { brightness: 100, speed: 50, direction: 0, color: this.app.light?.color || '#ffffff' }
    if (f.rgb != null) return { action: { ...base, effect: 'Direct', color: '#' + [f.rgb & 255, f.rgb >> 8 & 255, f.rgb >> 16 & 255].map(v => v.toString(16).padStart(2, '0')).join('') }, phase: 0 }
    const action = { ...base, effect: f.effect === 'Fill' ? 'Sequential' : f.effect, direction: f.direction, speed: f.speed * 100, brightness: f.brightness * 100 }
    return { action, phase: clockPhase(action, f.time - f.since + f.age + (performance.now() - m.at) / 1000) }
  }

  // The strip behind a part of the scene and the LED of it that was hit.
  hit(part, led) {
    const name = part.replace(/^(spin|fan|mini):/, '').replace(/^gpu\d$/, 'gpu').replace(/^pad$/, 'mousemat').replace(/^board$/, 'motherboard')
    let strip = this.scene.strips[name] ? name : null
    if (led >= 0) for (const [s, [base, count]] of Object.entries(this.scene.strips)) if (led >= base && led < base + count) strip = s
    const source = strip && this.sources[strip]
    if (!source) return null
    const [base, count] = this.scene.strips[strip]
    const spot = led >= base && led < base + count ? source.from + Math.min(source.count - 1, Math.floor((led - base) / count * source.count)) : -1
    return { strip, source, spot }
  }

  // The same as sample(), ready for a 2D canvas.
  shown(key, count, ring = false) { return this.sample(key, count, ring).map(v => 255 * Math.min(1, v) ** (1 / 2.2)) }

  // Targets under a point, from the whole device to one zone.
  keysAt(part, led = -1) {
    const hit = this.hit(part, led)
    if (!hit) return []
    const { i, j } = hit.source, keys = []
    if (this.app.devices[i].type === 1 && this.app.target('ram')) keys.push('ram')
    if (j >= 0) keys.push(`z${i}_${j}`)
    keys.push(String(i))
    if (j < 0 && hit.spot >= 0) {
      let at = 0
      this.app.devices[i].zones.forEach((z, k) => { if (hit.spot >= at && hit.spot < at + z.leds_count) keys.push(`z${i}_${k}`); at += z.leds_count })
    }
    return keys.filter(key => this.app.target(key))
  }

  // Selects what was clicked. Clicking the same thing again goes one level deeper.
  choose(part, led) {
    const keys = this.keysAt(part, led), at = keys.indexOf(this.app.selected)
    if (!keys.length) return false
    this.app.select(keys[(at + 1) % keys.length])
    return true
  }

  // Whether a part belongs to the device that a custom effect is painted on.
  paints(part) {
    const { app } = this, p = app.light?.pattern, hit = p && p.motion !== 'Travel' && this.hit(part, -1)
    return !!hit && app.target().ids.includes(hit.source.i)
  }

  // The painted position under a point while a custom effect is open.
  pixelAt(part, led) {
    const { app } = this, p = app.light?.pattern, hit = p && p.motion !== 'Travel' && led >= 0 && this.hit(part, led)
    if (!hit || hit.spot < 0 || !app.target().ids.includes(hit.source.i)) return -1
    const { i, j } = hit.source, n = p.pixels.length
    if (app.selected[0] === 'z') {
      const [, k] = app.selected.slice(1).split('_').map(Number)
      if (j >= 0) return j === k ? Math.floor(hit.spot * n / this.zone(i, j).count) : -1
      const z = this.zone(i, k)
      return hit.spot >= z.from && hit.spot < z.from + z.count ? Math.floor((hit.spot - z.from) * n / z.count) : -1
    }
    if (j >= 0) return Math.floor(hit.spot * n / this.zone(i, j).count)
    let at = 0
    for (const z of app.devices[i].zones) { if (hit.spot < at + z.leds_count) return Math.floor((hit.spot - at) * n / z.leds_count); at += z.leds_count }
    return -1
  }

  // Scene parts that belong to a target, for highlighting and camera moves.
  partsOf(key) {
    const ids = this.app.target(key)?.ids || [], zone = /^z/.test(key) ? +key.split('_')[1] : -1
    return Object.entries(this.sources).filter(([, s]) => ids.includes(s.i) && (zone < 0 || s.j < 0 || s.j === zone))
      .map(([name]) => ({ mousemat: 'pad', motherboard: 'board' })[name] || (this.scene.partIndex['fan:' + name] ? 'fan:' + name : name))
  }

  // The mean color of a target, for accents. 0..1 per channel, not linear.
  tint(key = this.app.selected) {
    const c = this.sample(key, 12), out = [0, 0, 0]
    for (let i = 0; i < 12; i++) for (let k = 0; k < 3; k++) out[k] += c[i * 3 + k] / 12
    return out.map(v => Math.min(1, v) ** (1 / 2.2))
  }
}

// Colors a ring of LEDs as a hue scale with a bright mark at `hue` (0..1).
export function hueRing(colors, base, count, hue, glow = 1) {
  for (let i = 0; i < count; i++) {
    const at = i / count, d = Math.abs((at - hue + 1.5) % 1 - 0.5) * count, near = Math.exp(-d * d / (count / 14))
    for (let c = 0; c < 3; c++) {
      const k = (5 - c * 2 + at * 6) % 6, v = 1 - Math.max(0, Math.min(k, 4 - k, 1))
      colors[(base + i) * 3 + c] = glow * (v ** 2.2 * 0.16 + near * (0.25 + v * 1.2))
    }
  }
}

// Small animated previews drawn on 2D canvases: a row of lamps or a ring.
export class Previews {
  constructor(app, pulse) {
    Object.assign(this, { app, pulse, items: new Map(), last: 0 })
    this.seen = new IntersectionObserver(list => { for (const e of list) { const item = this.items.get(e.target); if (item) item.on = e.isIntersecting } })
  }
  // `look` returns the lighting to show, finished colors (0..255), or null.
  add(canvas, look, { ring = false, lamps = 24, gap = 0.18 } = {}) { return this.every(canvas, now => this.draw(canvas, { look, ring, lamps, gap }, now)) }
  // Calls `paint` about 20 times a second while the canvas is on screen.
  every(canvas, paint) {
    this.items.set(canvas, { paint, on: false })
    this.seen.observe(canvas)
    return canvas
  }
  tick(now) {
    if (now - this.last < 45) return
    this.last = now
    for (const [canvas, item] of this.items) {
      if (!canvas.isConnected) { if (item.lived) { this.seen.unobserve(canvas); this.items.delete(canvas) } continue }
      item.lived = true
      if (item.on) item.paint(now)
    }
  }
  draw(canvas, { look, ring, lamps, gap }, now) {
    const action = look(), g = canvas.getContext('2d'), scale = Math.min(2, devicePixelRatio || 1)
    const w = Math.round(canvas.clientWidth * scale), h = Math.round(canvas.clientHeight * scale)
    if (!w || !h) return
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
    g.clearRect(0, 0, w, h)
    if (!action) return
    const c = action.effect || action.pattern ? this.pulse.simulate(action, lamps, clockPhase(action, now / 1000)) : action
    for (let i = 0; i < lamps; i++) {
      g.fillStyle = g.strokeStyle = `rgb(${c[i * 3] | 0},${c[i * 3 + 1] | 0},${c[i * 3 + 2] | 0})`
      if (ring) {
        const a = (i + gap / 2) / lamps * 2 * Math.PI - Math.PI / 2, r = Math.min(w, h) / 2
        g.lineWidth = r * 0.26
        g.beginPath(); g.arc(w / 2, h / 2, r * 0.82, a, a + 2 * Math.PI * (1 - gap) / lamps); g.stroke()
      } else g.fillRect((i + gap / 2) * w / lamps, 0, w / lamps * (1 - gap), h)
    }
  }
}
