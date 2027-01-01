// The controls that every design shares, as separate pieces. A design decides which pieces it shows, where, and how they look.
import { DIRECTIONS, PRESETS, SWATCHES, THEMES, isLight } from './app.js'
import { fromHsv, toHsv, validHex } from './color.js'
import { ask, h, icon, live, s } from './dom.js'
import { MOTIONS, SHAPES, MOUSE_LAYOUTS, STEP_EFFECTS } from './painter.js'
import { lampMap } from './map.js'

const TITLES = { Direct: 'Solid color', 'Rainbow Wave': 'Rainbow wave', 'Color Cycle': 'Color cycle', 'Color Wave': 'Color wave', 'Color Shift': 'Color shift', 'Color Pulse': 'Color pulse', 'Hardware loop': 'Loop' }
export const effectTitle = name => TITLES[name] || name
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')
let ids = 0

// ---- small building blocks -----------------------------------------------------------------------

export function range(app, events, { label, min = 0, max = 100, step = 1, get, set, text = v => v + '%', shown = () => true }) {
  const id = 'r' + ++ids, out = h('output', { htmlFor: id })
  const input = h('input', { id, type: 'range', min, max, step, oninput: () => { set(+input.value); sync() } })
  const box = h('div.range', h('label', { htmlFor: id }, label), out, input)
  const sync = () => {
    box.hidden = !app.light && events.includes('light') || !shown()
    if (box.hidden) return
    const v = get()
    if (+input.value !== v) input.value = v
    input.style.setProperty('--v', (v - min) / (max - min) * 100 + '%')
    out.textContent = text(v)
  }
  app.on(events, sync)
  sync()
  return box
}

export function toggle(app, events, label, get, set, shown = () => true) {
  const input = h('input', { type: 'checkbox', onchange: () => set(input.checked) })
  const box = h('label.switch', input, h('i'), h('span', label))
  const sync = () => { box.hidden = !shown(); input.checked = !!get() }
  app.on(events, sync)
  sync()
  return box
}

const button = (label, onclick, look = '', name) => h('button' + (look ? '.' + look : ''), { type: 'button', onclick, title: name || null, 'aria-label': name || null }, label)
const field = (label, control) => h('label.field', h('span', label), control)
const select = (values, value, onchange, names = values) => h('select', { onchange: e => onchange(e.target.value) }, values.map((v, i) => h('option', { value: v, selected: v === value }, names[i])))

// ---- devices ------------------------------------------------------------------------------------

// The lights this computer has. Zones appear under the device that is selected.
export function targets(ctx) {
  const { app, lights, previews } = ctx, rows = new Map()
  const box = h('div.targets', { role: 'group', 'aria-label': 'Lights' })
  const row = (key, label, note, look = '') => {
    const canvas = previews.add(h('canvas'), () => app.target(key) && lights.shown(key, 18), { lamps: 18 })
    const el = h('button.target' + look, { type: 'button', onclick: () => app.select(key) }, canvas, h('span', label), note && h('small', note))
    rows.set(key, el)
    return el
  }
  let made = ''
  const sync = () => {
    const sign = JSON.stringify([app.usable.map(t => [t[0], t[1], t[2].leds_count]), app.waiting])
    if (sign !== made) {
      made = sign
      rows.clear()
      const list = []
      for (const [key, label, t] of app.usable) {
        if (key[0] === 'z') { if (app.usable.filter(u => u[0].startsWith(key.split('_')[0] + '_')).length > 1) list.push(row(key, label, plural(t.leds_count, 'light'), '.zone')); continue }
        list.push(row(key, label, key === 'all' ? plural(t.ids.length, 'device') : key === 'ram' ? plural(t.ids.length, 'stick') : plural(app.devices[t.ids[0]].colors.length, 'light')))
      }
      box.replaceChildren(...list, ...waiting(app))
    }
    const parent = app.selected[0] === 'z' ? app.selected.slice(1).split('_')[0] : app.selected
    for (const [key, el] of rows) {
      el.setAttribute('aria-pressed', key === app.selected)
      if (key[0] === 'z') el.hidden = key.slice(1).split('_')[0] !== parent
    }
  }
  app.on('state stats select', sync)
  sync()
  return box
}

const waiting = app => app.waiting.map(w => h('div.waiting', icon('warn'), h('span', w.label), h('small', 'Connected, not ready. ' + w.reason)))

// Shown instead of the light controls when nothing can be controlled.
export function nothing(app) {
  return live(app, 'state stats alerts busy', h('div.nothing'), () => app.usable.length ? null : [
    h('h3', app.waiting.length ? 'No device is ready yet' : 'No lighting devices found'),
    h('p', app.issue('all') || app.state.error || 'Luvra shows a device here as soon as it is connected and can be controlled.'),
    waiting(app),
    h('div.row', button('Scan again', () => app.request('scan'), 'main'), button('Open Lighting studio', () => app.request('open', { name: 'rgb' }))),
  ])
}

// ---- effects ------------------------------------------------------------------------------------

export function effects(ctx, { ring = false, lamps = ring ? 20 : 24 } = {}) {
  const { app, previews } = ctx, chips = new Map()
  const box = h('div.effects')
  const chip = (id, label, look, onclick) => {
    const el = h('button.effect', { type: 'button', onclick }, previews.add(h('canvas'), look, { ring, lamps }), h('span', label))
    chips.set(id, el)
    return el
  }
  // A preview uses the current settings where the effect supports them.
  const look = name => () => {
    const a = app.light, mode = app.modes().find(m => m.name === name)
    if (!a || !mode) return null
    return { ...a, effect: name, pattern: null, led: 0, brightness: 100, speed: Math.max(35, a.speed), direction: a.direction || (mode.flags & 2 ? 1 : 0), random: false }
  }
  const pattern = p => () => ({ effect: 'Direct', color: p.pixels[0], brightness: 100, speed: p.rate ?? 50, direction: 0, pattern: p })
  let made = ''
  const sync = () => {
    const modes = app.modes(), library = app.library, sign = JSON.stringify([app.selected, modes.map(m => m.name), library.map(l => l.item.name + l.item.motion), app.capacity()])
    if (sign !== made) {
      made = sign
      chips.clear()
      const own = modes.filter(m => !m.software), ours = modes.filter(m => m.software)
      const group = (title, list) => list.length ? [h('h4', title), h('div.chips', list)] : []
      box.replaceChildren(
        ...group('Built into the device', own.map(m => chip(m.name, effectTitle(m.name), look(m.name), () => app.edit({ effect: m.name })))),
        ...group('Animated by Luvra', ours.map(m => chip(m.name, effectTitle(m.name), look(m.name), () => app.edit({ effect: m.name })))),
        ...group('Your own', app.capacity() ? [
          ...library.map(({ item }) => chip('p:' + item.name, item.name, pattern(item), () => app.painter.open(item, true))),
          (() => { const el = h('button.effect.new', { type: 'button', onclick: () => app.painter.open(null, true) }, icon('brush'), h('span', 'Paint an effect')); chips.set('new', el); return el })(),
        ] : []),
      )
    }
    const p = app.light?.pattern
    for (const [id, el] of chips) el.setAttribute('aria-pressed', p ? id === (p.name && chips.has('p:' + p.name) ? 'p:' + p.name : 'new') : id === app.light?.effect)
  }
  app.on('state select light', sync)
  sync()
  return box
}

// ---- color --------------------------------------------------------------------------------------

export function colors(ctx, { hue = true, swatches = true } = {}) {
  const { app } = ctx
  let hsv = [0, 1, 1], held = false
  const current = () => app.light?.pattern && !app.painter.travel ? app.painter.ink : app.light?.color || '#ffffff'
  const put = () => { app.edit({ color: fromHsv(...hsv) }) }
  const dot = h('i'), pad = h('div.pad', { tabIndex: 0, role: 'group', 'aria-label': 'Saturation and brightness of the color. Use the arrow keys.' }, dot)
  const move = e => {
    const r = pad.getBoundingClientRect()
    hsv = [hsv[0], Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), 1 - Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]
    put()
  }
  pad.onpointerdown = e => { held = true; pad.setPointerCapture(e.pointerId); move(e) }
  pad.onpointermove = e => { if (held) move(e) }
  pad.onpointerup = pad.onpointercancel = () => { held = false }
  pad.onkeydown = e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
    if (!d) return
    e.preventDefault()
    hsv = [hsv[0], Math.min(1, Math.max(0, hsv[1] + d[0] * 0.03)), Math.min(1, Math.max(0, hsv[2] + d[1] * 0.03))]
    put()
  }
  const bar = h('input.hue', { type: 'range', min: 0, max: 359, 'aria-label': 'Hue', oninput: () => { hsv[0] = bar.value / 360; if (hsv[1] < 0.02) hsv[1] = 1; if (hsv[2] < 0.02) hsv[2] = 1; put() } })
  const hex = h('input.hex', { type: 'text', maxLength: 7, spellcheck: false, 'aria-label': 'Color code', onchange: () => { const v = hex.value.trim().replace(/^#?/, '#'); validHex(v) ? app.edit({ color: v.toLowerCase() }) : sync() } })
  const picks = swatches && h('div.swatches', SWATCHES.map(c => h('button', { type: 'button', style: { '--c': c }, 'aria-label': 'Color ' + c, onclick: () => app.edit({ color: c }) })))
  const box = h('div.color', pad, hue && bar, h('div.row', hex, picks))
  const sync = () => {
    box.hidden = !app.light || !(app.light.pattern ? !app.painter.travel : app.light.effect && app.facts().color)
    if (box.hidden) return
    const color = current()
    if (fromHsv(...hsv) !== color) { const next = toHsv(color); if (next[1] < 0.01 || next[2] < 0.01) next[0] = hsv[0]; hsv = next }
    if (document.activeElement !== hex) hex.value = color.toUpperCase()
    bar.value = Math.round(hsv[0] * 360)
    pad.style.setProperty('--hue', `hsl(${hsv[0] * 360} 100% 50%)`)
    dot.style.left = hsv[1] * 100 + '%'; dot.style.top = (1 - hsv[2]) * 100 + '%'; dot.style.background = color
  }
  app.on('state select light', sync)
  sync()
  return box
}

// ---- settings of the effect -----------------------------------------------------------------------

export function tuning(ctx, { brightness = true, speed = true } = {}) {
  const { app } = ctx
  return h('div.tuning',
    brightness && range(app, 'state select light', { label: 'Brightness', get: () => app.light.brightness, set: v => app.edit({ brightness: v }), shown: () => app.facts().brightness }),
    speed && range(app, 'state select light', { label: 'Speed', get: () => app.light.speed, set: v => app.edit({ speed: v }), shown: () => app.facts().speed }),
    more(ctx))
}

const ARROWS = { Left: '←', Right: '→', Up: '↑', Down: '↓', Horizontal: '↔', Vertical: '↕' }
// Direction, second color, random colors, one light, channel order. Only what the effect supports.
export function more({ app }) {
  let made = ''
  const box = h('div.more')
  const sync = () => {
    const a = app.light
    if (!a) return box.replaceChildren()
    const f = app.facts(), order = a.effect === 'Direct' && !a.pattern
    const sign = JSON.stringify([app.selected, a.effect, f.directions, f.second, f.random, f.led, f.calibrate, a.direction, a.random, a.led, a.order, !!a.pattern, document.activeElement?.type === 'color' ? 0 : a.second])
    if (sign === made) return
    made = sign
    box.replaceChildren(...[
      f.directions.length > 1 && !a.pattern && h('div.field', h('span', 'Direction'), h('div.segments', f.directions.map(([i, name]) => h('button', { type: 'button', 'aria-pressed': a.direction === i, title: name, 'aria-label': name, onclick: () => app.edit({ direction: i }) }, ARROWS[name])))),
      f.second && field('Second color', h('input', { type: 'color', value: a.second, oninput: e => app.edit({ second: e.target.value }) })),
      f.random && (() => { const i = h('input', { type: 'checkbox', checked: a.random, onchange: () => app.edit({ random: i.checked }) }); return h('label.switch', i, h('i'), h('span', 'Random colors')) })(),
      f.led && app.target().leds_count > 1 && field('Light', select(Array.from({ length: app.target().leds_count + 1 }, (_, i) => String(i)), String(a.led), v => app.edit({ led: +v }), ['All together', ...Array.from({ length: app.target().leds_count }, (_, i) => 'Only light ' + (i + 1))])),
      order && field('Color order', select(['RGB', 'RBG', 'GRB', 'GBR', 'BRG', 'BGR'], a.order, v => app.edit({ order: v }))),
      f.calibrate && button('Find the color order…', () => app.calibrate(), 'plain'),
    ].filter(Boolean))
  }
  app.on('state select light', sync)
  sync()
  return box
}

export const hint = ({ app }) => live(app, 'state select light', h('p.hint'), () => app.light ? app.facts().hint : '')

export function warnings({ app }) {
  return live(app, 'state stats select alerts', h('div.warnings'), () => {
    const text = app.issue()
    return text ? [icon('warn'), h('p', String(text)), app.alerts[app.selected] && button(icon('close'), () => { delete app.alerts[app.selected]; app.emit('alerts') }, 'quiet', 'Hide this warning')] : null
  })
}

export function applyBar({ app }) {
  const keep = button('Apply', () => app.apply(), 'main'), back = button([icon('undo'), 'Undo'], () => app.restore(), 'quiet', 'Go back to the saved lighting')
  const box = h('div.apply', toggle(app, 'light state', 'Preview live', () => app.live, on => app.setLive(on)), h('span.gap'), back, keep)
  const sync = () => {
    box.hidden = !app.usable.length
    keep.disabled = app.busy && app.operation !== 'preview' || !app.light?.effect
    back.disabled = !app.preview && !Object.keys(app.drafts).length
    box.classList.toggle('changed', !back.disabled)
  }
  app.on('state select light draft busy', sync)
  sync()
  return box
}

// Asks which color a header really shows, three times.
export function calibration({ app }) {
  const again = h('p.hint'), step = h('p')
  const box = h('dialog.ask', { onclose: () => { if (app.calibration) app.stopCalibration(true) } },
    h('h2', 'Match the channel order'), step, h('div.row.primaries', [['R', 'Red'], ['G', 'Green'], ['B', 'Blue']].map(([k, name]) => button(name, () => app.sawColor(k), 'p' + k))), again,
    button('Cancel and restore', () => box.close()))
  app.on('calibration busy', () => {
    const c = app.calibration
    if (!c) return box.open && box.close()
    if (!box.open) box.showModal()
    step.textContent = `Test ${c.seen.length + 1} of 3. When the header settles, which color do you see? Cancel if it stays dark or shows multiple colors.`
    again.textContent = c.repeat ? 'The same color appeared twice. Check your header or cancel and run diagnostics.' : ''
    box.querySelectorAll('.primaries button').forEach(b => { b.disabled = app.busy })
  })
  document.body.append(box)
  return box
}

// ---- painting an effect --------------------------------------------------------------------------

export function painter(ctx, { map = true } = {}) {
  const { app } = ctx, p = app.painter
  let made = ''
  const box = h('div.painter'), lamps = map && lampMap(ctx)
  const count = h('span')
  const sync = () => {
    const a = app.light?.pattern
    box.hidden = !a
    if (!a) { made = ''; return }
    count.textContent = `${p.travel ? 'Step' : 'Frame'} ${p.frame + 1} of ${p.rows.length}`
    const sign = JSON.stringify([app.selected, a.motion, a.shape, a.transition, a.mouseLayout, p.brush, p.paused, p.frame, p.rows.length, a.pixels.length, !!p.stored, p.travel && a.steps[p.frame], app.state.patterns?.length])
    if (sign === made) return
    made = sign
    const one = a.pixels.length === 1, frames = p.rows.length > 1
    box.replaceChildren(...[
      lamps,
      !p.travel && !one && h('div.row.tools',
        h('div.segments', { role: 'group', 'aria-label': 'Brush' }, ['One light', 'Quarter', 'All'].map((n, i) => h('button', { type: 'button', 'aria-pressed': p.brush === i, onclick: () => { p.brush = i; app.emit('light') } }, n))),
        [['gradient', 'Gradient'], ['four', 'Four colors'], ['reverse', 'Flip'], ['fill', 'Fill']].map(([k, n]) => button(n, () => p.fill(k), 'plain'))),
      p.travel ? step(p, a) : h('div.fields',
        field('Motion', select(p.motions, a.motion, v => p.set({ motion: v }))),
        !one && field('Shape', select(SHAPES, a.shape, v => p.set({ shape: v }))),
        app.kind() === 6 && field('Mouse lights', select(MOUSE_LAYOUTS, a.mouseLayout || 'Auto', v => p.set({ mouseLayout: v }))),
        frames && field('Between frames', select(['Smooth', 'Linear', 'Cut'], a.transition || 'Smooth', v => p.set({ transition: v }))),
        (!one || a.motion === 'Blend') && field(a.motion === 'Blend' ? 'End color' : 'Second color', h('input', { type: 'color', value: a.accent || '#ffffff', oninput: e => p.set({ accent: e.target.value }) }))),
      ['Meet', 'Split', 'Sweep', 'Return'].includes(a.motion) && h('div',
        range(app, 'light', { label: 'Width', min: 5, max: 100, get: () => p.pattern?.width ?? 45, set: v => p.set({ width: v }), shown: () => !!p.pattern }),
        range(app, 'light', { label: 'Background', get: () => p.pattern?.floor ?? 12, set: v => p.set({ floor: v }), shown: () => !!p.pattern })),
      h('div.row.frames', count, h('span.gap'),
        button(icon('left'), () => p.goTo(Math.max(0, p.frame - 1)), 'quiet', 'Previous'), button(icon(p.paused ? 'play' : 'pause'), () => p.pause(), 'quiet', p.paused ? 'Play' : 'Pause'),
        button(icon('right'), () => p.goTo(Math.min(p.rows.length - 1, p.frame + 1)), 'quiet', 'Next'), button(icon('plus'), () => p.change('add'), 'quiet', 'Add a copy'), frames && button(icon('trash'), () => p.change('remove'), 'quiet', 'Remove this one')),
      app.canTravel() && h('div.row.tools', h('span', 'Mouse sequences'), [['Twin fill', ['Fill', 'Fill']], ['Wave return', ['Rainbow wave', 'Rainbow wave']], ['Build a sequence', ['Hardware loop', 'Fill']]].map(([n, list]) => button(n, () => p.sequence(list), 'plain'))),
      h('div.row.keep', h('input', { type: 'text', maxLength: 40, value: a.name, placeholder: 'Name this effect', 'aria-label': 'Name of the effect', oninput: e => { a.name = e.target.value } }), button('Save effect', () => p.save('save'), 'main')),
      h('div.row.tools', button('Export', () => p.save('export'), 'plain'), button('Import', () => p.save('import'), 'plain'), button('Show folder', () => p.save('folder'), 'plain'),
        p.stored && button('Remove', async () => { if (await ask('Remove this effect?', `“${a.name}” moves to the trash. Saved profiles keep their own copy.`, [['', 'Keep it'], ['yes', 'Remove', 'danger']])) p.save('remove') }, 'plain')),
    ].filter(Boolean))
  }
  app.on('state select light', sync)
  sync()
  return box
}

function step(p, a) {
  const now = a.steps[p.frame]
  return h('div.fields',
    field('Effect', select(STEP_EFFECTS, now.effect, v => p.setStep({ effect: v }), ['Fill', 'Rainbow wave', 'Loop'])),
    field('Direction', select(['0', '1'], String(now.direction), v => p.setStep({ direction: +v }), DIRECTIONS.slice(0, 2))),
    ...[['Seconds', 'seconds', 2, 60], ['Speed', 'speed', 0, 100], ['Brightness', 'brightness', 0, 100]].map(([label, key, min, max]) => field(label, h('input', { type: 'number', min, max, value: now[key], onchange: e => p.setStep({ [key]: Math.min(max, Math.max(min, Math.round(+e.target.value) || min)) }) }))))
}

// ---- cooling ------------------------------------------------------------------------------------

export const degrees = v => v == null ? '–' : Math.round(v) + '°'
export const turns = v => v == null ? '–' : Math.round(v).toLocaleString('en-US')

export function presets({ app }) {
  return live(app, 'state fan', h('div.presets', { role: 'group', 'aria-label': 'Cooling presets' }), () => Object.entries(PRESETS).map(([key, [name, text]]) =>
    h('button.preset', { type: 'button', 'aria-pressed': app.fan.name === key, onclick: () => app.pickFan(key) }, h('b', name), h('small', text), (app.state.running ? app.state.selected : 'Default') === key && app.state.mapped && h('em', 'Active'))))
}

export const channels = ({ app }) => live(app, 'fan state', h('div.segments', { role: 'group', 'aria-label': 'Fans' }), () => ['CPU fan', 'Case fans'].map((name, i) => h('button', { type: 'button', 'aria-pressed': app.fan.channel === i, onclick: () => app.pickChannel(i) }, name)))

const LOW = 30, HIGH = 100 // °C on the axis
// The fan curve with draggable points and the current temperature.
export function curve({ app }, { wide = 520, high = 250 } = {}) {
  const box = { l: 38, r: 14, t: 14, b: 26 }, x = t => box.l + (Math.max(LOW, t) - LOW) / (HIGH - LOW) * (wide - box.l - box.r), y = p => high - box.b - p / 100 * (high - box.t - box.b)
  const line = s('path', { class: 'line' }), area = s('path', { class: 'area' }), other = s('path', { class: 'other' })
  const now = s('g', { class: 'now' }, s('line', { y1: box.t, y2: high - box.b }), s('circle', { r: 5 })), says = s('text', { class: 'says' })
  const points = Array.from({ length: 5 }, (_, i) => s('circle', { r: 8, class: 'point', tabindex: 0, role: 'slider', 'aria-valuemin': 32, 'aria-valuemax': 100 }))
  const svg = s('svg', { viewBox: `0 0 ${wide} ${high}`, class: 'curve' },
    ...[0, 25, 50, 75, 100].flatMap(p => [s('line', { class: 'grid', x1: box.l, x2: wide - box.r, y1: y(p), y2: y(p) }), Object.assign(s('text', { class: 'tick', x: box.l - 8, y: y(p) + 4, 'text-anchor': 'end' }), { textContent: p + '%' })]),
    ...[40, 60, 80, 100].map(t => Object.assign(s('text', { class: 'tick', x: x(t), y: high - 6, 'text-anchor': t === 100 ? 'end' : 'middle' }), { textContent: t + '°' })),
    area, other, line, now, says, ...points)
  const path = list => list.map((p, i) => (i ? 'L' : 'M') + x(p.temp).toFixed(1) + ' ' + y(p.percent).toFixed(1)).join('')
  const sync = () => {
    const c = app.fan.curve, mine = c?.[app.fan.channel]
    svg.classList.toggle('empty', !mine)
    if (!mine) return
    line.setAttribute('d', path(mine))
    area.setAttribute('d', path(mine) + `L${x(HIGH)} ${y(0)}L${x(0)} ${y(0)}Z`)
    other.setAttribute('d', path(c[1 - app.fan.channel]))
    points.forEach((el, i) => {
      const p = mine[i]
      el.style.display = p ? '' : 'none'
      if (!p) return
      el.setAttribute('cx', x(p.temp)); el.setAttribute('cy', y(p.percent))
      el.setAttribute('aria-label', `Fan speed at ${p.temp}°C`); el.setAttribute('aria-valuenow', p.percent)
    })
    const t = app.driver(), v = app.percentAt(t)
    now.style.display = says.style.display = t == null ? 'none' : ''
    if (t == null) return
    now.firstChild.setAttribute('x1', x(t)); now.firstChild.setAttribute('x2', x(t))
    now.lastChild.setAttribute('cx', x(t)); now.lastChild.setAttribute('cy', y(v))
    says.setAttribute('x', x(t) + (t > 75 ? -10 : 10)); says.setAttribute('text-anchor', t > 75 ? 'end' : 'start'); says.setAttribute('y', v > 60 ? high - box.b - 10 : box.t + 14)
    says.textContent = `${degrees(t)}  ${Math.round(v)}%`
  }
  points.forEach((el, i) => {
    let held = false
    const move = e => { const r = svg.getBoundingClientRect(), at = (e.clientY - r.top) / r.height * high; app.adjust(i, (high - box.b - at) / (high - box.t - box.b) * 100) }
    el.onpointerdown = e => { held = true; el.setPointerCapture(e.pointerId); e.preventDefault(); el.focus() }
    el.onpointermove = e => { if (held) move(e) }
    el.onpointerup = el.onpointercancel = () => { held = false }
    el.onkeydown = e => {
      const d = { ArrowUp: 2, ArrowRight: 2, ArrowDown: -2, ArrowLeft: -2, PageUp: 10, PageDown: -10 }[e.key]
      if (d) { e.preventDefault(); app.adjust(i, app.fan.curve[app.fan.channel][i].percent + d) }
    }
  })
  app.on('fan stats state', sync)
  sync()
  return svg
}

export function curveNotes({ app }) {
  return live(app, 'fan state', h('p.hint'), () => {
    if (!app.fan.curve) return 'The motherboard adjusts both fan speeds as temperatures change. Its built-in curve is managed in BIOS.'
    const line = app.fan.curve[app.fan.channel], full = line.find(p => p.percent >= 100)?.temp
    return (app.fan.channel ? 'Case fans follow the hotter of CPU and GPU. ' : 'The CPU fan follows the CPU temperature. ') + (app.fan.name === 'Max' ? '' : `Drag a point to change the curve. Full speed by ${full}°C.`)
  })
}

// Explains what still has to be done before fans can be controlled.
export function mapping({ app }) {
  return live(app, 'state', h('div.mapping'), () => app.state.mapped ? null : [
    h('h3', 'Fan control is not set up yet'),
    h('p', 'Luvra can read your sensors, but nobody has checked yet which header drives which fan. Until then their speeds cannot be changed here.'),
    h('div.row', button('Map fans in Cooling studio', () => app.request('open', { name: 'fan' }), 'main')),
    h('p.hint', 'Firmware keeps its own settings until you turn on a control there.')])
}

export function applyFan({ app }) {
  return live(app, 'fan state busy', h('div.apply'), () => !app.state.mapped ? null : [
    h('p.hint', app.fan.name === 'Default' ? 'Default returns control to the firmware.' : 'Luvra keeps controlling the fans after you close the window.'), h('span.gap'),
    h('button.main', { type: 'button', disabled: app.busy || !app.fanChanged, onclick: () => app.applyFan() }, app.fanChanged ? 'Apply ' + PRESETS[app.fan.name][0].toLowerCase() : PRESETS[app.fan.name][0] + ' is active')])
}

// Live temperatures and fan speeds, only those that this computer reports.
export function readings({ app }, { charts = true } = {}) {
  return live(app, 'stats state', h('div.readings'), () => {
    const t = app.stats, one = (label, value, unit, list, low, high) => value == null ? null : h('div.reading', h('span', label), h('b', value, h('small', unit)), charts && list && spark(list, low, high))
    const fans = app.state.mapped ? [one('CPU fan', turns(t.rpm1), ' rpm', app.history.rpm1, 0, 2200), one('Case fans', turns(t.rpm2), ' rpm', app.history.rpm2, 0, 2200), t.gpuFan == null ? null : one('GPU fan', turns(t.gpuFan), ' rpm')]
      : (t.fans || []).map(([, label, speed]) => one(label, turns(speed), ' rpm'))
    return [t.cpu == null ? null : one('CPU', degrees(t.cpu), 'C', app.history.cpu, 30, 95), t.gpu == null ? null : one('GPU', degrees(t.gpu), 'C', app.history.gpu, 30, 95), ...fans]
  })
}

function spark(list, low, high) {
  const v = list.filter(x => x != null)
  if (v.length < 2) return null
  const d = v.map((x, i) => (i ? 'L' : 'M') + (i / 59 * 100).toFixed(1) + ' ' + (24 - Math.min(1, Math.max(0, (x - low) / (high - low))) * 22 - 1).toFixed(1)).join('')
  return s('svg', { viewBox: '0 0 100 24', class: 'spark', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, s('path', { d }))
}

// ---- profiles and themes --------------------------------------------------------------------------

export function profiles(ctx) {
  const { app } = ctx
  const name = h('input', { type: 'text', maxLength: 40, placeholder: 'Name this look', 'aria-label': 'Profile name', onkeydown: e => { if (e.key === 'Enter') save() } })
  const save = () => {
    const v = name.value.trim()
    if (!/^[\w -]{1,40}$/.test(v)) return app.note('Use 1–40 letters, numbers, spaces, underscores or dashes.', 5000)
    app.request('save', { name: v }); name.value = ''
  }
  return h('div.profiles',
    live(app, 'state', h('div.list'), () => (app.state.scenes || []).map(n => h('div.profile',
      h('button', { type: 'button', onclick: () => app.request('scene', { name: n }) }, h('b', n)),
      button(icon('trash'), async () => { if (await ask('Remove this profile?', `“${n}” moves to the trash. Your active lighting stays the same.`, [['', 'Keep it'], ['yes', 'Remove', 'danger']])) app.request('remove', { name: n }) }, 'quiet', 'Remove ' + n)))),
    h('div.row.keep', name, button('Save profile', save, 'main')),
    h('p.hint', 'Click a profile to put it on all lights. Saving keeps the lighting that is applied now, so apply your preview first.'))
}

export function themes({ app }) {
  return live(app, 'state', h('div.themes'), () => Object.entries(THEMES).map(([name, [bg, card, a, b]]) =>
    h('button.theme', { type: 'button', 'aria-pressed': app.theme === name, onclick: () => app.request('theme', { name }), style: { '--bg': bg, '--card': card, '--a': a, '--b': b } }, h('i'), h('span', name), h('small', isLight(name) ? 'Light' : 'Dark'))))
}

// ---- this computer ---------------------------------------------------------------------------------

export function system(ctx) {
  const { app } = ctx, section = (title, ...kids) => h('section', h('h3', title), ...kids)
  const open = name => app.request('open', { name })
  return h('div.system',
    section('Cooler', h('p.hint', 'Sets which cooler the 3D computer shows.'),
      live(app, 'state stats', h('div.segments'), () => [['auto', 'Detect'], ['air', 'Air cooler'], ['water', 'Water cooler']].map(([key, label]) => h('button', { type: 'button', 'aria-pressed': (app.state.cooler || 'auto') === key, onclick: () => app.request('cooler', { name: key }) }, label)))),
    live(app, 'state stats', h('section'), () => [h('h3', 'Sensors'), readingList(app)]),
    live(app, 'state', h('section'), () => app.devices.length ? [h('h3', 'When the computer starts'),
      h('ul.facts', app.devices.map(d => { const mode = d.modes[d.active_mode], saves = d.modes.filter(m => m.flags & 256).map(m => m.name)
        return h('li', h('span', d.name), h('b', mode?.flags & 256 ? 'This mode can be saved on the device' : mode?.flags & 512 ? 'The device remembers this mode' : 'Returns when you log in'), saves.length > 0 && h('small', 'Can be saved on the device: ' + saves.join(', '))) })),
      app.devices.some(d => d.name === 'X870 EAGLE WIFI7' && d.serial === '0x5711C000') && button('Save fan color for startup', async () => {
        if (await ask('Save the fan color on the motherboard?', 'This stores the applied color of the fan headers for the time before you log in. It replaces the lighting preset of the board once.', [['', 'Cancel'], ['yes', 'Save it', 'main']])) app.request('bootColor') }),
      h('p.hint', 'To store lighting on a device, open the setup, pick one of the modes listed above and click Save to Device once.'), button('Open saved setup in Lighting studio', () => open('onboard'))] : null),
    live(app, 'state', h('section'), () => app.emptyHeaders.length ? [h('h3', 'Headers without lights'), h('p', app.emptyHeaders.join(', ')), h('p.hint', 'If lights are connected there, set how many in Lighting studio, close it and scan again.'), button('Set the number of lights', () => open('rgb'))] : null),
    section('Tools',
      h('div.row', button([icon('refresh'), 'Scan for devices'], () => app.request('scan')), button('Reload settings', () => app.request('load'))),
      h('div.row', button([icon('out'), 'Lighting studio'], () => open('rgb')), button([icon('out'), 'Cooling studio'], () => open('fan'))),
      toggle(app, 'state', 'Start my verified fan setup when I log in', () => app.state.fanLogin, on => app.request('fanLogin', { enabled: on }), () => !!app.state.mapped),
      toggle(app, 'state', 'Use the desktop title bar (after a restart)', () => app.state.nativeFrame, on => app.request('frame', { native: on }))),
    report(app))
}

function readingList(app) {
  const t = app.stats, row = (label, value) => h('li', h('span', label), h('b', value))
  const rows = [t.cpu != null && row('CPU', degrees(t.cpu) + 'C'), t.gpu != null && row('GPU', degrees(t.gpu) + 'C'), t.load != null && row('GPU load', t.load + '%'),
    ...(t.more || []).map(([, label, v]) => row(label, degrees(v) + 'C')), ...(t.fans || []).map(([, label, v]) => row(label, turns(v) + ' rpm'))].filter(Boolean)
  return rows.length ? h('ul.facts', rows) : h('p.hint', 'No temperature or fan sensors were found.')
}

function report(app) {
  const text = h('textarea', { rows: 7, spellcheck: false, 'aria-label': 'Diagnostic report' })
  const sync = () => { if (document.activeElement !== text) text.value = app.state.report || '' }
  app.on('state', sync)
  sync()
  return h('details', h('summary', 'Memory or colors look wrong?'),
    h('p', 'Missing memory? Check device permissions, i2c-dev and the driver of your chipset. For swapped colors select the header and test a solid color.'),
    text, h('div.row', button('Copy the report', () => { app.host.copyReport(text.value); app.note('Copied the diagnostic report') })), h('p.hint', 'Read the report before you share it.'))
}

export function about({ app }) {
  return live(app, 'state stats', h('div.about'), () => [
    h('p', 'Offline lighting and fan control for Linux.'),
    h('ul.facts', h('li', h('span', 'Version'), h('b', app.state.version || '–')), h('li', h('span', 'System'), h('b', 'Linux x86-64')), h('li', h('span', 'Developer'), h('b', 'DrShadowXZ')), h('li', h('span', 'Lighting devices'), h('b', String(app.devices.length)))),
    h('h3', 'Fan outputs'), (app.stats.channels || []).length ? h('ul.facts', app.stats.channels.map(([, pwm, label, can]) => h('li', h('span', `${label} (${pwm})`), h('b', can ? 'Writable' : 'Read only')))) : h('p.hint', 'No fan outputs were found. Check the driver of your motherboard.'),
    h('details', h('summary', 'Licenses and acknowledgments'), h('pre', app.state.notices || ''), h('p.hint', 'Installed notices and license files are in ~/.local/share/luma/current/third-party/.'))])
}

// ---- messages -------------------------------------------------------------------------------------

export function messages({ app }) {
  const box = h('div.message', { role: 'status', hidden: true })
  app.on('note busy', () => { box.hidden = !app.message; box.textContent = app.message || ''; box.classList.toggle('working', app.busy) })
  return box
}
