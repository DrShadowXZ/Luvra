// Room: a room at night. The menus are on the monitor, the picture frames are profiles, the records are effects, and the wall has a dimmer and a thermostat.
import { PRESETS } from '../../shared/app.js'
import { legends, sheet } from '../../shared/art.js'
import { boot } from '../../shared/boot.js'
import { heat, linear } from '../../shared/color.js'
import { h, icon, live } from '../../shared/dom.js'
import { clamp, mix, smooth, Spring, turn } from '../../shared/math.js'
import { about, applyBar, applyFan, channels, colors, curve, curveNotes, degrees, effects, effectTitle, hint, mapping, nothing, painter, presets, profiles, readings, system, targets, themes, tuning, turns, warnings } from '../../shared/panels.js'
import { dial, outside, poster, spines } from './prints.js'

const PAGES = { '': 'Room', light: 'Light', records: 'Effects', cooling: 'Cooling', profiles: 'Profiles', themes: 'Themes', system: 'This computer', about: 'About' }
const SCREEN = [[-50.4, 136.85, -84.4], [34.4, 136.85, -84.4], [34.4, 89.15, -84.4], [-50.4, 89.15, -84.4]], SCREEN_AT = [-8, 113, -84.4]
const FRAMES = 5, RECORDS = 12, UP = [0, 1, 0]
// The time of day of each theme: light through the window and light in the room.
const TIMES = {
  Aurora: [[1.2, 4.6, 3.9], [1.7, 1.9, 2.4]],
  Iris: [[4.4, 2.2, 5.6], [2.1, 1.8, 2.5]],
  Ember: [[9, 3.4, 1.1], [2.5, 2, 1.8]],
  Glacier: [[2, 4.2, 7.4], [1.9, 2.2, 2.7]],
  Forest: [[3.6, 5.2, 2.2], [1.9, 2.2, 1.9]],
  Midnight: [[1.3, 1.5, 2.2], [0.95, 0.97, 1.15]],
  Porcelain: [[24, 23.4, 22], [9.4, 9.7, 10.4]],
  Rose: [[26, 17.6, 16.4], [9.4, 8.3, 8.5]],
  Lagoon: [[19, 23.4, 25], [8.4, 9.6, 10.2]],
}

function design(ctx) {
  const { app, stage, scene, lights, show } = ctx, { camera, colors: led } = stage
  const wide = () => innerWidth > 1000, bright = () => document.documentElement.classList.contains('light')
  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const pattern = () => app.light?.pattern
  let page = '', power = 0
  document.body.classList.add('room')

  // ---- what is on the monitor --------------------------------------------------------------------------------

  const screen = h('div.screen')
  const list = h('div.picker.scroll', { hidden: true }, targets(ctx)), chips = effects(ctx, { lamps: 28 })
  const state = () => { const a = app.light; return !app.usable.length ? '' : a?.pattern ? a.pattern.name || 'New effect' : a?.effect ? effectTitle(a.effect) : app.selected === 'all' ? 'Each device has its own effect' : 'Different effects' }
  const which = live(app, 'state stats select light', h('button.which', { type: 'button', 'aria-expanded': 'false', onclick: () => open(list.hidden) }), () => [h('span', h('b', app.usable.length ? app.label() : 'Devices'), h('small', state())), app.waiting.length ? h('em', app.waiting.length + ' not ready') : null, icon('right')])
  const open = on => { list.hidden = !on; which.setAttribute('aria-expanded', on); chips.hidden = on || !app.usable.length }
  app.on('state select', () => open(false))
  // Without a common effect there is nothing to adjust yet, so the effects get the space.
  const mixed = () => screen.classList.toggle('mixed', !!app.usable.length && !pattern() && !app.light?.effect)
  app.on('state select light', mixed)
  mixed()
  const painting = live(app, 'light select state', h('div.painting'), () => pattern() ? [h('p.hint', app.painter.travel ? '' : 'Drag across the lights in the room, or over the map.'), h('button', { type: 'button', onclick: () => app.edit({ effect: 'Direct' }) }, 'Leave painting')] : null)
  const ready = kids => { const box = h('div.ready', kids), look = () => { box.hidden = !app.state.mapped }; app.on('state', look); look(); return box }
  // Every page: its columns, then the bar at the bottom.
  const build = {
    light: () => [[[which, list, chips], [nothing(app), warnings(ctx), painting, colors(ctx), painter(ctx)], [tuning(ctx), hint(ctx)]], applyBar(ctx)],
    cooling: () => [[[mapping(ctx), ready([channels(ctx), curve(ctx, { wide: 440, high: 230 }), curveNotes(ctx)]), readings(ctx)], [ready([presets(ctx)])]], applyFan(ctx)],
    profiles: () => [[[profiles(ctx)]]],
    themes: () => [[[themes(ctx)]]],
    system: () => [[[system(ctx)]]],
    about: () => [[[about(ctx)]]],
    records: () => [[[live(app, 'state stats select light', h('div.now'), () => [h('b', state() || 'No lights'), h('small', app.usable.length ? app.label() : '')])]], applyBar(ctx)],
  }
  const dock = h('aside.dock', { hidden: true }), made = {}
  const nav = h('nav', Object.entries(PAGES).map(([key, label]) => { const b = h('button', { type: 'button', onclick: () => go(key) }, label); b.dataset.key = key; return b }))
  document.body.append(dock, nav)

  const onMonitor = (p = page) => wide() && !['', 'records', 'themes'].includes(p)
  show.pin(screen, SCREEN, () => onMonitor())
  function lay() {
    const box = onMonitor() ? screen : dock, [columns, foot] = page ? made[page] ??= build[page]() : [[], null]
    ;(box === screen ? dock : screen).replaceChildren()
    box.className = box.className.replace(/ ?page-\w+/g, '') + (page ? ' page-' + page : '')
    box.replaceChildren(h('div.columns', columns.map(c => h('div.column.scroll', c))), foot ? h('footer', foot) : '')
    dock.hidden = !page || box === screen
    screen.classList.toggle('near', false)
  }
  function go(next) {
    if (next === page && !next) return fly()
    page = next
    lay()
    open(false)
    for (const b of nav.children) b.setAttribute('aria-pressed', b.dataset.key === page)
    nav.querySelector('[aria-pressed=true]').scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    mode()
    fly()
  }

  // ---- camera ------------------------------------------------------------------------------------------------

  // Shows `at` in the middle of the free space, with `k` pixels for every centimeter there.
  function fly(now = false) {
    const W = innerWidth, H = innerHeight, small = !wide(), fit = Math.min(1, W / H / 1.25)
    const side = page === 'themes' && !small ? dock.offsetWidth : 0, sheet = small && page ? dock.offsetHeight : 0, top = small ? 48 : 52
    const free = [W - side, H - top - sheet], cy = (top + free[1] / 2) / H
    const see = (at, k, yaw, pitch) => stage.fly({ target: at, yaw, pitch, distance: H * 1.866 * fit / k, shiftX: side / W, shiftY: 2 * cy - 1 }, now)
    let away = [0, 0, 0, 0] // the chair
    if (page === '' || page === 'themes') see([-4, 74, -30], Math.min(free[0] / 415, free[1] / 300), page ? 0.92 : 0.7, page ? 0.3 : 0.4)
    else if (page === 'records') { see([-90, 44, 26], Math.min(free[0] / 84, free[1] / 78), 1.36, 0.14); away = [70, 0, -48, 1.2] }
    else {
      const k = small ? Math.min(W / 152, free[1] / 74) : page === 'profiles' ? Math.min(W / 150, free[1] / 104) : Math.min(W / 146, free[1] / 90)
      const reach = free[0] / k / 2
      let x = small ? 22 : Math.min(24, reach - 53)
      if (page === 'light' && app.selected !== 'all' && !small) {
        const parts = lights.partsOf(app.selected).map(n => show.part(n)).filter(Boolean), lo = Math.min(...parts.map(p => p.lo[0])), hi = Math.max(...parts.map(p => p.hi[0]))
        if (parts.length && hi - lo < 100) x = lo < x - reach ? Math.max(lo - 3, 36 - 2 * reach) + reach : hi > x + reach ? Math.max(x, Math.min(hi + 3, 2 * reach - 53) - reach) : x
      }
      see([x, small ? 101 : page === 'profiles' ? 138 : 107, SCREEN_AT[2]], k, small ? 0.2 : 0.045, small ? 0.16 : 0.03)
      away = [-62, 0, 16, 0.9]
      if (!small) Object.assign(screen.style, { width: Math.round(84.8 * k) + 'px', height: Math.round(47.7 * k) + 'px' })
    }
    seat.forEach((s, i) => { s.goal = away[i] + (i === 3 ? Math.round(s.value / (2 * Math.PI)) * 2 * Math.PI : 0) })
    stage.chosen = page === 'light' && app.selected !== 'all' ? scene.partIndex[lights.partsOf(app.selected)[0]] || 0 : 0
    show.limits.yaw = page === '' || page === 'themes' ? [0.03, 1.5] : page === 'records' ? [1, 1.54] : [-0.3, 0.5]
    show.limits.pitch = page === '' || page === 'themes' ? [0.06, 1.2] : [0, 0.45]
  }
  const seat = [0, 0, 0, 0].map(v => new Spring(v, 0.8))
  show.home = () => { if (page === 'light' && app.selected !== 'all') app.select('all'); else fly() }
  app.on('select', () => { if (page === 'light') fly() })
  let was = wide()
  addEventListener('resize', () => { if (was !== wide()) { was = wide(); lay() } fly(true) })
  addEventListener('keydown', e => { if (e.key === 'Escape' && page && !document.querySelector('dialog[open]')) go('') })

  // ---- lights in the room -------------------------------------------------------------------------------------

  // The ceiling shows the light strip of this computer. Without one it glows in the colors of the theme, like the shelf and the back of the monitor.
  const alias = () => { const from = lights.sources; from.strip ? from.cove = from.strip : delete from.cove }
  app.on('state stats', alias)
  alias()
  const OWN = ['cove', 'backlight', 'shelf', 'lamp']
  lights.own = name => OWN.includes(name)

  for (const [name, c] of [['spin:cooler', 0], ['spin:gpu0', 2], ['spin:gpu1', 2], ['spin:gpu2', 2], ...Object.keys(scene.partIndex).filter(n => /^spin:(side|floor|roof|rear)/.test(n)).map(n => [n, 1])]) show.spin(name, () => app.turning(c))

  // ---- pictures, records and what is on the walls ----------------------------------------------------------------

  const names = () => app.state.scenes || []
  const tracks = () => app.usable.length ? app.modes().filter(m => m.name !== 'Off').slice(0, RECORDS) : []
  const legend = () => stage.picture('atlas', sheet(2048, 2048, g => g.drawImage(sheet(1088, 384, (k, w, hh) => legends(k, 0, 0, w, hh, 'Outfit')), 0, 0, 2048, 1024)))
  let hung = null, shelved = null, shown = null
  const print = () => {
    const now = JSON.stringify([names().slice(0, FRAMES), app.state.looks])
    if (now !== hung) { hung = now; stage.patch('atlas', sheet(2048, 512, (g, w, hh) => { for (let i = 0; i < FRAMES; i++) poster(g, i * w / FRAMES, 0, w / FRAMES, hh, names()[i], app.state.looks?.[names()[i]]) }), 0, 1536) }
    const titles = tracks().map(m => effectTitle(m.name)), sign = titles.join('|')
    if (sign !== shelved) {
      shelved = sign
      stage.patch('atlas', sheet(1536, 512, g => titles.forEach((t, i) => spines(g, i * 128, 0, t, i))), 512, 1024)
      for (let i = 0; i < RECORDS; i++) stage.show('record' + i, i < titles.length)
    }
  }
  app.on('state select light', print)
  legend()
  print()
  const face = () => {
    const t = app.stats.cpu, name = app.cooling === 'control' ? PRESETS[app.fan.name][0] : t == null ? '' : 'CPU', keys = Object.keys(PRESETS), sign = [Math.round(t), name, app.theme].join()
    if (sign === shown) return
    shown = sign
    stage.patch('atlas', sheet(512, 512, g => dial(g, 512, { value: t == null ? '' : degrees(t), name, at: app.cooling === 'control' ? keys.indexOf(app.fan.name) / (keys.length - 1) : clamp((t - 30) / 65), accent: css('--accent') })), 0, 1024)
  }
  app.on('state stats fan', face)
  face()

  Promise.all([400, 700].map(w => document.fonts.load(w + ' 20px Outfit'))).then(() => { hung = shelved = shown = null; legend(); print(); face() })

  // The dimmer sets the brightness of the selected lights.
  const dims = () => !!app.light && (pattern() || app.light.effect) && app.facts().brightness
  show.dial({ part: 'dimmer', axis: [0, 0, 1], sweep: 1.5 * Math.PI, offset: 0.75 * Math.PI, get: () => dims() ? app.light.brightness : 100, set: v => { if (dims()) app.edit({ brightness: v }) }, label: () => dims() ? app.label() + ', brightness' : 'Brightness', text: () => dims() ? app.light.brightness + '%' : 'Not for this effect' })
  // The thermostat chooses how the fans run.
  const keys = Object.keys(PRESETS)
  let grab
  const stat = show.add({
    parts: ['thermostat'], label: () => app.cooling === 'control' ? 'Cooling' : '', min: 0, max: keys.length - 1, step: 1, text: v => PRESETS[keys[v]][0],
    get: () => keys.indexOf(app.fan.name), set: v => { if (keys[v] !== app.fan.name) app.pickFan(keys[v]) },
    down: q => { grab = [...q, stat.get(), false] },
    move: q => { const d = Math.round((q[0] - grab[0]) * 14 - (q[1] - grab[1]) * 10); if (d) grab[3] = true; stat.set(clamp(grab[2] + d, 0, keys.length - 1)) },
    up: () => { if (page !== 'cooling') go('cooling') },
    nudge: n => stat.set(clamp(stat.get() + n, 0, keys.length - 1)),
  })

  // What each thing in the room does.
  const window_ = () => { const p = show.pointer && stage.onPlane(...show.pointer, [-130, 0, 0], [1, 0, 0]); return !!p && p[1] > 84 && p[1] < 186 && p[2] > -34 && p[2] < 66 }
  const thing = (part, led = -1) => {
    const n = +/\d+$/.exec(part)?.[0]
    if (page === 'cooling' && /^(spin|fan|cooler|gpu)/.test(part)) return null
    const key = lights.keysAt(part, led)[0]
    if (key) return { text: app.label(key), act: () => { if (page !== 'light') go('light'); lights.choose(part, led) } }
    if (part === 'monitor') return onMonitor() ? null : { text: 'Light', act: () => go('light') }
    if (part.startsWith('frame')) { const name = names()[n]; return name ? { text: name, act: () => { if (page !== 'profiles') go('profiles'); else app.request('scene', { name }) }, hint: page === 'profiles' ? 'Use this profile' : 'Profiles' } : { text: 'Save a profile', act: () => { go('profiles'); setTimeout(() => dockOrScreen().querySelector('.keep input')?.focus({ preventScroll: true }), 900) } } }
    if (part.startsWith('record')) { const m = tracks()[n]; return m && { text: effectTitle(m.name), act: () => { if (page !== 'records') go('records'); else app.edit({ effect: m.name }) } } }
    if (part === 'player' || part === 'vinyl') return page === 'records' ? null : { text: 'Effects', act: () => go('records') }
    if (/breeze|stand/.test(part)) return app.cooling === 'none' ? null : { text: 'Cooling', act: () => go('cooling') }
    if (part === 'chair') return { text: '', act: () => { seat[3].goal += 2 * Math.PI } }
    if (part === 'thermostat' && app.cooling === 'read') return { text: 'Cooling', act: () => go('cooling') }
    if (part === 'world' && window_()) return { text: 'Themes', act: () => go('themes') }
    return null
  }
  const dockOrScreen = () => onMonitor() ? screen : dock
  const nameTag = h('div.name', h('b'), h('small'))
  let named = null, spot = null
  show.touchable = (part, led) => !!thing(part, led)
  show.onhover = (part, led) => {
    const t = part && thing(part, led)
    named = t?.text || null
    if (!named) return
    nameTag.firstChild.textContent = named; nameTag.lastChild.textContent = t.hint || ''
    const p = part === 'world' ? null : show.part(part.replace('spin:', 'fan:').replace(/^fan:(breeze|gpu\d|cooler)$/, (_, n) => n === 'breeze' ? n : n.startsWith('gpu') ? 'gpu' : 'cooler'))
    spot = p ? () => [(p.lo[0] + p.hi[0]) / 2, p.hi[1] + (part.startsWith('record') ? 3 : 1.5), (p.lo[2] + p.hi[2]) / 2] : led >= 0 ? null : () => [-130, 188, 16]
    if (!spot) { const at = [...show.pointer || [0.5, 0.5]]; spot = () => stage.onPlane(...at, SCREEN_AT, [0, 0, 1]) }
  }
  show.tag(nameTag, () => spot(), () => !!named && !show.drag && !show.painting)
  show.onclick = (part, led) => {
    const t = part && thing(part, led)
    if (t) t.act()
    else if (page === 'light' && app.selected !== 'all') app.select('all')
  }
  show.paints = part => page === 'light' && lights.paints(part)
  show.onpaint = hit => {
    const i = page === 'light' && hit ? lights.pixelAt(hit.part, hit.led) : -1
    if (i >= 0) app.painter.paint(i)
    return i >= 0
  }
  // Without fan control the thermostat is only a thermometer.
  const mode = () => {
    app.cooling === 'control' ? show.byPart.thermostat = stat : delete show.byPart.thermostat
    nav.querySelector('[data-key=cooling]').hidden = app.cooling === 'none'
    if (page === 'cooling' && app.cooling === 'none') go('')
    show.relabel()
  }

  // Values on the cooling page, next to what they belong to.
  const value = (part, text) => { const el = h('div.value'), p = show.part(part); if (p) show.tag(el, [(p.lo[0] + p.hi[0]) / 2, p.hi[1], p.hi[2] + 1], () => { const s = page === 'cooling' && wide() && text(); if (s && el.textContent !== s) el.textContent = s; return !!s }) }
  value('cooler', () => app.stats.cpu != null && [degrees(app.stats.cpu), app.rpm(0) != null && turns(app.rpm(0)) + ' rpm'].filter(Boolean).join('  '))
  value('gpu', () => app.stats.gpu != null && degrees(app.stats.gpu))

  // ---- the monitor from afar --------------------------------------------------------------------------------------

  const picture = h('canvas', { width: 1024, height: 1024 }), small = h('canvas', { width: 1024, height: 576 }), pane = h('canvas', { width: 1024, height: 448 }), pen = small.getContext('2d'), brush = pane.getContext('2d')
  stage.picture('screen', picture)
  pen.scale(4 / 3, 4 / 3)
  let drawn = 0, turn_ = 0
  // The monitor and the window take turns.
  const wallpaper = now => {
    if (now - drawn < 40) return
    drawn = now
    if (turn_++ % 2) { if (!onMonitor() || !screen.classList.contains('near')) { outside(brush, 1024, 448, app.theme, now); stage.patch('screen', pane, 0, 576) } return }
    if (onMonitor() && screen.classList.contains('near')) return
    const [bg, ink, accent] = [css('--bg'), css('--ink'), css('--accent')]
    pen.fillStyle = bg; pen.fillRect(0, 0, 768, 432)
    const n = 40, c = lights.sample(app.selected, n)
    for (let i = 0; i < n; i++) {
      const v = [0, 1, 2].map(x => Math.round(255 * Math.min(1, c[i * 3 + x]) ** (1 / 2.2))), high = 60 + 60 * Math.sin(now / 900 + i * 0.35) * Math.sin(now / 1700 + i * 0.21) + 40
      pen.fillStyle = v[0] + v[1] + v[2] < 24 ? css('--card') : `rgb(${v})`
      pen.beginPath(); pen.roundRect(44 + i * 17.1, 392 - high, 11, high, 5.5); pen.fill()
    }
    pen.fillStyle = ink; pen.textBaseline = 'top'
    pen.font = '700 58px Outfit'; pen.fillText(!app.usable.length ? 'No lights' : pattern() || app.light?.effect ? state().slice(0, 17) : 'Mixed effects', 42, 40)
    pen.font = '400 32px Outfit'; pen.globalAlpha = 0.7; pen.fillText(app.usable.length ? app.label().slice(0, 34) : 'Connect a device to begin', 44, 108); pen.globalAlpha = 1
    if (app.stats.cpu != null) { pen.textAlign = 'right'; pen.font = '700 58px Outfit'; pen.fillStyle = accent; pen.fillText(degrees(app.stats.cpu), 726, 40); pen.textAlign = 'left' }
    stage.patch('screen', small, 0, 0)
  }

  // ---- every frame --------------------------------------------------------------------------------------------------

  const dress = () => {
    const [sun, room] = TIMES[app.theme], day = bright(), back = linear(css('--bg'))
    Object.assign(stage.look, { areas: [sun, room], areaShine: 0.3, sky: day ? [0.5, 0.52, 0.56] : [0.13, 0.14, 0.19].map((v, i) => v * room[i] / 2), skyLow: back.map(v => v * (day ? 0.62 : 0.7)), skyHigh: back.map(v => v * (day ? 0.8 : 1.6)), emit: day ? 17 : 14, glow: day ? 3.6 : 3, accent: linear(css('--accent')) })
    stage.materials[4] = [back.map(v => v * (day ? 0.5 : 0.6)), 0.25, 0, 0.6, 0, 0]
    stage.materials[24] = [[0, 0, 0], 1, 0, 0, 0, day ? 5 : 2]
    stage.materials[5] = [[0.42, 0.43, 0.46], 0.35, 0, 0.5, 0, 0]
  }
  app.on('state', dress)
  dress()

  const pulls = Array.from({ length: RECORDS }, () => new Spring(0, 0.35))
  let groove = 0, spinning = 0, breeze = null
  const tint = (name, f) => { const s = scene.strips[name]; if (s) for (let i = 0; i < s[1]; i++) { const c = f(i / s[1], i); for (let x = 0; x < 3; x++) led[(s[0] + i) * 3 + x] = c[x] } }
  show.spin('spin:breeze', () => app.turning(1), () => breeze)
  show.ticks.unshift((dt, now) => {
    const at = show.part('breeze').at
    breeze = turn(at, UP, 0.35 * Math.sin(now / 2600) * (app.cooling === 'none' ? 0 : 1))
    stage.move('breeze', breeze)
  })
  show.ticks.push((dt, now) => {
    power = Math.min(4, power + dt)
    // One light after another comes on.
    if (power < 3.2) Object.values(scene.strips).forEach(([base, n], i) => { const k = smooth((power - 0.4 - i * 0.07) / 0.5); for (let j = base * 3; j < (base + n) * 3; j++) led[j] *= k })
    const on = smooth((power - 0.5) / 1.2), a = linear(css('--accent')), b = linear(css('--accent2')), day = bright()
    const two = (t, k) => a.map((v, x) => mix(v, b[x], t) * k * on)
    if (!lights.sources.cove) tint('cove', t => two(0.5 + 0.5 * Math.sin(t * 5 + now / 4000), day ? 0.3 : 0.4))
    tint('backlight', t => two(t, 0.55))
    tint('shelf', t => two(1 - t, 0.9))
    tint('lamp', () => (day ? [0.12, 0.08, 0.05] : [0.9, 0.5, 0.2]).map(v => v * on * 0.8))

    for (const s of seat) s.step(dt)
    stage.move('chair', turn(show.part('chair').at, UP, seat[3].value, seat.slice(0, 3).map(s => s.value)))
    // The record of the current effect stands out, and the player turns while the effect moves.
    const list = tracks(), playing = pattern() ? -1 : list.findIndex(m => m.name === app.light?.effect), over = show.hoverPart?.startsWith('record') ? +show.hoverPart.slice(6) : -1
    pulls.forEach((s, i) => { s.goal = i === playing ? 7 : i === over ? 3.2 : 0; s.step(dt); if (i < list.length) stage.move('record' + i, turn([0, 0, 0], UP, 0, [s.value, 0, 0])) })
    const moving = app.light && (pattern() ? app.painter.travel || pattern().frames?.length > 1 : app.light.effect && !['Direct', 'Static', 'Off'].includes(app.light.effect))
    spinning += ((moving ? 3.5 : 0) - spinning) * Math.min(1, dt * 1.2)
    groove = (groove + dt * spinning) % (2 * Math.PI)
    stage.move('vinyl', turn(show.part('vinyl').at, UP, -groove))
    // The menus light up when the camera is in front of the monitor.
    if (onMonitor()) screen.classList.toggle('near', Math.abs(camera.yaw.value) < 0.75 && camera.distance.value < camera.distance.goal * 1.25 && Math.abs(camera.target[2].value - SCREEN_AT[2]) < 22)
    wallpaper(now)
  })

  // ---- start ------------------------------------------------------------------------------------------------------------

  app.on('state stats', mode)
  mode()
  stage.fly({ target: [-4, 60, -30], yaw: 1.25, pitch: 0.75, distance: 900, shiftX: 0, shiftY: 0 }, true)
  go(page)
  fly()
  ctx.go = go
}

boot({ scenes: { air: 'room', water: 'room-water' }, look: { floor: -12, areas: [[1, 1, 1], [1, 1, 1]], far: 2000, fog: [600, 1500], ripple: 0 }, limits: { yaw: [0.03, 1.5], pitch: [0.06, 1.2], distance: [70, 1100] }, design })
