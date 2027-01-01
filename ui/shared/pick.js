// Finds what is under the pointer on the processor. Asking the graphics chip would make it finish everything else first.
const SMALL = 4

export class Picker {
  // `skip` tells which materials the pointer goes through.
  constructor(scene, skip) {
    const { place, index, tag, size, mid, verts } = scene, spot = this.spot = new Float32Array(verts * 3)
    for (let v = 0; v < verts; v++) for (let k = 0; k < 3; k++) spot[v * 3 + k] = place[v * 4 + k] / 32767 * size + mid[k]
    const lists = scene.parts.map(() => [])
    for (let i = 0; i < index.length; i += 3) if (!skip.includes(tag[index[i] * 2 + 1])) lists[Math.round(place[index[i] * 4 + 3])]?.push(i)
    const all = this.all = new Uint32Array(lists.reduce((n, l) => n + l.length, 0)), middle = this.middle = new Float32Array(index.length)
    this.scene = scene
    // Every box: its corners, then the first of its two boxes, or its first triangle and how many.
    this.box = new Float32Array(Math.max(1, all.length) * 12)
    this.next = new Int32Array(Math.max(1, all.length) * 4)
    this.boxes = 0
    let at = 0
    this.roots = lists.map(l => {
      if (!l.length) return -1
      for (const i of l) for (let k = 0; k < 3; k++) middle[i + k] = spot[index[i] * 3 + k] + spot[index[i + 1] * 3 + k] + spot[index[i + 2] * 3 + k]
      all.set(l, at)
      const root = this.boxes++
      this.split(root, at, at += l.length)
      return root
    })
    this.middle = null
    this.stack = new Int32Array(128)
  }

  split(me, from, to) {
    const { all, box, next, middle, spot } = this, { index } = this.scene, o = me * 6, low = [1e9, 1e9, 1e9], high = [-1e9, -1e9, -1e9]
    for (let k = 0; k < 3; k++) { box[o + k] = 1e9; box[o + 3 + k] = -1e9 }
    for (let n = from; n < to; n++) for (let k = 0; k < 3; k++) {
      const i = all[n], m = middle[i + k]
      for (let c = 0; c < 3; c++) { const x = spot[index[i + c] * 3 + k]; if (x < box[o + k]) box[o + k] = x; if (x > box[o + 3 + k]) box[o + 3 + k] = x }
      if (m < low[k]) low[k] = m
      if (m > high[k]) high[k] = m
    }
    const wide = high.map((h, k) => h - low[k]), axis = wide.indexOf(Math.max(...wide))
    if (to - from <= SMALL || !(wide[axis] > 0)) { next[me * 2] = from; next[me * 2 + 1] = to - from; return }
    // Halves the list around the middle of the box, or by count when that leaves one side empty.
    const cut = (low[axis] + high[axis]) / 2
    let a = from, b = to - 1
    while (a <= b) { if (middle[all[a] + axis] < cut) a++; else { const t = all[a]; all[a] = all[b]; all[b--] = t } }
    if (a === from || a === to) a = (from + to) >> 1
    const first = this.boxes
    this.boxes += 2
    next[me * 2] = first; next[me * 2 + 1] = 0
    this.split(first, from, a)
    this.split(first + 1, a, to)
  }

  // The nearest triangle along a ray, in parts that have moved by `parts` (3x4 matrices).
  pick(eye, dir, parts, near) {
    const { spot, all, box, next, roots, stack } = this, { index, tag } = this.scene
    let best = Infinity, part = -1, led = 0, mat = 0
    for (let p = 0; p < roots.length; p++) {
      if (roots[p] < 0) continue
      const m = parts.subarray(p * 12, p * 12 + 12)
      const [a, b, c, tx, d, e, f, ty, g, h, i, tz] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C
      if (Math.abs(det) < 1e-9) continue            // hidden
      const back = (x, y, z) => [(A * x + (c * h - b * i) * y + (b * f - c * e) * z) / det, (B * x + (a * i - c * g) * y + (c * d - a * f) * z) / det, (C * x + (b * g - a * h) * y + (a * e - b * d) * z) / det]
      const [ox, oy, oz] = back(eye[0] - tx, eye[1] - ty, eye[2] - tz), [dx, dy, dz] = back(...dir), ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12)
      let top = 0
      stack[top++] = roots[p]
      while (top) {
        const n = stack[--top], o = n * 6
        const x0 = (box[o] - ox) * ix, x1 = (box[o + 3] - ox) * ix, y0 = (box[o + 1] - oy) * iy, y1 = (box[o + 4] - oy) * iy, z0 = (box[o + 2] - oz) * iz, z1 = (box[o + 5] - oz) * iz
        const enter = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), leave = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1))
        if (enter > leave + 1e-4 || leave < near || enter > best) continue
        const first = next[n * 2], count = next[n * 2 + 1]
        if (!count) { stack[top++] = first; stack[top++] = first + 1; continue }
        for (let q = first; q < first + count; q++) {
          const t = all[q], i0 = index[t] * 3, i1 = index[t + 1] * 3, i2 = index[t + 2] * 3
          const ax = spot[i0], ay = spot[i0 + 1], az = spot[i0 + 2], ux = spot[i1] - ax, uy = spot[i1 + 1] - ay, uz = spot[i1 + 2] - az, vx = spot[i2] - ax, vy = spot[i2 + 1] - ay, vz = spot[i2 + 2] - az
          const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx, k = ux * px + uy * py + uz * pz
          if (Math.abs(k) < 1e-12) continue
          const sx = ox - ax, sy = oy - ay, sz = oz - az, u = (sx * px + sy * py + sz * pz) / k
          if (u < 0 || u > 1) continue
          const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (dx * qx + dy * qy + dz * qz) / k
          if (v < 0 || u + v > 1) continue
          const far = (vx * qx + vy * qy + vz * qz) / k
          if (far <= near || far >= best) continue
          best = far
          part = p
          mat = tag[index[t] * 2 + 1]
          led = tag[index[t] * 2] * (1 - u - v) + tag[index[t + 1] * 2] * u + tag[index[t + 2] * 2] * v
        }
      }
    }
    return part < 0 ? null : { part, mat, led: Math.floor(led / 32 + 1e-3) }
  }
}
