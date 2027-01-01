// The black hole. Light is followed through bent space, for every pixel and, with the same steps, for the pointer.
// Lengths in here are in radii of the event horizon; the disc lies in the plane y = 0 of its own frame.
import { add, clamp, scale, sub, turn, unit } from '../../shared/math.js'
import { HEAD, SCREEN_VERTEX } from '../../shared/shaders.js'

const R = 9, IN = 3, OUT = 13, ROWS = 32, WIDE = 128
const EDGE = 20, STEPS = 90, CELLS = 1024, NEAR = IN - 0.5, FAR = OUT + 1, FULL = 2.1e6
export const GAUGE = { from: 125, over: 290 }
export { R, IN, OUT, ROWS, WIDE }
const f = v => Number.isInteger(v) ? v + '.' : String(v)

const SPACE = `
const float TAU = 6.2831853, PI = 3.1415927, R = ${f(R)}, IN = ${f(IN)}, OUT = ${f(OUT)}, ROWS = ${f(ROWS)}, EDGE = ${f(EDGE)};
uvec3 pcg(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 rnd(vec3 c) { return vec3(pcg(uvec3(ivec3(c) + 4096))) / 4294967295.; }
float peak(vec3 c) { return max(c.r, max(c.g, c.b)); }
`

// Clouds between the stars, painted once for every theme.
const SKY = HEAD + SPACE + `
in vec2 vUv; out vec4 outColor;
uniform vec3 uLow, uA, uB; uniform float uPaper;
float noise(vec3 p) {
  vec3 i = floor(p), t = p - i; t = t * t * (3. - 2. * t);
  #define N(a, b, c) rnd(i + vec3(a, b, c)).x
  return mix(mix(mix(N(0,0,0), N(1,0,0), t.x), mix(N(0,1,0), N(1,1,0), t.x), t.y), mix(mix(N(0,0,1), N(1,0,1), t.x), mix(N(0,1,1), N(1,1,1), t.x), t.y), t.z);
}
float cloud(vec3 p) { float s = 0., a = .5; for (int i = 0; i < 7; i++) { s += a * noise(p); p = p * 2.03 + 11.3; a *= .5; } return s; }
void main() {
  float a = (vUv.x - .5) * TAU, e = (vUv.y - .5) * PI;
  vec3 d = vec3(cos(a) * cos(e), sin(e), sin(a) * cos(e));
  vec3 bend = vec3(cloud(d * 1.7 + 3.), cloud(d * 1.7 + 19.), cloud(d * 1.7 + 41.)) - .5;
  float river = exp(-pow(dot(d, normalize(vec3(.32, .83, -.46))) * 2.6 + bend.x * 1.5, 2.));
  float mass = smoothstep(.3, .86, cloud(d * 2.6 + bend * 2.2)) * (.16 + river), dust = smoothstep(.42, .7, cloud(d * 4.5 + bend * 3. + 7.)) * river;
  vec3 tone = mix(uA, uB, smoothstep(.35, .65, cloud(d * 1.3 + bend)));
  vec3 night = uLow + tone * mass * .2 * (1. - .85 * dust) + mix(tone, vec3(1), .6) * pow(river * mass, 3.) * .12;
  vec3 day = uLow * (1. - (1. - mix(tone, vec3(.2), .4)) * mass * .3);
  outColor = vec4(mix(night, day, uPaper), 1);
}`

const HOLE = HEAD + SPACE + `
in vec2 vUv; out vec4 outColor;
uniform mat4 uInverse; uniform mat3 uFrame; uniform vec3 uEye, uDust, uRim, uAccent;
uniform float uFine, uTime, uGauge, uNow, uWave, uPaper, uGain, uLit;
uniform sampler2D uRings, uLeds, uGas, uSky;

vec3 sky(vec3 d) {
  vec3 c = textureLod(uSky, vec2(atan(d.z, d.x) / TAU + .5, asin(clamp(d.y, -1., 1.)) / PI + .5), 0.).rgb;
  for (int k = 0; k < 3; k++) {
    float n = k == 0 ? 17. : k == 1 ? 46. : 105.;
    vec3 cell = floor(d * n), h = rnd(cell + float(k) * 211.);
    if (h.x > .5) continue;
    vec3 more = rnd(cell + 977.), off = cross(d, normalize(cell + .3 + .4 * more));
    float size = max(uFine * .8, k == 0 ? .0011 : .0008), m = h.y * h.y; m *= m;
    float light = exp(-dot(off, off) / (size * size)) * (k == 0 ? 2.4 * m + .5 : 1.6 * m * m + .1);
    if (k == 0) light += m * .012 * size * size / (dot(off, off) + size * size) * 6.;
    vec3 tone = mix(vec3(1., .74, .5), vec3(.62, .76, 1.), h.z);
    c = mix(c + light * tone, c * (1. - min(.85, light * .8)), uPaper);
  }
  return c;
}

// What the disc adds where the light crosses it.
void disc(vec3 p, vec3 v, float way, inout vec3 light, inout float clear, inout float first) {
  float r = length(p.xz);
  if (r < ${f(NEAR)} || r > ${f(FAR)}) return;
  vec3 d = normalize(v);
  float graze = max(.04, abs(d.y)), base = way * uFine, along = abs(dot(normalize(d.xz + 1e-5), p.xz / r));
  float fr = base * mix(1., 1. / graze, along), ft = base * mix(1. / graze, 1., along), at = atan(p.z, p.x) / TAU;
  vec4 ring = textureLod(uRings, vec2((r - ${f(NEAR)}) / ${f(FAR - NEAR)}, .5), 0.);

  // Gas goes round faster further in. Two moments of it fade into each other, so it never winds up.
  float speed = .62 * pow(r, -1.5), t = uTime / 9., t1 = fract(t), t2 = fract(t + .5), lod = log2(max(fr * .19, ft * 3. / (TAU * r)) * 512.);
  vec2 g1 = textureLod(uGas, vec2((at - speed * (t1 - .5) * 9.) * 3., r * .19), lod).rg, g2 = textureLod(uGas, vec2((at - speed * (t2 - .5) * 9.) * 3. + .37, r * .19 + .5), lod).rg;
  float k = 1. - abs(2. * t1 - 1.);
  vec2 gas = mix(g2, g1, k * k * (3. - 2. * k));
  float thick = smoothstep(.2, .8, gas.x), body = .16 + 1.45 * thick * thick + .9 * pow(gas.y, 5.);

  // The side that comes towards the eye is brighter.
  float beta = min(.56, sqrt(.5 / (r - 1.))), g = sqrt(1. - beta * beta) / (1. + beta * dot(vec3(-p.z, 0, p.x) / r, d)) * sqrt(1. - 1. / r) * 1.2;
  float boost = mix(g * g * g, 1., .22), fall = mix(1.5, .62, smoothstep(IN, OUT, r)), lit = smoothstep(uLit, uLit - 1.6, r);
  float mask = smoothstep(-fr - .015, fr + .05, ring.y), wave = exp(-pow((r - uWave) / .55, 2.));
  vec3 c = textureLod(uLeds, vec2(at, (ring.x + .5) / ROWS), 0.).rgb;
  float force = ring.z * (1. + ring.w * .7) * (1. + 3.5 * wave) * fall * boost * lit * mask;
  vec3 glow = (c * uGain + uDust) * body * force + uAccent * ring.w * .5 * exp(-pow(ring.y / (.03 + fr), 2.));
  float solid = mask * lit * min(1., ring.z * 1.6) * (.42 + .56 * thick);
  if (uPaper > .5) {
    // On paper the light becomes ink.
    float full = peak(c); solid = mask * lit * min(1., ring.z * 1.3) * (.24 + .76 * thick) * mix(.3, 1., smoothstep(.0, .35, full)) * min(1., .75 + .3 * boost + wave);
    glow = mix(vec3(.55), c / max(full, .02) * .82 + .02, smoothstep(.0, .25, full)) * (1.05 - .3 * thick) * solid;
  }
  float hot = exp(-pow((r - IN + .16) / (.12 + fr), 2.)) * lit;
  glow = mix(glow + uRim * hot * (.4 + body) * boost, glow * (1. - hot) + uRim * hot, uPaper); solid = max(solid, hot * .9);

  // The dial for the fans: temperature goes round, speed goes outwards, the area under the curve is filled.
  if (uGauge > .001) {
    vec4 q = textureLod(uLeds, vec2(at, (ROWS - .5) / ROWS), 0.);
    float turn = fract(at - ${f(GAUGE.from / 360)}) / ${f(GAUGE.over / 360)}, on = smoothstep(ft * .1 + .001, 0., turn - 1.), s = q.a - r;
    float fill = smoothstep(-fr, fr, s) * smoothstep(IN - .1, IN + .1, r), line = exp(-pow(s / (.045 + fr * .7), 2.)), u = (r - IN) / (OUT - IN) * 5., low = step(IN - .05, r);
    float marks = smoothstep(.02 + fr, .0, abs(fract(u + .5) - .5) * 2.) * low * step(r, OUT + .1), gap = abs(fract(at - uNow + .5) - .5) * TAU * r, beam = exp(-pow(gap / (.05 + ft), 2.)) * low * step(r, OUT + .3), haze = exp(-gap * 1.3) * fill;
    vec3 e = q.rgb * (fill * (.1 + 1.15 * body * fall * (.6 + .4 * boost)) + line * 7. + haze * 2.2) + marks * .1 + beam * vec3(1.7, 1.75, 1.9);
    float o = max(max(fill * (.35 + .5 * thick), line), max(marks * .15, beam));
    if (uPaper > .5) { o = max(max(fill * (.2 + .62 * thick), line), max(marks * .22, beam)); e = mix(mix(q.rgb / max(peak(q.rgb), .02) * .8, vec3(.02), line), vec3(.02), max(beam, marks)) * o; }
    glow = mix(glow, e * on * lit, uGauge); solid = mix(solid, o * on * lit, uGauge);
  }
  light += clear * glow;
  if (solid * clear > .3) first = min(first, way);
  clear *= 1. - solid;
}

void main() {
  vec4 q = uInverse * vec4(vUv * 2. - 1., 1, 1);
  vec3 p = uEye * uFrame / R, v = normalize(q.xyz / q.w - uEye) * uFrame, light = vec3(0);
  float b = dot(p, v), c = dot(p, p) - EDGE * EDGE, s = b * b - c, way = 0., clear = 1., first = 2000.;
  bool fell = false;
  if (c < 0. || s > 0. && b < 0.) {
    if (c > 0.) { way = -b - sqrt(s); p += v * way; }
    vec3 h = cross(p, v); float pull = dot(h, h) * 1.5;
    for (int i = 0; i < ${STEPS}; i++) {
      float r2 = dot(p, p), r = sqrt(r2);
      if (r < 1.) { fell = true; first = min(first, way); break; }
      if (r > EDGE * 1.01 && dot(p, v) > 0.) break;
      float ds = clamp(r * .12, .05, 2.);
      v -= pull * p / (r2 * r2 * r) * ds;
      vec3 n = p + v * ds;
      if (p.y * n.y < 0.) { float t = p.y / (p.y - n.y); disc(mix(p, n, t), v, way + ds * t, light, clear, first); if (clear < .02) break; }
      p = n; way += ds;
    }
  }
  if (!fell && clear > .02) light += clear * sky(uFrame * normalize(v));
  outColor = vec4(min(light, vec3(60)), first);
}`

// Brings the picture into the scene, with the depth of what was hit, so models can pass in front of it and behind it.
const PLACE = HEAD + SPACE + `
in vec2 vUv; out vec4 outColor;
uniform sampler2D uHole; uniform mat4 uInverse, uView; uniform vec3 uEye;
void main() {
  vec4 c = texture(uHole, vUv), q = uInverse * vec4(vUv * 2. - 1., 1, 1), s = uView * vec4(uEye + normalize(q.xyz / q.w - uEye) * c.a * R, 1);
  gl_FragDepth = c.a > 1500. ? 1. : clamp(s.z / s.w * .5 + .5, 0., 1.);
  outColor = vec4(c.rgb / (1. + peak(c.rgb)), 1);
}`

// A saved profile is a small planet in its own colours.
const PLANET_VERTEX = HEAD + `
uniform mat4 uView; uniform vec3 uAt, uRight, uUp; uniform float uSize, uPull;
out vec2 vQ;
void main() {
  vQ = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * 2.5;
  gl_Position = uView * vec4(uAt + (uRight * vQ.x * (1. + uPull) + uUp * vQ.y / (1. + uPull * .4)) * uSize, 1);
}`
const PLANET = HEAD + SPACE + `
in vec2 vQ; out vec4 outColor;
uniform vec3 uTone[5], uSun; uniform mat3 uTurn; uniform float uSpin, uSeed, uRinged, uTouch, uPaper, uEdge;
uniform sampler2D uGas;
vec3 tone(float s) { s = clamp(s, 0., 3.999); int i = int(s); return mix(uTone[i], uTone[i + 1], smoothstep(.3, .7, fract(s))); }
void main() {
  float d = length(vQ), alpha = 0.;
  vec3 c = vec3(0), axis = vec3(0, 1, 0) * uTurn;
  float ball = smoothstep(1., 1. - uEdge, d);
  if (ball > 0.) {
    vec3 n = vec3(vQ, sqrt(max(0., 1. - d * d))), m = uTurn * n;
    float turn = atan(m.z, m.x) / TAU + uSpin, warp = texture(uGas, vec2(turn * 2., m.y * .22 + uSeed)).r - .5, fine = texture(uGas, vec2(turn * 3., m.y * .8 + uSeed + warp * .2)).g;
    float sun = dot(n, uSun), day = smoothstep(-.15, .9, sun);
    c = tone((m.y * .5 + .5 + warp * .3) * 4.) * (.72 + .7 * fine) * (day * 2.1 + .05 + .35 * uTouch);
    c += mix(uTone[1], vec3(1), .3) * pow(1. - n.z, 3.) * (.12 + 1.3 * smoothstep(-.4, .6, sun)) * (1. + uTouch);
    if (uPaper > .5) c = tone((m.y * .5 + .5 + warp * .3) * 4.) * (.35 + .55 * day) + pow(n.z, 1.) * .08;
    alpha = ball;
  } else {
    float air = exp(-(d - 1.) * 9.) * .4 * smoothstep(-.6, .8, dot(normalize(vec3(vQ, 0)), uSun)) * (1. + uTouch * 2.) * (1. - uPaper);
    c = mix(uTone[1], uTone[2], .5) * air;
  }
  if (uRinged > .5) {
    float z = -dot(vQ, axis.xy) / (abs(axis.z) < .02 ? .02 : axis.z), r = length(vec3(vQ, z));
    if (r > 1.35 && r < 2.35 && (z > 0. || d > 1.)) {
      float o = (.2 + .8 * texture(uGas, vec2(.3 + uSeed, r * .9)).r) * smoothstep(1.35, 1.42, r) * smoothstep(2.35, 2.2, r) * .8;
      vec3 e = mix(uTone[3], uTone[0], smoothstep(1.4, 2.2, r)) * (uPaper > .5 ? .7 : 1.) + .05;
      c = c * (1. - o) + e * o; alpha = alpha * (1. - o) + o;
    }
  }
  if (alpha < .5) gl_FragDepth = 1.; else gl_FragDepth = gl_FragCoord.z;
  outColor = vec4(c / (1. + peak(c)), alpha);
}`

// Smooth noise that repeats in both directions: long threads and fine grain.
function gas(size = 512) {
  const out = new Uint8Array(size * size * 2)
  for (const [slot, first, octaves, keep] of [[0, 6, 6, 0.55], [1, 24, 5, 0.6]]) {
    const sum = new Float32Array(size * size)
    let share = 1, all = 0
    for (let o = 0, n = first; o < octaves && n <= size; o++, n *= 2, share *= keep) {
      const grid = Float32Array.from({ length: n * n }, Math.random)
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const u = x * n / size, v = y * n / size, i = u | 0, j = v | 0, a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), i1 = (i + 1) % n, j1 = (j + 1) % n * n, j0 = j * n
        sum[y * size + x] += share * ((grid[j0 + i] * (1 - s) + grid[j0 + i1] * s) * (1 - t) + (grid[j1 + i] * (1 - s) + grid[j1 + i1] * s) * t)
      }
      all += share
    }
    for (let i = 0; i < sum.length; i++) out[i * 2 + slot] = clamp((sum[i] / all - 0.5) * 2 + 0.5, 0, 1) * 255
  }
  return out
}

export class Hole {
  constructor(stage) {
    this.stage = stage
    const { gl } = stage
    this.sky = stage.program(SCREEN_VERTEX, SKY)
    this.light = stage.program(SCREEN_VERTEX, HOLE)
    this.place = stage.program(SCREEN_VERTEX, PLACE)
    this.ball = stage.program(PLANET_VERTEX, PLANET)
    const repeat = (t, mips) => {
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
      if (!mips) return t
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT)
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      return t
    }
    this.gasMap = repeat(stage.texture(gl.RG8, 512, 512, gl.RG, gl.UNSIGNED_BYTE, gas(), gl.LINEAR), true)
    this.rings = new Float32Array(CELLS * 4)
    this.ringMap = stage.texture(gl.RGBA32F, CELLS, 1, gl.RGBA, gl.FLOAT, this.rings)
    this.leds = new Float32Array(WIDE * ROWS * 4)
    this.ledMap = repeat(stage.texture(gl.RGBA16F, WIDE, ROWS, gl.RGBA, gl.FLOAT, this.leds, gl.LINEAR))
    this.skyMap = stage.target(2048, 1024, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT)
    repeat(this.skyMap.color)
    this.lean = 0
    this.time = 0        // how far the gas has moved
    this.gauge = 0       // 1 shows the dial for the fans instead of the rings
    this.now = 0         // where its pointer stands, in turns
    this.wave = 99       // radius of a wave that runs outwards
    this.lit = 0         // how far out the disc burns
    this.share = 1       // resolution
    this.planets = []
    this.look = { gain: 3, dust: [0.03, 0.03, 0.035], rim: [2, 1.5, 1.1], accent: [1, 1, 1], paper: 0 }
    stage.world = () => this.draw()
  }

  // Paints the sky for a theme.
  dress(look, low, a, b) {
    const { stage } = this, { gl } = stage, { p, at } = this.sky
    Object.assign(this.look, look)
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.skyMap.frame)
    gl.viewport(0, 0, this.skyMap.w, this.skyMap.h)
    gl.useProgram(p)
    gl.uniform3fv(at.uLow, low); gl.uniform3fv(at.uA, a); gl.uniform3fv(at.uB, b); gl.uniform1f(at.uPaper, this.look.paper)
    gl.bindVertexArray(stage.empty)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  // Lays the rings out: [{ from, to, row, strength, touch }], from the inside outwards.
  lay(bands) {
    for (let i = 0, k = 0; i < CELLS; i++) {
      const r = NEAR + (i + 0.5) / CELLS * (FAR - NEAR)
      while (k + 1 < bands.length && r > (bands[k].to + bands[k + 1].from) / 2) k++
      const b = bands[k]
      this.rings.set(b ? [b.row, Math.min(r - b.from, b.to - r), b.strength, b.touch] : [0, -1, 0, 0], i * 4)
    }
  }

  // Colours of a row, `count` of them around the ring. They start at the front and go round clockwise, seen from above.
  color(row, colors, count) {
    for (let x = 0; x < WIDE; x++) { const i = Math.floor(((x + WIDE * 0.75) % WIDE) * count / WIDE) * 3; for (let k = 0; k < 3; k++) this.leds[(row * WIDE + x) * 4 + k] = colors[i + k] }
  }

  get frame() { return turn([0, 0, 0], [0, 0, 1], this.lean) }
  out([x, y, z]) { const m = this.frame; return [0, 1, 2].map(i => (m[i * 4] * x + m[i * 4 + 1] * y + m[i * 4 + 2] * z) * R) }
  into([x, y, z]) { const m = this.frame; return [0, 1, 2].map(i => (m[i] * x + m[4 + i] * y + m[8 + i] * z) / R) }

  // Follows the light from the eye in a direction until it meets the plane of the disc between two radii.
  follow(dir, near, far) {
    let p = this.into(this.stage.eye), v = scale(this.into(dir), R), way = 0
    const b = p[0] * v[0] + p[1] * v[1] + p[2] * v[2], c = p[0] ** 2 + p[1] ** 2 + p[2] ** 2 - EDGE * EDGE, s = b * b - c
    if (c > 0) { if (s <= 0 || b >= 0) return null; way = -b - Math.sqrt(s); p = add(p, scale(v, way)) }
    const h = [p[1] * v[2] - p[2] * v[1], p[2] * v[0] - p[0] * v[2], p[0] * v[1] - p[1] * v[0]], pull = 1.5 * (h[0] ** 2 + h[1] ** 2 + h[2] ** 2)
    for (let i = 0; i < STEPS; i++) {
      const r = Math.hypot(...p)
      if (r < 1) return { fell: true }
      if (r > EDGE * 1.01 && p[0] * v[0] + p[1] * v[1] + p[2] * v[2] > 0) return null
      const ds = clamp(r * 0.12, 0.05, 2), k = pull / r ** 5 * ds
      v = v.map((q, j) => q - k * p[j])
      const n = p.map((q, j) => q + v[j] * ds)
      if (p[1] * n[1] < 0) {
        const t = p[1] / (p[1] - n[1]), x = p[0] + (n[0] - p[0]) * t, z = p[2] + (n[2] - p[2]) * t, at = Math.hypot(x, z)
        if (at > near && at < far) return { r: at, turn: (Math.atan2(z, x) / 2 / Math.PI + 1) % 1, x, z }
      }
      p = n; way += ds
    }
    return null
  }

  // The place on the disc under a point of the window.
  hit([x, y], near = IN - 0.1, far = OUT + 0.1) { return this.follow(this.stage.ray(x, y).dir, near, far) }

  // Where a point of the disc seems to be, as a point that is seen there without the bending.
  seen(r, turn) {
    const x = r * Math.cos(turn * 2 * Math.PI), z = r * Math.sin(turn * 2 * Math.PI)
    let at = [x, z]
    for (let i = 0; i < 4; i++) {
      const hit = this.follow(unit(sub(this.out([at[0], 0, at[1]]), this.stage.eye)), 1, EDGE)
      if (!hit || hit.fell) break
      at = [at[0] + x - hit.x, at[1] + z - hit.z]
    }
    return this.out([at[0], 0, at[1]])
  }

  draw() {
    const { stage, look } = this, { gl, w, h } = stage, share = Math.min(this.share, Math.sqrt(FULL / (w * h)))
    const wide = Math.max(8, Math.round(w * share)), high = Math.max(8, Math.round(h * share))
    if (this.picture?.w !== wide || this.picture.h !== high) {
      if (this.picture) { gl.deleteTexture(this.picture.color); gl.deleteFramebuffer(this.picture.frame) }
      this.picture = stage.target(wide, high, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT)
    }
    const back = gl.getParameter(gl.FRAMEBUFFER_BINDING), m = this.frame
    gl.bindTexture(gl.TEXTURE_2D, this.ringMap)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CELLS, 1, gl.RGBA, gl.FLOAT, this.rings)
    gl.bindTexture(gl.TEXTURE_2D, this.ledMap)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WIDE, ROWS, gl.RGBA, gl.FLOAT, this.leds)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.picture.frame)
    gl.viewport(0, 0, wide, high)
    gl.disable(gl.DEPTH_TEST)
    stage.bind(this.light, { uRings: this.ringMap, uLeds: this.ledMap, uGas: this.gasMap, uSky: this.skyMap.color })
    const u = this.light.at
    gl.uniformMatrix4fv(u.uInverse, false, stage.inverse)
    gl.uniformMatrix3fv(u.uFrame, false, [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]])
    gl.uniform3fv(u.uEye, stage.eye); gl.uniform3fv(u.uDust, look.dust); gl.uniform3fv(u.uRim, look.rim); gl.uniform3fv(u.uAccent, look.accent)
    gl.uniform1f(u.uFine, 2 * Math.tan(stage.look.fov * Math.PI / 360) / high)
    gl.uniform1f(u.uTime, this.time); gl.uniform1f(u.uGauge, this.gauge); gl.uniform1f(u.uNow, this.now); gl.uniform1f(u.uWave, this.wave)
    gl.uniform1f(u.uPaper, look.paper); gl.uniform1f(u.uGain, look.gain); gl.uniform1f(u.uLit, this.lit)
    gl.bindVertexArray(stage.empty)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    gl.bindFramebuffer(gl.FRAMEBUFFER, back)
    gl.viewport(0, 0, w, h)
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.ALWAYS)
    stage.bind(this.place, { uHole: this.picture.color })
    gl.uniformMatrix4fv(this.place.at.uInverse, false, stage.inverse); gl.uniformMatrix4fv(this.place.at.uView, false, stage.view); gl.uniform3fv(this.place.at.uEye, stage.eye)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.depthFunc(gl.LESS)
    if (this.planets.length) this.drawPlanets()
    // The models come next.
    return true
  }

  // { at, size, tones[5], tilt, spin, seed, ringed, touch, pull, on } in the frame of the disc.
  drawPlanets() {
    const { stage } = this, { gl } = stage, u = this.ball.at, middle = [0, 0, 0]
    stage.bind(this.ball, { uGas: this.gasMap })
    gl.uniformMatrix4fv(u.uView, false, stage.view); gl.uniform1f(u.uPaper, this.look.paper)
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    const away = p => Math.hypot(...sub(this.out(p.at), stage.eye))
    for (const p of this.planets.filter(p => p.size > 0.01).sort((a, b) => away(b) - away(a))) {
      const at = this.out(p.at), eye = unit(sub(stage.eye, at)), flat = v => { const k = v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2]; return unit(sub(v, scale(eye, k))) }
      // While it falls it is stretched towards the hole.
      const right = p.pull > 0.01 ? flat(sub(middle, at)) : unit([eye[2], 0, -eye[0]]), up = [eye[1] * right[2] - eye[2] * right[1], eye[2] * right[0] - eye[0] * right[2], eye[0] * right[1] - eye[1] * right[0]]
      const sun = unit(sub(middle, at)), inside = v => [right, up, eye].map(q => q[0] * v[0] + q[1] * v[1] + q[2] * v[2]), t = turn([0, 0, 0], unit([0.5, 0, 1]), p.tilt)
      const across = Math.hypot(...sub(at, stage.eye)) * 2 * Math.tan(stage.look.fov * Math.PI / 360) / stage.h / (p.size * R)
      gl.uniform3fv(u.uAt, at); gl.uniform3fv(u.uRight, right); gl.uniform3fv(u.uUp, up); gl.uniform1f(u.uSize, p.size * R); gl.uniform1f(u.uPull, p.pull)
      gl.uniform3fv(u.uTone, p.tones.flat()); gl.uniform3fv(u.uSun, inside(sun)); gl.uniform1f(u.uEdge, clamp(across * 2, 0.002, 0.5))
      gl.uniformMatrix3fv(u.uTurn, false, [t[0], t[4], t[8], t[1], t[5], t[9], t[2] + 0, t[6], t[10]])
      gl.uniform1f(u.uSpin, p.spin); gl.uniform1f(u.uSeed, p.seed); gl.uniform1f(u.uRinged, p.ringed ? 1 : 0); gl.uniform1f(u.uTouch, p.touch)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    gl.disable(gl.BLEND)
  }
}
