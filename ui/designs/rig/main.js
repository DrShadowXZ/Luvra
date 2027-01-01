// Rig: the computer itself is the interface. Click a part to light it, drag the rim of the stage for its color, drag a fan to change its speed.
import { PRESETS, isLight } from '../../shared/app.js'
import { legends, sheet } from '../../shared/art.js'
import { boot } from '../../shared/boot.js'
import { fromHsv, toHsv } from '../../shared/color.js'
import { h, icon, live } from '../../shared/dom.js'
import { hueRing } from '../../shared/light.js'
import { add, clamp, mix, scale, smooth, whirl } from '../../shared/math.js'
import { about, applyBar, applyFan, channels, colors, curve, curveNotes, degrees, effects, effectTitle, hint, mapping, nothing, painter, presets, profiles, system, targets, themes, tuning, turns, warnings } from '../../shared/panels.js'

const HOME = { target: [2, 19, 4], yaw: 0.1, pitch: 0.3, distance: 235 }
const COOLING = { target: [-17, 26, -12], yaw: -0.22, pitch: 0.12, distance: 128 }
// The best side of each device.
const SIDES = { motherboard: [-0.15, 0.1], board: [-0.15, 0.1], ram: [-0.05, 0.12], cooler: [-0.1, 0.12], gpu: [-0.15, 0.16], strip: [-0.2, 0.12], fan: [-0.05, 0.14], keyboard: [0.05, 0.75], pad: [0.2, 0.7], mouse: [0.5, 0.5], headset: [0.2, 0.2], speaker: [0.25, 0.2] }
const PAGES = { light: 'Lighting', cooling: 'Cooling', profiles: 'Profiles', themes: 'Themes', system: 'This computer', about: 'About' }

const LOOKS = {
  dark: { areas: [[3.4, 3.4, 3.7], [1.6, 1.7, 2], [1.8, 1.8, 2]], areaShine: 0.35, sky: [0.05, 0.05, 0.06], skyLow: [0.012, 0.013, 0.017], skyHigh: [0.03, 0.034, 0.045], glow: 3.4, emit: 16, floor: [0.018, 0.019, 0.022] },
  light: { areas: [[6, 6, 6.3], [3.6, 3.6, 3.9], [3.6, 3.6, 3.9]], areaShine: 0.4, sky: [0.36, 0.37, 0.4], skyLow: [0.62, 0.64, 0.68], skyHigh: [0.8, 0.82, 0.86], glow: 3, emit: 15, floor: [0.42, 0.43, 0.46] },
}

function design(ctx) {
  const { app, stage, scene, lights, show } = ctx
  const [rim, rimCount] = scene.strips.wheel
  let page = innerWidth > 760 ? 'light' : '', power = 0
  document.body.classList.add('rig')
  stage.picture('atlas', sheet(1088, 768, (g, w, hh) => legends(g, 0, 0, w, hh / 2, 'Inter')))

  // ---- panel -----------------------------------------------------------------------------------

  const made = {}, body = h('div.body.scroll'), foot = h('footer')
  const count = () => { const t = app.target(); return !t ? 0 : t.ids.length > 1 ? t.ids.reduce((n, i) => n + app.devices[i].colors.length, 0) : t.pattern_count || t.leds_count || 0 }
  const list = h('div.picker.scroll', { hidden: true }, targets(ctx))
  const heading = live(app, 'state stats select light', h('button.which', { type: 'button', 'aria-expanded': 'false', onclick: () => open(list.hidden) }), () => {
    const a = app.light, n = count()
    return [h('span', h('b', app.label()), h('small', [n && n + (n === 1 ? ' light' : ' lights'), !a ? 'Nothing to control' : a.pattern ? a.pattern.name || 'Painted effect' : a.effect ? effectTitle(a.effect) : app.selected === 'all' ? 'each with its own effect' : 'different effects'].filter(Boolean).join(', '))),
      app.waiting.length ? h('em', app.waiting.length + ' not ready') : null, icon('right')]
  })
  const open = on => { list.hidden = !on; heading.setAttribute('aria-expanded', on) }
  app.on('select', () => open(false))

  const paintBar = live(app, 'light select state', h('div.painting'), () => app.light?.pattern ? [h('h3', 'Paint on the device'), h('p.hint', 'Click or drag across the lights in the scene, or use the map below.'), h('button', { type: 'button', onclick: () => app.edit({ effect: 'Direct' }) }, 'Leave painting')] : null)
  const chips = effects(ctx)
  const shape = () => { chips.hidden = !!app.light?.pattern || !app.usable.length }
  app.on('state select light', shape)
  shape()
  const build = {
    light: () => [[nothing(app), warnings(ctx), paintBar, colors(ctx), painter(ctx), tuning(ctx), hint(ctx), chips], [applyBar(ctx)]],
    cooling: () => [[mapping(ctx), presets(ctx), channels(ctx), curve(ctx, { wide: 340, high: 230 }), curveNotes(ctx), live(app, 'fan state', h('p.hint'), () => app.state.mapped && app.fan.curve && 'You can also drag a fan in the scene up or down.')], [applyFan(ctx)]],
    profiles: () => [[profiles(ctx)], []],
    themes: () => [[themes(ctx)], []],
    system: () => [[system(ctx)], []],
    about: () => [[about(ctx)], []],
  }
  const title = h('h2'), panel = h('aside.panel', h('header', heading, title, h('button.quiet', { type: 'button', 'aria-label': 'Close the panel', onclick: () => go('') }, icon('close'))), list, body, foot)
  const nav = h('nav', Object.entries(PAGES).map(([key, label]) => { const b = h('button', { type: 'button', onclick: () => go(page === key ? '' : key) }, icon(key), h('span', label)); b.dataset.key = key; return b }))
  document.body.append(panel, nav)

  const aside = () => {
    if (!page) return { shiftX: 0, shiftY: 0 }
    return innerWidth > 760 ? { shiftX: panel.offsetWidth / innerWidth, shiftY: 0 } : { shiftX: 0, shiftY: -panel.offsetHeight / innerHeight }
  }
  function go(next) {
    page = next
    panel.hidden = !page
    document.body.classList.toggle('open', !!page)
    if (page) {
      const [top, bottom] = made[page] ??= build[page]()
      body.replaceChildren(...top); foot.replaceChildren(...bottom)
      body.scrollTop = 0
      foot.hidden = !bottom.length
      title.textContent = page === 'light' ? '' : PAGES[page]
      heading.hidden = page !== 'light'
      open(false)
    }
    for (const b of nav.children) b.setAttribute('aria-pressed', b.dataset.key === page)
    fly()
  }

  // ---- camera ----------------------------------------------------------------------------------

  const cooling = () => page === 'cooling'
  function fly(now = false) {
    let to = HOME
    if (cooling()) to = COOLING
    else if (page === 'light' && app.selected !== 'all') {
      const parts = lights.partsOf(app.selected), kind = parts[0]?.replace(/:.*|\d$/g, '')
      const [yaw, pitch] = SIDES[kind] || [HOME.yaw, HOME.pitch]
      to = show.frame3(parts, { yaw, pitch, least: 62, room: kind === 'keyboard' ? 1.05 : 1.5 }) || HOME
    }
    stage.fly({ ...to, ...aside() }, now)
    stage.chosen = page === 'light' && app.selected !== 'all' ? scene.partIndex[lights.partsOf(app.selected)[0]] || 0 : 0
  }
  app.on('select', () => fly())
  show.home = () => { if (app.selected !== 'all' && page === 'light') app.select('all'); else fly() }
  addEventListener('resize', () => stage.fly(aside(), true))

  // ---- what the pointer does in the scene --------------------------------------------------------

  show.touchable = (part, led) => cooling() ? false : lights.keysAt(part, led).length > 0
  show.onclick = (part, led) => {
    if (cooling()) return
    if (part && lights.keysAt(part, led).length) { if (page !== 'light') go('light'); lights.choose(part, led) }
    else if (app.selected !== 'all' && page === 'light') app.select('all')
  }
  show.paints = part => page === 'light' && lights.paints(part)
  show.onpaint = hit => {
    const i = page === 'light' && hit ? lights.pixelAt(hit.part, hit.led) : -1
    if (i >= 0) app.painter.paint(i)
    return i >= 0
  }

  // The rim of the stage is a hue ring.
  const tinted = () => page === 'light' && !!app.light && (app.facts().color || !!app.light.pattern && !app.painter.travel)
  const ink = () => app.light?.pattern ? app.painter.ink : app.light?.color || '#ffffff'
  const hueNow = () => toHsv(ink())[0]
  const around = q => { const p = stage.onPlane(...q, [0, 0, 0], [0, 1, 0]); return p && (Math.atan2(p[2], p[0]) / (2 * Math.PI) + 1) % 1 }
  const setHue = v => { const [, s, b] = toHsv(ink()); app.edit({ color: fromHsv((v % 1 + 1) % 1, Math.max(s, 0.02) < 0.1 ? 1 : s, b < 0.1 ? 1 : b) }) }
  show.add({
    parts: ['wheel'], min: 0, max: 359, step: 1, label: 'Hue', text: () => ink().toUpperCase(),
    get: () => Math.round(hueNow() * 359), set: v => setHue(v / 359),
    down: q => { if (!tinted()) return false; const a = around(q); if (a !== null) setHue(a) },
    move: q => { const a = around(q); if (a !== null) setHue(a) },
    nudge: n => { if (tinted()) setHue(hueNow() + n / 72) },
    bounds: () => { const a = hueNow() * 2 * Math.PI, [x, y] = show.screen([76 * Math.cos(a), 0, 76 * Math.sin(a)]); return [x - 14, y - 14, x + 14, y + 14] },
  })
  lights.own = name => name === 'wheel'

  // Fans: drag one up or down to change its speed at the current temperature.
  const nearest = channel => { const t = app.driver(channel), line = app.fan.curve?.[channel]; return t == null || !line ? -1 : line.slice(0, 5).reduce((best, p, i) => Math.abs(p.temp - t) < Math.abs(line[best].temp - t) ? i : best, 0) }
  const fan = (parts, channel, name) => {
    let from = 0, start = 0
    const speed = () => Math.round(app.percentAt(app.driver(channel), channel) ?? 0)
    const put = v => { const i = nearest(channel); if (i >= 0) app.adjust(i, v, channel) }
    show.add({
      parts, min: 32, max: 100, step: 1, cursor: 'ns-resize', glow: parts[0], get: speed, set: put,
      label: () => cooling() ? name : '', text: v => app.state.mapped ? v + '%' : 'Read only',
      down: q => { if (!cooling()) return false; app.pickChannel(channel); from = q[1]; start = speed() },
      move: q => { if (app.state.mapped) put(clamp(start + (from - q[1]) * 220, 32, 100)) },
      nudge: n => { if (cooling() && app.state.mapped) put(clamp(speed() + n * 2, 32, 100)) },
    })
  }
  const boxFans = Object.keys(scene.partIndex).filter(n => n.startsWith('fan:'))
  fan(['spin:cooler', 'cooler'], 0, 'CPU fan')
  for (const name of boxFans) fan([name.replace('fan', 'spin'), name], 1, 'Case fans')
  // Outside the cooling page the same parts select lights.
  const controls = { ...show.byPart }
  const mode = () => { for (const [part, c] of Object.entries(controls)) if (part !== 'wheel') cooling() ? show.byPart[part] = c : delete show.byPart[part]; else tinted() ? show.byPart.wheel = c : delete show.byPart.wheel }
  mode()
  show.ticks.push(mode)

  const caseFan = () => app.turning(1)
  show.spin('spin:cooler', () => app.turning(0))
  for (const i of [0, 1, 2]) show.spin('spin:gpu' + i, () => app.turning(2))
  for (const name of boxFans) show.spin(name.replace('fan', 'spin'), caseFan)

  // ---- airflow ---------------------------------------------------------------------------------

  const X = [0.913, 0, 0.407], Z = [-0.407, 0, 0.913] // the sides of the case
  const flow = { strength: 0 }
  const away = () => {
    const on = name => lights.fans.includes(name), at = n => show.part('fan:' + n).at, out = [], ins = ['side0', 'side1', 'side2', 'floor0', 'floor1', 'floor2'].filter(on), outs = ['rear', 'roof0', 'roof1', 'roof2'].filter(on)
    if (!outs.length) outs.push('rear')
    ins.forEach((name, i) => {
      for (const k of [0, 1]) {
        const from = at(name), to = at(outs[(i + k) % outs.length]), side = name.startsWith('side'), up = outs[(i + k) % outs.length].startsWith('roof')
        const spread = add(scale(Z, (k - 0.5) * 6), [0, side ? (k - 0.5) * 5 : 0, 0])
        const start = add(add(from, side ? scale(X, 26) : [0, -4, 0]), spread), mid = add(scale(add(from, to), 0.5), scale(Z, 4 - k * 6))
        const end = add(to, up ? [0, 26, 0] : scale(X, -28))
        out.push({ points: side ? [start, add(from, spread), mid, to, end] : [add(from, spread), add(from, [0, 8, 0]), mid, to, end], speed: 0.25 + 0.05 * ((i * 7 + k * 3) % 5), spread: 0.9, strength: 0, tint: [0.3, 0.6, 1] })
      }
    })
    return out.slice(0, 16)
  }
  let paths = [], drawn = ''
  const lay = () => { const sign = lights.fans.join(); if (sign !== drawn) { drawn = sign; paths = away(); if (paths.length) stage.setStreaks(paths) } }
  app.on('state stats', lay)
  lay()

  // ---- names in the scene ------------------------------------------------------------------------

  // The device under the pointer says its name.
  const middle = parts => { const f = show.frame3(parts); if (!f) return null; const top = Math.max(...parts.map(p => show.part(p).hi[1])); return [f.target[0], top + 1.5, f.target[2]] }
  const name = h('div.name', h('i'), h('span'))
  let named = null, parts = []
  show.onhover = (part, led) => {
    const key = part && !cooling() ? lights.keysAt(part, led)[0] : null
    if (key === named) return
    named = key
    if (!key) return
    name.lastChild.textContent = app.label(key)
    parts = lights.partsOf(key).filter(p => p in scene.partIndex)
    if (!parts.includes(part)) parts = [part]
    else if (app.kind(key) === 12) parts = [part]
  }
  show.tag(name, () => middle(parts), () => !!named && named !== app.selected && parts.length > 0)

  // Live values next to what they belong to.
  const value = (parts, text) => { const el = h('div.value'); show.tag(el, () => middle(parts()), () => { const [a, b] = text(); const s = a + '|' + b; if (el.dataset.s !== s) { el.dataset.s = s; el.replaceChildren(h('b', a), h('span', b)) } return cooling() && !show.drag && a !== '–' }) }
  value(() => ['cooler'], () => [degrees(app.stats.cpu), app.rpm(0) != null ? turns(app.rpm(0)) + ' rpm' : 'CPU'])
  value(() => ['gpu'], () => [degrees(app.stats.gpu), app.stats.gpuFan != null ? turns(app.stats.gpuFan) + ' rpm' : 'GPU'])
  value(() => ['spin:' + (lights.fans.includes('side1') ? 'side1' : lights.fans[0])].filter(n => n in scene.partIndex), () => [lights.fans.length && app.rpm(1) != null ? turns(caseFan()) : '–', 'rpm, case fans'])

  // ---- every frame -----------------------------------------------------------------------------

  const dressStage = () => {
    const l = LOOKS[isLight(app.theme) ? 'light' : 'dark'], [r, g, b] = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().match(/\w\w/g).map(v => (parseInt(v, 16) / 255) ** 2.2)
    Object.assign(stage.look, { ...l, floor: 0, accent: [r, g, b] })
    const tone = isLight(app.theme) ? 0.05 : 0.02, bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().match(/\w\w/g).map(v => (parseInt(v, 16) / 255) ** 2.2)
    stage.look.skyLow = isLight(app.theme) ? bg.map(v => v * 0.8) : bg.map(v => v * 0.9 + 0.003)
    stage.look.skyHigh = isLight(app.theme) ? bg.map(v => v * 1.1) : bg.map(v => v * 1.8 + 0.012)
    stage.materials[4] = [l.floor.map((v, i) => mix(v, v * bg[i] / Math.max(...bg), 0.6) + tone * 0), 0.2, 0, isLight(app.theme) ? 0.5 : 1, 0, 0]
  }
  app.on('state', dressStage)
  dressStage()

  show.ticks.push((dt, now) => {
    const { colors } = stage
    // Lights come on one device after another.
    power = Math.min(3, power + dt)
    if (power < 3) Object.values(scene.strips).forEach(([base, n], i) => { const k = smooth((power - 0.5 - i * 0.07) / 0.5); for (let j = base * 3; j < (base + n) * 3; j++) colors[j] *= k })
    // The rim: a hue ring with a bright spot while a color can be set, otherwise the running effect.
    const hue = hueNow(), on = tinted(), strip = on ? null : lights.sample(app.selected, rimCount, true), glow = smooth((power - 0.2) / 1.4)
    if (on) hueRing(colors, rim, rimCount, hue, glow)
    else for (let i = 0; i < rimCount * 3; i++) colors[rim * 3 + i] = glow * strip[i] * 0.6
    flow.strength += ((cooling() ? 1 : 0) - flow.strength) * Math.min(1, dt * 2)
    const heat = clamp(((app.driver(1) ?? 45) - 40) / 45), rate = whirl(caseFan()) / 10
    stage.wind = rate * 1.7
    for (const p of paths) { p.strength = flow.strength * (0.1 + 0.16 * rate); p.tint = [mix(0.06, 1, heat), mix(0.45, 0.22, heat), mix(1, 0.05, heat)] }
    if (named) { const [r, g, b] = lights.tint(named); name.firstChild.style.background = `rgb(${r * 255 | 0},${g * 255 | 0},${b * 255 | 0})` }
  })

  // ---- start -----------------------------------------------------------------------------------

  document.body.append(h('div.view', h('button.quiet', { type: 'button', title: 'Whole computer', 'aria-label': 'Show the whole computer', onclick: () => { stage.fly(HOME); show.home() } }, icon('view'))))
  const shown = () => { nav.children[1].hidden = app.cooling === 'none'; if (cooling() && app.cooling === 'none') go('light') }
  app.on('state stats', shown)
  shown()
  stage.fly({ target: [-10, 24, -8], yaw: -1.1, pitch: 0.1, distance: 150, ...aside() }, true)
  go(page)
  ctx.go = go
}

boot({ scenes: { air: 'rig', water: 'rig-water' }, look: LOOKS.dark, limits: { pitch: [0.03, 1.35], distance: [50, 330] }, design })
