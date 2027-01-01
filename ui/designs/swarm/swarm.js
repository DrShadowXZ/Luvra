// Hundreds of thousands of light points that take the shape of whatever is shown, and fly from one shape to the next.
import { HEAD } from '../../shared/shaders.js'
import { clamp, cross, dot, Spring, sub, unit } from '../../shared/math.js'

const BYTES = 24, STATE = 32
// What a point belongs to. Lower numbers are the materials of the models.
const LAND = 40, BALL = 41, INK = 42, DUST = 43
const GLASS = 3, FLOOR = 4, LED = 2, WHEEL = 'wheel'

const WAYS = `
vec3 flow(vec3 p, float t) {
  return vec3(sin(p.y * 1.3 + t) + cos(p.z * 1.1 - t * .7), sin(p.z * 1.2 + t * .8) + cos(p.x * 1.4 + t * .3), sin(p.x * 1.1 - t * .6) + cos(p.y * 1.5 + t));
}
float chance(int i, float k) { return fract(sin(float(i % 91173) * 12.9898 + k * 78.233) * 43758.5453); }
`

const VERTEX = HEAD + WAYS + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aNormal;   // w > 0: turns with the big fan, w < 0: only surroundings
layout(location=2) in uint aVert;     // vertex of the model whose light it takes, or a color
layout(location=3) in float aLed;
layout(location=4) in vec2 aKind;     // material, part
layout(location=5) in vec4 aFrom;     // where it was when the shape changed, and its size there
layout(location=6) in vec4 aWas;
uniform mat4 uView;
uniform vec3 uEye, uPivot, uGain[96], uMat[32], uRim, uFog, uAccent, uHeat[5];
uniform vec2 uCurve[7], uDepth;
uniform vec4 uTurn[3], uPointer, uWave, uHub;
uniform int uTexels, uCount;
uniform float uTime, uAge, uDot, uFine, uPx, uGlow, uLoose, uStir[64], uHot, uWind, uRing, uAspect, uDim, uFade, uPaper, uSparks;
uniform sampler2D uLight, uParts, uLeds;
out vec4 vSpot, vTone;
out vec3 vColor;
flat out float vPx;

vec3 baked() {
  int id = int(aVert), wide = 2048 / uTexels;
  ivec2 at = ivec2((id % wide) * uTexels, id / wide);
  vec3 e = vec3(0);
  for (int i = 0; i < uTexels; i++) {
    vec4 t = texelFetch(uLight, at + ivec2(i, 0), 0);
    t *= t;
    e += t.x * uGain[i*4] + t.y * uGain[i*4+1] + t.z * uGain[i*4+2] + t.w * uGain[i*4+3];
  }
  return e;
}
// Less of a color: towards black, or towards the paper of light themes.
vec3 less(vec3 c, float k) { return c * k + uFog * (1. - min(k, 1.)) * uPaper; }
vec3 own() { return pow(vec3(aVert & 255u, (aVert >> 8) & 255u, (aVert >> 16) & 255u) / 255., vec3(2.2)); }
float percent(float t) {
  for (int i = 1; i < 7; i++) if (t <= uCurve[i].x) return mix(uCurve[i-1].y, uCurve[i].y, clamp((t - uCurve[i-1].x) / max(uCurve[i].x - uCurve[i-1].x, .01), 0., 1.));
  return uCurve[6].y;
}
vec3 warm(float t) {
  float k = clamp((t - 30.) / 70. * 4., 0., 3.999);
  int i = int(k);
  return mix(uHeat[i], uHeat[i+1], fract(k));
}

void main() {
  float r1 = chance(gl_VertexID, 1.), r2 = chance(gl_VertexID, 2.), r3 = chance(gl_VertexID, 3.);
  int mat = int(aKind.x), part = int(aKind.y);
  vec3 p = aPos, n = aNormal.xyz, c;
  float size = uDot;
  if (mat < 32) {
    vec4 a = texelFetch(uParts, ivec2(0, part), 0), b = texelFetch(uParts, ivec2(1, part), 0), d = texelFetch(uParts, ivec2(2, part), 0);
    if (aNormal.w > 0.) { a = uTurn[0]; b = uTurn[1]; d = uTurn[2]; }
    // Models that are not there keep their shape until their points have left.
    if (dot(a, a) > 0.) { p = vec3(dot(a, vec4(p, 1.)), dot(b, vec4(p, 1.)), dot(d, vec4(p, 1.))); n = vec3(dot(a.xyz, n), dot(b.xyz, n), dot(d.xyz, n)); }
    vec3 v = normalize(uEye - p), light = baked();
    float facing = dot(n, v), stir = uStir[min(part, 63)];
    c = uMat[mat] * light * 1.35 + uRim * pow(max(0., 1. - abs(facing)), 2.5);
    if (mat == 2 || mat == 20) {
      vec3 lamp = texelFetch(uLeds, ivec2(int(aLed), 1), 0).rgb;
      c = lamp * uGlow * (mat == 20 ? .5 : .7 + .6 * r1);
      size *= mat == 20 ? .8 : .9 + .5 * r2;
      // Lamps give off sparks of their light.
      if (r3 < uSparks) {
        float life = fract(uTime * (.12 + .16 * r1) + r2);
        p += n * life * (2. + 9. * r1 * r1) + flow(p * .16 + r2 * 3., uTime * .5) * life * 2.2 + vec3(0, life * life * 3., 0);
        size *= (1. - life) * smoothstep(0., .08, life);
        c *= 1.2;
      }
    } else if (mat == ${FLOOR}) {
      c *= 2.6 * (.35 + r1);
      size *= .5 + .5 * r2;
    } else {
      p += n * (r1 - .3) * .12 * size / max(uDot, .01);
      if (r3 < uLoose) {
        float away = pow(.5 + .5 * sin(uTime * (.2 + .25 * r1) + r2 * 40.), 3.);
        p += (n * 8. + flow(p * .05 + r1, uTime * .22) * 9. + vec3(0, 4, 0)) * away;
        c = mix(c, c * 2.2 + light * .05, away);
      }
    }
    if (aNormal.w > 0.) c = less(c, smoothstep(uHub.w * .72, uHub.w, distance(aPos, uHub.xyz)));   // room for a number
    if (aNormal.w < 0.) c = less(c, uDim);      // what only surrounds the shape
    if (stir > .001) {
      p += (n * (.4 + .9 * r1) + flow(p * .35, uTime * 2.4) * .35) * stir * (.6 + .4 * sin(uTime * 7. + r2 * 6.28));
      c += (uAccent * .35 + c * .9) * stir * (.35 + r1 * .8);
    }
  } else if (mat == ${LAND}) {
    // The fan curve as a landscape: temperature from left to right, fan speed as height.
    float t = 30. + (p.x + 70.) * .5, high = percent(t) * .48, back = 24. - p.z;
    float swell = smoothstep(0., 26., back), wave = sin(p.x * .11 + p.z * .09 + uWind * 1.3) * 2.6 + sin(p.x * .05 - p.z * .13 + uWind) * 3. + sin(p.z * .31 + p.x * .2 + uWind * 2.1) * .9;
    float hot = exp(-pow((t - uHot) / 1.5, 2.));
    c = warm(t);
    if (aPos.y > 1.5) {             // the line that is edited
      p.y = high + (r1 - .5) * .5;
      p.z += (r2 - .5) * .7;
      c = (c * .8 + .14) * uGlow * .55;
      size *= 1.35;
    } else if (aPos.y > .001) {     // air that rises to it
      float up = fract(aPos.y + uTime * (.05 + .25 * high / 48.) * (.6 + .8 * r1));
      p.y = up * high;
      p.x += sin(up * 9. + r2 * 6.28 + uTime) * .35;
      c = less(c, (.02 + .3 * up * up) * uGlow * mix(.5, 1.8, uPaper));
      size *= .55 + .4 * up;
    } else {
      p.y = high * exp(-back / 62.) + wave * swell * (.5 + back / 130.);
      float crest = clamp(.5 + wave * .11, 0., 1.);
      c = less(c, (.05 + .5 * crest * crest * exp(-back / 90.) + .1 * exp(-back / 14.)) * uGlow * mix(.42, 1.5, uPaper));
    }
    c += (c * 3. + warm(uHot) * .5 + .1) * hot * .5 * exp(-back / 70.) * uGlow * .5 * step(0., uHot);
    c = less(c, smoothstep(70., 60., abs(p.x)));
  } else if (mat == ${BALL}) {      // a little galaxy
    float wide = aLed / 32., turn = uTime * (.5 + 1.8 / (1. + wide)) + r1 * .2, si = sin(turn), co = cos(turn);
    vec3 q = aNormal.xyz * wide;
    q = vec3(q.x * co - q.z * si, q.y, q.x * si + q.z * co);
    float stir = uStir[min(part, 63)];
    p += q * (1. + .28 * stir) + flow(q * .3 + aPos, uTime * .4) * .3;
    c = own() * mix(uGlow * (.18 + .5 * r2 * r2 + .5 * exp(-wide)), .5 + .5 * r2, uPaper) * (1. + stir);
    size *= .8 + r3 * .7;
  } else if (mat == ${DUST}) {      // a slow, wide galaxy around everything
    float wide = length(p.xz), turn = uTime * 7. / (25. + wide), si = sin(turn), co = cos(turn);
    p.xz = vec2(p.x * co - p.z * si, p.x * si + p.z * co);
    p.y += sin(wide * .09 - uTime * .7 + r1) * (.4 + wide * .012);
    c = less(own() * mix(uGlow, 1., uPaper), (.03 + .22 * r1 * r1 * r1 + .9 * step(.992, r2)) * smoothstep(300., 120., wide));
    size *= .55 + .7 * r3;
  } else {                          // words
    p += flow(p * .06, uTime * .5) * .5 + vec3(0, 0, sin(uTime * .8 + p.x * .07) * 3.);
    c = own() * mix(uGlow * (.25 + .5 * r1 * r1), .6 + .5 * r1, uPaper);
    if (r3 < .06) { float life = fract(uTime * .1 + r2); p += flow(p * .04 + r1 * 4., uTime * .3) * life * 14.; size *= 1. - life; }
  }

  // From the old place to the new one, in an order that sweeps through the crowd.
  float far = distance(aFrom.xyz, p), late = .75 * clamp(.45 * r1 + .55 * length(aFrom.xyz - uPivot) / 170., 0., 1.);
  float e = clamp((uAge - late) / 1.25, 0., 1.);
  if (e < 1.) {
    float s = e * e * e * (e * (e * 6. - 15.) + 10.), fly = 4. * s * (1. - s), spin = fly * (.35 + .5 * r2);
    vec3 from = aFrom.xyz + flow(aFrom.xyz * .05, uTime * .7) * smoothstep(0., .4, uAge) * 1.6 * (1. - s);
    vec3 q = mix(from, p, s) - uPivot;
    q.xz = mat2(cos(spin), -sin(spin), sin(spin), cos(spin)) * q.xz;
    p = q + uPivot + (flow(q * .045 + r1 * .6, uTime * .5) + .45 * flow(q * .13, uTime * .9)) * fly * min(9., 1.5 + far * .11);
    c = mix(aWas.rgb, c, smoothstep(.15, .95, e));
    c *= 1. + fly * 1.1;
    size = mix(aFrom.w, size, s) * (1. + .25 * fly);
  }
  // A ring of motion that runs outwards from a click.
  if (uWave.w > 0.) {
    vec3 d = p - uWave.xyz;
    float at = length(d), k = exp(-pow((at - uRing) / 7., 2.)) * uWave.w;
    p += d / max(at, .1) * k * 4.5;
    c += (c + uAccent * .12) * k * 1.4;
  }
  vSpot = vec4(p, size);
  vTone = vec4(c, 1.);

  vec4 clip = uView * vec4(p, 1.);
  // A quick pointer stirs up what it passes.
  vec2 d = clip.xy / clip.w - uPointer.xy;
  d.x *= uAspect;
  float near = exp(-dot(d, d) / .012) * uPointer.z;
  if (near > .002) {
    vec2 push = normalize(d + .0001) * near * (.03 + .05 * r1) + vec2(-d.y, d.x) * near * .35;
    push.x /= uAspect;
    clip.xy += push * clip.w;
  }
  float px = size * uFine * uPx / clip.w;
  c = mix(c, uFog, clamp((clip.w - uDepth.x) / uDepth.y, 0., 1.) * .92) * uFade;
  // Points smaller than a pixel become darker instead.
  float thin = clamp(px / 1.3, 0., 1.);
  c = mix(uFog, c, thin);
  vPx = clamp(px, 1.3, 46.);
  gl_PointSize = vPx;
  vColor = c;
  gl_Position = size < .004 || gl_VertexID >= uCount ? vec4(2., 2., 2., 1.) : clip;
}`

const FRAGMENT = HEAD + `
in vec3 vColor; in vec4 vSpot, vTone;
flat in float vPx;
layout(location=0) out vec4 outColor;
void main() {
  vec2 q = gl_PointCoord * 2. - 1.;
  float r = dot(q, q);
  if (vPx > 2.4 && r > 1.) discard;
  vec3 c = vColor;
  if (vPx > 3.5) {                  // near ones are little beads
    vec3 n = vec3(q.x, -q.y, sqrt(max(0., 1. - r)));
    float k = smoothstep(3.5, 7., vPx);
    c *= mix(1., .5 + .75 * max(dot(n, vec3(.3, .7, .648)), 0.), k);
    c += pow(max(dot(n, vec3(.17, .4, .9)), 0.), 24.) * k * (.015 + c * .4);
  }
  outColor = vec4(c / (1. + max(c.r, max(c.g, c.b))), 1.);
}`

// The models as an invisible body, so what is behind them stays hidden.
const BODY = HEAD + `
layout(location=0) in vec4 aPlace;
layout(location=1) in vec4 aNormal;
uniform mat4 uView; uniform vec3 uMid; uniform float uSize; uniform sampler2D uParts;
void main() {
  int part = int(aPlace.w * 32767. + .5);
  vec4 p = vec4(aPlace.xyz * uSize + uMid - normalize(aNormal.xyz) * .12, 1.);
  p = vec4(dot(texelFetch(uParts, ivec2(0, part), 0), p), dot(texelFetch(uParts, ivec2(1, part), 0), p), dot(texelFetch(uParts, ivec2(2, part), 0), p), 1.);
  gl_Position = uView * p;
}`
const HOLES = HEAD + `
uniform float uSolid; uniform vec3 uFog; out vec4 outColor;
void main() {
  if (fract(52.98 * fract(dot(floor(gl_FragCoord.xy), vec2(.0671, .00584)))) > uSolid) discard;
  outColor = vec4(uFog / (1. + max(uFog.r, max(uFog.g, uFog.b))), 1.);
}`

export class Swarm {
  constructor(stage, count) {
    const { gl, scene } = stage
    Object.assign(this, { stage, gl, scene, count, forms: new Map(), age: 9, solid: 0, share: 1, wave: [0, 0, 0, 0], ring: 0, pointer: [9, 9, 0], loose: 0.05, dim: 0.24, hub: [0, 0, 0, 0], heat: new Float32Array(15), curve: new Float32Array(14), hot: -99, wind: 0, fade: 1, sparks: 0.22 })
    this.stir = scene.parts.map(() => new Spring(0, 0.35))
    this.stirs = new Float32Array(64)
    this.turn = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0])
    this.program = stage.program(VERTEX, FRAGMENT, ['vSpot', 'vTone'])
    this.body = stage.program(BODY, HOLES)
    this.order = shuffled(count)
    this.measure()
    // Where every point was when the shape changed. Two buffers, so one can be written while the other is read.
    this.past = [0, 1].map(() => this.buffer(new Float32Array(count * 8), gl.DYNAMIC_COPY))
    this.now = 0
    this.back = gl.createTransformFeedback()
    stage.world = () => this.draw()
  }

  buffer(data, use = this.gl.STATIC_DRAW) {
    const { gl } = this, b = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.bufferData(gl.ARRAY_BUFFER, data, use)
    return b
  }

  // Size, material and part of every triangle.
  measure() {
    const { scene } = this, n = scene.index.length / 3
    this.area = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const [a, b, c] = [0, 1, 2].map(k => this.spot(scene.index[i * 3 + k]))
      this.area[i] = Math.hypot(...cross(sub(b, a), sub(c, a))) / 2
    }
  }
  spot(v) { const { place, size, mid } = this.scene; return [0, 1, 2].map(k => place[v * 4 + k] / 32767 * size + mid[k]) }
  partOf(v) { return Math.round(this.scene.place[v * 4 + 3]) }

  // Makes a shape out of layers. Each has a share of the points and a function that places them.
  form(name, layers, dot) {
    let f = this.forms.get(name)
    if (f) return f
    const data = new ArrayBuffer(this.count * BYTES), out = { f: new Float32Array(data), u: new Uint32Array(data), b: new Int8Array(data), s: new Uint16Array(data), c: new Uint8Array(data) }
    const all = layers.reduce((s, l) => s + l.share, 0)
    let at = 0
    layers.forEach((l, k) => {
      const n = k === layers.length - 1 ? this.count - at : Math.floor(this.count * l.share / all), first = at
      l.fill(n, (i, p, normal, { vert = 0, led = 0, mat = INK, part = 0, flag = 0 }) => {
        const o = this.order[first + i], w = o * 6, y = o * BYTES
        out.f[w] = p[0]; out.f[w + 1] = p[1]; out.f[w + 2] = p[2]
        out.u[w + 3] = vert
        for (let q = 0; q < 3; q++) out.b[y + 16 + q] = normal[q] * 127
        out.b[y + 19] = flag
        out.s[o * 12 + 10] = led
        out.c[y + 22] = mat; out.c[y + 23] = part
      })
      at += n
    })
    if (this.forms.size > 11) { const [old, was] = [...this.forms].find(([, v]) => v !== this.shape); this.gl.deleteBuffer(was.buffer); this.forms.delete(old) }
    f = { name, buffer: this.buffer(data), dot, vaos: [] }
    this.forms.set(name, f)
    return f
  }

  // Spreads points evenly over the models. `weigh(part, material, far)` says how dense, `move(p, n)` can put them elsewhere.
  model(share, weigh, { move, flag = 0 } = {}) {
    const { scene } = this, n = this.area.length, weight = new Float32Array(n), names = scene.parts.map(p => p.name)
    let total = 0, surface = 0
    for (let i = 0; i < n; i++) {
      const v = scene.index[i * 3], mat = scene.tag[v * 2 + 1]
      if (mat === GLASS) continue
      const name = names[this.partOf(v)]
      if (name === WHEEL) continue
      const k = weigh(name, mat, mat === FLOOR ? this.spot(v) : null)
      total += weight[i] = this.area[i] * k
      if (k && mat !== FLOOR) surface += this.area[i] * k
    }
    const { index, tag, normal } = scene
    return {
      share, total, surface, fill: (count, put) => {
        let t = -1, sum = 0
        for (let i = 0; i < count; i++) {
          const goal = (i + Math.random()) / count * total
          while (sum < goal && t < n - 1) sum += weight[++t]
          const at = Math.max(0, t) * 3, ids = [index[at], index[at + 1], index[at + 2]], p = ids.map(v => this.spot(v))
          let a = Math.random(), b = Math.random()
          if (a + b > 1) { a = 1 - a; b = 1 - b }
          const c = 1 - a - b, near = a > b ? a > c ? 0 : 2 : b > c ? 1 : 2, v = ids[near], w = [a, b, c]
          let q = [0, 1, 2].map(k => p[0][k] * a + p[1][k] * b + p[2][k] * c), m = [0, 1, 2].map(k => normal[v * 4 + k] / 127)
          if (move) [q, m] = move(q, m)
          const mat = tag[v * 2 + 1], led = mat === LED || mat === 20 ? Math.floor(ids.reduce((s, id, k) => s + tag[id * 2] * w[k], 0) / 32) : 0
          put(i, q, m, { vert: v, led, mat, part: this.partOf(v), flag })
        }
      },
    }
  }

  // The landscape of the fan curve: ground, the air under its edge, and the edge itself.
  land() {
    const up = [0, 1, 0]
    return [
      { share: 0.66, fill: (n, put) => { for (let i = 0; i < n; i++) { const back = Math.random() ** 1.35 * 150; put(i, [(Math.random() - 0.5) * 140, 0, 24 - back], up, { mat: LAND }) } } },
      { share: 0.2, fill: (n, put) => { for (let i = 0; i < n; i++) put(i, [(Math.random() - 0.5) * 140, 0.002 + Math.random() * 0.996, 24 + (Math.random() - 0.5) * 1.6], up, { mat: LAND }) } },
      { share: 0.05, fill: (n, put) => { for (let i = 0; i < n; i++) put(i, [((i + Math.random()) / n - 0.5) * 140, 2, 24], up, { mat: LAND }) } },
    ]
  }

  // Little galaxies, each in its own colors.
  balls(list, size) {
    return list.map(({ at, tones }, part) => ({ share: 1, fill: (n, put) => {
      for (let i = 0; i < n; i++) {
        const far = Math.random() ** 0.7, arm = i % 3 / 3 * 6.283 + far * 5 + gauss() * 0.35, flat = gauss() * 0.16 * (1.1 - far), k = Math.random() < 0.3
        const d = k ? unit([gauss(), gauss(), gauss()]) : unit([Math.cos(arm), flat / Math.max(far, 0.05), Math.sin(arm)]), r = k ? size * 0.34 * Math.random() ** 0.5 : size * Math.max(0.06, far)
        put(i, at, d, { mat: BALL, part, led: Math.round(r * 32), vert: tones[Math.min(tones.length - 1, Math.floor((k ? 0.2 * Math.random() : far) * tones.length))] })
      }
    } }))
  }

  // Dust in two spiral arms around the middle, from `near` outwards, more and more of it in the second color.
  dust(share, near, far, high, tones) {
    return { share, fill: (n, put) => {
      for (let i = 0; i < n; i++) {
        const k = Math.random() ** 1.5, r = near + (far - near) * k, a = i % 2 * Math.PI + r * 0.022 + gauss() * (0.75 - 0.3 * k)
        put(i, [Math.cos(a) * r, high + gauss() * (1 + r * 0.02), Math.sin(a) * r], [0, 1, 0], { mat: DUST, vert: tones[Math.random() < k ? 1 : 0] })
      }
    } }
  }

  // Points inside whatever a 2D canvas shows.
  ink(share, draw, { wide = 512, high = 160, size, at }) {
    const g = Object.assign(document.createElement('canvas'), { width: wide, height: high }).getContext('2d', { willReadFrequently: true })
    draw(g, wide, high)
    const { data } = g.getImageData(0, 0, wide, high), spots = []
    for (let i = 0; i < wide * high; i++) if (data[i * 4 + 3] > 127) spots.push(i)
    const k = size / wide
    return { share, surface: spots.length * k * k, fill: (n, put) => {
      for (let i = 0; i < n; i++) {
        const s = spots[Math.floor((i + Math.random()) / n * spots.length)] ?? 0, x = s % wide, y = Math.floor(s / wide)
        put(i, [at[0] + (x + Math.random() - wide / 2) * k, at[1] - (y + Math.random() - high / 2) * k, at[2] + gauss() * size * 0.008], [0, 0, 1], { mat: INK, vert: data[s * 4] | data[s * 4 + 1] << 8 | data[s * 4 + 2] << 16 })
      }
    } }
  }

  // The way to the shape before the first one: a wide, slowly turning disc.
  scatter(color) {
    const { gl } = this, data = new Float32Array(this.count * 8)
    for (let i = 0; i < this.count; i++) {
      const a = Math.random() * 6.283, r = 40 + 300 * Math.random() ** 0.6, k = Math.random() ** 3 * 0.6
      data.set([Math.cos(a) * r, 20 + gauss() * (4 + r * 0.09), Math.sin(a) * r, 0.35, ...color.map(v => v * k), 1], i * 8)
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.past[this.now])
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data)
  }

  // Sends every point to its place in another shape.
  become(shape, pivot, { solid = false, loose = 0.05 } = {}) {
    if (shape === this.shape) return
    if (this.shape) this.remember()
    this.shape = shape
    this.pivot = pivot
    this.age = 0
    this.wants = solid
    this.loose = loose
    this.solid = 0
  }
  get settled() { return this.age > 2.1 }

  vao(shape, past) {
    const { gl } = this
    if (shape.vaos[past]) return shape.vaos[past]
    const v = shape.vaos[past] = gl.createVertexArray()
    gl.bindVertexArray(v)
    gl.bindBuffer(gl.ARRAY_BUFFER, shape.buffer)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, BYTES, 0)
    gl.vertexAttribIPointer(2, 1, gl.UNSIGNED_INT, BYTES, 12)
    gl.vertexAttribPointer(1, 4, gl.BYTE, true, BYTES, 16)
    gl.vertexAttribPointer(3, 1, gl.UNSIGNED_SHORT, false, BYTES, 20)
    gl.vertexAttribPointer(4, 2, gl.UNSIGNED_BYTE, false, BYTES, 22)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.past[past])
    gl.vertexAttribPointer(5, 4, gl.FLOAT, false, STATE, 0)
    gl.vertexAttribPointer(6, 4, gl.FLOAT, false, STATE, 16)
    for (let i = 0; i < 7; i++) gl.enableVertexAttribArray(i)
    gl.bindVertexArray(null)
    return v
  }

  use() {
    const { gl, stage, program } = this, u = program.at, { look } = stage
    stage.bind(program, { uLight: stage.lightMap, uParts: stage.partMap, uLeds: stage.ledMap })
    gl.uniformMatrix4fv(u.uView, false, stage.view)
    gl.uniform3fv(u.uEye, stage.eye); gl.uniform3fv(u.uPivot, this.pivot)
    gl.uniform3fv(u.uGain, stage.gains); gl.uniform1i(u.uTexels, this.scene.stride / 4)
    const mats = new Float32Array(96)
    for (const [id, m] of Object.entries(stage.materials)) if (id < 32) mats.set(m[2] > 0.5 ? m[0].map(v => v * 0.45) : m[0], id * 3)
    gl.uniform3fv(u.uMat, mats)
    gl.uniform3fv(u.uRim, look.rim || look.skyHigh); gl.uniform3fv(u.uFog, look.skyLow); gl.uniform3fv(u.uAccent, look.accent)
    gl.uniform3fv(u.uHeat, this.heat); gl.uniform2fv(u.uCurve, this.curve); gl.uniform1f(u.uHot, this.hot); gl.uniform1f(u.uWind, this.wind)
    const d = stage.camera.distance.value
    gl.uniform2f(u.uDepth, d * 1.05, d * 1.35)
    gl.uniform4fv(u.uTurn, this.turn); gl.uniform4fv(u.uHub, this.hub)
    gl.uniform4f(u.uPointer, ...this.pointer, 0); gl.uniform4fv(u.uWave, this.wave); gl.uniform1f(u.uRing, this.ring)
    gl.uniform1f(u.uAspect, stage.w / stage.h)
    this.stir.forEach((s, i) => { if (i < 64) this.stirs[i] = s.value })
    gl.uniform1fv(u.uStir, this.stirs)
    gl.uniform1f(u.uTime, stage.time % 3600); gl.uniform1f(u.uAge, this.age)
    gl.uniform1f(u.uDot, this.shape.dot); gl.uniform1f(u.uFine, 1 / Math.sqrt(this.share)); gl.uniform1i(u.uCount, Math.floor(this.count * this.share))
    gl.uniform1f(u.uPx, stage.h / 2 / Math.tan(look.fov * Math.PI / 360) * Math.min(1, stage.w / stage.h / 1.25)); gl.uniform1f(u.uGlow, look.glow)
    gl.uniform1f(u.uLoose, this.loose); gl.uniform1f(u.uDim, this.dim); gl.uniform1f(u.uFade, this.fade); gl.uniform1f(u.uPaper, look.paper || 0); gl.uniform1f(u.uSparks, this.sparks)
  }

  // Writes down where every point is right now.
  remember() {
    const { gl } = this, to = 1 - this.now
    if (!this.stage.view) return
    this.use()
    gl.bindVertexArray(this.vao(this.shape, this.now))
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, this.back)
    gl.bindBuffer(gl.ARRAY_BUFFER, null)
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, this.past[to])
    gl.enable(gl.RASTERIZER_DISCARD)
    gl.beginTransformFeedback(gl.POINTS)
    gl.drawArrays(gl.POINTS, 0, this.count)
    gl.endTransformFeedback()
    gl.disable(gl.RASTERIZER_DISCARD)
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null)
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null)
    gl.bindVertexArray(null)
    this.now = to
  }

  // A ring of motion from a point in the scene.
  ripple(at, strength = 1) { this.wave = [...at, strength]; this.ring = 0 }

  step(dt, pointer) {
    this.age += dt
    this.solid = this.wants && this.age > 1.5 ? Math.min(1, this.solid + dt * 1.6) : 0
    for (const s of this.stir) if (!s.resting) s.step(dt)
    if (this.wave[3] > 0) { this.ring += dt * 95; this.wave[3] = Math.max(0, this.wave[3] - dt * 0.75) }
    const p = pointer ? [pointer[0] * 2 - 1, 1 - pointer[1] * 2] : null, [x, y, speed] = this.pointer
    const quick = p && x < 5 ? Math.hypot(p[0] - x, p[1] - y) / Math.max(dt, 0.001) : 0
    this.pointer = [...p || [9, 9], clamp(speed + (clamp(quick * 0.45, 0, 1) - speed) * Math.min(1, dt * (quick * 0.45 > speed ? 9 : 2.2)))]
  }

  draw() {
    const { gl, stage, scene } = this
    if (!this.shape) return
    gl.disable(gl.BLEND)
    if (this.solid > 0) {
      stage.bind(this.body, { uParts: stage.partMap })
      const u = this.body.at
      gl.uniformMatrix4fv(u.uView, false, stage.view); gl.uniform3fv(u.uMid, scene.mid); gl.uniform1f(u.uSize, scene.size)
      gl.uniform1f(u.uSolid, this.solid * 1.01); gl.uniform3fv(u.uFog, stage.look.skyLow.map(v => v * (stage.look.body ?? 0.6)))
      gl.bindVertexArray(stage.vao)
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 4)
      for (const [mat, start, count] of scene.groups) if (mat !== GLASS && mat !== FLOOR && mat !== 7) gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, start * 4)
      gl.disable(gl.POLYGON_OFFSET_FILL)
    }
    this.use()
    gl.bindVertexArray(this.vao(this.shape, this.now))
    gl.drawArrays(gl.POINTS, 0, Math.floor(this.count * this.share))
    gl.bindVertexArray(null)
  }
}

function shuffled(n) {
  const a = new Uint32Array(n)
  for (let i = 1; i < n; i++) { const k = Math.floor(Math.random() * (i + 1)); a[i] = a[k]; a[k] = i }
  return a
}
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.2832 * Math.random())
// How far apart points are when they share a surface.
export const spacing = (surface, count) => Math.sqrt(surface / count)
// Puts a model somewhere else: turned so that `axis` faces the viewer, and `k` times as large.
export function mount(from, axis, to, k) {
  const z = unit(axis), x = unit(cross(Math.abs(z[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], z)), y = cross(z, x), all = [x, y, z]
  return (p, n) => { const d = sub(p, from); return [all.map((a, i) => to[i] + k * dot(d, a)), all.map(a => dot(n, a))] }
}
