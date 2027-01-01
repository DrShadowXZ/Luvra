// Draws a baked scene with live LED colours.
import * as code from './shaders.js'
import { Picker } from './pick.js'
import { add, clamp, cross, dot, invert, lookAt, mix, multiply, perspective, scale, Spring, sub, unit } from './math.js'

const LED = 2, GLASS = 3, FLOOR = 4, KEY = 6, DECAL = 7, GLYPH = 20, LAMPS = 12

// colour, roughness, then metal, gloss, texture, own light. Sizes and ids match bake.blood.
export const MATERIALS = {
  0: [[0.03, 0.032, 0.036], 0.42, 0, 0.5, 0, 0],      // paint
  1: [[0.62, 0.63, 0.66], 0.34, 0.92, 0, 1, 0],       // metal
  2: [[0.6, 0.6, 0.6], 0.4, 0, 0, 0, 1],              // LED
  3: [[0.02, 0.02, 0.02], 0.02, 0, 1, 0, 0],          // glass
  4: [[0.018, 0.019, 0.022], 0.2, 0, 1, 0, 0],        // floor
  5: [[0.62, 0.64, 0.68], 0.3, 0, 0.6, 0, 0],         // fan blade
  6: [[0.05, 0.052, 0.058], 0.55, 0, 0.2, 4, 0],      // key cap
  7: [[1, 1, 1], 0.6, 0, 0, 0, 0],                    // decal
  8: [[0.01, 0.01, 0.01], 0.08, 0, 1, 0, 2.2],        // screen
  9: [[0.022, 0.022, 0.024], 0.6, 0, 0, 4, 0],        // rubber
  10: [[0.7, 0.68, 0.65], 0.85, 0, 0, 4, 0],          // wall
  11: [[0.44, 0.27, 0.15], 0.5, 0, 0.3, 3, 0],        // wood
  12: [[0.06, 0.063, 0.072], 0.9, 0, 0, 2, 0],        // fabric
  13: [[0.9, 0.32, 0.1], 0.45, 0, 0.3, 0, 0],         // accent
  14: [[0.02, 0.023, 0.028], 0.5, 0, 0.4, 0, 0],      // circuit board
  15: [[0.85, 0.66, 0.38], 0.3, 0.95, 0, 1, 0],       // brass
  16: [[0.68, 0.69, 0.71], 0.36, 0, 0.5, 0, 0],       // shell
  17: [[0.12, 0.3, 0.08], 0.55, 0, 0.3, 0, 0],        // leaf
  18: [[0.8, 0.78, 0.74], 0.8, 0, 0, 4, 0],           // paper
  19: [[0.016, 0.017, 0.019], 0.6, 0, 0.1, 0, 0],     // dark plastic
  20: [[1, 1, 1], 0.5, 0, 0, 0, 0],                   // lit legend
  21: [[0.42, 0.27, 0.16], 0.42, 0, 0.3, 5, 0],       // floor boards
  22: [[0.5, 0.48, 0.46], 0.95, 0, 0, 2, 0],          // rug
  23: [[0.012, 0.012, 0.013], 0.3, 0, 0.8, 6, 0],     // vinyl
}

export class Stage {
  constructor(canvas, scene, look = {}) {
    this.canvas = canvas
    this.scene = scene
    this.look = {
      fov: 30, exposure: 1, glow: 5, emit: 26, bloom: 0.09, grain: 0.02, fringe: 0.004, shade: 0.35, ripple: 0,
      blur: 0, most: 9, tilt: 0, floor: 0, near: 4, far: 1200, fog: [110, 320],
      skyLow: [0.012, 0.013, 0.017], skyHigh: [0.03, 0.034, 0.045], sky: [0.02, 0.022, 0.03],
      areas: scene.areas.map(() => [1, 1, 1]), areaShine: 1.4, accent: [0.5, 0.7, 1], samples: 4, sharp: 1,
      ...look,
    }
    this.materials = structuredClone(MATERIALS)
    Object.assign(this.materials, look.materials)
    this.colors = new Float32Array(scene.leds * 3)
    this.time = 0
    this.wind = 1        // how fast the threads move
    this.blown = 0
    this.hover = 0
    this.chosen = 0
    this.hidden = new Set()
    this.feet = feet(scene)
    this.camera = {
      target: [0, 1, 2].map(() => new Spring(0, 1.1)), yaw: new Spring(0, 1.1), pitch: new Spring(0.3, 1.1), distance: new Spring(150, 1.1),
      shiftX: new Spring(0, 0.9), shiftY: new Spring(0, 0.9), focus: new Spring(0, 0.9),
    }
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!look.keep })
    if (!gl) throw new Error('WebGL2 is not available')
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('No high-range drawing buffers')
    gl.getExtension('OES_texture_float_linear')
    this.setup()
  }

  setup() {
    const { gl, scene } = this
    const program = (...shaders) => this.program(...shaders)
    this.forward = program(code.FORWARD_VERTEX, code.FORWARD_FRAGMENT)
    this.depth = program(code.DEPTH_VERTEX, code.NOTHING)
    this.lit = program(code.LIGHT_VERTEX, code.NOTHING, ['vE'])
    this.backdrop = program(code.SCREEN_VERTEX, code.BACKDROP)
    this.down = program(code.SCREEN_VERTEX, code.BLUR_DOWN)
    this.up = program(code.SCREEN_VERTEX, code.BLUR_UP)
    this.lens = program(code.SCREEN_VERTEX, code.LENS)
    this.finish = program(code.SCREEN_VERTEX, code.FINISH)
    this.streaks = program(code.STREAK_VERTEX, code.STREAK_FRAGMENT)
    this.empty = gl.createVertexArray()

    const vao = this.vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    const buffer = (data, slots, target = gl.ARRAY_BUFFER) => {
      gl.bindBuffer(target, gl.createBuffer())
      gl.bufferData(target, data, gl.STATIC_DRAW)
      for (const [i, size, type, norm, stride, offset] of slots) {
        gl.enableVertexAttribArray(i)
        gl.vertexAttribPointer(i, size, type, norm, stride, offset)
      }
    }
    buffer(scene.place, [[0, 4, gl.SHORT, true, 8, 0]])
    buffer(scene.normal, [[1, 4, gl.BYTE, true, 4, 0]])
    buffer(scene.uv, [[2, 2, gl.UNSIGNED_SHORT, true, 4, 0]])
    buffer(scene.tag, [[3, 1, gl.UNSIGNED_SHORT, false, 4, 0], [4, 1, gl.UNSIGNED_BYTE, false, 4, 2]])
    buffer(scene.index, [], gl.ELEMENT_ARRAY_BUFFER)
    const light = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, light)
    gl.bufferData(gl.ARRAY_BUFFER, scene.verts * 12, gl.DYNAMIC_COPY)
    gl.enableVertexAttribArray(5)
    gl.vertexAttribPointer(5, 3, gl.FLOAT, false, 12, 0)
    gl.bindVertexArray(null)
    gl.bindBuffer(gl.ARRAY_BUFFER, null)
    this.lightOut = gl.createTransformFeedback()
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, this.lightOut)
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, light)
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null)

    const texels = scene.stride / 4, wide = Math.floor(2048 / texels), high = Math.ceil(scene.verts / wide)
    const rows = new Uint8Array(2048 * high * 4)
    for (let y = 0; y < high; y++) rows.set(scene.light.subarray(y * wide * scene.stride, Math.min((y + 1) * wide, scene.verts) * scene.stride), y * 2048 * 4)
    this.lightMap = this.texture(gl.RGBA8, 2048, high, gl.RGBA, gl.UNSIGNED_BYTE, rows)
    this.parts = new Float32Array(scene.parts.length * 12)
    for (let i = 0; i < scene.parts.length; i++) this.parts.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], i * 12)
    this.partMap = this.texture(gl.RGBA32F, 3, scene.parts.length, gl.RGBA, gl.FLOAT, this.parts)
    this.ledRows = new Float32Array(scene.leds * 3 * 4)
    this.ledMap = this.texture(gl.RGBA32F, scene.leds, 3, gl.RGBA, gl.FLOAT, this.ledRows)
    this.atlas = this.texture(gl.RGBA8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    this.screen = this.texture(gl.RGBA8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    this.gains = new Float32Array(96 * 3)
    this.picker = new Picker(scene, [GLASS, DECAL])
  }

  // `captures` names what the vertex shader writes back into a buffer.
  program(vertex, fragment, captures = null) {
    const { gl } = this, p = gl.createProgram()
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(type)
      gl.shaderSource(s, text)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s))
      gl.attachShader(p, s)
    }
    if (captures) gl.transformFeedbackVaryings(p, captures, gl.INTERLEAVED_ATTRIBS)
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p))
    const at = {}
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const name = gl.getActiveUniform(p, i).name
      at[name.replace('[0]', '')] = gl.getUniformLocation(p, name)
    }
    return { p, at }
  }

  texture(inner, w, h, format, type, data, filter) {
    const { gl } = this, t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, data)
    filter ??= gl.NEAREST
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return t
  }

  // Copies a 2D canvas into the label atlas or the display.
  picture(which, canvas) {
    const { gl } = this
    gl.bindTexture(gl.TEXTURE_2D, this[which])
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic')
    if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8)
    this.high = { ...this.high, [which]: canvas.height }
  }
  // Replaces a part of a picture. `x` and `y` count from its top left corner.
  patch(which, canvas, x, y) {
    const { gl } = this
    gl.bindTexture(gl.TEXTURE_2D, this[which])
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, this.high[which] - y - canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, canvas)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.generateMipmap(gl.TEXTURE_2D)
  }

  target(w, h, inner, format, type, { depth = false, mips = false } = {}) {
    const { gl } = this
    const t = { w, h, frame: gl.createFramebuffer(), color: this.texture(inner, w, h, format, type, null, gl.LINEAR) }
    if (mips) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.frame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.color, 0)
    if (depth) {
      t.depth = this.texture(gl.DEPTH_COMPONENT24, w, h, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t.depth, 0)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    return t
  }

  resize(w, h, samples = this.look.samples) {
    const { gl } = this
    w = Math.max(8, Math.round(w)); h = Math.max(8, Math.round(h))
    if (this.w === w && this.h === h && this.samples === samples) return
    this.samples = samples
    for (const t of [this.main, this.mirror, this.soft, ...(this.chain || [])]) if (t) {
      gl.deleteTexture(t.color); if (t.depth) gl.deleteTexture(t.depth); gl.deleteFramebuffer(t.frame)
    }
    if (this.multi) { gl.deleteFramebuffer(this.multi.frame); this.multi.stores.forEach(s => gl.deleteRenderbuffer(s)) }
    this.w = this.canvas.width = w
    this.h = this.canvas.height = h
    const half = [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT]
    this.main = this.target(w, h, ...half, { depth: true })
    this.mirror = this.target(w >> 1, h >> 1, ...half, { depth: true, mips: true })
    this.soft = this.target(w, h, ...half)
    this.chain = []
    for (let i = 1, cw = w, ch = h; i <= 7 && Math.min(cw, ch) > 12; i++) { cw >>= 1; ch >>= 1; this.chain.push(this.target(cw, ch, ...half)) }
    this.multi = { frame: gl.createFramebuffer(), stores: [] }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.multi.frame)
    for (const [format, slot] of [[gl.RGBA16F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
      const s = gl.createRenderbuffer()
      gl.bindRenderbuffer(gl.RENDERBUFFER, s)
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, Math.min(samples, gl.getParameter(gl.MAX_SAMPLES)), format, w, h)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, s)
      this.multi.stores.push(s)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  // Moves a part with a 3x4 matrix from math.turn().
  move(name, rows) {
    const i = this.scene.partIndex[name]
    if (i !== undefined && !this.hidden.has(name)) this.parts.set(rows, i * 12)
  }

  // Hides a part, for example a device that is not connected, or brings it back.
  show(name, visible) {
    if (visible === !this.hidden.has(name)) return
    this.hidden.delete(name)
    this.move(name, visible ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] : new Float32Array(12))
    if (!visible) this.hidden.add(name)
  }

  fly({ target, yaw, pitch, distance, shiftX, shiftY, focus }, now = false) {
    const c = this.camera
    const go = (s, v) => { if (v !== undefined) now ? s.jump(v) : s.goal = v }
    if (target) c.target.forEach((s, i) => go(s, target[i]))
    if (yaw !== undefined && !now) yaw = c.yaw.value + Math.atan2(Math.sin(yaw - c.yaw.value), Math.cos(yaw - c.yaw.value))
    go(c.yaw, yaw); go(c.pitch, pitch); go(c.distance, distance); go(c.shiftX, shiftX); go(c.shiftY, shiftY); go(c.focus, focus)
  }

  step(dt) {
    this.time += dt
    this.blown += dt * this.wind
    const c = this.camera
    for (const s of [...c.target, c.yaw, c.pitch, c.distance, c.shiftX, c.shiftY, c.focus]) s.step(dt)
  }

  aim() {
    const c = this.camera, t = c.target.map(s => s.value), p = c.pitch.value, y = c.yaw.value, d = c.distance.value
    this.eye = add(t, [Math.sin(y) * Math.cos(p) * d, Math.sin(p) * d, Math.cos(y) * Math.cos(p) * d])
    this.view = multiply(perspective(this.look.fov, this.w / this.h, this.look.near, this.look.far, c.shiftX.value, c.shiftY.value), lookAt(this.eye, t))
    this.inverse = invert(this.view)
  }

  // Screen position (0..1 from the top left) and distance of a point in the scene.
  project(p) {
    const m = this.view, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]
    return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w * 0.5 + 0.5, 0.5 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w * 0.5, w]
  }

  ray(x, y) {
    const m = this.inverse, u = x * 2 - 1, v = 1 - y * 2
    const q = [0, 1, 2, 3].map(r => m[r] * u + m[4 + r] * v + m[8 + r] + m[12 + r])
    return { from: this.eye, dir: unit(sub([q[0] / q[3], q[1] / q[3], q[2] / q[3]], this.eye)) }
  }

  // Where the pointer meets a plane through `at` facing `normal`.
  onPlane(x, y, at, normal) {
    const { from, dir } = this.ray(x, y), k = dot(dir, normal)
    if (Math.abs(k) < 1e-5) return null
    const t = dot(sub(at, from), normal) / k
    return t > 0 ? add(from, scale(dir, t)) : null
  }

  // The part and LED under a point (0..1 from the top left).
  pick(x, y) {
    if (!this.view) return null
    const { from, dir } = this.ray(x, y), hit = this.picker.pick(from, dir, this.parts, this.look.near)
    return hit && { part: this.scene.parts[hit.part].name, led: [LED, KEY, GLYPH].includes(hit.mat) ? hit.led : -1 }
  }

  bind(program, slots) {
    const { gl } = this
    gl.useProgram(program.p)
    Object.entries(slots).forEach(([name, texture], i) => {
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.uniform1i(program.at[name], i)
    })
  }

  useMesh(program, mirror, reflect = null) {
    const { gl, scene, look } = this, u = program.at
    const slots = { uParts: this.partMap }
    if (program === this.forward) Object.assign(slots, { uLeds: this.ledMap, uAtlas: this.atlas, uScreen: this.screen, uReflect: reflect || this.atlas })
    this.bind(program, slots)
    gl.bindVertexArray(this.vao)
    gl.uniformMatrix4fv(u.uView, false, this.view)
    gl.uniform3fv(u.uMid, scene.mid)
    gl.uniform1f(u.uSize, scene.size)
    gl.uniform1f(u.uMirror, mirror)
    gl.uniform1f(u.uFloor, look.floor)
    if (program !== this.forward) return
    // The mirrored world is seen from below the floor.
    gl.uniform3fv(u.uEye, mirror < 0 ? [this.eye[0], 2 * look.floor - this.eye[1], this.eye[2]] : this.eye)
    gl.uniform1f(u.uGlow, look.glow)
    gl.uniform1f(u.uTime, this.time)
    gl.uniform1f(u.uFogNear, look.fog[0]); gl.uniform1f(u.uFogFar, look.fog[1])
    gl.uniform1f(u.uRipple, look.ripple)
    gl.uniform3fv(u.uSkyLow, look.skyLow); gl.uniform3fv(u.uSkyHigh, look.skyHigh); gl.uniform3fv(u.uAccent, look.accent)
    gl.uniform1i(u.uHover, this.hover); gl.uniform1i(u.uChosen, this.chosen)
    gl.uniform1i(u.uHasReflect, reflect ? 1 : 0)
    gl.uniform2f(u.uPixel, 1 / this.w, 1 / this.h)
    const a = new Float32Array(32 * 4), b = new Float32Array(32 * 4)
    for (const [id, m] of Object.entries(this.materials)) { a.set([...m[0], m[1]], id * 4); b.set(m.slice(2), id * 4) }
    gl.uniform4fv(u.uMat, a); gl.uniform4fv(u.uMat2, b)
    const n = Math.min(4, scene.areas.length)
    gl.uniform1i(u.uAreas, n)
    for (const [slot, k] of [[u.uAreaO, 0], [u.uAreaU, 1], [u.uAreaV, 2]]) if (n) gl.uniform3fv(slot, scene.areas.slice(0, n).flatMap(q => q[k]))
    if (n) gl.uniform3fv(u.uAreaC, look.areas.slice(0, n).flatMap(c => scale(c, look.areaShine)))
    const feet = this.feet.filter(f => !this.hidden.has(f.name))
    gl.uniform1i(u.uFeet, feet.length)
    if (feet.length) { gl.uniform4fv(u.uFootAt, feet.flatMap(f => f.at)); gl.uniform2fv(u.uFootOn, feet.flatMap(f => f.on)) }
    gl.uniform1i(u.uLamps, this.lampCount)
    if (this.lampCount) { gl.uniform4fv(u.uLampP, this.lampP); gl.uniform3fv(u.uLampC, this.lampC) }
  }

  // Turns LED colours into channel gains, strip textures and highlight lamps.
  lightUp() {
    const { gl, scene, look, colors } = this, rows = this.ledRows, n = scene.leds
    this.gains.fill(0)
    const counts = this.counts ??= scene.routes.reduce((c, r) => (c[r]++, c), new Array(96).fill(0))
    for (let i = 0; i < n; i++) {
      const g = scene.routes[i] * 3
      for (let k = 0; k < 3; k++) this.gains[g + k] += colors[i * 3 + k] / counts[scene.routes[i]] * look.emit
    }
    for (const [base, count] of Object.values(scene.strips)) for (let i = 0; i < count; i++) {
      const me = base + i, before = base + (i + count - 1) % count, after = base + (i + 1) % count
      for (let k = 0; k < 3; k++) {
        const c = colors[me * 3 + k]
        rows[me * 4 + k] = (c + colors[before * 3 + k]) / 2
        rows[(n + me) * 4 + k] = c
        rows[(2 * n + me) * 4 + k] = (c + colors[after * 3 + k]) / 2
      }
    }
    const first = scene.channels - 1 - scene.areas.length
    look.areas.forEach((c, i) => this.gains.set(c, (first + i) * 3))
    this.gains.set(look.sky, (scene.channels - 1) * 3)
    for (let c = 0; c < scene.stride; c++) for (let k = 0; k < 3; k++) this.gains[c * 3 + k] *= scene.scale[c]
    gl.bindTexture(gl.TEXTURE_2D, this.ledMap)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, 3, gl.RGBA, gl.FLOAT, rows)
    gl.bindTexture(gl.TEXTURE_2D, this.partMap)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 3, scene.parts.length, gl.RGBA, gl.FLOAT, this.parts)
    this.lampP ??= new Float32Array(LAMPS * 4)
    this.lampC ??= new Float32Array(LAMPS * 3)
    this.lampCount = 0
    // Each highlight stands for a few LED strips next to each other, and sits where they are brightest.
    for (const group of this.lampGroups ??= gather(scene.lamps.filter(s => s.name !== 'wheel'), LAMPS)) {
      const c = [0, 0, 0], at = [0, 0, 0]
      let all = 0, wide = 0
      for (const s of group) {
        let sum = 0
        for (let i = 0; i < s.count; i++) for (let k = 0; k < 3; k++) { const v = colors[(s.base + i) * 3 + k] / s.count; c[k] += v; sum += v }
        for (let k = 0; k < 3; k++) at[k] += s.at[k] * sum
        all += sum
      }
      if (all < 1e-3) continue
      for (let k = 0; k < 3; k++) at[k] /= all
      for (const s of group) wide = Math.max(wide, Math.hypot(...sub(s.at, at)))
      this.lampP.set([...at, 5 + wide * 0.7], this.lampCount * 4)
      this.lampC.set(scale(c, look.emit * 15), this.lampCount * 3)
      this.lampCount++
    }
  }

  // Lights every vertex. Nothing to do while the colours stand still.
  relight() {
    const { gl, scene, gains } = this
    if (this.lastGains?.every((g, i) => g === gains[i])) return
    this.lastGains = gains.slice()
    this.bind(this.lit, { uLight: this.lightMap })
    gl.uniform1i(this.lit.at.uTexels, scene.stride / 4)
    gl.uniform3fv(this.lit.at.uGain, gains)
    gl.bindVertexArray(this.empty)
    gl.enable(gl.RASTERIZER_DISCARD)
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, this.lightOut)
    gl.beginTransformFeedback(gl.POINTS)
    gl.drawArrays(gl.POINTS, 0, scene.verts)
    gl.endTransformFeedback()
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null)
    gl.disable(gl.RASTERIZER_DISCARD)
  }

  paint(target, w, h, mirror, reflect) {
    const { gl } = this
    gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    gl.viewport(0, 0, w, h)
    gl.depthMask(true)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND)
    this.bind(this.backdrop, {})
    gl.bindVertexArray(this.empty)
    const u = this.backdrop.at
    gl.uniformMatrix4fv(u.uInverse, false, this.inverse)
    gl.uniform3fv(u.uEye, this.eye); gl.uniform1f(u.uMirror, mirror)
    gl.uniform3fv(u.uSkyLow, this.look.skyLow); gl.uniform3fv(u.uSkyHigh, this.look.skyHigh)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.enable(gl.DEPTH_TEST)
    // A design can draw a world of its own, and says whether the models belong in it. They always tell what is under the pointer.
    if (this.world && !this.world()) return
    this.relight()
    const draw = test => { for (const [mat, start, count] of this.scene.groups) if (test(mat)) gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, start * 4) }
    const clear = [GLASS, DECAL, GLYPH], solid = mat => !clear.includes(mat) && !(mirror < 0 && mat === FLOOR)
    if (mirror > 0) {
      gl.colorMask(false, false, false, false)
      this.useMesh(this.depth, 1)
      draw(solid)
      gl.colorMask(true, true, true, true)
      gl.depthFunc(gl.LEQUAL)
      gl.depthMask(false)
    }
    this.useMesh(this.forward, mirror, reflect)
    draw(solid)
    gl.depthFunc(gl.LESS)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.depthMask(false)
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2)
    draw(mat => mat === DECAL || mat === GLYPH)
    gl.disable(gl.POLYGON_OFFSET_FILL)
    if (mirror > 0) this.drawStreaks()
    if (mirror > 0) { this.useMesh(this.forward, mirror, reflect); draw(mat => mat === GLASS) }
    gl.depthMask(true)
    gl.disable(gl.BLEND)
  }

  // Glowing threads that follow paths: { points: [[x,y,z]...], speed, spread, strength, tint }.
  setStreaks(paths) {
    const { gl } = this, wide = 48
    this.flow = paths
    const data = new Float32Array(wide * paths.length * 4)
    paths.forEach((path, row) => {
      const p = path.points, last = p.length - 1
      for (let i = 0; i < wide; i++) {
        const x = i / (wide - 1) * last, k = Math.min(last - 1, Math.floor(x)), t = x - k
        const [a, b, c, d] = [p[Math.max(0, k - 1)], p[k], p[k + 1], p[Math.min(last, k + 2)]]
        for (let q = 0; q < 3; q++) data[(row * wide + i) * 4 + q] = 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3)
      }
    })
    if (this.pathMap) gl.deleteTexture(this.pathMap)
    this.pathMap = this.texture(gl.RGBA32F, wide, paths.length, gl.RGBA, gl.FLOAT, data)
  }

  drawStreaks() {
    const { gl, flow } = this
    if (!flow?.some(f => f.strength > 0.001)) return
    this.bind(this.streaks, { uPaths: this.pathMap })
    const u = this.streaks.at, run = new Float32Array(64), tint = new Float32Array(48)
    for (let i = 0; i < 16; i++) {
      const k = i % flow.length, f = flow[k]
      run.set([k, f.speed, f.spread, f.strength], i * 4)
      tint.set(f.tint, i * 3)
    }
    gl.uniformMatrix4fv(u.uView, false, this.view)
    gl.uniform1f(u.uTime, this.blown); gl.uniform1f(u.uLength, 0.22); gl.uniform1f(u.uAspect, this.w / this.h); gl.uniform1f(u.uWide, this.look.thread || 0.35)
    gl.uniform1i(u.uPoints, 48)
    gl.uniform4fv(u.uRun, run); gl.uniform3fv(u.uTint, tint)
    gl.bindVertexArray(this.empty)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 24, 640)
  }

  draw() {
    const { gl, look } = this
    this.aim()
    this.lightUp()
    const fill = (program, target, slots, set) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.frame : null)
      gl.viewport(0, 0, target ? target.w : this.w, target ? target.h : this.h)
      this.bind(program, slots)
      set(program.at)
      gl.bindVertexArray(this.empty)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const lens = look.blur > 0 || look.tilt > 0
    const floor = !this.world && this.scene.groups.some(g => g[0] === FLOOR)
    if (floor) {
      this.paint(this.mirror.frame, this.mirror.w, this.mirror.h, -1, null)
      gl.bindTexture(gl.TEXTURE_2D, this.mirror.color)
      gl.generateMipmap(gl.TEXTURE_2D)
    }
    this.paint(this.multi.frame, this.w, this.h, 1, floor ? this.mirror.color : null)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.multi.frame)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.main.frame)
    gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT | (lens ? gl.DEPTH_BUFFER_BIT : 0), gl.NEAREST)
    gl.disable(gl.DEPTH_TEST)
    this.chain.forEach((to, i) => {
      const from = i ? this.chain[i - 1] : this.main
      fill(this.down, to, { uFrom: from.color }, u => { gl.uniform2f(u.uStep, 1 / from.w, 1 / from.h); gl.uniform1i(u.uFirst, i ? 0 : 1) })
    })
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
    for (let i = this.chain.length - 1; i > 0; i--) fill(this.up, this.chain[i - 1], { uFrom: this.chain[i].color }, u => {
      gl.uniform2f(u.uStep, 1 / this.chain[i].w, 1 / this.chain[i].h); gl.uniform1f(u.uShare, 0.85)
    })
    gl.disable(gl.BLEND)
    let from = this.main, squeezed = true
    if (lens) {
      fill(this.lens, this.soft, { uFrom: this.main.color, uDepth: this.main.depth }, u => {
        gl.uniform2f(u.uPixel, 1 / this.w, 1 / this.h)
        gl.uniform1f(u.uNear, look.near); gl.uniform1f(u.uFar, look.far)
        gl.uniform1f(u.uFocus, this.camera.focus.value || this.camera.distance.value)
        const k = this.h / 1080
        gl.uniform1f(u.uBlur, look.blur * k); gl.uniform1f(u.uMost, look.most * k); gl.uniform1f(u.uTilt, look.tilt * k)
      })
      from = this.soft; squeezed = false
    }
    fill(this.finish, null, { uFrom: from.color, uBloom: this.chain[0].color }, u => {
      gl.uniform1i(u.uSqueezed, squeezed ? 1 : 0)
      gl.uniform1f(u.uExposure, look.exposure); gl.uniform1f(u.uBloomShare, look.bloom); gl.uniform1f(u.uTime, this.time)
      gl.uniform1f(u.uGrain, look.grain); gl.uniform1f(u.uFringe, look.fringe); gl.uniform1f(u.uShade, look.shade)
      gl.uniform2f(u.uPixel, 1 / this.w, 1 / this.h)
    })
  }
}

// Where the devices on a desk touch it. Their shadows are not part of the baked light, so they can be hidden.
function feet(scene) {
  return ['keyboard', 'pad', 'mouse', 'headset', 'speaker', 'speaker2'].filter(name => name in scene.partIndex).map(name => {
    const part = scene.partIndex[name], low = [1e9, 1e9, 1e9], high = [-1e9, 0, -1e9], y = scene.parts[part].at[1]
    for (let v = 0; v < scene.verts; v++) {
      if (Math.round(scene.place[v * 4 + 3]) !== part) continue
      const p = [0, 1, 2].map(k => scene.place[v * 4 + k] / 32767 * scene.size + scene.mid[k])
      if (p[1] > y + 1.6) continue
      for (const k of [0, 2]) { low[k] = Math.min(low[k], p[k]); high[k] = Math.max(high[k], p[k]) }
    }
    return { name, at: [(low[0] + high[0]) / 2, (low[2] + high[2]) / 2, (high[0] - low[0]) / 2, (high[2] - low[2]) / 2], on: [y, part] }
  })
}

// Sorts lamps into at most `most` groups of neighbours.
function gather(lamps, most) {
  const groups = lamps.map(s => [s]), middle = g => scale(g.reduce((a, s) => add(a, s.at), [0, 0, 0]), 1 / g.length)
  while (groups.length > most) {
    let best = Infinity, pair
    for (let i = 0; i < groups.length; i++) for (let j = 0; j < i; j++) { const d = Math.hypot(...sub(middle(groups[i]), middle(groups[j]))); if (d < best) { best = d; pair = [i, j] } }
    groups[pair[1]].push(...groups.splice(pair[0], 1)[0])
  }
  return groups
}
