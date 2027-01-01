// Halo: a tunnel of light. The front ring is a dial, the rings behind it show what the lights did a moment ago, and the devices float in front.
import { PRESETS, isLight } from '../../shared/app.js'
import { legends, sheet } from '../../shared/art.js'
import { boot } from '../../shared/boot.js'
import { fromHsv, heat, linear, toHsv } from '../../shared/color.js'
import { h, icon, live, s } from '../../shared/dom.js'
import { hueRing } from '../../shared/light.js'
import { clamp, mix, smooth, Spring, turn, whirl } from '../../shared/math.js'
import { about, applyBar, applyFan, channels, colors, curveNotes, degrees, effects, effectTitle, hint, mapping, nothing, painter, presets, profiles, readings, system, targets, themes, tuning, turns, warnings } from '../../shared/panels.js'

const RINGS = 32, LEDS = 48, CENTER = [0, 42, 2], FRONT = [0, 0, 1], TAU = 2 * Math.PI
const DELAY = 45 // ms between two rings
const SWEEP = 300 / 360 * TAU // the arc of the scales that do not go all the way round
const PAGES = { light: 'Light', cooling: 'Cooling', profiles: 'Profiles', themes: 'Themes', system: 'This computer', about: 'About' }
const MODES = { paint: 'Paint', hue: 'Hue', brightness: 'Brightness', speed: 'Speed' }
// The little devices from left to right: what they are called, the strips on them, and the parts that turn.
const MINIS = {
  motherboard: { label: 'Motherboard', strips: ['motherboard'] },
  cooler: { label: 'CPU cooler', strips: ['cooler', 'pump'], also: ['mini:pump'], spins: ['cooler'], fan: 0 },
  memory: { label: 'Memory', strips: ['memory', 'memory2'] },
  gpu: { label: 'Graphics', strips: ['gpu'], spins: ['gpu0', 'gpu1', 'gpu2'], fan: 2 },
  fan: { label: 'Case fans', strips: ['fan', 'fan2'], spins: ['fan', 'fan2'], fan: 1 },
  strip: { label: 'Light strip', strips: ['strip'] },
  keyboard: { label: 'Keyboard', strips: ['keyboard'] },
  mouse: { label: 'Mouse', strips: ['mouse', 'mousemat'], also: ['mini:mousemat'] },
  headset: { label: 'Headset', strips: ['headset'] },
  speaker: { label: 'Speakers', strips: ['speaker', 'speaker2'] },
}
const LOOKS = {
  dark: { areas: [[8, 8, 8.8], [3, 3, 3.6], [3, 3, 3.6]], areaShine: 0.3, sky: [0.05, 0.05, 0.07], glow: 3, emit: 14, fog: [180, 720] },
  light: { areas: [[5, 5, 5.3], [3, 3, 3.3], [3, 3, 3.3]], areaShine: 0.35, sky: [0.5, 0.51, 0.54], glow: 2.6, emit: 13, fog: [180, 720] },
}

function design(ctx) {
  const { app, stage, scene, lights, show } = ctx, { camera, colors: led } = stage
  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const wide = () => innerWidth > 820, cooling = () => page === 'cooling', calm = matchMedia('(prefers-reduced-motion: reduce)')
  let page = wide() ? 'light' : '', power = 0
  document.body.classList.add('halo')
  stage.picture('atlas', sheet(1088, 768, (g, w, hh) => legends(g, 0, 0, w, hh / 2, 'Roboto')))

  // Clockwise angle from the top of every LED of a ring, 0..1.
  const [front] = scene.strips.ring0, angles = turnOf(scene, front)
  const lit = (i, r, g, b) => { led[i * 3] = r; led[i * 3 + 1] = g; led[i * 3 + 2] = b }
  const around = q => { const p = stage.onPlane(...q, CENTER, FRONT); return p && [(Math.atan2(p[0], p[1] - CENTER[1]) / TAU + 1) % 1, Math.hypot(p[0], p[1] - CENTER[1])] }

  // ---- what the front ring sets ---------------------------------------------------------------------------

  const pattern = () => app.light?.pattern
  const ink = () => pattern() ? app.painter.ink : app.light?.color || '#ffffff'
  const offers = () => {
    if (!app.light || cooling() || !pattern() && !app.light.effect) return []
    const f = app.facts(), still = pattern() && !app.painter.travel
    return [still && 'paint', (still || f.color) && 'hue', f.brightness && 'brightness', f.speed && 'speed'].filter(Boolean)
  }
  let mode = 'hue'
  const setHue = v => { const [, sat, val] = toHsv(ink()); app.edit({ color: fromHsv((v % 1 + 1) % 1, sat < 0.1 ? 1 : sat, val < 0.1 ? 1 : val) }) }
  const share = v => clamp(((v > 0.5 ? v - 1 : v) * TAU + SWEEP / 2) / SWEEP) // from an angle to 0..1 on the open scale
  const back = v => (v * SWEEP - SWEEP / 2) / TAU
  const dial = (key, name, max, get, put, angle, text) => {
    const pull = q => { const a = around(q); if (a) put(angle(a[0]) * max) }
    return show.add({
      parts: [], label: () => mode === key && !cooling() ? name : '', min: 0, max, step: 1, get, set: put, text: v => text(v),
      down: q => { pull(q) }, move: q => { pull(q) }, nudge: n => put(max === 359 ? get() + n * 3 : clamp(get() + n * 2, 0, max)),
      bounds: () => { const a = (key === 'hue' ? get() / 359 : back(get() / max)) * TAU, [x, y] = show.screen([38 * Math.sin(a), 42 + 38 * Math.cos(a), 2]); return [x - 16, y - 16, x + 16, y + 16] },
    })
  }
  const same = v => v
  const dials = {
    hue: dial('hue', 'Hue', 359, () => Math.round(toHsv(ink())[0] * 359), v => setHue(v / 359), same, v => Math.round(v) + '°'),
    brightness: dial('brightness', 'Brightness', 100, () => app.light?.brightness ?? 0, v => app.edit({ brightness: Math.round(v) }), share, v => Math.round(v) + '%'),
    speed: dial('speed', 'Speed', 100, () => app.light?.speed ?? 0, v => app.edit({ speed: Math.round(v) }), share, v => Math.round(v) + '%'),
  }
  const GRIP = ['ring0', 'ring1', 'ring2', 'bezel', 'handle']
  const setMode = next => {
    const can = offers()
    mode = can.includes(next) ? next : can.includes(mode) ? mode : can[0] || ''
    for (const part of GRIP) mode && mode !== 'paint' ? show.byPart[part] = dials[mode] : delete show.byPart[part]
    show.relabel()
  }
  // A newly chosen effect starts with its color, a painted one with the brush.
  let last
  const sync = () => { const now = pattern() ? 'paint' : app.light?.effect; setMode(now === last ? mode : now === 'paint' ? now : 'hue'); last = now; core() }

  // ---- words in the middle ----------------------------------------------------------------------------------

  const middle = h('div.core')
  const lamps = () => { const t = app.target(); return t && (t.ids.length > 1 ? t.ids.reduce((n, i) => n + app.devices[i].zones.reduce((m, z) => m + z.leds_count, 0), 0) : t.leds_count) }
  const core = () => {
    middle.classList.toggle('bare', cooling() && !!app.state.mapped)
    if (cooling()) {
      const c = app.fan.channel, t = app.driver(c), v = app.state.mapped ? app.percentAt(t, c) : null
      return middle.replaceChildren(h('small', app.state.mapped ? c ? 'Case fans' : 'CPU fan' : 'CPU'), h('b.value', degrees(t)), h('span', [speed(c) != null && turns(speed(c)) + ' rpm', v != null && Math.round(v) + '%'].filter(Boolean).join(', ')))
    }
    const a = app.light, can = offers()
    const count = !can.length ? lamps() : mode === 'paint' ? pattern().pixels.length : 0, value = count || dials[mode]?.text(dials[mode].get())
    middle.replaceChildren(...[
      h('small', app.usable.length ? app.label() : ''),
      h('strong', !app.usable.length ? 'No lights' : a?.pattern ? a.pattern.name || 'New effect' : a?.effect ? effectTitle(a.effect) : app.selected === 'all' ? 'Different effects' : 'Mixed'),
      value !== undefined && h('b.value', value, count ? h('small', ' lights') : null),
      can.length > 0 && h('div.modes', { role: 'group', 'aria-label': 'What the ring sets' }, can.map(key => h('button', { type: 'button', 'aria-pressed': key === mode, onclick: () => { setMode(key); core() } }, MODES[key]))),
    ].filter(Boolean))
  }
  show.tag(middle, CENTER)

  // ---- columns ------------------------------------------------------------------------------------------------

  const list = h('div.picker', { hidden: true }, targets(ctx))
  const which = live(app, 'state stats select', h('button.which', { type: 'button', 'aria-expanded': 'false', onclick: () => open(list.hidden) }), () => [h('b', app.usable.length ? app.label() : 'Devices'), icon('right'), app.waiting.length ? h('em', app.waiting.length + ' not ready') : null])
  const chips = effects(ctx, { lamps: 40 })
  const open = on => { list.hidden = !on; which.setAttribute('aria-expanded', on); chips.hidden = on || !app.usable.length }
  app.on('state select', () => open(false))
  const painting = live(app, 'light select state', h('div.painting'), () => pattern() ? [h('p.hint', app.painter.travel ? '' : 'Drag along the front ring, across a device, or over the map.'), h('button', { type: 'button', onclick: () => app.edit({ effect: 'Direct' }) }, 'Leave painting')] : null)
  const ready = kids => { const box = h('div.ready', kids), look = () => { box.hidden = !app.state.mapped }; app.on('state', look); look(); return box }
  const build = {
    light: () => [[which, list, chips], [nothing(app), warnings(ctx), painting, colors(ctx, { hue: false }), painter(ctx), tuning(ctx), hint(ctx)], [applyBar(ctx)]],
    cooling: () => [[mapping(ctx), ready([channels(ctx), presets(ctx)])], [readings(ctx), ready([curveNotes(ctx)])], [applyFan(ctx)]],
    profiles: () => [null, [profiles(ctx)], []],
    themes: () => [null, [themes(ctx)], []],
    system: () => [null, [system(ctx)], []],
    about: () => [null, [about(ctx)], []],
  }
  const made = {}, title = h('h2'), left = h('aside.left.scroll'), body = h('div.body.scroll'), foot = h('footer'), right = h('aside.right', title, body, foot)
  const columns = h('div.columns', left, right)
  const nav = h('nav', Object.entries(PAGES).map(([key, label]) => { const b = h('button', { type: 'button', onclick: () => go(page === key ? '' : key) }, label); b.dataset.key = key; return b }))
  document.body.append(columns, nav)

  function go(next) {
    page = next
    columns.hidden = !page
    if (page) {
      const [a, b, c] = made[page] ??= build[page]()
      left.replaceChildren(...a || []); body.replaceChildren(...b); foot.replaceChildren(...c)
      left.hidden = !a
      foot.hidden = !c.length
      title.textContent = a ? '' : PAGES[page]
      columns.scrollTop = body.scrollTop = left.scrollTop = 0
      columns.classList.toggle('single', !a)
    }
    document.body.classList.toggle('open', !!page)
    for (const b of nav.children) b.setAttribute('aria-pressed', b.dataset.key === page)
    sync()
    fly()
  }

  // ---- camera -------------------------------------------------------------------------------------------------

  // Fits the ring between the columns and leaves room for the devices below it.
  let lean = [0, 0], room = 118 // how wide the row of devices can be
  function fly(now = false) {
    detect()
    const W = innerWidth, H = innerHeight, small = !wide(), top = 54
    const side = small || !page ? 0 : columns.classList.contains('single') ? right.offsetWidth : 0, both = small || side || !page ? 0 : 2 * left.offsetWidth
    const sheet = small && page ? columns.offsetHeight : small ? 0 : 0
    const here = minis.filter(m => m.on).length, high = H - top - sheet - (small ? 34 : 30)
    // Devices are nearer than the ring, so a full row of them can be what limits its size.
    const r = Math.max(70, Math.min(high / 2.98, (W - side - both - 60) / 2.08, (W - side - 20) * 40 / (small ? 1.65 : 1.39) / (Math.max(small ? 4 : 1, here) * 9.4)))
    const y = top + r * 1.1 + Math.max(0, high - r * 2.98) * 0.4
    const fit = Math.min(1, W / H / 1.25), distance = 40 * H / 2 * 3.732 * fit / r
    stage.fly({ target: [0, 42, 0], yaw: lean[0], pitch: 0.06 + lean[1], distance, shiftX: side / W, shiftY: 2 * y / H - 1 }, now)
    middle.style.setProperty('--r', r + 'px')
    middle.classList.toggle('tight', r < 150)
    room = (W - side - 24) / (r / 40 * distance / fit / (distance / fit - 72))
    lineUp()
    document.documentElement.style.setProperty('--low', Math.max(150, H - y - r * 1.14) + 'px')
  }
  show.home = () => { if (app.selected !== 'all' && !cooling()) app.select('all'); fly() }
  addEventListener('resize', () => fly(true))
  addEventListener('keydown', e => { if (e.key === 'Escape' && page && !document.querySelector('dialog[open]')) go('') })

  // ---- the devices ----------------------------------------------------------------------------------------------

  // The strips of the models here stand for more than one possible device.
  const alias = () => {
    const from = lights.sources, first = names => names.map(n => from[n]).filter(Boolean)
    const [ram, ram2] = first(['ram0', 'ram1', 'ram2', 'ram3']), [one, two] = first(lights.fans)
    for (const [name, source] of Object.entries({ memory: ram, memory2: ram2, fan: one, fan2: two || one, pump: from.cooler })) source ? from[name] = source : delete from[name]
  }
  app.on('state stats', alias)
  alias()
  lights.own = name => /^(ring|handle)/.test(name)

  const speed = c => app.rpm(c)
  const has = {
    motherboard: () => app.found.motherboard, cooler: () => lights.sources.cooler || speed(0) != null, memory: () => app.found.memory, gpu: () => app.found.gpu, fan: () => lights.fans.length,
    strip: () => lights.sources.strip, keyboard: () => app.found.keyboard, mouse: () => app.found.mouse || app.found.pad, headset: () => app.found.headset, speaker: () => app.found.speakers,
  }
  const keyOf = name => MINIS[name].strips.flatMap(n => scene.strips[n] ? lights.keysAt('mini:' + n) : []).find(key => !app.blocked(key))
  // A device is here when it was found and there is something to see or do on this page.
  const wanted = name => !!has[name]() && (cooling() ? name === 'cooler' || name === 'fan' && (lights.fans.length > 0) || name === 'gpu' && app.stats.gpu != null : !!keyOf(name))
  const minis = Object.entries(MINIS).map(([name, m], i) => {
    const at = show.part('base:' + name).at, x = (i - 4.5) * 11.8
    const mini = { name, ...m, x, at: [x, 0, at[2]], place: new Spring(x, 0.7), rise: new Spring(-16, 0.9), lift: new Spring(0, 0.4), parts: ['base:' + name, 'mini:' + name, ...m.also || []], rows: null, key: null, on: false }
    for (const part of m.spins || []) show.spin('spin:' + part, () => app.turning(m.fan), () => mini.rows || turn([0, 0, 0], [0, 1, 0], 0))
    const text = h('button.label', { type: 'button', onclick: () => pick(mini) }, h('span', m.label))
    show.tag(text, () => [mini.place.value, 0.5, depth(mini.place.value) + 7], () => mini.on && mini.rise.value > -3)
    mini.text = text
    return mini
  })
  const depth = x => 66 + x * x / 340
  const pick = m => { if (cooling()) { if (m.fan < 2 && app.state.mapped) app.pickChannel(m.fan) } else if (m.key) { if (page !== 'light' && page) go('light'); app.select(m.key) } }
  let known = ''
  function detect() {
    for (const m of minis) { m.on = wanted(m.name); m.key = keyOf(m.name) }
    const was = known
    known = minis.map(m => +m.on).join('')
    return was !== known
  }
  function lineUp() {
    const here = minis.filter(m => m.on), gap = Math.min(15, Math.min(118, room) / Math.max(wide() ? 8 : 1, here.length))
    here.forEach((m, k) => { const x = (k - (here.length - 1) / 2) * gap; if (m.rise.value < -15) m.place.jump(x); else m.place.goal = x })
    for (const m of minis) m.rise.goal = m.on ? 0 : -16
    mark()
  }
  const mark = () => {
    const names = app.selected === 'all' ? [] : lights.partsOf(app.selected)
    for (const m of minis) {
      m.chosen = cooling() ? m.fan === app.fan.channel && !!app.state.mapped : m.strips.some(n => names.includes(n) || n === 'mousemat' && names.includes('pad'))
      m.text.setAttribute('aria-pressed', m.chosen)
      m.text.disabled = cooling() && (m.fan > 1 || !app.state.mapped)
    }
  }
  app.on('state stats', () => { if (detect()) fly() })
  app.on('state', mark)
  app.on('select fan', mark)

  const miniOf = part => part && minis.find(m => m.parts.includes(part) || m.spins?.some(n => part === 'spin:' + n))
  show.touchable = (part, led) => { const m = miniOf(part); return !!m && (cooling() ? m.fan < 2 && !!app.state.mapped : !!m.key) }
  show.onclick = (part, led) => {
    const m = miniOf(part)
    if (!m) { if (!cooling() && app.selected !== 'all' && !part?.startsWith('ring')) app.select('all'); return }
    if (cooling() || !part.startsWith('mini:') || !lights.keysAt(part, led).length) return pick(m)
    if (page !== 'light' && page) go('light')
    lights.choose(part, led)
  }
  // While an effect is painted, the front ring and the lights of the little device are the canvas.
  let stroke = false
  show.onpaint = (hit, q) => {
    if (!pattern() || app.painter.travel || cooling()) return false
    const a = mode === 'paint' && around(q)
    // A stroke that starts on the ring stays on it.
    if (!show.painting) stroke = !!a && a[1] > 30 && a[1] < 41 && !miniOf(hit?.part)
    if (stroke) {
      if (a) app.painter.paint(Math.floor(a[0] * pattern().pixels.length) % pattern().pixels.length)
      return true
    }
    const i = hit ? lights.pixelAt(hit.part, hit.led) : -1
    if (i >= 0) app.painter.paint(i)
    return i >= 0
  }

  // ---- the fan curve as a clock of temperatures --------------------------------------------------------------------

  const wheel = polar(app, around, back)
  show.pin(wheel, [[-36, 78, 3], [36, 78, 3], [36, 6, 3], [-36, 6, 3]], () => cooling() && !!app.state.mapped && !!app.fan.curve && Math.abs(camera.yaw.value) < 1)
  middle.parentElement.append(middle)

  // ---- every frame ---------------------------------------------------------------------------------------------------

  const dress = () => {
    const light = isLight(app.theme), bg = linear(css('--bg')), top = Math.max(...bg)
    Object.assign(stage.look, LOOKS[light ? 'light' : 'dark'], { accent: linear(css('--accent')), skyLow: bg.map(v => v * (light ? 0.85 : 0.7) + (light ? 0 : 0.001)), skyHigh: bg.map(v => v * (light ? 1.05 : 0.9)) })
    stage.materials[4] = [bg.map(v => light ? v * 0.55 : v / top * 0.008), light ? 0.16 : 0.12, 0, 1, 0, 0]
    stage.materials[0] = [light ? bg.map(v => v * 0.75) : [0.05, 0.05, 0.058], 0.4, 0, 0.6, 0, 0]
    stage.materials[1] = [light ? [0.6, 0.61, 0.64] : [0.3, 0.31, 0.34], 0.35, 0.8, 0.4, 0, 0]
    stage.materials[14] = [light ? [0.06, 0.065, 0.075] : [0.07, 0.075, 0.09], 0.5, 0, 0.4, 0, 0]
    stage.materials[19] = [light ? bg.map(v => v * 0.5) : [0.016, 0.017, 0.02], 0.5, 0, 0.3, 0, 0]
  }
  app.on('state', dress)
  dress()

  const past = Array.from({ length: 200 }, () => ({ at: -1e9, c: new Float32Array(LEDS * 3) }))
  let newest = 0, vortex = 0, twist = 0, grip = new Spring(0, 0.16), shine = 0
  const now0 = new Float32Array(LEDS * 3)
  show.ticks.push((dt, now) => {
    power = Math.min(5, power + dt)
    const cool = vortex += ((cooling() ? 1 : 0) - vortex) * Math.min(1, dt * 3)
    // Remember what the selected lights show now.
    if (now - past[newest].at > 7) {
      newest = (newest + 1) % past.length
      past[newest].at = now
      past[newest].c.set(app.light ? lights.sample(app.selected, LEDS, true) : now0)
    }
    const c = app.fan.channel, tone = heat(app.driver(c) ?? 40), rate = whirl(app.turning(c)) / 13
    twist = (twist + dt * rate * 0.9) % 1
    for (let i = 1, k = newest; i < RINGS; i++) {
      const base = scene.strips['ring' + i][0], on = smooth((power - 0.3 - (RINGS - i) * 0.045) / 0.4)
      for (let n = 0; n < past.length && past[k].at > now - i * DELAY; n++) k = (k + past.length - 1) % past.length
      const from = past[k].at < 0 ? past[newest].c : past[k].c, fade = on * mix(1, 0.45, i / RINGS)
      for (let j = 0; j < LEDS; j++) {
        const blade = cool > 0.01 ? (0.5 + 0.5 * Math.cos(5 * TAU * (angles[j] - twist + i * 0.011 + i * i * 0.0004))) ** 4 * 1.1 + 0.02 : 0
        for (let x = 0; x < 3; x++) led[(base + j) * 3 + x] = fade * (from[j * 3 + x] * (1 - cool) + blade * tone[x] * cool)
      }
    }
    // The front ring is the scale of what it sets, with the handle at the value.
    const on = smooth((power - 1.6) / 0.6), can = !cooling() && !!mode, d = dials[mode]
    let want = grip.goal
    if (cooling()) want = back(clamp(((app.driver(c) ?? 30) - 30) / 70))
    else if (mode === 'hue') want = d.get() / 359
    else if (d) want = back(d.get() / 100)
    grip.goal = want + Math.round(grip.value - want)
    if (mode !== 'hue' || cooling()) grip.goal = want
    grip.step(dt)
    stage.move('handle', turn(CENTER, FRONT, -grip.value * TAU))
    const shade = cooling() ? tone : mode === 'hue' || mode === 'paint' ? linear(ink()) : [0.8, 0.82, 0.9]
    shine += ((mode === 'paint' && !cooling() || !can && !cooling() ? 0.15 : 1) - shine) * Math.min(1, dt * 6)
    for (let i = 0; i < 4; i++) lit(scene.strips.handle[0] + i, ...shade.map(v => (v * 0.9 + 0.08) * on * shine))
    if (can && mode === 'hue') {
      hueRing(led, front, LEDS, 0, 0)
      const hue = grip.value
      for (let j = 0; j < LEDS; j++) {
        const far = Math.abs(((angles[j] - hue) % 1 + 1.5) % 1 - 0.5) * LEDS, near = Math.exp(-far * far / 5)
        lit(front + j, ...linear(fromHsv(angles[j], 1, 1)).map(v => on * (v * 0.3 + near * (0.2 + v))))
      }
    } else if (can && mode === 'paint') {
      const row = app.painter.inks, n = row.length
      for (let j = 0; j < LEDS; j++) lit(front + j, ...linear(row[Math.min(n - 1, Math.floor(angles[j] * n))]).map(v => v * on))
    } else if (cooling() || d) {
      const end = share((grip.value + 1) % 1), full = cooling() ? null : pattern() || app.facts().color ? linear(ink()).map(v => v * 0.8 + 0.12) : [0.7, 0.74, 0.84]
      for (let j = 0; j < LEDS; j++) {
        const a = angles[j] > 0.5 ? angles[j] - 1 : angles[j], inside = Math.abs(a) * TAU <= SWEEP / 2 + 0.02, v = share(angles[j]), k = inside ? clamp((end - v) * LEDS * 0.83 + 1) * 0.85 + 0.06 : 0
        lit(front + j, ...(full || heat(30 + v * 70)).map(x => x * k * on))
      }
    } else for (let j = 0; j < LEDS; j++) lit(front + j, ...[0, 1, 2].map(x => past[newest].c[j * 3 + x] * on))

    // Devices rise from the water when they are found and sink when they are gone.
    for (const m of minis) {
      if (power > 1.2) m.rise.step(dt)
      m.place.step(dt)
      m.lift.goal = !m.on ? 0 : m.chosen ? 2.2 : show.hoverPart && miniOf(show.hoverPart) === m && m.key ? 1 : 0
      m.lift.step(dt)
      const there = m.rise.value > -15.9, x = m.place.value, up = m.rise.value, bob = calm.matches ? 0 : Math.sin(now / 1100 + m.x) * 0.22
      const swing = (x - m.x) * -0.3 * Math.PI / 180, at = [m.x, 0, m.at[2]], shift = y => [x - m.x, y, depth(x) - m.at[2]]
      m.rows = turn(at, [0, 1, 0], swing, shift(up + m.lift.value + bob))
      const water = app.cooler === 'water', shown = part => there && (part === 'mini:pump' ? water : part === 'mini:cooler' || part === 'spin:cooler' ? !water : part === 'mini:mousemat' ? !!app.found.pad : part === 'mini:mouse' ? !!app.found.mouse : true)
      for (const part of m.parts) { stage.show(part, shown(part)); stage.move(part, part.startsWith('base') ? turn(at, [0, 1, 0], swing, shift(up)) : m.rows) }
      for (const n of m.spins || []) stage.show('spin:' + n, shown('spin:' + n))
    }

    // The view leans with the pointer.
    const p = show.pointer && !show.drag && !calm.matches ? show.pointer : null, goal = p ? [(p[0] - 0.5) * 0.2, (p[1] - 0.5) * -0.05] : [0, 0]
    goal.forEach((v, i) => { const d = (v - lean[i]) * Math.min(1, dt * 2.5); lean[i] += d; camera[i ? 'pitch' : 'yaw'].goal += d })
  })

  // ---- start -----------------------------------------------------------------------------------------------------------

  app.on('state select light', sync)
  app.on('fan stats', () => { if (cooling()) core() })
  const shown = () => { nav.children[1].hidden = app.cooling === 'none'; if (cooling() && app.cooling === 'none') go('light') }
  app.on('state stats', shown)
  shown()
  open(false)
  stage.fly({ target: [0, 42, -160], yaw: 0.5, pitch: 0.02, distance: 190 }, true)
  go(page)
  ctx.go = go
}

// Clockwise angle from the top (0..1) of the LEDs of a ring, read from the model itself.
function turnOf(scene, base) {
  const sum = Array.from({ length: LEDS }, () => [0, 0])
  for (let v = 0; v < scene.verts; v++) {
    const i = (scene.tag[v * 2] >> 5) - base
    if (scene.tag[v * 2 + 1] !== 2 || i < 0 || i >= LEDS) continue
    sum[i][0] += scene.place[v * 4] / 32767 * scene.size + scene.mid[0]
    sum[i][1] += scene.place[v * 4 + 1] / 32767 * scene.size + scene.mid[1] - CENTER[1]
  }
  return sum.map(([x, y]) => (Math.atan2(x, y) / TAU + 1) % 1)
}

// The fan curve around the ring: the angle is the temperature, the distance from the middle is the speed.
function polar(app, around, back) {
  const LOW = 30, HIGH = 100, IN = 13, OUT = 32
  const angle = t => back((clamp(t, LOW, HIGH) - LOW) / (HIGH - LOW)) * TAU, reach = p => IN + p / 100 * (OUT - IN)
  const spot = (t, p) => { const a = angle(t), r = reach(p); return [r * Math.sin(a), -r * Math.cos(a)] }
  const path = c => 'M' + Array.from({ length: 71 }, (_, i) => spot(LOW + i, app.percentAt(LOW + i, c)).map(v => v.toFixed(2)).join(' ')).join('L')
  const arc = r => { const at = t => { const a = angle(t); return `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}` }; return [at(LOW), at(HIGH)] }
  const [i0, i1] = arc(IN), rest = `L${i1}A${IN} ${IN} 0 1 0 ${i0}Z`
  const area = s('path', { class: 'area' }), line = s('path', { class: 'line' }), other = s('path', { class: 'other' }), now = s('line', { class: 'now' })
  const points = [0, 1, 2, 3, 4].map(() => s('circle', { class: 'point', r: 1.15, tabindex: 0, role: 'slider', 'aria-valuemin': 32, 'aria-valuemax': 100 }))
  const word = (t, text) => { const a = angle(t); return Object.assign(s('text', { x: (OUT + 1.6) * Math.sin(a) * 0.89, y: -(OUT + 1.6) * Math.cos(a) * 0.89 + 0.6 }), { textContent: text }) }
  const svg = s('svg', { viewBox: '-36 -36 72 72', class: 'polar', width: 720, height: 720 },
    s('circle', { class: 'veil', r: OUT + 0.8 }), ...[0, 50, 100].map(p => { const r = reach(p), [a, b] = arc(r); return s('path', { class: 'grid', d: `M${a}A${r} ${r} 0 1 1 ${b}` }) }),
    ...[40, 50, 60, 70, 80, 90].map(t => { const a = spot(t, 0), b = spot(t, 100); return s('line', { class: 'grid', x1: a[0], y1: a[1], x2: b[0], y2: b[1] }) }),
    area, other, line, now, ...[40, 60, 80, 100].map(t => word(t, t + '°')), ...points)
  const sync = () => {
    const mine = app.fan.curve?.[app.fan.channel]
    if (!mine) return
    line.setAttribute('d', path(app.fan.channel)); area.setAttribute('d', path(app.fan.channel) + rest); other.setAttribute('d', path(1 - app.fan.channel))
    points.forEach((el, i) => {
      const p = mine[i]
      el.style.display = p ? '' : 'none'
      if (!p) return
      const [x, y] = spot(p.temp, p.percent)
      el.setAttribute('cx', x); el.setAttribute('cy', y); el.setAttribute('aria-label', `Fan speed at ${p.temp}°C`); el.setAttribute('aria-valuenow', p.percent)
    })
    const t = app.driver()
    now.style.display = t == null ? 'none' : ''
    if (t != null) { const a = spot(t, 0), b = spot(t, 100); for (const [k, v] of Object.entries({ x1: a[0], y1: a[1], x2: b[0], y2: b[1] })) now.setAttribute(k, v) }
  }
  points.forEach((el, i) => {
    let held = false
    el.onpointerdown = e => { held = true; el.setPointerCapture(e.pointerId); e.preventDefault(); el.focus() }
    el.onpointermove = e => { const p = held && around([e.clientX / innerWidth, e.clientY / innerHeight]); if (p) app.adjust(i, (p[1] - IN) / (OUT - IN) * 100) }
    el.onpointerup = el.onpointercancel = () => { held = false }
    el.onkeydown = e => { const d = { ArrowUp: 2, ArrowRight: 2, ArrowDown: -2, ArrowLeft: -2, PageUp: 10, PageDown: -10 }[e.key]; if (d) { e.preventDefault(); app.adjust(i, app.fan.curve[app.fan.channel][i].percent + d) } }
  })
  app.on('fan stats state', sync)
  sync()
  return h('div.scale', svg)
}

boot({ scenes: { air: 'halo', water: 'halo' }, look: { ...LOOKS.dark, floor: 0, ripple: 0.05, far: 1400 }, limits: { yaw: [-0.55, 0.55], pitch: [0.015, 0.5], distance: [110, 700] }, design })
