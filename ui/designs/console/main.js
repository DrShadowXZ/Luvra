// Console: a piece of studio hardware. Dials, pads, faders and keys do the work, and a display shows what they do.
import { PRESETS, SWATCHES, isLight } from '../../shared/app.js'
import { sheet } from '../../shared/art.js'
import { boot } from '../../shared/boot.js'
import { fromHsv, heat, linear, toHsv } from '../../shared/color.js'
import { h, icon, live } from '../../shared/dom.js'
import { hueRing } from '../../shared/light.js'
import { clamp, mix, smooth, Spring, turn } from '../../shared/math.js'
import { about, applyBar, applyFan, channels, colors, curve, curveNotes, degrees, effects, effectTitle, hint, mapping, more, nothing, painter, presets, profiles, system, targets, themes, turns, warnings } from '../../shared/panels.js'
import { clockPhase } from '../../shared/pulse.js'

const PLATE = [66, 41.2], PRINT = 2640 // size of the faceplate and the width of its printed picture in pixels
const LCD = { x0: -5.5, x1: 12.3, z0: -17.5, z1: -7.3, y: 0.16 }
const PADS = 16, KNOBS = 11, FADERS = 5
const NAMES = Object.keys(PRESETS)
const PAGES = { light: 'Effects', devices: 'Devices', cooling: 'Cooling', profiles: 'Profiles', themes: 'Themes', system: 'This computer', about: 'About' }
const KINDS = { 0: 'Board', 1: 'Memory', 2: 'Graphics', 3: 'Cooler', 4: 'Strip', 5: 'Keyboard', 6: 'Mouse', 7: 'Mat', 8: 'Headset', 9: 'Stand', 12: 'Speakers', 18: 'Keypad' }
const INKS = ['Red', 'Orange', 'Yellow', 'Green', 'Teal', 'Blue', 'Violet', 'Pink']
const LOOKS = {
  dark: { areas: [[4.4, 4.4, 4.8], [2.8, 2.8, 3.3], [2.8, 2.8, 3.3]], areaShine: 0.5, sky: [0.13, 0.13, 0.17], glow: 3.2, emit: 16 },
  light: { areas: [[3.4, 3.4, 3.5], [2.6, 2.6, 2.8], [2.6, 2.6, 2.8]], areaShine: 0.4, sky: [0.24, 0.25, 0.28], glow: 2, emit: 9 },
}
const range = n => Array.from({ length: n }, (_, i) => i)

function design(ctx) {
  const { app, stage, scene, lights, pulse, show } = ctx
  const strip = name => scene.strips[name][0], css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const wide = () => innerWidth > 760
  let page = '', power = 0
  document.body.classList.add('console')
  lights.own = () => true

  // ---- what the keys stand for -------------------------------------------------------------------

  // The most useful devices get a key of their own. The rest is one press away on the display.
  const RANK = { 2: 4, 5: 5, 6: 6, 4: 7, 8: 8, 7: 10, 12: 11, 3: 2 }
  let keys = [], pads = []
  const assign = () => {
    const list = []
    for (const [key, , t] of app.usable) {
      if (key === 'all') { list.push({ key, name: 'All', rank: 0 }); continue }
      if (key === 'ram') { list.push({ key, name: 'Memory', rank: 1 }); continue }
      const [i, j] = key.replace('z', '').split('_').map(Number), device = app.devices[i], zones = app.usable.filter(u => u[0].startsWith(`z${i}_`)).length
      if (key[0] === 'z') { if (device.type === 0 && zones > 1) { const { name } = device.zones[j]; list.push({ key, name, rank: /cpu|cooler/i.test(name) ? 2 : /fan|case/i.test(name) ? 3 : 9 }) } continue }
      if (device.type === 0 && zones > 1 || device.type === 1 && app.target('ram')) continue
      list.push({ key, name: KINDS[device.type] || device.name, rank: RANK[device.type] ?? (device.type ? 12 : 9) })
    }
    list.sort((a, b) => a.rank - b.rank)
    keys = list.length > 8 ? [...list.slice(0, 7), { key: '', name: 'More' }] : list
    const modes = app.modes().map(m => ({ id: m.name, name: effectTitle(m.name), look: () => ({ ...app.light, effect: m.name, pattern: null, led: 0, brightness: 100, speed: Math.max(35, app.light.speed), direction: app.light.direction || (m.flags & 2 ? 1 : 0), random: false }), press: () => app.edit({ effect: m.name }) }))
    const own = app.capacity() ? [...app.library.map(({ item }) => ({ id: 'p:' + item.name, name: item.name, look: () => ({ effect: 'Direct', color: item.pixels[0], brightness: 100, speed: item.rate ?? 50, direction: 0, pattern: item }), press: () => app.painter.open(item, true) })), { id: 'paint', name: 'Paint your own', press: () => { app.painter.open(null, true); go('light') } }] : []
    pads = [...modes, ...own]
    if (pads.length > PADS) pads = [...modes.slice(0, PADS - 1 - Math.min(own.length, 3)), ...own.slice(-3), { id: 'more', name: 'All effects', press: () => go('light') }]
    // Rows that no effect needs hold colors.
    const free = PADS - Math.ceil(pads.length / 4) * 4
    if (app.usable.length) for (let i = 0; i < Math.min(free, INKS.length); i++) pads[PADS - Math.min(free, INKS.length) + i] = { id: 'ink' + i, color: SWATCHES[i], name: INKS[i], press: () => tinted() || !app.light?.effect ? app.edit({ color: SWATCHES[i] }) : app.edit({ effect: 'Direct', color: SWATCHES[i] }) }
    range(8).forEach(i => stage.show('device' + i, i < keys.length))
    ;[...range(FADERS).map(i => 'fader' + i), 'preset', 'toggle', 'spin:fan'].forEach(name => stage.show(name, app.cooling !== 'none'))
  }
  const padOn = p => {
    if (p.color) return tinted() && ink() === p.color
    const a = app.light?.pattern
    return a ? p.id === (pads.some(q => q.id === 'p:' + a.name) ? 'p:' + a.name : 'paint') : p.id === app.light?.effect
  }

  // ---- color -------------------------------------------------------------------------------------

  let hsv = [0, 1, 1]
  const facts = () => app.light?.effect ? app.facts() : null
  const tinted = () => !!facts() && (facts().color || !!app.light.pattern && !app.painter.travel)
  const ink = () => app.light?.pattern ? app.painter.ink : app.light?.color || '#ffffff'
  const read = () => { if (fromHsv(...hsv) !== ink()) { const next = toHsv(ink()); if (next[1] < 0.01 || next[2] < 0.01) next[0] = hsv[0]; hsv = next } return hsv }
  const put = (k, v) => { if (!tinted()) return; read(); hsv[k] = v; if (!k) { if (hsv[1] < 0.02) hsv[1] = 1; if (hsv[2] < 0.02) hsv[2] = 1 } app.edit({ color: fromHsv(...hsv) }) }

  // ---- dials --------------------------------------------------------------------------------------

  const NO = 'Not used by this effect'
  show.dial({ part: 'hue', min: 0, max: 360, step: 1, endless: true, sweep: 2 * Math.PI, get: () => read()[0] * 360, set: v => put(0, v / 360 % 1), label: 'Hue', text: () => tinted() ? ink().toUpperCase() : NO })
  const DIALS = [
    { name: 'Brightness', get: () => app.light?.brightness ?? 0, set: v => app.edit({ brightness: v }), on: () => !!facts()?.brightness },
    { name: 'Speed', get: () => app.light?.speed ?? 0, set: v => app.edit({ speed: v }), on: () => !!facts()?.speed },
    { name: 'Saturation', get: () => read()[1] * 100, set: v => put(1, v / 100), on: tinted },
    { name: 'Shade', get: () => read()[2] * 100, set: v => put(2, v / 100), on: tinted },
  ]
  DIALS.forEach((d, i) => show.dial({ part: 'dial' + i, sweep: 1.5 * Math.PI, offset: 0.75 * Math.PI, get: d.get, set: v => { if (d.on()) d.set(v) }, label: d.name, text: () => d.on() ? Math.round(d.get()) + '%' : NO, meter: () => d.on() ? d.get() / 100 : 0 }))
  const scenes = () => app.state.scenes || []

  // ---- keys and pads ------------------------------------------------------------------------------

  range(8).forEach(i => show.button({ part: 'device' + i, label: () => keys[i] ? keys[i].key ? app.label(keys[i].key) : 'All devices' : '', text: () => '', press: () => { const k = keys[i]; if (k) k.key ? app.select(k.key) : go('devices') } }))
  range(PADS).forEach(i => show.button({ part: 'pad' + i, sink: [0, -0.3, 0], label: () => pads[i]?.name || '', text: () => '', press: () => pads[i]?.press() }))
  range(6).forEach(i => show.button({ part: 'memory' + i, sink: [0, -0.25, 0], label: () => { const n = scenes(); return n[i] || (i === n.length ? 'Save a profile' : '') }, text: () => '', press: () => { const n = scenes(); if (n[i]) app.request('scene', { name: n[i] }); else if (i === n.length) go('profiles') } }))

  // One key saves lighting and cooling. The app answers one request at a time, so the fans follow after the lights.
  let fanNext = false
  const lit = () => Object.keys(app.drafts).length > 0, cooled = () => app.cooling === 'control' && app.fanChanged
  const commit = () => {
    if (!lit() && !cooled()) return app.note('Everything is saved already.')
    fanNext = lit() && cooled()
    lit() ? app.apply() : app.applyFan()
  }
  app.on('busy', () => { if (!app.busy && fanNext) { fanNext = false; if (cooled()) app.applyFan() } })
  show.button({ part: 'preview', label: 'Live preview', text: () => app.live ? 'On' : 'Off', press: () => app.setLive(!app.live) })
  show.button({ part: 'restore', label: 'Undo changes', text: () => '', press: () => { app.pickFan(app.state.running ? app.state.selected in PRESETS ? app.state.selected : 'Luma' : 'Default'); if (lit() || app.preview) app.restore() } })
  show.button({ part: 'apply', label: 'Apply', text: () => lit() || cooled() ? 'Save the changes' : 'Everything is saved', press: commit })

  // ---- cooling ------------------------------------------------------------------------------------

  const fans = () => app.cooling === 'control', LOCKED = () => app.cooling === 'none' ? 'No fan control on this computer' : 'Map the fans first'
  const points = channel => { const c = app.fan.curve?.[channel]; return c?.length > FADERS ? c : app.state.graphs?.Quiet?.[channel] || [] }
  const level = i => app.fan.name === 'Max' ? 100 : app.fan.curve?.[app.fan.channel]?.length > FADERS ? app.fan.curve[app.fan.channel][i].percent : 32
  range(FADERS).forEach(i => show.slider({ part: 'fader' + i, travel: [0, 0, -9.2], rest: 66, min: 32, max: 100, step: 1, get: () => level(i), set: v => { if (fans()) app.adjust(i, v) },
    label: () => `${app.fan.channel ? 'Case fans' : 'CPU fan'} at ${points(app.fan.channel)[i]?.temp ?? 0} °C`, text: () => fans() ? level(i) + '%' : LOCKED(), meter: () => fans() ? level(i) / 100 : 0 }))
  show.dial({ part: 'preset', min: 0, max: NAMES.length - 1, step: 1, sweep: 2 * Math.PI / 3, offset: Math.PI / 3, get: () => Math.max(0, NAMES.indexOf(app.fan.name)), set: v => { if (fans() && NAMES[v] !== app.fan.name) app.pickFan(NAMES[v]) }, label: 'Cooling', text: () => fans() ? PRESETS[app.fan.name]?.[0] : LOCKED() })
  // The lever tips toward the fans that the faders set.
  const lever = new Spring(0, 0.1)
  show.add({ parts: ['toggle'], cursor: 'pointer', label: 'Faders set', text: () => fans() ? app.fan.channel ? 'Case fans' : 'CPU fan' : LOCKED(), press: () => { if (fans()) app.pickChannel(1 - app.fan.channel) }, down: () => { if (fans()) app.pickChannel(1 - app.fan.channel) },
    animate: dt => { lever.goal = app.fan.channel ? 0.42 : -0.42; lever.step(dt); stage.move('toggle', turn([16, 0.2, 10], [1, 0, 0], lever.value)) } })
  const speed = () => app.rpm(app.fan.channel) ?? app.stats.fans?.find(f => f[2] > 0)?.[2] ?? 0
  show.spin('spin:fan', () => app.turning(app.fan.channel))

  // ---- what is printed on the plate ----------------------------------------------------------------

  const print = () => {
    const light = isLight(app.theme), dark = light ? '#15171b' : '#e9edf5', dim = light ? '#15171b8c' : '#e9edf573', scale = PRINT / PLATE[0]
    stage.picture('atlas', sheet(PRINT, Math.round(PLATE[1] * scale), g => {
      g.scale(scale, scale)
      g.translate(PLATE[0] / 2, PLATE[1] / 2)
      g.textBaseline = 'middle'
      const text = (s, x, z, { size = 0.8, align = 'center', on = true, bold = false, max = 99 } = {}) => {
        g.font = `${bold ? 700 : 400} ${size}px Legend`
        const fit = max / g.measureText(s).width
        if (fit < 1) g.font = g.font.replace(/[\d.]+px/, size * Math.max(0.84, fit) + 'px')
        g.textAlign = align
        g.fillStyle = on ? dark : dim
        if (g.measureText(s).width > max) { while (s.length > 2 && g.measureText(s + '…').width > max) s = s.slice(0, -1).trimEnd(); s += '…' }
        g.fillText(s, x, z)
      }
      const line = (x0, z0, x1, z1) => { g.strokeStyle = dim; g.lineWidth = 0.05; g.beginPath(); g.moveTo(x0, z0); g.lineTo(x1, z1); g.stroke() }
      keys.forEach((k, i) => {
        const x = -29.4 + 2.83 * i, words = k.name.split(' '), first = words.length > 1 && words[0].length < 9 ? words[0] : k.name, on = k.key ? k.key === app.selected : !keys.some(q => q.key === app.selected)
        text(first, x, -14.25, { size: 0.74, max: 2.75, bold: on })
        if (first !== k.name) text(words.slice(1).join(' '), x, -13.45, { size: 0.74, max: 2.75, bold: on })
      })
      text('Hue', -31, 6.2, { align: 'left', on: tinted() })
      DIALS.forEach((d, i) => {
        const x = -28 + 5.75 * i, on = d.on()
        text(d.name, x, 18.75, { size: 0.9, on })
        for (const a of [-225, 45]) line(x + Math.cos(a * Math.PI / 180) * 2.95, 15.2 + Math.sin(a * Math.PI / 180) * 2.95, x + Math.cos(a * Math.PI / 180) * 3.3, 15.2 + Math.sin(a * Math.PI / 180) * 3.3)
      })
      const names = scenes()
      range(6).forEach(i => { if (names[i] || i === names.length) text(names[i] || 'Save…', -28.6 + 3.7 * i, 11.55, { size: 0.72, max: 3.5, on: !!names[i] }) })
      text(app.label(), -5.45, 18.1, { align: 'left', size: 0.9, on: !!app.light })
      if (app.light?.pattern) text('Drag across the lights to paint', 30.4, 18.1, { align: 'right', size: 0.8 })
      if (app.cooling === 'control') {
        points(app.fan.channel).slice(0, FADERS).forEach((p, i) => text(p.temp + '°', 17 + 3.35 * i, -4.35))
        text(app.fan.channel ? 'Case fan curve' : 'CPU fan curve', 16.1, -18.7, { align: 'left', size: 0.9 })
        ;[[-4.35, -1.95, 'right'], [-3.0, -3.55, 'right'], [-0.75, -4.65, 'right'], [0.75, -4.65, 'left'], [3.0, -3.55, 'left'], [3.4, -2.8, 'left']].forEach(([x, z, align], i) => text(PRESETS[NAMES[i]][0], 19.6 + x, 3.4 + z, { align, size: 0.72, bold: NAMES[i] === app.fan.name }))
        text('CPU', 16, 7.9, { size: 0.72, bold: !app.fan.channel }); text('Case', 16, 12.2, { size: 0.72, bold: !!app.fan.channel })
      } else text(app.cooling === 'none' ? 'No fan control on this computer' : 'Fan speeds are read only until the fans are mapped', 23.7, -18.7, { size: 0.8, on: false })
      ;['Preview', 'Undo', 'Apply'].forEach((s, i) => text(s, 20.9 + 4.45 * i, 13.05, { size: 0.8 }))
      text('Luvra', 31.2, 19.35, { align: 'right', size: 1.05, bold: true })
    }))
  }
  let printed = ''
  const reprint = () => {
    const sign = JSON.stringify([app.theme, app.selected, keys, tinted(), DIALS.map(d => d.on()), scenes(), !!app.light?.pattern, app.cooling, app.fan.channel, app.fan.name, points(app.fan.channel).map(p => p.temp)])
    if (sign === printed) return
    printed = sign
    print()
  }

  // ---- names on the pads -----------------------------------------------------------------------------

  // The lower part of each pad is a small dark label.
  const caps = range(PADS).map(() => h('span')), grid = h('div.caps', { 'aria-hidden': 'true' }, caps)
  const flat = (x0, z0, x1, z1, y) => [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]]
  show.pin(grid, flat(-5.55, -5.15, 12.65, 11.25, 0.75))
  const cap = () => caps.forEach((el, i) => { el.textContent = pads[i]?.color ? '' : pads[i]?.name || ''; el.classList.toggle('on', !!pads[i] && padOn(pads[i])) })
  const rpm = h('div.rpm')
  show.pin(rpm, flat(24.6, 6.75, 32.2, 8.05, 0.02), () => app.cooling !== 'none')

  // ---- display -----------------------------------------------------------------------------------------

  const soft = (key, label) => h('button', { type: 'button', onclick: () => go(key) }, label)
  const top = live(app, 'state stats select', h('div.top'), () => [h('b', app.usable.length ? app.label() : 'No device ready'), h('span', [app.stats.cpu != null && 'CPU ' + degrees(app.stats.cpu), app.stats.gpu != null && 'GPU ' + degrees(app.stats.gpu)].filter(Boolean).join('  '))])
  const state = live(app, 'state select light', h('div.now'), () => {
    const a = app.light
    if (!app.usable.length) return [h('strong', app.waiting.length ? 'Not ready yet' : 'No lights found'), h('p', app.waiting[0]?.reason || 'Connect a device and scan again.')]
    const f = facts(), said = a?.effect && [f.brightness && `Brightness ${a.brightness}%`, f.speed && `Speed ${app.light.pattern?.rate ?? a.speed}%`, tinted() && ink().toUpperCase()].filter(Boolean)
    return [h('strong', !a?.effect ? app.selected === 'all' ? 'Mixed effects' : 'Different effects' : a.pattern ? a.pattern.name || 'Painted effect' : effectTitle(a.effect)), h('p', said ? said.join('   ') : 'Press a pad to use one effect everywhere.')]
  })
  const dial = h('div.reads', { hidden: true }, h('span'), h('b'), h('i'))
  const pages = () => app.usable.length ? [soft('light', 'Effects'), h('button', { type: 'button', class: app.waiting.length ? 'warn' : '', onclick: () => go('devices') }, app.waiting.length ? app.waiting.length + ' not ready' : 'Devices'), app.cooling !== 'none' && soft('cooling', 'Cooling'), soft('profiles', 'Profiles'), soft('themes', 'More')] : [h('button', { type: 'button', onclick: () => app.request('scan') }, 'Scan again'), soft('devices', 'Details'), soft('system', 'This computer')]
  const softs = live(app, 'state stats', h('div.softs'), pages)
  document.body.append(live(app, 'state stats', h('nav.lower'), pages))
  const home = h('div.lcd.home', top, h('div.mid', state, dial), softs)

  const body = h('div.body.scroll'), foot = h('footer'), menu = h('nav'), title = h('h2')
  const deep = h('div.lcd.deep', h('aside', h('button.back', { type: 'button', onclick: () => go('') }, icon('left'), 'Back'), menu), h('main', h('header', title), body, foot))
  menu.append(...Object.entries(PAGES).map(([key, label]) => { const b = h('button', { type: 'button', onclick: () => go(key) }, label); b.dataset.key = key; return b }))
  const paint = live(app, 'light select state', h('div.painting'), () => app.light?.pattern ? h('button', { type: 'button', onclick: () => app.edit({ effect: 'Direct' }) }, 'Leave painting') : null)
  const chips = effects(ctx), made = {}
  const shape = () => { chips.hidden = !!app.light?.pattern || !app.usable.length }
  app.on('state select light', shape)
  shape()
  const build = {
    light: () => [[h('div.two', h('div', nothing(app), chips, painter(ctx)), h('div', warnings(ctx), colors(ctx), more(ctx), hint(ctx), paint))], [applyBar(ctx)]],
    devices: () => [[nothing(app), targets(ctx)], []],
    cooling: () => [[mapping(ctx), h('div.two', h('div', channels(ctx), curve(ctx, { wide: 560, high: 290 }), curveNotes(ctx)), presets(ctx))], [applyFan(ctx)]],
    profiles: () => [[profiles(ctx)], []],
    themes: () => [[themes(ctx)], []],
    system: () => [[system(ctx)], []],
    about: () => [[about(ctx)], []],
  }
  show.pin(home, flat(LCD.x0, LCD.z0, LCD.x1, LCD.z1, LCD.y), () => !page)
  const pinned = show.pin(deep, flat(LCD.x0, LCD.z0, LCD.x1, LCD.z1, LCD.y), () => !!page && wide())
  const sheetBox = h('div.sheet', { hidden: true })
  document.body.append(sheetBox)

  // ---- camera --------------------------------------------------------------------------------------------

  const half = Math.tan(stage.look.fov * Math.PI / 360)
  const HOME = () => {
    const a = innerWidth / innerHeight
    if (!wide()) return { target: [3.4, 0, -0.4], yaw: 0, pitch: 1.4, distance: Math.max(9.9 / half / a, 19.5 / half) }
    return { target: [0, 0, 0.7], yaw: 0, pitch: 1.2, distance: Math.max(37.6 / half / a, 21.4 / half) }
  }
  // Pixels per unit of the plate for a camera distance.
  const unitSize = d => innerHeight / (2 * half * d)
  const LEAN = () => {
    const w = Math.min(innerWidth * 0.94, innerHeight * 0.93 * 1.745)
    return { target: [(LCD.x0 + LCD.x1) / 2, 0, (LCD.z0 + LCD.z1) / 2], yaw: 0, pitch: 1.52, distance: innerHeight * 17.8 / (2 * half * w) }
  }
  const measure = () => {
    const near = LEAN(), u = unitSize(HOME().distance), size = (el, w, hh) => { el.style.width = Math.round(w) + 'px'; el.style.height = Math.round(hh) + 'px' }
    size(home, 17.8 * u, 10.2 * u); home.style.fontSize = 17.8 * u / 25 + 'px'
    size(grid, 18.2 * u, 16.4 * u); grid.style.fontSize = Math.max(8, u * 0.72) + 'px'
    size(rpm, 7.6 * u, 1.3 * u); rpm.style.fontSize = u * 0.86 + 'px'
    const w = Math.min(1180, 17.8 * unitSize(near.distance))
    if (wide()) size(deep, w, w / 1.745); else deep.style.width = deep.style.height = ''
  }
  // Pages sit on the display. In a small window they fill the window instead.
  const place = () => {
    show.pins = show.pins.filter(p => p !== pinned)
    sheetBox.hidden = wide() || !page
    if (wide()) { show.pins.push(pinned); if (deep.parentNode !== show.layer) show.layer.append(deep) }
    else { deep.style.transform = ''; deep.hidden = false; if (deep.parentNode !== sheetBox) sheetBox.append(deep) }
  }
  let tilt = [0, 0], goal = HOME()
  const fly = now => { goal = page && wide() ? LEAN() : HOME(); stage.fly({ ...goal, shiftX: 0, shiftY: 0 }, now) }
  function go(next) {
    page = next
    document.body.classList.toggle('deep', !!page)
    if (page) {
      const [main, bottom] = made[page] ??= build[page]()
      body.replaceChildren(...main); foot.replaceChildren(...bottom)
      body.scrollTop = 0
      foot.hidden = !bottom.length
      title.textContent = PAGES[page]
      for (const b of menu.children) b.setAttribute('aria-pressed', b.dataset.key === page)
    }
    place()
    fly()
  }
  addEventListener('resize', () => { measure(); place(); fly(true) })
  addEventListener('keydown', e => { if (e.key === 'Escape' && page && !document.querySelector('dialog[open]')) go('') })
  show.home = () => go('')
  show.onclick = (part, led) => {
    const at = led - strip('ring')
    if (at >= 0 && at < 48) put(0, at / 48)
    else if (page && !part?.startsWith('pad')) go('')
  }
  // While an effect is painted, the row of lights is the canvas.
  show.onpaint = hit => {
    const at = (hit?.led ?? -1) - strip('bar'), p = app.light?.pattern
    if (!p || p.motion === 'Travel' || at < 0 || at >= 32) return false
    app.painter.paint(Math.floor(at * p.pixels.length / 32))
    return true
  }

  // ---- finish ---------------------------------------------------------------------------------------------

  const dress = () => {
    const light = isLight(app.theme), l = LOOKS[light ? 'light' : 'dark'], card = linear(css('--card')), bg = linear(css('--bg')), top = Math.max(...bg)
    Object.assign(stage.look, l, { accent: linear(css('--accent')), skyLow: bg.map(v => v * 0.8), skyHigh: bg.map(v => v * 1.4 + (light ? 0 : 0.006)) })
    const plate = light ? card.map(v => 0.62 * mix(1, v, 0.8)) : card.map(v => v * 1.25 + 0.024)
    stage.materials[0] = [plate, 0.42, light ? 0 : 0.3, 0.5, 0, 0]
    stage.materials[16] = [plate.map(v => v * (light ? 1.08 : 1.5)), 0.4, light ? 0 : 0.2, 0.5, 0, 0]
    stage.materials[10] = [bg.map(v => light ? v * 0.6 : v / top * 0.05), 0.7, 0, 0.3, 0, 0]
    stage.materials[13] = [linear(css('--accent')), 0.4, 0, 0.5, 0, 0]
    stage.materials[5] = [light ? [0.02, 0.02, 0.022] : [0.16, 0.165, 0.18], 0.35, 0, 0.5, 0, 0]
  }
  const refresh = () => { assign(); cap(); reprint(); show.relabel() }
  app.on('state', () => { dress(); refresh() })
  app.on('stats select light', refresh)
  app.on('fan', reprint)
  app.on('stats fan state', () => { rpm.textContent = speed() ? turns(speed()) + ' rpm' : '' })

  // ---- every frame -------------------------------------------------------------------------------------------

  const { colors: led } = stage
  const set = (i, r, g, b) => { led[i * 3] = r; led[i * 3 + 1] = g; led[i * 3 + 2] = b }
  const copy = (base, from, n, k = 1) => { for (let i = 0; i < n * 3; i++) led[base * 3 + i] = from[i] * k }
  let shown = null, glow = range(PADS).map(() => 0)
  show.ticks.push((dt, now) => {
    power = Math.min(4, power + dt)
    const on = i => smooth((power - 0.5 - i * 0.05) / 0.5), white = isLight(app.theme) ? 0.5 : 0.34, accent = stage.look.accent
    led.fill(0)
    if (tinted()) hueRing(led, strip('ring'), 48, read()[0], on(0))
    else if (app.light) copy(strip('ring'), lights.sample(app.selected, 48, true), 48, 0.7 * on(0))

    // The rings around the dials, the last LED fading in.
    DIALS.forEach((d, i) => {
      if (!d.on()) return
      const v = d.get() / 100 * (KNOBS - 1), [r, g, b] = i === 2 || i === 3 ? linear(ink()).map(c => mix(c, 0.4, 0.25)) : [0.75, 0.78, 0.85]
      for (let k = 0; k < KNOBS; k++) { const a = Math.max(0.03, clamp(v - k + 1)) * 0.6 * on(2 + i); set(strip('knob' + i) + k, r * a, g * a, b * a) }
    })
    pads.forEach((p, i) => {
      const want = padOn(p) ? 1 : show.hoverPart === 'pad' + i ? 0.6 : 0.2
      glow[i] += (want - glow[i]) * Math.min(1, dt * 9)
      if (p.color) { const c = linear(p.color); for (let k = 0; k < 8; k++) set(strip('pad' + i) + k, ...c.map(v => v * (0.25 + glow[i] * 0.75) * on(4 + i))); return }
      if (padOn(p) && app.light) return copy(strip('pad' + i), lights.sample(app.selected, 8), 8, on(4 + i))
      if (!p.look || !app.light) { const a = glow[i] * 0.35 * on(4 + i); for (let k = 0; k < 8; k++) set(strip('pad' + i) + k, a, a, a * 1.1); return }
      const action = p.look()
      pulse.simulate(action, 8, clockPhase(action, now / 1000))
      copy(strip('pad' + i), pulse.spread(8, 8), 8, glow[i] * on(4 + i))
    })
    if (app.light) copy(strip('bar'), lights.sample(app.selected, 32), 32, on(10))
    keys.forEach((k, i) => {
      const chosen = k.key ? k.key === app.selected : !keys.some(q => q.key === app.selected), c = k.key ? lights.tint(k.key) : [0.6, 0.6, 0.65], a = (chosen ? 1 : 0.22) * on(i)
      set(strip('devices') + i, ...c.map(v => (v ** 2.2 + 0.02) * a))
    })
    scenes().slice(0, 6).forEach((_, i) => set(strip('memory') + i, ...accent.map(v => v * 0.5 * on(6 + i))))
    if (fans()) {
      const temp = app.driver() ?? 0, line = points(app.fan.channel).slice(0, FADERS), near = line.reduce((best, p, i) => Math.abs(p.temp - temp) < Math.abs(line[best].temp - temp) ? i : best, 0)
      for (let i = 0; i < FADERS; i++) {
        if (!app.fan.curve) break
        const v = (level(i) - 32) / 68 * 11 + 1
        for (let k = 0; k < 12; k++) { const a = clamp(v - k) * (i === near ? 0.9 : 0.3) * on(8 + i); set(strip('level' + i) + k, accent[0] * a, accent[1] * a, accent[2] * a) }
      }
      const chosen = NAMES.indexOf(app.fan.name)
      for (let i = 0; i < NAMES.length; i++) { const a = i === chosen ? 1 : 0.05; set(strip('preset') + i, ...accent.map(v => v * a * on(12))) }
    }
    if (app.cooling !== 'none') {
      const tint = heat(app.driver(app.fan.channel) ?? 45)
      for (let i = 0; i < 16; i++) set(strip('fan') + i, ...tint.map(v => v * 0.8 * on(13)))
    }
    const lamp = strip('lamps'), beat = 0.55 + 0.45 * Math.sin(now / 260), dirty = lit() || cooled()
    if (app.live) set(lamp, ...accent.map(v => v * on(14)))
    if (dirty || app.preview) set(lamp + 1, white, white, white)
    if (dirty) set(lamp + 2, ...accent.map(v => v * 1.6 * beat))

    // The display shows the value of whatever is being touched.
    const c = page ? null : show.drag || show.held || show.shown, name = c && (typeof c.label === 'function' ? c.label() : c.label)
    if (name) {
      const value = c.text ? c.text(c.get?.()) : '', sign = name + '|' + value
      if (sign !== shown) { dial.children[0].textContent = value ? name : ''; dial.children[1].textContent = value || name; dial.classList.toggle('words', !/\d/.test(value)); shown = sign }
      dial.children[2].style.setProperty('--v', c.meter ? c.meter() : 0)
    } else shown = null
    if (dial.hidden !== !name) { dial.hidden = !name; state.hidden = !!name }

    // The plate leans a little with the pointer.
    const [x, y] = show.pointer && !page && !show.drag && !matchMedia('(prefers-reduced-motion: reduce)').matches ? show.pointer : [0.5, 0.5], t = [(0.5 - x) * 0.05, (y - 0.5) * 0.04]
    if (!show.drag) { stage.camera.yaw.goal += t[0] - tilt[0]; stage.camera.pitch.goal += t[1] - tilt[1]; tilt = t }
  })

  // ---- start --------------------------------------------------------------------------------------------------

  dress()
  assign()
  measure()
  stage.fly({ target: [-14, 0, 2], yaw: -0.75, pitch: 0.34, distance: 44, shiftX: 0, shiftY: 0 }, true)
  go('')
  app.emit('stats')
  Promise.all(['400 20px Legend', '700 20px Legend'].map(f => document.fonts.load(f))).then(() => { printed = ''; reprint() })
  ctx.go = go
}

boot({ scenes: { air: 'console' }, look: { ...LOOKS.dark, floor: -4.2 }, limits: { yaw: [-0.7, 0.7], pitch: [0.45, 1.5], distance: [30, 150] }, design })
