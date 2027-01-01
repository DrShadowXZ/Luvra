// Edits custom effects: painted LEDs, frames, motions, and step sequences for mice with built-in motion.
import { mixHex } from './color.js'

export const MOTIONS = ['Still', 'Blend', 'Pulse', 'Meet', 'Split', 'Sweep', 'Return', 'Spin', 'Reverse', 'Bounce', 'Ripple', 'Sparkle']
const ONE_CHANNEL = ['Still', 'Blend', 'Pulse', 'Sparkle']
export const SHAPES = ['Fan', 'Mouse', 'Memory', 'Keyboard', 'Headset', 'Speakers', 'Strip', 'Panel']
export const MOUSE_LAYOUTS = ['Auto', 'Honeycomb', 'Side strip', 'Wheel', 'Logo', 'Wheel + logo', 'Left', 'Right']
export const STEP_EFFECTS = ['Fill', 'Rainbow wave', 'Hardware loop']
const SHAPE_OF = { 1: 'Memory', 5: 'Keyboard', 6: 'Mouse', 8: 'Headset', 12: 'Speakers' }
export const validName = name => /^[\p{L}\p{N}_ -]{1,40}$/u.test(name.trim())

export class Painter {
  constructor(app) {
    this.app = app
    this.reset()
  }

  reset() {
    this.frame = 0
    this.index = 0
    this.brush = 0 // one LED, a quarter, all
    this.paused = false
    this.ink = '#75f1da'
  }

  get pattern() { return this.app.light?.pattern || null }
  get travel() { return this.pattern?.motion === 'Travel' }
  get rows() { return this.travel ? this.pattern.steps : [this.pattern.pixels, ...(this.pattern.frames || [])] }
  get inks() { return this.rows[this.frame] }
  get motions() { return this.app.capacity() === 1 ? ONE_CHANNEL : MOTIONS }

  // Shows a pattern, or starts a new one in the current color.
  open(item, live = false) {
    this.reset()
    const { app } = this, a = app.light
    if (item === undefined) { if (a.pattern) this.ink = a.pattern.pixels[0]; return }
    if (!app.capacity()) return app.note('Select one device or zone whose lights can be set one by one.')
    if (item?.motion === 'Travel' && !app.canTravel()) return app.note('Choose a compatible mouse first.')
    a.pattern = item ? structuredClone(item) : {
      version: 1, name: '', motion: 'Still', pixels: Array(app.capacity()).fill(a.color),
      shape: SHAPE_OF[app.kind()] || (app.selected.startsWith('z') ? 'Fan' : 'Strip'),
    }
    if (item?.rate != null) a.speed = item.rate
    a.effect = 'Direct'
    a.led = 0
    this.ink = a.pattern.pixels[0]
    this.changed(live)
  }

  changed(plan = true) {
    this.app.emit('light')
    if (plan) this.app.plan()
  }

  set(change) {
    Object.assign(this.pattern, change)
    if ('motion' in change) this.paused = false
    this.changed()
  }

  setInk(color) {
    this.ink = color
    if (this.travel) return this.changed(false)
    this.paint(this.index)
  }

  paint(i) {
    const row = this.inks, n = row.length
    if (i < 0 || i >= n) return
    this.index = i
    for (let j = 0; j < n; j++) if (j === i || this.brush === 2 || this.brush === 1 && Math.floor(4 * j / n) === Math.floor(4 * i / n)) row[j] = this.ink
    this.changed()
  }

  fill(kind) {
    const row = this.inks, n = row.length, four = ['#5be9cf', '#7496ff', '#e48aff', '#ffb65c']
    if (kind === 'reverse') row.reverse()
    else row.forEach((_, i) => {
      row[i] = kind === 'gradient' ? mixHex(this.ink, this.pattern.accent || '#ffffff', i / Math.max(1, n - 1)) : kind === 'four' ? four[Math.floor(4 * i / n)] : this.ink
    })
    this.changed()
  }

  goTo(i) { this.frame = i; this.paused = true; if (!this.travel) this.ink = this.inks[this.index]; this.changed() }
  pause() { this.paused = !this.paused; this.app.started = performance.now(); this.changed() }

  change(op) {
    const rows = this.rows
    if (op === 'add' && rows.length < 32) { rows.splice(this.frame + 1, 0, structuredClone(rows[this.frame])); this.frame++; this.paused = true }
    if (op === 'remove' && rows.length > 1) { rows.splice(this.frame, 1); this.frame = Math.min(this.frame, rows.length - 1) }
    const to = this.frame + ({ left: -1, right: 1 }[op] || 0)
    if (to !== this.frame && rows[to]) { [rows[to], rows[this.frame]] = [rows[this.frame], rows[to]]; this.frame = to }
    if (!this.travel) {
      this.pattern.pixels = rows[0]
      if (rows.length > 1) this.pattern.frames = rows.slice(1)
      else delete this.pattern.frames
    }
    this.changed()
  }

  setStep(change) { Object.assign(this.pattern.steps[this.frame], change); this.paused = true; this.changed() }

  // Ready-made sequences for a mouse with built-in motion.
  sequence(effects) {
    const steps = effects.map((effect, i) => ({ effect, direction: i % 2, seconds: 5, speed: 60, brightness: 100 }))
    this.open({ version: 1, name: '', shape: 'Mouse', motion: 'Travel', pixels: [this.app.light.color], steps }, true)
  }

  // What to send: a paused preview shows only the selected frame, and an unfinished name never blocks it.
  prepare(pattern, op) {
    if (op === 'apply') this.paused = false
    this.app.started = performance.now()
    if (op === 'preview' && this.paused) {
      if (this.travel) pattern.steps = [pattern.steps[this.frame]]
      else { pattern.pixels = [...this.inks]; delete pattern.frames; pattern.motion = 'Still' }
    }
    pattern.name = validName(pattern.name) ? pattern.name.trim() : 'Custom mix'
  }

  // The library entry equal to the open pattern.
  get stored() {
    const text = JSON.stringify(this.pattern)
    return (this.app.state.patterns || []).find(p => JSON.stringify(p) === text) || null
  }
  save(op) {
    const { app, pattern } = this
    if (op === 'remove') return app.manage('remove', this.stored)
    if (op === 'folder' || op === 'import') return app.manage(op)
    if (!this.travel) pattern.rate = app.light.speed
    pattern.name = pattern.name.trim()
    if (!validName(pattern.name)) return app.note('Name the effect first: 1–40 letters, numbers, spaces, underscores or dashes.', 5000)
    app.manage(op, structuredClone(pattern))
  }
}

// Which part of a mouse each channel lights.
export function mouseRegions(device, zone, n, layout) {
  const region = text => {
    if (/wheel|scroll/i.test(text)) return 'Wheel'
    if (/logo|emblem/i.test(text)) return 'Logo'
    if (/left/i.test(text)) return 'Left'
    if (/right/i.test(text)) return 'Right'
    if (/rim|strip|edge|perimeter|side|underglow|lightbar/i.test(text)) return 'Side strip'
  }
  const zones = (device.zones || []).flatMap((z, i) => Array(z.leds_count).fill(i))
  const anko = /KM43243952/i.test([device.name, device.vendor, device.display_name].join(' '))
  const offset = zone < 0 ? 0 : zones.indexOf(zone)
  return Array.from({ length: n }, (_, i) => {
    if (layout === 'Wheel + logo') return i ? 'Logo' : 'Wheel'
    if (layout && layout !== 'Auto') return layout
    const z = device.zones?.[zones[offset + i]]
    return region(device.leds?.[offset + i]?.name) || region(z?.name) || region(z?.display_name) || (anko && n === 1 ? 'Honeycomb' : 'Unmapped')
  })
}
