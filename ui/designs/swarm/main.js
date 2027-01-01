// Swarm: everything is made of light points. Choosing something sends all of them there.
import { PRESETS, THEMES, isLight } from '../../shared/app.js'
import { boot } from '../../shared/boot.js'
import { heat, linear, rgb } from '../../shared/color.js'
import { h, icon, live } from '../../shared/dom.js'
import { clamp, turn, whirl } from '../../shared/math.js'
import { about, applyBar, applyFan, channels, colors, curveNotes, degrees, effects, effectTitle, hint, mapping, nothing, painter, presets, profiles, readings, system, targets, themes, tuning, turns, warnings } from '../../shared/panels.js'
import { mount, spacing, Swarm } from './swarm.js'

const PAGES = { light: 'Light', cooling: 'Cooling', profiles: 'Profiles', themes: 'Themes', system: 'This computer', about: 'About' }
const HOME = { target: [2, 17, 6], yaw: 0.16, pitch: 0.26, distance: 215 }
// Yaw and pitch that suit a device, how much room it gets, and how far away the camera stays at least.
const SIDES = {
  keyboard: [0.12, 0.72], mouse: [0.5, 0.5], pad: [0.3, 0.75], headset: [0.55, 0.2], speaker: [0.35, 0.15], gpu: [-0.85, 0.2], ram: [-1.0, 0.18], cooler: [-1.05, 0.12],
  board: [-1.15, 0.12], fan: [-0.7, 0.16], strip: [-0.95, 0.14],
}
const LOOKS = {
  dark: { areas: [[3.4, 3.4, 4], [1.5, 1.5, 1.9], [1.5, 1.5, 1.9]], sky: [0.1, 0.1, 0.13], glow: 2.3, emit: 15, bloom: 0.1, exposure: 1.05, body: 0.35, paper: 0 },
  light: { areas: [[3, 3, 3.1], [1.4, 1.4, 1.5], [1.4, 1.4, 1.5]], sky: [0.2, 0.2, 0.22], glow: 1.05, emit: 5, bloom: 0.02, exposure: 1, body: 0.86, paper: 1 },
}
const FAN = { at: [0, 52, -92], size: 6.4 }, FRONT = 24

function design(ctx) {
  const { app, stage, scene, lights, show } = ctx, { camera, colors: led } = stage
  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const wide = () => innerWidth > 820, calm = matchMedia('(prefers-reduced-motion: reduce)')
  const swarm = new Swarm(stage, 400000)
  let page = wide() ? 'light' : ''
  const cooling = () => page === 'cooling'
  document.body.classList.add('swarm')

  // ---- shapes -----------------------------------------------------------------------------------------------

  const there = () => { const v = lights.visible(); return scene.parts.map(p => p.name).filter(n => v[n] !== false) }
  const withFans = parts => scene.parts.map(p => p.name).filter(n => parts.includes(n) || parts.includes(n.replace(/^spin:(gpu)\d$/, '$1').replace(/^spin:cooler$/, 'cooler').replace(/^spin:/, 'fan:')))
  const density = (name, mat) => mat === 2 ? 5 : mat === 20 ? 4 : name === 'case' ? 0.42 : name === 'board' ? 1.1 : 1.35
  const shape = (key, layers) => {
    const known = swarm.forms.get(key)
    if (known) return known
    const list = layers(), all = list.reduce((s, l) => s + l.share, 0), main = list[0]
    return swarm.form(key, list, main.dot ?? 1.2 * spacing(main.surface, swarm.count * main.share / all))
  }
  const packed = c => { const [r, g, b] = rgb(c); return r | g << 8 | b << 16 }
  const dust = (share, near, far, high) => { const [, , a, b] = THEMES[app.theme]; return swarm.dust(share, near, far, high, [packed(a), packed(b)]) }
  const ground = share => swarm.model(share, (name, mat, at) => { const r = at ? Math.hypot(at[0], at[2]) : 99; return r < 74 ? Math.exp(-((r / 58) ** 4)) : 0 })
  const whole = parts => shape(`pc ${app.theme} ${parts}`, () => [swarm.model(0.78, (name, mat) => mat !== 4 && parts.includes(name) ? density(name, mat) : 0), ground(0.08), dust(0.14, 60, 300, 1)])
  const single = (parts, all) => shape('one ' + parts, () => [
    swarm.model(0.87, (name, mat) => mat !== 4 && parts.includes(name) ? mat === 2 || mat === 20 ? 2.6 : 1 : 0),
    swarm.model(0.13, (name, mat) => mat !== 4 && all.includes(name) && !parts.includes(name) ? density(name, mat) : 0, { flag: -1 }),
  ])
  const chosen = () => app.selected === 'all' ? [] : withFans(lights.partsOf(app.selected).filter(p => p in scene.partIndex))
  // The big fan behind the landscape is the first case fan, or the cooler's when there is none.
  const rotor = { ring: 'fan:side0', blades: 'spin:side0' }, hub = show.part(rotor.blades)
  const scenery = () => shape('air', () => {
    const [ground, air, edge] = swarm.land(), move = mount(hub.at, hub.y, FAN.at, FAN.size)
    const fan = names => (name, mat) => names.includes(name) ? mat === 2 ? 3 : 1 : 0
    return [{ ...ground, dot: 0.42 }, air, edge, swarm.model(0.2, fan([rotor.blades]), { move, flag: 1 }), swarm.model(0.14, fan([rotor.ring]), { move })]
  })
  const names = () => app.state.scenes || []
  const orbs = () => {
    const list = names().slice(0, 24), across = Math.ceil(Math.sqrt(list.length * 1.35)) || 1, down = Math.ceil(list.length / across), gap = Math.min(40, 108 / Math.max(across, down * 1.15))
    return list.map((name, i) => {
      const row = Math.floor(i / across), here = Math.min(across, list.length - row * across)
      return { name, size: gap * 0.42, at: [(i % across - (here - 1) / 2) * gap + (row % 2 ? 0.12 : -0.12) * gap * (list.length > 2), 26 - (row - (down - 1) / 2) * gap * 1.12, (i % 3 - 1) * gap * 0.2], tones: (app.state.looks?.[name]?.length ? app.state.looks[name] : THEMES[app.theme].slice(2)).map(packed) }
    })
  }
  const galaxies = list => list.length ? shape('orbs ' + JSON.stringify(list.map(o => [o.name, o.tones])), () => swarm.balls(list, list[0].size).map(l => ({ ...l, dot: Math.max(0.3, list[0].size * 0.014) }))) : word('Nothing saved yet')
  const word = text => shape(`word ${text} ${app.theme}`, () => {
    const [, , a, b] = THEMES[app.theme]
    return [{ dot: 0.3, ...swarm.ink(0.6, (g, w, hh) => {
      g.font = `300 ${hh * 0.8}px Swarm`
      const k = Math.min(1, w * 0.96 / g.measureText(text).width)
      g.font = `300 ${hh * 0.8 * k}px Swarm`; g.textAlign = 'center'; g.textBaseline = 'middle'
      const f = g.createLinearGradient(w * 0.15, 0, w * 0.85, 0); f.addColorStop(0, a); f.addColorStop(1, b)
      g.fillStyle = f; g.fillText(text, w / 2, hh / 2)
    }, { wide: 1200, high: 300, size: 150, at: [0, 30, 0] }) }, dust(0.4, 6, 260, 8)]
  })

  // Which shape belongs to what is shown now, and from where it is seen.
  let on = [], clusters = []
  function plan() {
    const all = there(), parts = chosen()
    clusters = []
    if (cooling() && app.cooling !== 'none') return { form: scenery(), parts: [], pivot: [0, 30, -20], view: { target: [0, 33, -8], yaw: 0, pitch: 0.15, distance: 196 } }
    if (page === 'profiles') { clusters = orbs(); return { form: galaxies(clusters), parts: [], pivot: [0, 26, 0], view: { target: [0, 25, 0], yaw: 0, pitch: 0.55, distance: 218 } } }
    if (page === 'themes') return { form: word(app.theme), parts: [], pivot: [0, 26, 0], view: { target: [0, 26, 0], yaw: 0, pitch: 0.16, distance: 255 } }
    if (page === 'about') return { form: word('Luvra'), parts: [], pivot: [0, 26, 0], view: { target: [0, 26, 0], yaw: 0, pitch: 0.16, distance: 255 } }
    if (page === 'system') { const inside = all.filter(p => /^(board|ram|cooler|spin:cooler|gpu|spin:gpu)/.test(p)); return { form: single(inside, all), parts: inside, solid: true, pivot: show.part('board').at, view: { ...show.frame3(inside, { yaw: -1.0, pitch: 0.16, room: 1.3 }) } } }
    if (page === 'light' && parts.length) {
      const [yaw, pitch] = SIDES[parts[0].replace(/^spin:/, '').replace(/:.*|\d$/g, '')] || [HOME.yaw, HOME.pitch], view = show.frame3(parts, { yaw, pitch, room: 1.28, least: 34 })
      return { form: single(parts, all), parts, solid: true, pivot: view.target, view }
    }
    return { form: whole(all), parts: all, solid: true, pivot: [0, 22, 0], view: HOME }
  }
  function fly(now = false) {
    const p = plan(), W = innerWidth, H = innerHeight, small = !wide()
    on = p.parts
    swarm.become(p.form, p.pivot, { solid: p.solid, loose: p.solid ? 0.05 : 0 })
    const single = columns.classList.contains('single'), side = small || !page ? 0 : single ? right.offsetWidth : right.offsetWidth - left.offsetWidth, both = small || single || !page ? 0 : 2 * left.offsetWidth
    const sheet = small && page ? columns.offsetHeight : 0, top = small || !page ? 0 : 76, free = clamp((W - side - both) / (H - sheet - top), 0.5, 1)
    stage.fly({ ...p.view, distance: p.view.distance * H / (H - sheet - top) / (p.solid ? Math.max(free, 0.7) : free), shiftX: side / W, shiftY: (top - sheet) / H }, now)
    big()
  }

  // ---- words ------------------------------------------------------------------------------------------------

  // The large name under the shape.
  const caption = h('div.caption')
  const big = () => {
    const a = app.light, one = page === 'light' || !page
    caption.hidden = !(one && app.usable.length)
    if (caption.hidden) return
    caption.replaceChildren(h('strong', app.selected === 'all' ? 'All devices' : app.label()), h('span', a?.pattern ? a.pattern.name || 'New effect' : a?.effect ? effectTitle(a.effect) : app.selected === 'all' ? 'Each device has its own effect' : 'Mixed effects'))
  }

  const list = h('div.picker', targets(ctx)), which = h('button.which', { type: 'button', 'aria-expanded': 'false', onclick: () => open(!list.classList.contains('open')) }, h('b', 'Devices'), icon('right'))
  const open = on => { list.classList.toggle('open', on); which.setAttribute('aria-expanded', on) }
  app.on('select', () => open(false))
  const painting = live(app, 'light select state', h('div.painting'), () => app.light?.pattern ? [h('p.hint', app.painter.travel ? '' : 'Drag over the lights of the device, or over the map.'), h('button', { type: 'button', onclick: () => app.edit({ effect: (app.modes()[0] || {}).name }) }, 'Stop painting')] : null)
  const ready = kids => { const box = h('div.ready', kids), look = () => { box.hidden = !app.state.mapped }; app.on('state', look); look(); return box }
  const build = {
    light: () => [[which, list], [nothing(app), warnings(ctx), effects(ctx, { lamps: 48 }), painting, colors(ctx), painter(ctx), tuning(ctx), hint(ctx)], [applyBar(ctx)]],
    cooling: () => [[mapping(ctx), ready([channels(ctx), presets(ctx)])], [readings(ctx), ready([curveNotes(ctx)])], [applyFan(ctx)]],
    profiles: () => [null, [profiles(ctx)], []],
    themes: () => [null, [themes(ctx)], []],
    system: () => [null, [system(ctx)], []],
    about: () => [null, [about(ctx)], []],
  }
  const made = {}, left = h('aside.left.scroll'), body = h('div.body.scroll'), foot = h('footer'), right = h('aside.right', body, foot), columns = h('div.columns', left, right)
  const nav = h('nav', Object.entries(PAGES).map(([key, label]) => { const b = h('button', { type: 'button', onclick: () => go(page === key && !wide() ? '' : key) }, label); b.dataset.key = key; return b }))
  document.body.append(columns, caption, nav)

  function go(next) {
    page = next
    columns.hidden = !page
    if (page) {
      const [a, b, c] = made[page] ??= build[page]()
      left.replaceChildren(...a || []); body.replaceChildren(...b); foot.replaceChildren(...c)
      left.hidden = !a
      foot.hidden = !c.length
      columns.scrollTop = body.scrollTop = left.scrollTop = 0
      columns.classList.toggle('single', !a)
    }
    document.body.dataset.page = page
    for (const b of nav.children) b.setAttribute('aria-pressed', b.dataset.key === page)
    fly()
  }
  app.on('select', () => { if (page !== 'light' && page && wide()) go('light'); else fly() })
  app.on('state stats', () => { if (plan().form !== swarm.shape) fly(); else big() })
  app.on('light', big)
  addEventListener('resize', () => fly(true))
  show.home = () => { if (app.selected !== 'all' && page === 'light') app.select('all'); else fly() }
  addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]') && !/INPUT|TEXTAREA/.test(e.target.tagName)) { if (page && page !== 'light') go('light'); else if (app.selected !== 'all') app.select('all') } })

  // ---- what the pointer does --------------------------------------------------------------------------------

  show.touchable = (part, i) => on.includes(part) && lights.keysAt(part, i).length > 0
  show.onclick = (part, i) => {
    const q = show.pointer
    if (page === 'profiles') { const near = nearest(q); if (near) use(near) ; return }
    if (part && on.includes(part) && lights.keysAt(part, i).length) { if (page !== 'light') go('light'); burst(part); lights.choose(part, i); return }
    if (page === 'light' && app.selected !== 'all') app.select('all')
    else if (q && !cooling()) { const p = stage.onPlane(...q, camera.target.map(s => s.value), [Math.sin(camera.yaw.value), 0, Math.cos(camera.yaw.value)]); if (p) swarm.ripple(p, 0.9) }
  }
  const burst = part => { const p = show.part(part); if (p) swarm.ripple(p.at, 0.8) }
  show.paints = part => page === 'light' && lights.paints(part)
  show.onpaint = hit => {
    if (!app.light?.pattern || app.painter.travel || page !== 'light' || !hit) return false
    const i = lights.pixelAt(hit.part, hit.led)
    if (i >= 0) app.painter.paint(i)
    return i >= 0
  }
  // The points of a device tremble under the pointer, and the device says its name.
  const name = h('div.name')
  let key = null, spot = null
  const stir = list => scene.parts.forEach((p, i) => { swarm.stir[i].goal = list.includes(p.name) ? 1 : 0 })
  show.onhover = (part, i) => {
    const next = part && on.includes(part) ? lights.keysAt(part, i)[0] : null
    if (page === 'profiles') return
    if (next === key) return
    key = next
    const parts = key ? withFans(lights.partsOf(key)) : []
    stir(app.selected === key ? [] : parts)
    if (!key) return
    const f = show.frame3(parts.filter(p => on.includes(p)))
    if (!f) return
    name.textContent = app.label(key)
    spot = [f.target[0], Math.max(...parts.map(p => show.part(p).hi[1])) + 2, f.target[2]]
  }
  show.tag(name, () => spot, () => !!key && key !== app.selected && swarm.settled)
  // Rows of the list do the same from the other side.
  list.addEventListener('pointerover', e => { const row = e.target.closest('.target'), k = row && app.usable[[...list.querySelectorAll('.target')].indexOf(row)]?.[0]; if (app.selected === 'all') stir(k && k !== 'all' ? withFans(lights.partsOf(k)) : []) })
  list.addEventListener('pointerleave', () => stir([]))

  // ---- profiles ---------------------------------------------------------------------------------------------

  const labels = Array.from({ length: 24 }, (_, i) => { const el = h('button.orb', { type: 'button', onclick: () => use(clusters[i]), onpointerenter: () => { swarm.stir[i].goal = 1 }, onpointerleave: () => { swarm.stir[i].goal = 0 } }); show.tag(el, () => { const c = clusters[i]; return [c.at[0], c.at[1] - c.size * 0.72, c.at[2]] }, () => !!clusters[i] && swarm.age > 1.1); return el })
  const nearest = q => q && clusters.map(c => { const [x, y] = show.screen(c.at); return [Math.hypot(x - q[0] * innerWidth, y - q[1] * innerHeight), c] }).filter(([d]) => d < 90).sort((a, b) => a[0] - b[0])[0]?.[1]
  const use = c => { swarm.ripple(c.at, 1.6); app.request('scene', { name: c.name }) }
  const write = () => labels.forEach((el, i) => { const text = names()[i] || ''; if (el.textContent !== text) el.textContent = text })
  app.on('state', write)
  write()

  // ---- the fan curve ----------------------------------------------------------------------------------------

  const xOf = t => (t - 30) * 2 - 70, place = p => [xOf(p.temp), p.percent * 0.48, FRONT]
  const curve = () => app.fan.curve?.[app.fan.channel]
  const edits = () => cooling() && !!app.state.mapped && !!curve() && swarm.age > 1
  for (const t of [30, 40, 50, 60, 70, 80, 90, 100]) show.tag(h('span.scale', t + '°'), [xOf(t), -2.5, FRONT], () => cooling() && app.cooling !== 'none' && swarm.age > 1 && (!wide() || show.screen([xOf(t), -2.5, FRONT])[0] < innerWidth - right.offsetWidth - 20))
  const now = h('div.now'), handles = [0, 1, 2, 3, 4].map(i => {
    let held = false
    const el = h('button.handle', { type: 'button', role: 'slider', 'aria-valuemin': 32, 'aria-valuemax': 100 })
    el.onpointerdown = e => { held = true; el.setPointerCapture(e.pointerId); show.drag = {} }
    el.onpointermove = e => { const p = held && stage.onPlane(e.clientX / innerWidth, e.clientY / innerHeight, [0, 0, FRONT], [0, 0, 1]); if (p) { show.wake(); app.adjust(i, p[1] / 0.48) } }
    el.onpointerup = el.onpointercancel = () => { held = false; show.drag = null }
    el.onkeydown = e => { const d = { ArrowUp: 2, ArrowRight: 2, ArrowDown: -2, ArrowLeft: -2, PageUp: 10, PageDown: -10 }[e.key]; if (d) { e.preventDefault(); app.adjust(i, curve()[i].percent + d) } }
    show.tag(el, () => place(curve()[i]), () => edits() && !!curve()[i])
    return el
  })
  const air = () => {
    const c = app.fan.channel, line = curve(), t = app.driver(c), v = line ? app.percentAt(t, c) : null, level = app.rpm(c) != null ? clamp(app.rpm(c) / 22, 12, 100) : 30
    // Without a curve of its own the landscape is flat, at the speed the fans have.
    for (let i = 0; i < 7; i++) swarm.curve.set(line ? [line[Math.min(i, line.length - 1)].temp, line[Math.min(i, line.length - 1)].percent] : [i * 17, level], i * 2)
    swarm.hot = t ?? -99
    for (let i = 0; i < 5; i++) swarm.heat.set(heat(34 + i * 13), i * 3)
    handles.forEach((el, i) => { const p = line?.[i]; if (p) { el.replaceChildren(h('b', Math.round(p.percent) + '%')); el.setAttribute('aria-label', `Fan speed at ${p.temp}°C`); el.setAttribute('aria-valuenow', Math.round(p.percent)) } })
    now.replaceChildren(h('b', degrees(t)), h('span', [app.state.mapped ? c ? 'Case fans' : 'CPU fan' : 'CPU', app.rpm(c) != null && turns(app.rpm(c)) + ' rpm', v != null && Math.round(v) + '%'].filter(Boolean).join(', ')))
  }
  swarm.hub = [...FAN.at, 20]
  show.tag(now, FAN.at, () => cooling() && app.cooling !== 'none' && app.driver() != null && swarm.age > 1)
  app.on('fan stats state', air)
  air()

  // ---- every frame ------------------------------------------------------------------------------------------

  const dress = () => {
    const light = isLight(app.theme), bg = linear(css('--bg')), k = light ? 1 : 0.42
    Object.assign(stage.look, LOOKS[light ? 'light' : 'dark'], { accent: linear(css('--accent')), skyLow: bg.map(v => v * k), skyHigh: bg.map(v => v * k), rim: light ? bg.map(v => v * -0.1) : linear(css('--accent')).map(v => v * 0.05 + 0.02), grain: light ? 0.008 : 0.016 })
    // On paper the points are ink, and only the lights are bright.
    if (light) for (const [id, m] of Object.entries(stage.materials)) if (id !== '2' && id !== '20') m[0] = [0.075, 0.08, 0.1]
  }
  const paints = structuredClone(stage.materials)
  app.on('state', () => { Object.assign(stage.materials, structuredClone(paints)); dress() })
  dress()

  for (const [part, rpm] of [['cooler', 0], ['gpu0', 2], ['gpu1', 2], ['gpu2', 2], ...scene.parts.filter(p => /^spin:(side|floor|roof|rear)/.test(p.name)).map(p => [p.name.slice(5), 1])]) show.spin('spin:' + part, () => app.turning(rpm))
  show.own = { steps: 4, set: k => { swarm.share = 0.8 ** k } }
  let angle = 0, rate = 0, tilt = [0, 0], idle = 0
  show.ticks.push(dt => {
    // Only the shape that is shown can be touched.
    for (const p of scene.parts) stage.show(p.name, on.includes(p.name) || p.name === 'world')
    const c = app.fan.channel, speed = app.turning(c)
    rate += (whirl(speed) - rate) * Math.min(1, dt * 1.5)
    angle = (angle + rate * dt) % (2 * Math.PI)
    swarm.turn.set(turn(FAN.at, [0, 0, 1], -angle))
    swarm.wind += dt * (0.25 + speed / 1600)
    if (cooling()) { const [base, count] = scene.strips.side0, tone = heat(app.driver(c) ?? 40); for (let i = 0; i < count; i++) for (let x = 0; x < 3; x++) led[(base + i) * 3 + x] = tone[x] * 0.8 }
    swarm.sparks += ((page === 'light' && app.light?.pattern ? 0.02 : 0.22) - swarm.sparks) * Math.min(1, dt * 3)
    swarm.step(dt, show.drag || show.painting ? null : show.pointer)
    // The view leans with the pointer and drifts slowly on its own.
    if (calm.matches || show.drag || show.painting) return
    idle += dt
    const p = show.pointer, goal = [Math.sin(idle * 0.16) * 0.07 + (p ? (p[0] - 0.5) * 0.12 : 0), p ? (p[1] - 0.5) * 0.05 : 0]
    goal.forEach((v, i) => { const d = (v - tilt[i]) * Math.min(1, dt * 2); tilt[i] += d; camera[i ? 'pitch' : 'yaw'].goal += d })
  })

  const shown = () => { nav.children[1].hidden = app.cooling === 'none'; if (cooling() && app.cooling === 'none') go('light') }
  app.on('state stats', shown)
  swarm.scatter(linear(css('--accent')))
  shown()
  stage.fly({ target: [0, 25, 0], yaw: 1.3, pitch: 0.5, distance: 330 }, true)
  // The first shape waits for the font, some of them are words.
  go(page)
  document.fonts.load('300 40px Swarm')
  ctx.go = go
  ctx.swarm = swarm
}

boot({ scenes: { air: 'rig', water: 'rig-water' }, look: { ...LOOKS.dark, floor: 0, far: 1600, near: 3, fringe: 0.003, shade: 0.45 }, limits: { yaw: null, pitch: [0.02, 1.45], distance: [26, 420] }, design })
