// Column-major 4x4 matrices and small vectors.
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const unit = a => scale(a, 1 / (Math.hypot(...a) || 1))
export const mix = (a, b, t) => a + (b - a) * t
export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
export const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t) }

export function multiply(a, b) {
  const out = new Float32Array(16)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]
  return out
}

export function perspective(fov, aspect, near, far, shiftX = 0, shiftY = 0) {
  const f = 1 / Math.tan(fov * Math.PI / 360)
  // Narrow windows keep the width in view instead of the height.
  const fit = Math.min(1, aspect / 1.25)
  return new Float32Array([f * fit / aspect, 0, 0, 0, 0, f * fit, 0, 0, shiftX, shiftY, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0])
}

export function lookAt(eye, target, up = [0, 1, 0]) {
  const z = unit(sub(eye, target))
  const x = unit(cross(up, z))
  const y = cross(z, x)
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1])
}

export function invert(m) {
  const out = new Float32Array(16)
  const a = Array.from({ length: 4 }, (_, r) => [m[r], m[4 + r], m[8 + r], m[12 + r], +(r === 0), +(r === 1), +(r === 2), +(r === 3)])
  for (let c = 0; c < 4; c++) {
    let p = c
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r
    ;[a[c], a[p]] = [a[p], a[c]]
    const d = a[c][c] || 1e-12
    for (let k = 0; k < 8; k++) a[c][k] /= d
    for (let r = 0; r < 4; r++) if (r !== c) {
      const f = a[r][c]
      for (let k = 0; k < 8; k++) a[r][k] -= f * a[c][k]
    }
  }
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) out[c * 4 + r] = a[r][4 + c]
  return out
}

// Three rows of a rigid move: turn by `angle` about `axis` through `at`, then shift.
export function turn(at, axis, angle, shift = [0, 0, 0]) {
  const [x, y, z] = axis, c = Math.cos(angle), s = Math.sin(angle), k = 1 - c
  const r = [
    [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
    [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
    [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
  ]
  return r.flatMap((row, i) => [...row, at[i] - dot(row, at) + shift[i]])
}

// Two moves after each other: first `b`, then `a`.
export const chain = (a, b) => Array.from({ length: 12 }, (_, i) => {
  const r = i & 12, c = i & 3
  return a[r] * b[c] + a[r + 1] * b[4 + c] + a[r + 2] * b[8 + c] + (c === 3 ? a[r + 3] : 0)
})

// A critically damped spring; `soft` is roughly the seconds it takes to settle.
export class Spring {
  constructor(value, soft = 0.5) {
    this.value = value
    this.goal = value
    this.speed = 0
    this.soft = soft
  }
  jump(value) { this.value = this.goal = value; this.speed = 0 }
  step(dt) {
    const w = 4.6 / this.soft
    const x = this.value - this.goal
    const e = Math.exp(-w * dt)
    const k = (this.speed + w * x) * dt
    this.value = this.goal + (x + k) * e
    this.speed = (this.speed - w * k) * e
    if (Math.abs(this.value - this.goal) < 1e-5 && Math.abs(this.speed) < 1e-5) this.jump(this.goal)
    return this.value
  }
  get resting() { return this.speed === 0 && this.value === this.goal }
}

// How fast a drawn fan turns, in radians per second. More rpm is always faster, but never so fast that the blades seem to stand still.
export const whirl = rpm => 16.5 * (1 - Math.exp(-rpm / 2000))
