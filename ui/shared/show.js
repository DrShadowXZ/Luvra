// Runs a 3D scene: the drawing loop, the camera, what the pointer touches, and controls that are part of the model.
import { add, chain, clamp, cross, dot, scale, Spring, sub, turn, unit, whirl } from './math.js'
import { h } from './dom.js'
import { Pace } from './pace.js'

// Samples per pixel and the share of the pixels, from the finest picture to the quickest one.
const DETAIL = [[4, 1], [2, 1], [2, 0.86], [2, 0.74], [2, 0.62], [2, 0.5]]

export class Show {
  constructor({ canvas, stage, app, lights, previews, limits = {} }) {
    Object.assign(this, { canvas, stage, app, lights, previews })
    this.limits = { yaw: null, pitch: [0.05, 1.3], distance: [60, 320], pan: 0, ...limits }
    this.layer = h('div.over')
    canvas.after(this.layer)
    this.controls = []
    this.byPart = {}
    this.pins = []
    this.tags = []
    this.ticks = []
    this.pace = new Pace(stage.gl)
    this.level = 0
    this.own = null      // { steps, set } of a design that can save work in its own way first
    this.turn = 0
    this.touched = performance.now()
    this.onclick = null
    this.onhover = null
    this.space = null
    this.home = null
    this.readout = h('div.readout', { hidden: true })
    this.layer.append(this.readout)
    this.listen()
  }

  start() {
    this.last = performance.now()
    const frame = now => { requestAnimationFrame(frame); this.frame(now) }
    requestAnimationFrame(frame)
  }

  wake() { this.touched = performance.now() }

  frame(now) {
    if (document.hidden) { this.last = now; return }
    // In the background every second picture is enough.
    const back = !this.always && !document.hasFocus() && now - this.touched > 20000 && !this.drag
    if (back && this.turn++ % 2) return
    const gap = now - this.last, dt = Math.min(0.05, gap / 1000)
    this.last = now
    const { stage, lights } = this
    this.fit()
    lights.begin(now)
    lights.update(stage.colors)
    for (const c of this.controls) c.animate?.(dt)
    for (const f of this.ticks) f(dt, now)
    stage.step(dt)
    this.pace.run(() => stage.draw())
    this.place()
    this.previews?.tick(now)
    if (this.always) return
    const change = this.pace.judge(now, back ? gap / 2 : gap)
    if (change) this.detail(this.level + change)
  }

  // The picture follows the window, with less detail when the graphics chip is slow.
  fit() {
    const [samples, size] = DETAIL[Math.max(0, this.level - (this.own?.steps || 0))], dpr = Math.min(2, devicePixelRatio || 1) * size
    this.stage.resize(this.canvas.clientWidth * dpr, this.canvas.clientHeight * dpr, Math.min(samples, this.stage.look.samples))
  }
  detail(level) {
    const steps = this.own?.steps || 0
    this.level = clamp(level, 0, steps + DETAIL.length - 1)
    this.own?.set(Math.min(this.level, steps))
  }

  // ---- pointer ---------------------------------------------------------------------------------

  at(e) { const r = this.canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] }

  listen() {
    const { canvas } = this
    let from = null
    canvas.addEventListener('pointerdown', e => {
      this.wake()
      if (e.button > 2) return
      canvas.setPointerCapture(e.pointerId)
      const [x, y] = this.at(e), hit = this.stage.pick(x, y), control = hit && this.byPart[hit.part]
      from = { x, y, moved: false, hit, button: e.button, yaw: this.stage.camera.yaw.goal, pitch: this.stage.camera.pitch.goal, target: this.stage.camera.target.map(s => s.goal) }
      if (control && !e.button && control.down?.([x, y], hit, e) !== false) { this.drag = control; this.show(control) }
      else if (!e.button && this.onpaint?.(hit, [x, y])) this.painting = true
    })
    canvas.addEventListener('pointermove', e => {
      this.wake()
      const [x, y] = this.at(e), last = this.pointer || [x, y]
      this.pointer = [x, y]
      if (this.drag) { this.drag.move?.([x, y], e); this.show(this.drag); return }
      if (this.painting) {
        // A fast stroke covers everything between two pointer events.
        const n = clamp(Math.ceil(Math.hypot((x - last[0]) * canvas.clientWidth, (y - last[1]) * canvas.clientHeight) / 12), 1, 6)
        for (let i = 1; i <= n; i++) { const q = [last[0] + (x - last[0]) * i / n, last[1] + (y - last[1]) * i / n]; this.onpaint(this.stage.pick(...q), q) }
        return
      }
      if (from) {
        const dx = x - from.x, dy = y - from.y
        if (!from.moved && Math.hypot(e.movementX, e.movementY) && Math.hypot(dx * canvas.clientWidth, dy * canvas.clientHeight) < 5) return
        from.moved = true
        this.orbit(from, dx, dy)
        canvas.style.cursor = 'grabbing'
        return
      }
      this.point(this.stage.pick(x, y))
    })
    const end = e => {
      this.wake()
      if (this.drag) { this.drag.up?.(this.at(e), e); this.drag = null; this.hide(700) }
      else if (this.painting) this.painting = false
      else if (from && !from.moved && e.type === 'pointerup' && !from.button) this.onclick?.(from.hit?.part || null, from.hit?.led ?? -1, e)
      from = null
      canvas.style.cursor = ''
    }
    canvas.addEventListener('pointerup', end)
    canvas.addEventListener('pointercancel', end)
    canvas.addEventListener('pointerleave', () => { this.pointer = null; this.point(null) })
    canvas.addEventListener('contextmenu', e => e.preventDefault())
    canvas.addEventListener('dblclick', () => { if (this.home && !this.byPart[this.hoverPart]) this.home() })
    canvas.addEventListener('wheel', e => {
      e.preventDefault()
      this.wake()
      const [x, y] = this.at(e), hit = this.stage.pick(x, y), control = hit && this.byPart[hit.part], step = -Math.sign(e.deltaY)
      if (control?.nudge) { control.nudge(step * (e.shiftKey ? 5 : 1)); this.show(control); this.hide(900); return }
      const d = this.stage.camera.distance
      d.goal = clamp(d.goal * (1 - step * 0.09), ...this.limits.distance)
    }, { passive: false })
  }

  orbit(from, dx, dy) {
    const c = this.stage.camera, { yaw, pitch, pan } = this.limits
    if (from.button || pan === 'always') {
      const k = c.distance.value * 0.55, a = c.yaw.value
      const move = [-dx * k * Math.cos(a) * 1.5, dy * k, dx * k * Math.sin(a) * 1.5]
      c.target.forEach((s, i) => { s.goal = from.target[i] + move[i] })
      return
    }
    const y = from.yaw - dx * 3.2
    c.yaw.goal = yaw ? clamp(y, ...yaw) : y
    c.pitch.goal = clamp(from.pitch + dy * 2, ...pitch)
  }

  point(hit) {
    const part = hit?.part || null, control = part && this.byPart[part]
    this.hoverPart = part
    // `space` tells whether there is something to click where no model is.
    const known = control || (part ? this.touchable?.(part, hit.led) : this.pointer && this.space?.(this.pointer))
    // A device that is being painted keeps its own colours under the pointer.
    const paint = !control && part && this.paints?.(part)
    this.stage.hover = known && part && !paint ? this.stage.scene.partIndex[control?.glow || part] : 0
    this.canvas.style.cursor = control ? control.cursor || 'grab' : paint ? 'crosshair' : known ? 'pointer' : ''
    this.onhover?.(known ? part : null, hit?.led ?? -1)
    if (control && !this.drag) { this.show(control); this.hidden = 0 } else if (!this.drag && !this.fade) this.readout.hidden = true
  }

  // ---- controls --------------------------------------------------------------------------------

  add(control) {
    this.controls.push(control)
    for (const p of control.parts) this.byPart[p] = control
    control.show = this
    control.input = this.twin(control)
    if (control.input) this.layer.append(control.input)
    return control
  }

  // A native input for each control, for the keyboard and for screen readers. It is invisible until it has the focus.
  twin(c) {
    if (!c.label) return null
    const name = () => this.nameOf(c)
    const focus = () => { this.held = c; this.wake(); this.show(c) }
    const blur = () => { this.held = null; this.hide(0) }
    if (c.press) return h('button.twin', { type: 'button', 'aria-label': name(), onclick: () => c.press(), onfocus: focus, onblur: blur })
    if (!c.get) return null
    return h('input.twin', { type: 'range', min: c.min, max: c.max, step: c.step || 1, value: c.get(), 'aria-label': name(), onblur: blur,
      onfocus: e => { e.target.value = c.get(); focus() },
      oninput: e => { c.set(+e.target.value); this.wake(); this.show(c) } })
  }

  nameOf(c) { return (typeof c.label === 'function' ? c.label() : c.label) || '' }
  // For designs whose controls change their meaning: updates the names, and skips controls without one.
  relabel() { for (const c of this.controls) if (c.input) { const name = this.nameOf(c); c.input.hidden = !name; c.input.setAttribute('aria-label', name) } }

  show(c) {
    clearTimeout(this.fade)
    this.fade = 0
    if (!c.label) return
    const name = this.nameOf(c), value = c.text ? c.text(c.get?.()) : ''
    this.readout.replaceChildren(h('span', name), value !== '' ? h('b', value) : '')
    this.readout.hidden = false
    this.shown = c
    if (c.input?.matches('input') && document.activeElement !== c.input) c.input.value = c.get()
  }
  hide(wait) { clearTimeout(this.fade); this.fade = setTimeout(() => { this.fade = 0; if (!this.drag && !this.held) { this.readout.hidden = true; this.shown = null } }, wait) }

  // ---- HTML that follows the scene --------------------------------------------------------------

  // Stretches an element over a flat rectangle in the scene. Corners go clockwise from the top left.
  pin(el, corners, on = () => true) { el.classList.add('pinned'); this.layer.append(el); const p = { el, corners, on }; this.pins.push(p); return p }
  // Keeps an element next to a point in the scene.
  tag(el, point, on = () => true) { el.classList.add('tag'); this.layer.append(el); const t = { el, point, on }; this.tags.push(t); return t }

  screen(p) { const [x, y, w] = this.stage.project(p); return [x * this.canvas.clientWidth, y * this.canvas.clientHeight, w] }

  place() {
    for (const p of this.pins) {
      const on = p.on()
      p.el.hidden = !on
      if (!on) continue
      const c = p.corners.map(q => this.screen(q))
      if (c.some(q => q[2] < 1)) { p.el.hidden = true; continue }
      p.el.style.transform = quad(p.el.offsetWidth, p.el.offsetHeight, c)
    }
    for (const t of this.tags) {
      const on = t.on(), at = on && (typeof t.point === 'function' ? t.point() : t.point), s = at && this.screen(at)
      const hide = !s || s[2] < 1
      if (t.el.hidden !== hide) t.el.hidden = hide
      if (!hide) t.el.style.transform = `translate(${s[0].toFixed(1)}px,${s[1].toFixed(1)}px)`
    }
    const c = this.drag || this.held || this.shown
    if (c && !this.readout.hidden) {
      const [x0, y0, x1] = this.bounds(c)
      this.readout.style.transform = `translate(${((x0 + x1) / 2).toFixed(1)}px,${Math.max(54, y0 - 10).toFixed(1)}px)`
    }
    if (this.held?.input) {
      const [x0, y0, x1, y1] = this.bounds(this.held)
      Object.assign(this.held.input.style, { left: x0 - 4 + 'px', top: y0 - 4 + 'px', width: Math.max(24, x1 - x0 + 8) + 'px', height: Math.max(24, y1 - y0 + 8) + 'px' })
    }
  }

  // Screen rectangle of a control.
  bounds(c) {
    if (c.bounds) return c.bounds()
    const p = this.stage.scene.parts[this.stage.scene.partIndex[c.glow || c.parts[0]]], out = [1e9, 1e9, -1e9, -1e9], move = c.shift?.() || [0, 0, 0]
    for (let i = 0; i < 8; i++) {
      const [x, y] = this.screen(add([i & 1 ? p.hi[0] : p.lo[0], i & 2 ? p.hi[1] : p.lo[1], i & 4 ? p.hi[2] : p.lo[2]], move))
      out[0] = Math.min(out[0], x); out[1] = Math.min(out[1], y); out[2] = Math.max(out[2], x); out[3] = Math.max(out[3], y)
    }
    return out
  }

  // ---- ready-made controls ----------------------------------------------------------------------

  part(name) { return this.stage.scene.parts[this.stage.scene.partIndex[name]] }

  // Keeps a fan turning about its own axis. `speed` returns rpm, and `after` how the device it sits in has moved.
  spin(name, speed, after) {
    if (!(name in this.stage.scene.partIndex)) return
    const p = this.part(name), axis = unit(p.y)
    let angle = Math.random() * 6, rate = 0
    this.ticks.push(dt => {
      rate += (whirl(speed()) - rate) * Math.min(1, dt * 1.5)
      angle = (angle + rate * dt) % (2 * Math.PI)
      const rows = turn(p.at, axis, angle)
      this.stage.move(name, after ? chain(after(), rows) : rows)
    })
  }

  // The camera goal that shows a group of parts.
  frame3(names, { yaw = 0.2, pitch = 0.28, room = 1.25, least = 60, ...rest } = {}) {
    const parts = names.map(n => this.part(n)).filter(Boolean)
    if (!parts.length) return null
    const lo = [0, 1, 2].map(k => Math.min(...parts.map(p => p.lo[k]))), hi = [0, 1, 2].map(k => Math.max(...parts.map(p => p.hi[k])))
    const size = Math.hypot(...sub(hi, lo))
    return { target: scale(add(lo, hi), 0.5), yaw, pitch, distance: Math.max(least, size * room / (2 * Math.tan(this.stage.look.fov * Math.PI / 360))), ...rest }
  }

  // A knob that turns about its own axis. `sweep` is the angle between the lowest and the highest value.
  dial({ part, parts = [part], axis, at, min = 0, max = 100, step = 1, sweep = 4.7, endless = false, get, set, ...rest }) {
    const p = this.part(part), up = unit(axis || p.y), center = at || p.at
    const side = unit(cross(up, Math.abs(up[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0])), ahead = cross(up, side)
    const angle = q => { const v = this.stage.onPlane(...q, center, up); if (!v) return null; const d = sub(v, center); return Math.atan2(dot(d, side), dot(d, ahead)) }
    const spring = new Spring(get(), 0.18), span = max - min
    // Turned at the rim. A drag that starts near the middle works like a slider: up or right for more.
    const middle = 0.45 * Math.min(...[0, 1, 2].filter(i => Math.abs(up[i]) < 0.7).map(i => p.hi[i] - p.lo[i])) / 2
    let last, value, from
    const put = v => { v = endless ? min + ((v - min) % span + span) % span : clamp(v, min, max); set(Math.round(v / step) * step) }
    const c = {
      parts, min, max, step, get, set, cursor: 'grab', glow: part,
      down: (q, hit, e) => { const v = this.stage.onPlane(...q, center, up); last = angle(q); value = get(); from = v && Math.hypot(...sub(v, center)) < middle ? [e.clientX, e.clientY, value] : null },
      move: (q, e) => {
        if (from) return put(clamp(from[2] + (e.clientX - from[0] - e.clientY + from[1]) / 220 * span, endless ? -1e9 : min, endless ? 1e9 : max))
        const a = angle(q)
        if (a === null || last === null) { last = a; return }
        const d = Math.atan2(Math.sin(a - last), Math.cos(a - last))
        last = a
        // `d` is clockwise when seen from the front of the knob.
        value += d / sweep * span
        if (!endless) value = clamp(value, min - span * 0.05, max + span * 0.05)
        put(value)
      },
      nudge: n => put(get() + n * step * (span / step > 50 ? 2 : 1)),
      animate: dt => {
        const goal = get()
        if (endless) spring.value += Math.round((goal - spring.value) / span) * span
        spring.goal = goal
        spring.step(dt)
        this.stage.move(part, turn(center, up, -(spring.value - min) / span * sweep + (rest.offset || 0)))
      },
      ...rest,
    }
    return this.add(c)
  }

  // A cap that slides along `travel` (from the lowest to the highest value). `rest` is the value of the model as built.
  slider({ part, travel, rest = 0, normal = [0, 1, 0], min = 0, max = 100, step = 1, get, set, ...more }) {
    const p = this.part(part), long = dot(travel, travel), span = max - min, spring = new Spring(get(), 0.14)
    const along = q => { const v = this.stage.onPlane(...q, p.at, normal); return v && dot(sub(v, p.at), travel) / long }
    const shift = () => scale(travel, (spring.value - rest) / span)
    let grip = 0
    return this.add({
      parts: [part], min, max, step, get, set, cursor: 'grab', shift,
      down: q => { const a = along(q); if (a === null) return false; grip = a - (get() - rest) / span },
      move: q => { const a = along(q); if (a !== null) set(Math.round(clamp(rest + (a - grip) * span, min, max) / step) * step) },
      nudge: n => set(clamp(get() + n * step * (span / step > 50 ? 2 : 1), min, max)),
      animate: dt => { spring.goal = get(); spring.step(dt); this.stage.move(part, turn([0, 0, 0], [0, 1, 0], 0, shift())) },
      ...more,
    })
  }

  // A key that sinks while it is pressed.
  button({ part, press, sink = [0, -0.35, 0], ...more }) {
    const spring = new Spring(0, 0.12)
    let held = false, inside = true
    return this.add({
      parts: [part], press: () => { spring.value = 1; press() }, cursor: 'pointer',
      down: () => { held = inside = true },
      move: q => { inside = this.stage.pick(...q)?.part === part },
      up: () => { held = false; if (inside) press() },
      animate: dt => { spring.goal = held && inside ? 1 : 0; spring.step(dt); this.stage.move(part, turn([0, 0, 0], [0, 1, 0], 0, scale(sink, spring.value))) },
      ...more,
    })
  }
}

// CSS matrix3d that maps a w×h box onto four screen points.
export function quad(w, h, [a, b, c, d]) {
  const sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1]
  const dx1 = b[0] - c[0], dx2 = d[0] - c[0], dy1 = b[1] - c[1], dy2 = d[1] - c[1], det = dx1 * dy2 - dx2 * dy1 || 1e-9
  const g = (sx * dy2 - dx2 * sy) / det, k = (dx1 * sy - sx * dy1) / det
  const m = [
    (b[0] - a[0] + g * b[0]) / w, (b[1] - a[1] + g * b[1]) / w, 0, g / w,
    (d[0] - a[0] + k * d[0]) / h, (d[1] - a[1] + k * d[1]) / h, 0, k / h,
    0, 0, 1, 0, a[0], a[1], 0, 1,
  ]
  return `matrix3d(${m.map(v => +v.toFixed(8)).join(',')})`
}
