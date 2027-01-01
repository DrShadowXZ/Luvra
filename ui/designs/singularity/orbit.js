// The devices themselves: small models that circle the hole above their rings. A chosen one comes to the front.
import { add, dot, scale, Spring, sub, unit } from '../../shared/math.js'

// Rotations as quaternions, so one can turn into another.
export const about = (axis, angle) => [...scale(unit(axis), Math.sin(angle / 2)), Math.cos(angle / 2)]
export const after = ([a, b, c, d], [x, y, z, w]) => [d * x + a * w + b * z - c * y, d * y - a * z + b * w + c * x, d * z + a * y - b * x + c * w, d * w - a * x - b * y - c * z]
const between = (p, q, t) => {
  const s = p.reduce((n, v, i) => n + v * q[i], 0) < 0 ? -1 : 1, r = p.map((v, i) => v * (1 - t) + q[i] * s * t), n = Math.hypot(...r)
  return r.map(v => v / n)
}
const matrix = ([x, y, z, w]) => [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
const apply = (m, v) => m.map(row => dot(row, v))
const ease = t => t * t * (3 - 2 * t)

export class Orbit {
  constructor(stage, hole) {
    this.stage = stage
    this.hole = hole
    this.bodies = new Map()
    this.rows = {}
    this.front = null    // where the chosen devices are shown: { at, turn, size }
    this.time = 0
  }

  bounds(parts) {
    const { parts: all, partIndex } = this.stage.scene, list = parts.map(n => all[partIndex[n]]).filter(Boolean)
    const lo = [0, 1, 2].map(k => Math.min(...list.map(p => p.lo[k]))), hi = [0, 1, 2].map(k => Math.max(...list.map(p => p.hi[k])))
    return { mid: scale(add(lo, hi), 0.5), size: Math.hypot(...sub(hi, lo)) }
  }

  // `list` holds what flies around now: { name, key, parts }. The rest falls into the hole.
  set(list) {
    for (const b of this.bodies.values()) { b.gone = true; b.start = null }
    list.forEach((item, i) => {
      const b = this.bodies.get(item.name) || {
        ...this.bounds(item.parts), turn: i * 2.399963, high: 0.95 + (i * 0.618 % 1) * 0.8, axis: unit([Math.sin(i * 5.1), 1.6, Math.cos(i * 3.7)]), spin: i * 1.3,
        out: new Spring(0, 1.7), near: new Spring(0, 1.25), far: new Spring(8, 1),
      }
      this.bodies.set(item.name, Object.assign(b, item, { gone: false }))
      // They come out one after the other.
      if (b.out.value) b.out.goal = 1; else b.start = this.time + i * 0.05
    })
    for (const b of this.bodies.values()) if (b.gone) b.out.goal = 0
  }

  // The bodies of these names gather in front, in the arrangement they have in the computer.
  gather(names, view) {
    this.front = names.length ? view : this.front
    if (names.length) this.group = this.bounds(names.flatMap(n => this.bodies.get(n)?.parts || []))
    for (const [name, b] of this.bodies) b.near.goal = names.includes(name) ? 1 : 0
  }

  where(name) { return this.bodies.get(name)?.at }

  // `far(key)` tells the radius of a ring, `sway` turns the chosen device a little.
  step(dt, far, sway) {
    this.time += dt
    const { hole, front, group } = this, small = 15.5
    for (const b of this.bodies.values()) {
      if (b.start != null && this.time > b.start) { b.out.goal = 1; b.start = null }
      const out = b.out.step(dt), near = ease(Math.min(1, Math.max(0, b.near.step(dt)))), r0 = far(b.key)
      if (r0) b.far.goal = r0
      const ring = Math.max(2.4, b.far.step(dt))
      b.turn += dt * 0.9 * ring ** -1.5 * 2
      b.spin += dt * 0.22
      b.shown = out > 0.02
      if (!b.shown) continue
      let r = ring, a = b.turn, y = b.high, size = small / b.size, q = after(about(b.axis, b.spin), about([1, 0, 0], 0.5))
      if (near > 0 && front) {
        const turn = after(sway, front.turn), s = front.size / group.size, p = hole.into(add(front.at, apply(matrix(turn), scale(sub(b.mid, group.mid), s))))
        const a1 = Math.atan2(p[2], p[0])
        a += Math.atan2(Math.sin(a1 - a), Math.cos(a1 - a)) * near
        r += (Math.hypot(p[0], p[2]) - r) * near
        y += (p[1] - y) * near
        size *= (s / size) ** near
        q = between(q, turn, near)
      }
      // On the way in and out it spirals, gets small and is drawn out towards the hole.
      const k = Math.min(1, Math.max(0, out)), away = 1 - k
      r = 1 + (r - 1) * k ** 0.8
      a += away * away * 5
      y *= k
      size *= Math.min(1, k * 1.5)
      const at = b.at = hole.out([r * Math.cos(a), y, r * Math.sin(a)]), n = unit(at), pull = away * 2.6, m = matrix(q)
      const rows = [0, 1, 2].map(i => [0, 1, 2].map(j => size * (m[i][j] + pull * n[i] * (n[0] * m[0][j] + n[1] * m[1][j] + n[2] * m[2][j]))))
      const full = rows.flatMap((row, i) => [...row, at[i] - dot(row, b.mid)])
      b.reach = size * b.size / 2
      for (const p of b.parts) this.rows[p] = full
    }
  }

  // Which parts are in the scene now.
  get parts() { return [...this.bodies.values()].filter(b => b.shown).flatMap(b => b.parts) }
}
