// Singularity: a black hole whose disc is this computer. Every device is a ring of its own light.
import { THEMES, isLight } from '../../shared/app.js'
import { boot } from '../../shared/boot.js'
import { heat, linear, rgb } from '../../shared/color.js'
import { h, icon, live } from '../../shared/dom.js'
import { clamp, Spring, turn } from '../../shared/math.js'
import { about as aboutPage, applyBar, applyFan, channels, colors, curveNotes, degrees, effects, effectTitle, hint, mapping, nothing, painter, presets, profiles, readings, system, targets, themes, tuning, turns, warnings } from '../../shared/panels.js'
import { GAUGE, Hole, IN, OUT, R, ROWS, WIDE } from './hole.js'
import { about, after, Orbit } from './orbit.js'

const PAGES = { light: 'Light', cooling: 'Cooling', profiles: 'Profiles', themes: 'Themes', system: 'This computer', about: 'About' }
const VIEWS = {
  light: { yaw: 0.3, pitch: 0.2, distance: 330, lean: -0.2 }, cooling: { yaw: 0, pitch: 1.24, distance: 500, lean: 0 }, profiles: { yaw: 0, pitch: 0.24, distance: 420, lean: 0.07 },
  themes: { yaw: 0, pitch: 0.98, distance: 420, lean: 0 }, system: { yaw: -0.25, pitch: 0.42, distance: 350, lean: -0.1 }, about: { yaw: 0.2, pitch: 0.035, distance: 300, lean: -0.32 },
}
// From where a chosen device is seen, and how large it is.
const CLOSE = { yaw: 0.62, pitch: 0.13, distance: 118, lean: -0.24, at: [0, 6, 153] }
const SIDES = {
  keyboard: [0.12, 0.72], mouse: [0.5, 0.5], pad: [0.3, 0.75], headset: [0.55, 0.2], speaker: [0.35, 0.15], gpu: [-0.85, 0.2], ram: [-1.0, 0.18], cooler: [-1.05, 0.12],
  board: [-1.15, 0.12], fan: [-0.7, 0.16], case: [-0.75, 0.14],
}
const MODELS = { areas: [[3.4, 3.4, 4], [1.5, 1.5, 1.9], [1.5, 1.5, 1.9]], sky: [0.1, 0.1, 0.13], glow: 2.3, emit: 15, bloom: 0.07, exposure: 1.05 }
const PAPER = { areas: [[3, 3, 3.1], [1.4, 1.4, 1.5], [1.4, 1.4, 1.5]], sky: [0.2, 0.2, 0.22], glow: 1.05, emit: 5, bloom: 0.02, exposure: 1 }

function design(ctx) {
  const { app, stage, scene, lights, show } = ctx, { camera } = stage
  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const wide = () => innerWidth > 820, calm = matchMedia('(prefers-reduced-motion: reduce)')
  const hole = new Hole(stage), orbit = new Orbit(stage, hole), lean = new Spring(0.5, 1.3), gauge = new Spring(0, 0.9)
  let page = wide() ? 'light' : ''
  const cooling = () => page === 'cooling'
  document.body.classList.add('singularity')

  // ---- rings ------------------------------------------------------------------------------------------------

  // A ring for every device, and one for every part of the motherboard. The themes are rings too, on their own page.
  const rings = new Map(), names = Object.keys(THEMES)
  const ring = (key, row) => { const r = rings.get(key) || { key, wide: new Spring(0, 0.8), glow: new Spring(0, 0.6), touch: new Spring(0, 0.25), from: IN, to: IN }; r.row = row; rings.set(key, r); return r }
  const own = () => app.devices.flatMap((d, i) => {
    if (!d.colors.length || app.blocked(String(i))) return []
    const zones = d.type === 0 ? d.zones.map((z, j) => z.leds_count ? `z${i}_${j}` : '').filter(key => key && app.target(key)) : []
    return zones.length ? zones : app.target(String(i)) ? [String(i)] : []
  }).slice(0, ROWS - 1 - names.length)
  const chosen = key => {
    const t = app.selected === 'all' ? null : app.target()
    if (!t || key.startsWith('theme ')) return false
    const [i, j] = key.replace('z', '').split('_').map(Number), zone = /^z/.test(app.selected) && +app.selected.split('_')[1]
    return t.ids.includes(i) && (zone === false || j === undefined || j === zone)
  }
  let mine = []
  function arrange() {
    mine = own()
    names.forEach((name, i) => ring('theme ' + name, ROWS - 1 - names.length + i))
    mine.forEach((key, i) => ring(key, i))
    const one = page === 'light' && mine.some(chosen)
    for (const r of rings.values()) {
      const theme = r.key.startsWith('theme '), here = theme ? page === 'themes' || !mine.length && r.key === 'theme ' + app.theme : page !== 'themes' && mine.includes(r.key), on = theme ? r.key === 'theme ' + app.theme : one && chosen(r.key)
      r.wide.goal = !here ? 0 : theme ? 1 : one ? on ? Math.max(2.6, mine.length * 0.42) / mine.filter(chosen).length ** 0.6 : 0.75 : 1
      r.glow.goal = !here ? 0 : theme ? on ? 1.5 : 0.75 : one ? on ? 1.05 : 0.4 : page === 'profiles' ? 0.85 : page === 'system' ? 0.4 : 1
    }
    // The models that belong to the rings.
    const there = lights.visible(), bodies = page === 'light' || !page || page === 'system' ? mine.flatMap(key => {
      const parts = lights.partsOf(key).filter(p => p in scene.partIndex && there[p] !== false && p !== 'strip')
      if (!parts.length && lights.partsOf(key).includes('strip')) return [{ name: 'case', key, parts: ['case'] }]
      return parts.map(p => ({ name: p, key, parts: [p, ...scene.parts.map(q => q.name).filter(q => q.replace(/^spin:(gpu)\d$/, '$1').replace(/^spin:cooler$/, 'cooler').replace(/^spin:/, 'fan:') === p && q !== p)] }))
    }) : []
    orbit.set(bodies)
    const front = page === 'light' && app.selected !== 'all' ? bodies.filter(b => chosen(b.key)) : []
    const kind = front[0]?.name.replace(/:.*|\d$/g, ''), [yaw, pitch] = SIDES[kind] || [0.3, 0.3], view = CLOSE
    orbit.gather(front.map(b => b.name), { at: view.at, size: front.length > 4 ? 50 : kind === 'ram' && front.length === 1 ? 36 : 46, turn: after(about([Math.cos(view.yaw), 0, -Math.sin(view.yaw)], pitch - view.pitch), about([0, 1, 0], view.yaw - yaw)) })
    return front.length > 0
  }
  const lay = dt => {
    const list = [...rings.values()].filter(r => { r.wide.step(dt); r.glow.step(dt); r.touch.step(dt); return r.wide.value > 0.004 }), all = list.reduce((n, r) => n + r.wide.value, 0), gap = list.length > 9 ? 0.1 : 0.16
    const room = OUT - IN - list.reduce((n, r) => n + gap * Math.min(1, r.wide.value), 0)
    let at = IN
    for (const r of list) {
      r.from = at; r.to = at + room * r.wide.value / all
      at = r.to + gap * Math.min(1, r.wide.value)
      if (!r.key.startsWith('theme ')) hole.color(r.row, lights.sample(chosen(r.key) && /^z/.test(app.selected) ? app.selected : r.key, WIDE, true), WIDE)
    }
    hole.lay(list.map(r => ({ from: r.from, to: r.to, row: r.row, strength: r.glow.value * Math.min(1, r.wide.value * 1.4), touch: r.touch.value })))
  }
  const at = (x, y) => { const hit = hole.hit([x, y]); return hit && !hit.fell ? { ...hit, ring: [...rings.values()].find(r => r.wide.goal && hit.r > r.from - 0.05 && hit.r < r.to + 0.05) } : null }

  // ---- views ------------------------------------------------------------------------------------------------

  function fly(now = false) {
    const close = arrange(), W = innerWidth, H = innerHeight, small = !wide(), view = close ? CLOSE : VIEWS[page || 'light'], deck = page ? columns.offsetHeight : 0, free = H - deck
    const fit = clamp(W / free / (close ? 1.2 : page === 'cooling' || page === 'themes' ? 1.05 : 1.5), 0.5, 1)
    stage.fly({ target: close ? CLOSE.at : [0, 0, 0], yaw: view.yaw, pitch: view.pitch, distance: view.distance * H / free / fit, shiftX: close && !small ? 0.34 : 0, shiftY: -deck / H }, now)
    now ? lean.jump(view.lean) : lean.goal = view.lean
    gauge.goal = cooling() ? 1 : 0
    big()
  }

  // The name of what is shown, in the sky above the controls.
  const caption = h('div.caption')
  const big = () => {
    const a = app.light, one = page === 'light' || !page
    caption.hidden = !(one && mine.length || page === 'themes' || page === 'about')
    if (caption.hidden) return
    const [title, text] = page === 'themes' ? [app.theme, ''] : page === 'about' ? ['Luvra', ''] : [app.selected === 'all' ? 'All devices' : app.label(), a?.pattern ? a.pattern.name || 'New effect' : a?.effect ? effectTitle(a.effect) : app.selected === 'all' ? 'Each device has its own effect' : 'Mixed effects']
    caption.replaceChildren(h('strong', title), h('i', text))
  }

  // ---- controls ---------------------------------------------------------------------------------------------

  const list = h('div.picker', targets(ctx)), which = h('button.which', { type: 'button', 'aria-expanded': 'false', onclick: () => open(!list.classList.contains('open')) }, h('b', 'Devices'), icon('right'))
  const open = on => { list.classList.toggle('open', on); which.setAttribute('aria-expanded', on) }
  app.on('select', () => open(false))
  const painting = live(app, 'light select state', h('div.painting'), () => app.light?.pattern ? [h('p.hint', app.painter.travel ? '' : 'Drag along the wide ring, over the device, or over the map.'), h('button', { type: 'button', onclick: () => app.edit({ effect: (app.modes()[0] || {}).name }) }, 'Stop painting')] : null)
  const ready = kids => { const box = h('div.ready', kids), look = () => { box.hidden = !app.state.mapped }; app.on('state', look); look(); return box }
  const build = {
    light: () => [[which, list], [nothing(app), warnings(ctx), effects(ctx, { lamps: 48 }), painting, painter(ctx)], [colors(ctx)], [tuning(ctx), hint(ctx), applyBar(ctx)]],
    cooling: () => [[mapping(ctx), ready([channels(ctx), presets(ctx)])], [readings(ctx, { charts: true })], [ready([curveNotes(ctx)]), applyFan(ctx)]],
    profiles: () => [[profiles(ctx)]],
    themes: () => [[themes(ctx)]],
    system: () => [[system(ctx)]],
    about: () => [[aboutPage(ctx)]],
  }
  const made = {}, columns = h('div.deck')
  const nav = h('nav', Object.entries(PAGES).map(([key, label]) => { const b = h('button', { type: 'button', onclick: () => go(page === key ? '' : key) }, label); b.dataset.key = key; return b }))
  document.body.append(columns, caption, nav)

  function go(next) {
    page = next
    columns.hidden = !page
    if (page) {
      made[page] ??= build[page]().map((kids, i) => h(`div.scroll.part${i}`, kids))
      columns.replaceChildren(...made[page])
      columns.scrollTop = 0
      for (const c of made[page]) c.scrollTop = 0
    }
    document.body.dataset.page = page
    for (const b of nav.children) b.setAttribute('aria-pressed', b.dataset.key === page)
    fly()
  }
  app.on('select', () => { if (page !== 'light' && page) go('light'); else fly(); hole.wave = IN - 1 })
  app.on('state stats', () => { const now = own(); if (now.join() !== mine.join() || app.state.theme !== shownTheme) fly(); else big() })
  app.on('light', big)
  addEventListener('resize', () => fly(true))
  show.home = () => { if (app.selected !== 'all' && page === 'light') app.select('all'); else fly() }
  addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]') && !/INPUT|TEXTAREA/.test(e.target.tagName)) { if (page && page !== 'light') go('light'); else if (app.selected !== 'all') app.select('all'); else go(page ? '' : 'light') } })

  // ---- what the pointer does --------------------------------------------------------------------------------

  const bodyOf = part => [...orbit.bodies.values()].find(b => b.parts.includes(part))
  show.touchable = part => !!bodyOf(part)
  show.space = ([x, y]) => page === 'profiles' ? !!nearest([x, y]) : !cooling() && !!at(x, y)?.ring
  show.onclick = (part, i) => {
    const q = show.pointer, body = part && bodyOf(part)
    if (page === 'profiles') { const p = q && nearest(q); if (p) use(p); return }
    if (cooling()) return
    if (body) { if (!lights.choose(part, i)) app.select(body.key); return }
    const hit = q && at(...q)?.ring
    if (hit?.key.startsWith('theme ')) app.request('theme', { name: hit.key.slice(6) })
    else if (hit) app.select(app.selected === hit.key ? 'all' : hit.key)
    else if (app.selected !== 'all' && page === 'light') app.select('all')
  }
  // Painting works on the device and along its ring.
  show.paints = part => page === 'light' && lights.paints(part)
  show.onpaint = (hit, q) => {
    const p = app.light?.pattern
    if (!p || app.painter.travel || page !== 'light') return false
    let i = hit ? lights.pixelAt(hit.part, hit.led) : -1
    if (!hit) { const on = at(...q); if (on?.ring && (app.selected === 'all' || chosen(on.ring.key))) i = Math.floor((on.turn + 0.75) % 1 * p.pixels.length) }
    if (i >= 0) app.painter.paint(i)
    return i >= 0
  }
  // The name of what is under the pointer.
  const name = h('div.name')
  let over = null, spot = null
  document.body.append(name)
  const look = () => {
    const q = show.pointer, body = q && show.hoverPart && bodyOf(show.hoverPart), on = q && !show.drag && page !== 'profiles' && !cooling() && (body ? rings.get(body.key) : at(...q)?.ring)
    over = on || null
    if (over) spot = q
    for (const r of rings.values()) r.touch.goal = r === over || r.key === listed ? 1 : 0
    const tell = over && !show.painting && !(page === 'light' && chosen(over.key))
    name.hidden = !tell
    if (!tell) return
    const text = over.key.startsWith('theme ') ? over.key.slice(6) : app.label(over.key)
    if (name.textContent !== text) name.textContent = text
    name.style.transform = `translate(${(spot[0] * innerWidth).toFixed(1)}px,${(spot[1] * innerHeight - 18).toFixed(1)}px)`
  }
  let listed = null
  list.addEventListener('pointerover', e => { const row = e.target.closest('.target'); listed = row ? app.usable[[...list.querySelectorAll('.target')].indexOf(row)]?.[0] : null; show.wake() })
  list.addEventListener('pointerleave', () => { listed = null })

  // On the page about this computer everything has its name next to it.
  const labels = Array.from({ length: ROWS }, (_, i) => { const el = h('div.label'), body = () => [...orbit.bodies.values()].filter((b, k, all) => all.findIndex(c => c.key === b.key) === k)[i]; show.tag(el, () => { const b = body(), t = app.label(b.key); if (el.textContent !== t) el.textContent = t; return [b.at[0], b.at[1] + b.reach * 0.9, b.at[2]] }, () => page === 'system' && !!body()?.shown && body().out.value > 0.8); return el })

  // ---- profiles ---------------------------------------------------------------------------------------------

  const planets = []
  const saved = () => (app.state.scenes || []).slice(0, 24)
  function settle() {
    const all = saved(), rows = Math.ceil(all.length / 7) || 1
    planets.length = all.length
    all.forEach((text, i) => {
      const row = i % rows, here = Math.ceil((all.length - row) / rows), k = Math.floor(i / rows), looks = app.state.looks?.[text], tones = (looks?.length ? looks : THEMES[app.theme].slice(2)).map(linear)
      const step = here > 1 ? Math.min(0.36, 1.5 / (here - 1)) : 0
      const p = planets[i]?.name === text ? planets[i] : { name: text, fall: 0, grow: new Spring(0, 0.9), feel: new Spring(0, 0.25), spin: i * 0.37, seed: i * 0.173, ringed: i % 3 === 0, tilt: 0.25 + (i * 0.7 % 1) * 0.5 }
      planets[i] = Object.assign(p, { tones: Array.from({ length: 5 }, (_, n) => tones[n % tones.length]), r: 15.6 + row * 2.6, a: Math.PI / 2 + ((here - 1) / 2 - k) * step, high: 0.4 + row * 2.9, full: rows > 1 ? 0.95 : 1.4 - (i % 2) * 0.25 })
    })
  }
  const orbs = Array.from({ length: 24 }, (_, i) => { const el = h('button.orb', { type: 'button', onclick: () => use(planets[i]), onpointerenter: () => { planets[i].near = true }, onpointerleave: () => { planets[i].near = false } }); show.tag(el, () => { const p = planets[i]; if (el.textContent !== p.name) el.textContent = p.name; const [x, y, z] = hole.out(p.at); return [x, y - p.full * R * 1.5, z] }, () => page === 'profiles' && !!planets[i]?.at && !planets[i].fall); return el })
  const nearest = q => planets.filter(p => p.at && !p.fall).map(p => { const [x, y] = show.screen(hole.out(p.at)); return [Math.hypot(x - q[0] * innerWidth, y - q[1] * innerHeight), p] }).filter(([d]) => d < 62).sort((a, b) => a[0] - b[0])[0]?.[1]
  // A chosen profile falls in, and the disc takes over its colours.
  const use = p => { if (p.fall) return; p.fall = 0.001; p.near = false }
  const drift = dt => {
    const q = page === 'profiles' && show.pointer, near = q && nearest(q)
    for (const p of planets) {
      p.grow.goal = page === 'profiles' && !p.fall ? 1 : 0
      p.feel.goal = p === near || p.near ? 1 : 0
      const k = p.fall
      if (k) {
        p.fall += dt / 1.15
        if (p.fall >= 1) { p.fall = 0; p.grow.jump(0); hole.wave = IN - 1; if (page === 'profiles') app.request('scene', { name: p.name }) }
      } else p.grow.step(dt)
      p.spin += dt * 0.03
      const away = k * k, r = p.r + (1.2 - p.r) * away
      Object.assign(p, { at: [r * Math.cos(p.a + away * k * 5), p.high * (1 - k), r * Math.sin(p.a + away * k * 5)], touch: p.feel.step(dt), pull: k ? away * 3 : 0, size: p.full * (k ? 1 - 0.75 * away : p.grow.value) * (1 + p.feel.value * 0.08) })
    }
    hole.planets = planets
  }

  // ---- the fan curve ----------------------------------------------------------------------------------------

  const turnOf = t => ((GAUGE.from + clamp(t / 100) * GAUGE.over) / 360) % 1, far = percent => IN + 0.2 + (OUT - IN - 0.2) * percent / 100
  const curve = () => app.fan.curve?.[app.fan.channel], dial = () => cooling() && app.cooling !== 'none' && gauge.value > 0.8
  for (const t of [0, 20, 40, 60, 80, 100]) show.tag(h('span.scale', t + '°'), () => hole.seen(OUT + 0.95, turnOf(t)), dial)
  for (const p of [40, 60, 80, 100]) show.tag(h('span.scale.speed', p + '%'), () => hole.seen(far(p), 0.25), dial)
  const handles = [0, 1, 2, 3, 4].map(i => {
    let held = false
    const el = h('button.handle', { type: 'button', role: 'slider', 'aria-valuemin': 32, 'aria-valuemax': 100 })
    el.onpointerdown = e => { held = true; el.setPointerCapture(e.pointerId); show.drag = {} }
    el.onpointermove = e => { const p = held && hole.hit([e.clientX / innerWidth, e.clientY / innerHeight], 1, 19); if (p && !p.fell) { show.wake(); app.adjust(i, (p.r - far(0)) / (far(1) - far(0))) } }
    el.onpointerup = el.onpointercancel = () => { held = false; show.drag = null }
    el.onkeydown = e => { const d = { ArrowUp: 2, ArrowRight: 2, ArrowDown: -2, ArrowLeft: -2, PageUp: 10, PageDown: -10 }[e.key]; if (d) { e.preventDefault(); app.adjust(i, curve()[i].percent + d) } }
    show.tag(el, () => { const p = curve()[i]; return hole.seen(far(p.percent), turnOf(p.temp)) }, () => dial() && !!app.state.mapped && !!curve()?.[i])
    return el
  })
  const now = h('div.now'), needle = new Spring(turnOf(40), 0.8)
  show.tag(now, [0, 0, 0], () => dial() && app.driver() != null)
  const air = () => {
    const c = app.fan.channel, line = curve(), t = app.driver(c), v = line ? app.percentAt(t, c) : null, level = app.rpm(c) != null ? clamp(app.rpm(c) / 22, 12, 100) : 30
    for (let x = 0; x < WIDE; x++) {
      const k = ((x + 0.5) / WIDE - GAUGE.from / 360 + 1) % 1 / (GAUGE.over / 360), temp = k > 1.12 ? 0 : Math.min(1, k) * 100
      hole.leds.set([...heat(temp), far(line ? app.percentAt(temp, c) : level)], ((ROWS - 1) * WIDE + x) * 4)
    }
    if (t != null) needle.goal = (GAUGE.from + clamp(t / 100) * GAUGE.over) / 360
    handles.forEach((el, i) => { const p = line?.[i]; if (p) { el.replaceChildren(h('b', Math.round(p.percent) + '%')); el.setAttribute('aria-label', `Fan speed at ${p.temp}°C`); el.setAttribute('aria-valuenow', Math.round(p.percent)) } })
    now.replaceChildren(h('b', degrees(t)), h('span', [!app.state.mapped && 'CPU', app.rpm(c) != null && turns(app.rpm(c)) + ' rpm', v != null && Math.round(v) + '%'].filter(Boolean).map(s => h('span', s))))
  }
  app.on('fan stats state', air)
  air()

  // ---- every frame ------------------------------------------------------------------------------------------

  let shownTheme = null
  const paints = structuredClone(stage.materials)
  const dress = () => {
    if (app.state.theme === shownTheme) return
    shownTheme = app.state.theme
    const light = isLight(app.theme), bg = linear(css('--bg')), a = linear(css('--accent')), b = linear(css('--accent2')), low = light ? bg : bg.map(v => v * 0.3)
    Object.assign(stage.materials, structuredClone(paints))
    Object.assign(stage.look, light ? PAPER : MODELS, { accent: a, skyLow: low, skyHigh: low, grain: light ? 0.008 : 0.018 })
    hole.dress(light ? { paper: 1, gain: 1, dust: [0, 0, 0], rim: [0.02, 0.02, 0.03], accent: [0, 0, 0] } : { paper: 0, gain: 2.3, dust: [0.035, 0.034, 0.04], rim: [2.6, 1.9, 1.3], accent: a }, low, a, b)
    names.forEach((name, i) => { const [x, y] = THEMES[name].slice(2).map(linear), line = new Float32Array(WIDE * 3); for (let n = 0; n < WIDE; n++) { const k = 0.5 - 0.5 * Math.cos(n / WIDE * 2 * Math.PI); for (let q = 0; q < 3; q++) line[n * 3 + q] = x[q] + (y[q] - x[q]) * k } hole.color(ROWS - 1 - names.length + i, line, WIDE) })
  }
  app.on('state', () => { dress(); settle() })
  dress()
  settle()

  for (const [part, rpm] of [['cooler', 0], ['gpu0', 2], ['gpu1', 2], ['gpu2', 2], ...scene.parts.filter(p => /^spin:(side|floor|roof|rear)/.test(p.name)).map(p => [p.name.slice(5), 1])]) show.spin('spin:' + part, () => app.turning(rpm), () => orbit.rows['spin:' + part] || turn([0, 0, 0], [0, 1, 0], 0))
  show.own = { steps: 4, set: k => { hole.share = 0.84 ** k } }
  let idle = 0, tilt = [0, 0], rate = 1
  show.ticks.unshift(dt => {
    idle += dt
    hole.lean = lean.step(dt)
    hole.gauge = gauge.step(dt)
    hole.now = needle.step(dt) % 1
    hole.lit += (OUT + 3 - hole.lit) * Math.min(1, dt * 1.1)
    hole.wave = Math.min(99, hole.wave + dt * (6 + hole.wave))
    // The gas moves with the fans while they are shown.
    rate += ((cooling() ? app.turning(app.fan.channel) / 500 : 1) - rate) * Math.min(1, dt * 1.5)
    hole.time += dt * rate * (calm.matches ? 0.25 : 1)
    lay(dt)
    drift(dt)
    look()
    const p = show.pointer, sway = after(about([0, 1, 0], Math.sin(idle * 0.5) * 0.16 + (p ? (p[0] - 0.5) * 0.5 : 0)), about([1, 0, 0], p ? (p[1] - 0.5) * 0.25 : 0))
    orbit.step(dt, key => { const r = rings.get(key); if (page === 'system') return Math.sqrt(30 + 270 * mine.indexOf(key) / mine.length); return r && r.to > r.from ? (r.from + r.to) / 2 : 0 }, sway)
    const on = orbit.parts
    for (const q of scene.parts) { stage.show(q.name, on.includes(q.name)); if (orbit.rows[q.name] && !q.name.startsWith('spin:')) stage.move(q.name, orbit.rows[q.name]) }
    if (calm.matches || show.drag || show.painting) return
    const goal = [Math.sin(idle * 0.11) * 0.1 + (p ? (p[0] - 0.5) * 0.08 : 0), Math.sin(idle * 0.17) * 0.012 + (p ? (p[1] - 0.5) * 0.04 : 0)]
    goal.forEach((v, i) => { const d = (v - tilt[i]) * Math.min(1, dt * 2); tilt[i] += d; camera[i ? 'pitch' : 'yaw'].goal += d })
  })

  const shown = () => { nav.children[1].hidden = app.cooling === 'none'; if (cooling() && app.cooling === 'none') go('light') }
  app.on('state stats', shown)
  shown()
  stage.fly({ target: [0, 0, 0], yaw: -0.9, pitch: 0.75, distance: 720 }, true)
  go(page)
  ctx.go = go
  Object.assign(ctx, { hole, orbit })
}

boot({ scenes: { air: 'rig', water: 'rig-water' }, look: { ...MODELS, floor: -999, far: 2400, near: 3, fringe: 0.003, shade: 0.4, fog: [5000, 9000] }, limits: { yaw: null, pitch: [-0.6, 1.45], distance: [60, 760] }, design })
