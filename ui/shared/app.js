// Everything the page knows and can do. The designs only read this and call it.
import { Painter } from './painter.js'
import { hex } from './pulse.js'

export const PRESETS = {
  Default: ['Default', 'Motherboard automatic control'],
  Quiet: ['Quiet', 'Low noise at light loads'],
  Balanced: ['Balanced', 'Everyday airflow'],
  Gaming: ['Gaming', 'Earlier ramp for heavier loads'],
  Max: ['Max', 'Full speed at every temperature'],
  Luma: ['Custom', 'Your own CPU and case curves'],
}
// Page background, card, then two accents.
export const THEMES = {
  Aurora: ['#0d1018', '#171b27', '#79efd0', '#aa9aff'],
  Iris: ['#161222', '#241d35', '#c9a3ff', '#ff96ca'],
  Ember: ['#1b1414', '#2a2020', '#ffad75', '#ff808f'],
  Glacier: ['#091624', '#10263a', '#79d6ff', '#9dacf9'],
  Forest: ['#0e1915', '#192a22', '#ace88d', '#60d8c3'],
  Midnight: ['#050506', '#111114', '#e8e8ee', '#97b5ff'],
  Porcelain: ['#eff3fa', '#ffffff', '#006b65', '#7152bf'],
  Rose: ['#fff1f3', '#fffafb', '#a42a5a', '#8c5282'],
  Lagoon: ['#e9f6f6', '#f9ffff', '#076697', '#12786e'],
}
export const isLight = theme => ['Porcelain', 'Rose', 'Lagoon'].includes(theme)
export const SWATCHES = ['#ff687f', '#ffad5b', '#ffe688', '#85ef95', '#3be6d0', '#47afff', '#8269ff', '#ed82fb', '#ffffff']
export const DIRECTIONS = ['Left', 'Right', 'Up', 'Down', 'Horizontal', 'Vertical']
const FALLBACK_FLAGS = { Direct: 32, Breathing: 81, 'Rainbow Wave': 7, 'Color Cycle': 1, Off: 0 }
const LIGHT_OPS = ['apply', 'preview', 'restore']

export class App {
  constructor(host) {
    this.host = host
    this.state = {}
    this.stats = {}
    this.history = { cpu: [], gpu: [], rpm1: [], rpm2: [] }
    this.alerts = {}
    this.drafts = {}
    this.selected = 'all'
    this.light = null
    this.preview = false
    this.live = true
    this.busy = false
    this.operation = ''
    this.pending = null
    this.timer = null
    this.fan = { name: '', curve: null, channel: 0 }
    this.started = performance.now()
    this.listeners = {}
    this.painter = new Painter(this)
    this.message = null
  }

  on(kinds, fn) { for (const kind of kinds.split(' ')) (this.listeners[kind] ??= new Set()).add(fn) }
  emit(...kinds) { for (const fn of new Set(kinds.flatMap(kind => [...(this.listeners[kind] || [])]))) fn() }

  start() {
    this.host.reply.connect(raw => this.answer(JSON.parse(raw)))
    this.tick()
    setInterval(() => this.tick(), 1600)
    this.request('load')
  }

  note(text, stay = 3500) {
    clearTimeout(this.noteTimer)
    this.message = text
    this.emit('note')
    if (stay) this.noteTimer = setTimeout(() => { this.message = null; this.emit('note') }, stay)
  }

  // One request runs at a time. While a preview is on its way, the newest preview, restore or apply waits for it.
  request(op, args = {}) {
    if (this.busy) {
      if (this.pending && this.pending.op !== 'preview') return
      if (this.operation === 'preview' && LIGHT_OPS.includes(op)) { this.pending = { op, args }; return }
      this.note('Please wait for the current change to finish.')
      return
    }
    clearTimeout(this.timer)
    this.timer = null
    this.busy = true
    this.operation = op
    const wait = { fan: 'Switching fan controller and checking both fan speeds…', load: 'Reading settings…', theme: 'Saving theme…', scan: 'Looking for lighting devices…' }
    if (op !== 'preview') this.note(wait[op] || 'Updating…', 0)
    this.host.request(JSON.stringify({ ...args, op }))
    this.emit('busy')
  }

  answer(reply) {
    const op = this.operation, key = this.requested ?? this.selected
    this.busy = false
    this.requested = null
    if (reply.failure) {
      if (['scan', 'fan', ...LIGHT_OPS].includes(op)) this.alerts[op === 'scan' || op === 'fan' ? op : key] = reply.failure
      if (this.calibration) this.stopCalibration()
      this.pending = null
      this.note(reply.failure, 7500)
      this.emit('busy', 'alerts')
      return
    }
    if (LIGHT_OPS.includes(op)) delete this.alerts[key]
    if (op === 'fan') delete this.alerts.fan
    if (op === 'scan') this.alerts = {}
    if (op === 'preview') {
      this.preview = true
      this.note('Preview on hardware · Apply to remember', 1800)
    } else {
      if (['restore', 'apply', 'scene'].includes(op)) this.preview = false
      if (['apply', 'scene', 'restore', 'scan'].includes(op)) this.drafts = {}
      const was = this.selected
      this.state = reply
      if (op === 'scan' || !this.targets.some(t => t[0] === this.selected)) this.selected = 'all'
      if (['load', 'scan', 'scene', 'restore', 'apply'].includes(op)) this.loadLight()
      if (op === 'load' || op === 'fan' || !this.fan.name) this.pickFan(!reply.running ? 'Default' : reply.selected in PRESETS ? reply.selected : 'Luma')
      this.note({ load: '', theme: 'Theme saved', apply: 'Applied · Restores at login', scene: 'Profile applied', save: 'Profile saved', remove: 'Profile moved to the trash',
        fan: 'Cooling updated', scan: 'Scan complete', restore: 'Saved lighting restored', cooler: 'Cooler updated', design: '' }[op] ?? 'Done', 2600)
      this.emit('state', ...op === 'load' || op === 'scan' || this.selected !== was ? ['select'] : [], 'light', 'fan')
    }
    this.emit('busy', 'alerts')
    if (this.pending) { const next = this.pending; this.pending = null; this.request(next.op, next.args) }
  }

  tick() {
    this.host.stats(raw => {
      this.stats = JSON.parse(raw)
      for (const k in this.history) {
        const list = this.history[k]
        list.push(this.stats[k])
        if (list.length > 60) list.shift()
      }
      this.watchDevices()
      this.emit('stats', 'alerts')
    })
  }

  // Scans again when a device was plugged in or removed and nothing is being edited.
  watchDevices() {
    const seen = this.stats.topology
    if (this.state.test || !seen || !this.state.topology || String(seen) === String(this.state.topology)) { this.changedAt = 0; return }
    this.changedAt ||= performance.now()
    if (performance.now() - this.changedAt > 4000 && !this.busy && !this.preview && !Object.keys(this.drafts).length) {
      this.changedAt = 0
      this.request('scan', { hotplug: true })
    }
  }

  // main.py calls this when the computer goes to sleep.
  sleep() {
    this.preview = false
    clearTimeout(this.timer)
    this.timer = null
    this.emit('busy')
  }

  // ---- lighting -------------------------------------------------------------------------------

  get devices() { return this.state.devices || [] }
  get targets() { return this.state.targets || [] }
  target(key = this.selected) { return this.targets.find(t => t[0] === key)?.[2] }
  label(key = this.selected) { return this.targets.find(t => t[0] === key)?.[1] || 'All lights' }
  // The device type of a single device or one of its zones.
  kind(key = this.selected) { const t = this.target(key); return t?.ids.length === 1 ? this.devices[t.ids[0]].type : -1 }
  modes(key = this.selected) { return this.target(key)?.modes || [] }
  offers(name, key = this.selected) { return this.modes(key).some(m => m.name === name) }

  // ---- what this computer has -----------------------------------------------------------------

  // A device can be connected and still refuse control, for example without permission to its USB port.
  blocked(key) {
    const problems = this.stats.issues || this.state.issues || {}
    const ids = this.target(key)?.ids || []
    return ids.length && ids.every(i => problems[i]) ? problems[ids[0]] : null
  }
  get usable() { return this.targets.filter(t => !this.blocked(t[0])) }
  get waiting() { return this.targets.filter(t => /^\d+$/.test(t[0]) && this.blocked(t[0])).map(t => ({ key: t[0], label: t[1], reason: this.blocked(t[0]) })) }

  // Only devices that were detected appear in the 3D scenes.
  get found() {
    const count = (...types) => this.devices.filter(d => types.includes(d.type)).length, s = this.stats
    return {
      motherboard: count(0), memory: count(1), gpu: count(2) || (s.gpu != null || s.gpuFan != null ? 1 : 0), cooler: count(3), strip: count(4), keyboard: count(5, 18),
      mouse: count(6), pad: count(7), headset: count(8, 9), speakers: count(12), fans: (s.fans || []).length,
    }
  }
  // Measured speed of the CPU fan (0), the case fans (1) or the graphics card (2), if the computer reports it.
  rpm(c) {
    const s = this.stats, heard = test => s.fans?.find(f => test.test(f[1]) && f[2] > 0)?.[2]
    return c === 2 ? s.gpuFan ?? heard(/gpu/i) : c ? s.rpm2 ?? heard(/sys|cha|case|rear|front/i) : s.rpm1 ?? heard(/cpu|pump/i)
  }
  // The speed of a fan in the scene. One without a sensor turns like the fans that have one. Some computers measure none, or always
  // report zero: then the fans follow the temperature. A CPU fan at zero counts as not measured, because it has to run.
  turning(c) {
    const s = this.stats, own = this.rpm(c), heard = (s.fans || []).map(f => f[2]).filter(v => v > 0)
    if (own || (c && own === 0)) return own
    if (heard.length) return heard.reduce((a, b) => a + b) / heard.length
    return 300 + 2200 * Math.max(0, Math.min(1, (((c === 2 ? s.gpu : s.cpu) ?? s.cpu ?? 45) - 30) / 60))
  }
  // Fan speeds can be changed only when the headers were verified, and read when sensors exist.
  get cooling() { return this.state.mapped ? 'control' : (this.stats.fans || []).length || this.stats.cpu != null ? 'read' : 'none' }

  // The colour to start from. A device that runs an effect often reports black, which would look like switching it off.
  firstColor(key = this.selected) {
    const target = this.target(key), n = this.devices[target?.ids[0]]?.colors[0] ?? 0, c = [n & 255, n >> 8 & 255, n >> 16 & 255]
    return Math.max(...c) < 64 ? THEMES[this.theme][2] : hex(c)
  }

  select(key) {
    if (!this.targets.some(t => t[0] === key)) key = 'all'
    const reason = this.blocked(key)
    if (reason) return this.note(this.label(key) + ' is not ready. ' + reason, 6000)
    clearTimeout(this.timer)
    this.timer = null
    this.selected = key
    this.loadLight()
    this.emit('select', 'light', 'alerts')
  }

  loadLight() {
    const key = this.selected, target = this.target()
    if (!target) { this.light = null; return }
    const names = target.modes.map(m => m.name), saved = this.drafts[key] || this.state.editor?.[key] || {}
    this.light = {
      target: key,
      effect: names.includes(saved.effect) ? saved.effect : saved.mixed ? '' : names[0] || '',
      color: saved.color || this.firstColor(),
      brightness: saved.brightness ?? 100,
      speed: saved.speed ?? 50,
      direction: saved.direction ?? 0,
      second: saved.second || '#000000',
      random: !!saved.random,
      led: saved.led || 0,
      order: saved.order || this.state.orders?.[key] || 'RGB',
      pattern: saved.pattern && this.capacity() === saved.pattern.pixels.length ? structuredClone(saved.pattern) : null,
    }
    this.painter.open()
    this.tidy()
  }

  // What the selected effect can change.
  facts(effect = this.light?.effect) {
    const mode = this.modes().find(m => m.name === effect), flags = mode?.flags ?? FALLBACK_FLAGS[effect] ?? 0
    const target = this.target(), owns = target?.ids.some(i => this.devices[i].modes.some(m => m.name === effect && m.flags & 512))
    const painting = !!this.light?.pattern
    return {
      flags,
      software: !!mode?.software,
      color: !['Off', 'Color Cycle', 'Rainbow', 'Rainbow Wave', 'Rainbow wave', 'Wave 1', 'Spectrum cycle', 'Hardware loop', 'Loop', 'Ocean', 'Sunset', 'Random', 'Aurora'].includes(effect) && !painting,
      led: !!(flags & 32) && !mode?.software && !painting,
      brightness: !!(flags & 48),
      speed: painting ? this.light.pattern.motion !== 'Travel' && (this.light.pattern.motion !== 'Still' || !!this.light.pattern.frames) : !!(flags & 1),
      directions: DIRECTIONS.map((name, i) => [i, name]).filter(([i]) => flags & (2 << (i >> 1))),
      second: (mode?.colors_max || 0) > 1,
      random: !!(flags & 128),
      calibrate: this.selected.startsWith('z') && effect === 'Direct' && !painting,
      hint: this.hint(mode, flags, owns),
    }
  }

  hint(mode, flags, owns) {
    if (!mode) return 'Different settings are active. Select an effect to replace them together.'
    if (this.light?.pattern?.motion === 'Travel') return 'Steps repeat while the lighting service runs. Apply always saves all steps.'
    if (this.light?.pattern) return this.capacity() === 1
      ? 'Blend fades the entire light between your paint and end colors. Pulse and Sparkle change its intensity.'
      : 'Click a light to paint it, or drag across several. Groups scale the pattern to each zone.'
    if (mode.software) return 'Live animation. It keeps running in the background after Apply and shares Direct mode across the controller.'
    const save = flags & 256 ? 'Onboard save available in Lighting studio. ' : owns ? 'Firmware may store this effect on Apply. ' : ''
    return save + (mode.name === 'Direct' ? 'Apply to restore at login. Color order adjustments apply to Direct only.' : 'The preview here is simulated. Native timing and colors can vary after Apply.')
  }

  // Drops settings that the chosen effect cannot use.
  tidy() {
    const a = this.light, f = this.facts()
    if (!f.led) a.led = 0
    if (f.directions.length && !f.directions.some(([i]) => i === a.direction)) a.direction = f.directions[0][0]
    if (!f.random) a.random = false
  }

  edit(change, plan = true) {
    const a = this.light
    if (!a) return
    if ('effect' in change && !('pattern' in change)) change.pattern = null
    if ('color' in change && !a.effect && this.offers('Direct')) change.effect ??= 'Direct'
    if ('color' in change && a.pattern) return this.painter.setInk(change.color)
    if ('speed' in change && a.pattern) { a.pattern.rate = change.speed; this.painter.paused = false }
    if ('effect' in change) this.started = performance.now()
    Object.assign(a, change)
    this.tidy()
    this.emit('light')
    if (plan) this.plan()
  }

  // Remembers the draft and shows it on the hardware shortly after the last change.
  plan() {
    const a = this.light
    if (!a?.effect) return
    this.drafts[this.selected] = structuredClone(a)
    if (this.live && !this.timer) this.timer = setTimeout(() => { this.timer = null; this.submit('preview') }, a.effect === 'Direct' ? 80 : 210)
    this.emit('draft')
  }

  submit(op) {
    clearTimeout(this.timer)
    this.timer = null
    if (!this.light?.effect) return
    const args = structuredClone(this.light)
    if (args.pattern) this.painter.prepare(args.pattern, op)
    else delete args.pattern
    this.requested = this.selected
    this.request(op, args)
  }

  apply() { this.submit('apply') }
  restore() { this.request('restore') }

  setLive(on) {
    this.live = on
    if (on) this.plan()
    else {
      clearTimeout(this.timer)
      this.timer = null
      if (this.preview || this.operation === 'preview' && this.busy) this.request('restore')
    }
    this.emit('light')
  }

  // One color on every device at once.
  quick(color) {
    if (!this.offers('Direct', 'all')) return this.note('Choose a device first. These devices share no solid color mode.')
    this.selected = 'all'
    this.requested = 'all'
    this.request('apply', { color, target: 'all', effect: 'Direct', brightness: 100, led: 0, speed: 50, second: '#000000', direction: 0, random: false })
    this.emit('select')
  }

  // The number of LEDs that can be painted one by one, or 0.
  capacity(key = this.selected) {
    const target = this.target(key), n = target?.pattern_count
    const direct = target?.ids.every(i => this.devices[i].modes.some(m => m.name === 'Direct' && m.flags & 32 && !(m.flags & 512)))
    return n <= 512 && direct && this.offers('Direct', key) ? n : 0
  }

  // Mice with built-in motion can play a sequence of hardware steps.
  canTravel(key = this.selected) {
    return /^\d+$/.test(key) && ['Hardware loop', 'Fill', 'Rainbow wave'].every(name => this.offers(name, key))
  }

  // Saved effects that fit the selected target.
  get library() {
    return (this.state.patterns || []).map((item, i) => ({ item, i }))
      .filter(({ item }) => item.pixels.length === this.capacity() && (item.motion !== 'Travel' || this.canTravel()))
  }

  manage(op, item) {
    this.host.patterns(JSON.stringify({ op, item }), raw => {
      const reply = JSON.parse(raw)
      if (reply.items) this.state.patterns = reply.items
      if (reply.message) this.note(reply.message, 5000)
      if (op === 'import' && reply.item) {
        if (reply.item.pixels.length === this.capacity()) this.painter.open(reply.item, true)
        else this.note('Effect added. It appears for devices with ' + reply.item.pixels.length + ' LEDs.', 6000)
      }
      this.emit('state', 'light')
    })
  }

  // ---- channel order of a header --------------------------------------------------------------

  calibrate() {
    if (this.busy) return this.note('Wait for the current preview to finish.')
    if (!this.live) return this.note('Enable live preview first.')
    this.calibration = { seen: '', repeat: false, before: { order: this.light.order, color: this.light.color } }
    this.light.order = 'RGB'
    this.light.led = 0
    this.showPrimary()
  }
  showPrimary() {
    this.edit({ color: ['#ff0000', '#00ff00', '#0000ff'][this.calibration.seen.length] })
    this.emit('calibration')
  }
  sawColor(letter) {
    const c = this.calibration
    if (!c || this.busy || this.timer) return
    c.repeat = c.seen.includes(letter)
    if (c.repeat) return this.emit('calibration')
    c.seen += letter
    if (c.seen.length < 3) return this.showPrimary()
    this.calibration = null
    this.edit({ order: c.seen, color: c.before.color })
    this.emit('calibration')
    this.note('Testing ' + c.seen + '. Verify the result and Apply to save.', 5000)
  }
  stopCalibration(restore = false) {
    const { before } = this.calibration
    this.calibration = null
    this.edit(before, false)
    this.emit('calibration')
    if (restore) this.request('restore')
  }

  // ---- cooling --------------------------------------------------------------------------------

  pickFan(name) {
    if (name === 'Custom') name = 'Luma'
    const { graphs = {} } = this.state
    const saved = graphs[name] ?? graphs.Quiet
    const flat = [{ temp: 0, percent: 100 }, { temp: 100, percent: 100 }]
    this.fan.name = name
    this.fan.curve = name === 'Max' ? [flat, structuredClone(flat)] : saved?.length ? structuredClone(saved) : null
    this.emit('fan')
  }
  pickChannel(channel) { this.fan.channel = channel; this.emit('fan') }

  // Moves one point of a curve. Points to the left stay lower and points to the right stay higher.
  adjust(i, percent, channel = this.fan.channel) {
    if (!this.fan.curve || this.fan.name === 'Max') this.pickFan('Quiet')
    if (!this.fan.curve) return
    percent = Math.round(Math.min(100, Math.max(32, percent)))
    this.fan.name = 'Luma'
    this.fan.channel = channel
    this.fan.curve[channel].slice(0, 5).forEach((p, j) => { p.percent = j === i ? percent : j < i ? Math.min(p.percent, percent) : Math.max(p.percent, percent) })
    this.emit('fan')
  }
  // Whether the chosen cooling differs from what runs now.
  get fanChanged() {
    const { name, curve } = this.fan, { running, selected, graphs = {} } = this.state
    return name !== (running ? selected in PRESETS ? selected : 'Luma' : 'Default') || name === 'Luma' && JSON.stringify(curve) !== JSON.stringify(graphs[selected])
  }
  applyFan() { this.request('fan', { name: this.fan.name, curves: this.fan.curve?.map(line => line.map(p => p.percent)) }) }

  // The speed a curve asks for at a temperature.
  percentAt(temp, channel = this.fan.channel) {
    const line = this.fan.curve?.[channel]
    if (!line || temp == null) return null
    if (temp <= line[0].temp) return line[0].percent
    for (let i = 1; i < line.length; i++) if (temp <= line[i].temp) {
      const a = line[i - 1], b = line[i]
      return a.percent + (b.percent - a.percent) * (temp - a.temp) / (b.temp - a.temp || 1)
    }
    return line.at(-1).percent
  }
  // The CPU fan follows the CPU; the case follows the hotter of CPU and GPU.
  driver(channel = this.fan.channel) { return channel ? Math.max(this.stats.cpu ?? 0, this.stats.gpu ?? 0) || null : this.stats.cpu ?? null }

  get controller() {
    const s = this.stats
    if (!this.state.mapped) return 'Not mapped yet'
    if (s.mode1 == 2 && s.mode2 == 2) return 'Motherboard automatic'
    const ours = [1, 2].every(i => s['mode' + i] == 1 || s['mode' + i] == 0 && s['duty' + i] == 100)
    return ours && this.state.running ? PRESETS[this.state.selected]?.[0] || this.state.selected : 'Check controller'
  }

  // Which cooler the 3D computer shows: the saved choice, or water only if one was found.
  get cooler() {
    if (this.state.cooler === 'air' || this.state.cooler === 'water') return this.state.cooler
    const words = [...this.devices.filter(d => d.type === 3).map(d => d.name), ...(this.stats.fans || []).map(f => f[1]), ...(this.stats.more || []).map(f => f[1])].join(' ')
    return /kraken|\baio\b|\bh\d{2,3}i|liquid|coolant|water|pump|capellix|galahad|ryujin|ryuo/i.test(words) ? 'water' : 'air'
  }

  // ---- problems -------------------------------------------------------------------------------

  get issues() { return { ...(this.stats.issues || this.state.issues || {}), ...this.alerts } }
  issue(key = this.selected) {
    const all = this.issues
    return all[key] || all.all || all.scan || this.target(key)?.ids.map(i => all[i]).find(Boolean) || this.state.libraryError || null
  }
  get emptyHeaders() { return this.devices.flatMap(d => d.zones.filter(z => !z.leds_count && z.leds_max > 0).map(z => z.name)) }
  get theme() { return this.state.theme in THEMES ? this.state.theme : 'Aurora' }
}
