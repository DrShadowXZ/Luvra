export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`

export const FORWARD_VERTEX = HEAD + `
layout(location=0) in vec4 aPlace;   // xyz + part
layout(location=1) in vec4 aNormal;
layout(location=2) in vec2 aUv;
layout(location=3) in float aLed;
layout(location=4) in float aMat;
layout(location=5) in vec3 aLight;
uniform mat4 uView;
uniform vec3 uMid;
uniform float uSize, uMirror, uFloor;
uniform sampler2D uParts;
out vec3 vP, vN, vE;
out vec2 vUv;
out float vLed, vSky;
flat out int vMat, vPart;
invariant gl_Position;
void main() {
  int part = int(aPlace.w * 32767. + .5);
  vec4 p = vec4(aPlace.xyz * uSize + uMid, 1.);
  vec3 n = aNormal.xyz;
  vec4 a = texelFetch(uParts, ivec2(0, part), 0), b = texelFetch(uParts, ivec2(1, part), 0), c = texelFetch(uParts, ivec2(2, part), 0);
  p = vec4(dot(a, p), dot(b, p), dot(c, p), 1.);
  n = vec3(dot(a.xyz, n), dot(b.xyz, n), dot(c.xyz, n));
  vP = p.xyz; vN = n; vUv = aUv; vLed = aLed / 32.; vMat = int(aMat); vPart = part;
  vE = aLight;
  vSky = 0.;
  if (uMirror < 0.) p.y = 2. * uFloor - p.y;
  gl_Position = uView * p;
}`

// The baked light of every vertex in the current LED colours. It runs once per picture, for the scene and its reflection.
export const LIGHT_VERTEX = HEAD + `
uniform int uTexels;
uniform vec3 uGain[96];
uniform sampler2D uLight;
out vec3 vE;
void main() {
  int wide = 2048 / uTexels;
  ivec2 at = ivec2((gl_VertexID % wide) * uTexels, gl_VertexID / wide);
  vec3 e = vec3(0);
  vec4 t;
  for (int i = 0; i < uTexels; i++) {
    t = texelFetch(uLight, at + ivec2(i, 0), 0);
    t *= t;
    e += t.x * uGain[i*4] + t.y * uGain[i*4+1] + t.z * uGain[i*4+2] + t.w * uGain[i*4+3];
  }
  vE = e;
}`

// Only the depth, with exactly the same positions as FORWARD_VERTEX. Drawn first, so hidden surfaces are never lit.
export const DEPTH_VERTEX = HEAD + `
layout(location=0) in vec4 aPlace;
uniform mat4 uView;
uniform vec3 uMid;
uniform float uSize;
uniform sampler2D uParts;
invariant gl_Position;
void main() {
  int part = int(aPlace.w * 32767. + .5);
  vec4 p = vec4(aPlace.xyz * uSize + uMid, 1.);
  vec4 a = texelFetch(uParts, ivec2(0, part), 0), b = texelFetch(uParts, ivec2(1, part), 0), c = texelFetch(uParts, ivec2(2, part), 0);
  p = vec4(dot(a, p), dot(b, p), dot(c, p), 1.);
  gl_Position = uView * p;
}`
export const NOTHING = HEAD + `void main() {}`

export const FORWARD_FRAGMENT = HEAD + `
in vec3 vP, vN, vE;
in vec2 vUv;
in float vLed, vSky;
flat in int vMat, vPart;
layout(location=0) out vec4 outColor;
uniform vec3 uEye;
uniform float uMirror, uFloor, uGlow, uTime, uFogNear, uFogFar, uRipple;
uniform vec4 uMat[32];     // colour, roughness
uniform vec4 uMat2[32];    // metal, gloss, texture kind, own-light share
uniform vec3 uAreaO[4], uAreaU[4], uAreaV[4], uAreaC[4];
uniform int uAreas, uLamps, uHover, uChosen;
uniform vec4 uLampP[12];   // place, width
uniform vec3 uLampC[12];
uniform vec3 uSkyLow, uSkyHigh, uAccent;
uniform sampler2D uLeds, uAtlas, uScreen, uReflect;
uniform vec2 uPixel;       // 1 / size
uniform bool uHasReflect;
uniform int uFeet;
uniform vec4 uFootAt[8];   // middle x, z and half size of what stands on a surface
uniform vec2 uFootOn[8];   // height of the surface, own part
const float PI = 3.14159265;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
vec3 backdrop(vec3 d) { return mix(uSkyLow, uSkyHigh, smoothstep(-.1, .9, d.y)); }

// What a shiny surface sees of the studio: soft panels on a dim gradient.
vec3 studio(vec3 p, vec3 r, float rough) {
  vec3 c = backdrop(r);
  for (int i = 0; i < uAreas; i++) {
    vec3 n = cross(uAreaU[i], uAreaV[i]);
    float d = dot(r, n);
    if (d > -1e-4) continue;
    float t = dot(uAreaO[i] - p, n) / d;
    if (t <= 0.) continue;
    vec3 q = p + r * t - uAreaO[i];
    vec2 s = vec2(dot(q, uAreaU[i]) / dot(uAreaU[i], uAreaU[i]), dot(q, uAreaV[i]) / dot(uAreaV[i], uAreaV[i]));
    float e = .015 + rough * .55;
    vec2 m = smoothstep(vec2(-e), vec2(e), s) * smoothstep(vec2(-e), vec2(e), 1. - s);
    c += uAreaC[i] * m.x * m.y / (1. + rough * 2.);
  }
  return c;
}
vec3 ledAt(float x) {
  int i = int(x); float f = fract(x);
  vec3 b = texelFetch(uLeds, ivec2(i, 1), 0).rgb;
  return f < .5 ? mix(texelFetch(uLeds, ivec2(i, 0), 0).rgb, b, f * 2.) : mix(b, texelFetch(uLeds, ivec2(i, 2), 0).rgb, f * 2. - 1.);
}

void main() {
  if (uMirror < 0. && vP.y < uFloor + .02) discard;
  vec3 v = normalize(uEye - vP);
  vec3 n = normalize(vN);
  float side = dot(n, v);
  bool twoSided = vMat == 5 || vMat == 17 || vMat == 3 || vMat == 18;
  if (side < 0. && twoSided) { n = -n; side = -side; }
  float nv = clamp(side, .001, 1.);
  vec3 base = uMat[vMat].rgb;
  float rough = uMat[vMat].a, metal = uMat2[vMat].x, gloss = uMat2[vMat].y, kind = uMat2[vMat].z, own = uMat2[vMat].w;
  vec3 light = vE;
  if (n.y > .8) for (int i = 0; i < uFeet; i++) {    // contact shadows
    if (abs(vP.y - uFootOn[i].x) > .5 || float(vPart) == uFootOn[i].y) continue;
    vec2 q = max(abs(vP.xz - uFootAt[i].xy) - uFootAt[i].zw * .92, 0.);
    light *= .22 + .78 * smoothstep(0., 3.2, length(q));
  }
  vec3 emit = vec3(0);
  float alpha = 1.;

  if (vMat == 2) {                                   // LED behind a diffuser
    vec3 c = ledAt(vLed);
    float level = max(c.r, max(c.g, c.b));
    emit = c * uGlow * (.62 + .38 * nv) + c * c * uGlow * .25;
    emit = mix(emit, vec3(level) * uGlow, .12 * level);
    base = vec3(.55);
  } else if (vMat == 6) {                            // key caps glow where they meet the board
    float low = 1. - smoothstep(.0, .75, vUv.y);
    if (abs(n.y) < .6) emit = ledAt(vLed) * low * low * uGlow * .16;
  } else if (vMat == 7 || vMat == 20) {              // printed art
    vec4 art = texture(uAtlas, vUv);
    alpha = art.a;
    if (alpha < .01) discard;
    base = art.rgb / max(alpha, .01);
    if (vMat == 20) { emit = ledAt(vLed) * uGlow * .55 + base * .02; base *= .25; }
  } else if (vMat == 8 || vMat == 24) {                            // displays
    vec3 s = texture(uScreen, vUv).rgb;
    emit = s * s * own;
    base = vec3(.01);
  }

  if (kind == 1.) {                                  // brushed
    float g = noise(vec2(vP.y * 1.5 + vP.x * .3, (vP.x - vP.z) * 24.)) ;
    rough = clamp(rough + (g - .5) * .12, .05, 1.);
    base *= .94 + g * .12;
  } else if (kind == 2.) {                           // woven
    vec2 w = vP.xz * 9. + vP.y * 7.;
    float near = 1. - smoothstep(.25, 1.4, max(fwidth(w.x), fwidth(w.y)));
    base *= .97 + near * (.3 * abs(sin(w.x) * cos(w.y)) - .15 + .1 * noise(w * 3.));
  } else if (kind == 3.) {                           // wood
    float g = noise(vec2(vP.x * .12, vP.z * 1.4 + noise(vP.xz * .15) * 3.));
    float f = noise(vec2(vP.x * .5, vP.z * 16.));
    base *= .68 + .5 * g + .12 * f;
    rough += .1 * f;
  } else if (kind == 4.) {                           // fine grain
    vec2 w = vP.xz * 22. + vP.y * 19.;
    base *= 1. + (.14 * noise(w) - .07) * (1. - smoothstep(.4, 1.6, max(fwidth(w.x), fwidth(w.y))));
  } else if (kind == 6.) {                           // record grooves
    rough = .22 + .25 * noise(vec2(length(vP.xz) * 9., 2.));
  } else if (kind == 5.) {                           // planks
    float k = floor(vP.z / 9.);
    float x = vP.x + hash(vec2(k, 3.)) * 70.;
    float g = noise(vec2(x * .06, vP.z * 1.1 + k * 7.));
    float seam = smoothstep(.0, .12, abs(fract(vP.z / 9.) - .5) * -9. + 4.5) * smoothstep(0., .15, abs(fract(x / 70.) - .5) * -70. + 35.);
    base *= (.66 + .5 * g + .1 * noise(vec2(x * .4, vP.z * 14.))) * (.86 + .28 * hash(vec2(k, floor(x / 70.)))) * (.55 + .45 * seam);
  }

  vec3 f0 = mix(vec3(.04) * (1. + gloss), base, metal);
  float fres = pow(1. - nv, 5.);
  vec3 f = f0 + (max(vec3(1. - rough), f0) - f0) * fres;
  vec3 r = reflect(-v, n);
  float lum = dot(light, vec3(.3, .55, .15));
  float open = clamp(lum * 3.5 + .06, 0., 1.);
  vec3 spec = studio(vP, r, rough) * f * mix(open, 1., .25);

  // Highlights of the LEDs. An LED itself outshines them.
  float a2 = max(rough * rough, .012); a2 *= a2;
  vec3 shine = vec3(0);
  if (vMat != 2) for (int i = 0; i < uLamps; i++) {
    vec3 l = uLampP[i].xyz - vP;
    float nl = dot(n, l);
    if (nl <= 0.) continue;
    float d2 = dot(l, l), near = inversesqrt(d2);
    nl *= near;
    float nh = max(nl + side, 0.);                   // times the length of the half vector
    float wide = min(a2 + uLampP[i].w * near * .25, 1.);
    float q = nh * nh / (2. + 2. * near * dot(l, v)) * (wide - 1.) + 1.;
    shine += uLampC[i] * (min(wide / (12.566 * q * q), 6.) * nl / (d2 + 30.));
  }
  spec += shine * f * open;

  vec3 color = base * (1. - metal) * light + spec + emit;

  if (vMat == 3) {                                   // glass: reflections only
    float k = .03 + .75 * fres;
    vec3 s = studio(vP, r, .02) * k;
    float edge = 1. - smoothstep(.0, .05, min(min(vUv.x, 1. - vUv.x), min(vUv.y, 1. - vUv.y)));
    color = s + light * .012 + vec3(.6, .8, .85) * light * edge * .08;
    alpha = clamp(.06 + k, 0., .55);
    outColor = vec4(color, alpha);
    float m = max(color.r, max(color.g, color.b));
    outColor.rgb = color / (1. + m);
    return;
  }

  if (vMat == 4 && uHasReflect) {                    // polished floor
    vec2 uv = gl_FragCoord.xy * uPixel;
    float far = length(uEye - vP);
    vec2 wob = vec2(0);
    if (uRipple > 0.) {
      vec2 q = vP.xz * .16;
      wob = vec2(noise(q + uTime * .25) - .5, noise(q * 1.3 - uTime * .2 + 9.) - .5) + .4 * vec2(noise(q * 4. + uTime * .5) - .5, noise(q * 4.6 - uTime * .4) - .5);
      wob *= uRipple * 60. / far;
    }
    // Mirrored things blur more the higher they stand above the floor.
    float high = textureLod(uReflect, uv + wob, 2.).a;
    float wide = rough * (.004 + .05 * min(high, 1.)) * 160. / (far + 40.);
    float turn = hash(gl_FragCoord.xy) * 6.283, lod = clamp(log2(wide / uPixel.y * .35), 0., 4.5);
    vec3 m = vec3(0);
    for (int i = 0; i < 12; i++) {
      float a = turn + float(i) * 2.39996, q = sqrt((float(i) + .5) / 12.) * wide;
      m += textureLod(uReflect, uv + wob + vec2(cos(a) * .7, sin(a) * 1.4) * q, lod).rgb;
    }
    m /= 12.;
    color = base * light + m * (.05 + gloss * .25 + (.9 - rough) * fres);
  }

  if (vPart > 0 && vPart == uHover) color += (uAccent * .5 + color * .35) * (.12 + pow(1. - nv, 2.));
  if (vPart > 0 && vPart == uChosen) color += uAccent * pow(1. - nv, 2.5) * .5;

  float away = length(vP.xz);
  color = mix(color, backdrop(normalize(vP - uEye) * vec3(1, 0, 1)), smoothstep(uFogNear, uFogFar, away) * float(vMat == 4 || vMat == 10));
  float m = max(color.r, max(color.g, color.b));
  outColor = vec4(color / (1. + max(m, 0.)) * alpha, alpha);
  if (uMirror < 0. && alpha == 1.) outColor.a = clamp((vP.y - uFloor) / 60., 0., 1.);
}`

export const SCREEN_VERTEX = HEAD + `
out vec2 vUv;
void main() {
  vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(vUv * 2. - 1., 0, 1);
}`

export const BACKDROP = HEAD + `
in vec2 vUv; out vec4 outColor;
uniform mat4 uInverse; uniform vec3 uEye, uSkyLow, uSkyHigh; uniform float uMirror;
void main() {
  vec4 p = uInverse * vec4(vUv * 2. - 1., 1, 1);
  vec3 d = normalize(p.xyz / p.w - uEye);
  d.y *= uMirror;
  vec3 c = mix(uSkyLow, uSkyHigh, smoothstep(-.1, .9, d.y));
  outColor = vec4(c / (1. + max(c.r, max(c.g, c.b))), 1);
}`

// Undo the range squeeze that keeps multisampled edges smooth next to bright LEDs.
const OPEN = `vec3 widen(vec3 c) { float m = max(c.r, max(c.g, c.b)); return c / max(1. - m, .004); }`

export const BLUR_DOWN = HEAD + OPEN + `
in vec2 vUv; out vec4 outColor;
uniform sampler2D uFrom; uniform vec2 uStep; uniform bool uFirst;
vec3 at(vec2 o) { vec3 c = texture(uFrom, vUv + o * uStep).rgb; if (uFirst) { c = min(widen(c), 24.); float m = max(c.r, max(c.g, c.b)); c *= smoothstep(.55, 1.6, m) ; } return c; }
void main() {
  vec3 c = at(vec2(0)) * .125;
  c += (at(vec2(-2,-2)) + at(vec2(2,-2)) + at(vec2(-2,2)) + at(vec2(2,2))) * .03125;
  c += (at(vec2(0,-2)) + at(vec2(-2,0)) + at(vec2(2,0)) + at(vec2(0,2))) * .0625;
  c += (at(vec2(-1,-1)) + at(vec2(1,-1)) + at(vec2(-1,1)) + at(vec2(1,1))) * .125;
  outColor = vec4(c, 1);
}`

export const BLUR_UP = HEAD + `
in vec2 vUv; out vec4 outColor;
uniform sampler2D uFrom; uniform vec2 uStep; uniform float uShare;
void main() {
  vec3 c = texture(uFrom, vUv).rgb * 4.;
  c += (texture(uFrom, vUv + uStep * vec2(1,0)).rgb + texture(uFrom, vUv - uStep * vec2(1,0)).rgb + texture(uFrom, vUv + uStep * vec2(0,1)).rgb + texture(uFrom, vUv - uStep * vec2(0,1)).rgb) * 2.;
  c += texture(uFrom, vUv + uStep).rgb + texture(uFrom, vUv - uStep).rgb + texture(uFrom, vUv + uStep * vec2(1,-1)).rgb + texture(uFrom, vUv + uStep * vec2(-1,1)).rgb;
  outColor = vec4(c / 16. * uShare, 1);
}`

// Lens blur: brighter points spread into discs the way they do in a real camera.
export const LENS = HEAD + OPEN + `
in vec2 vUv; out vec4 outColor;
uniform sampler2D uFrom, uDepth; uniform vec2 uPixel; uniform float uNear, uFar, uFocus, uBlur, uMost, uTilt;
float coc(vec2 uv) {
  float z = texture(uDepth, uv).r * 2. - 1.;
  float d = 2. * uNear * uFar / (uFar + uNear - z * (uFar - uNear));
  float c = (d - uFocus) / d * uBlur;
  c += sign(uv.y - .5) * max(abs(uv.y - .47) - .12, 0.) * uTilt;
  return clamp(c, -uMost, uMost);
}
void main() {
  float mine = coc(vUv);
  vec3 sum = widen(texture(uFrom, vUv).rgb); float total = 1.;
  float a = 0., r = 1.;
  for (int i = 0; i < 56; i++) {
    a += 2.39996;
    r = sqrt((float(i) + .5) / 56.) * uMost;
    vec2 at = vUv + vec2(cos(a), sin(a)) * r * uPixel;
    float c = coc(at);
    float reach = abs(c);
    if (c > mine) reach = min(reach, abs(mine) * 1.6 + .3);
    float w = smoothstep(r - 1.2, r + 1.2, reach);
    sum += min(widen(texture(uFrom, at).rgb), 14.) * w; total += w;
  }
  outColor = vec4(sum / total, 1);
}`

export const FINISH = HEAD + OPEN + `
in vec2 vUv; out vec4 outColor;
uniform sampler2D uFrom, uBloom; uniform bool uSqueezed;
uniform float uExposure, uBloomShare, uTime, uGrain, uFringe, uShade; uniform vec2 uPixel;
vec3 at(vec2 uv) { vec3 c = texture(uFrom, uv).rgb; return uSqueezed ? widen(c) : c; }
vec3 film(vec3 c) {                                  // Khronos PBR neutral
  float x = min(c.r, min(c.g, c.b));
  float o = x < .08 ? x - 6.25 * x * x : .04;
  c -= o;
  float p = max(c.r, max(c.g, c.b));
  const float s = .76;
  if (p < s) return c;
  float d = 1. - s, q = 1. - d * d / (p + d - s);
  c *= q / p;
  float g = 1. - 1. / (.12 * (p - q) + 1.);
  return mix(c, vec3(q), g);
}
float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p + 19.19); return fract(p.x * p.y); }
void main() {
  vec2 o = (vUv - .5) * dot(vUv - .5, vUv - .5) * uFringe;
  vec3 c = uFringe > 0. ? vec3(at(vUv - o).r, at(vUv).g, at(vUv + o).b) : at(vUv);
  c += texture(uBloom, vUv).rgb * uBloomShare;
  c *= 1. - uShade * smoothstep(.25, .95, length((vUv - .5) * vec2(1.1, 1.)));
  c = film(c * uExposure);
  c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
  c += (hash(gl_FragCoord.xy + fract(uTime) * 91.) - .5) * uGrain;
  outColor = vec4(c, 1);
}`

export const STREAK_VERTEX = HEAD + `
uniform mat4 uView; uniform sampler2D uPaths; uniform float uTime, uLength, uAspect, uWide; uniform int uPoints;
uniform vec4 uRun[16];   // path, speed, spread, strength
uniform vec3 uTint[16];
out vec4 vTint; out float vAcross;
float hash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
vec3 path(int row, float t) {
  float x = clamp(t, 0., 1.) * float(uPoints - 1); int i = min(int(x), uPoints - 2);
  return mix(texelFetch(uPaths, ivec2(i, row), 0).xyz, texelFetch(uPaths, ivec2(i + 1, row), 0).xyz, x - float(i));
}
void main() {
  int run = gl_InstanceID % 16, seed = gl_InstanceID;
  vec4 k = uRun[run];
  float h = hash(float(seed)), age = uTime * k.y * (.75 + .5 * hash(float(seed) + 7.)) + h;
  float head = fract(age) * (1. + uLength);
  float s = float(gl_VertexID / 2) / 11.;
  float t = head - s * uLength;
  float a = hash(float(seed) + 3.) * 6.283 + floor(age) * 2.4, r = sqrt(hash(float(seed) + 5.)) * k.z;
  vec3 p = path(int(k.x), t), q = path(int(k.x), t + .02);
  vec3 d = normalize(q - path(int(k.x), t - .02) + 1e-5);
  vec3 x = normalize(cross(d, abs(d.y) > .8 ? vec3(1,0,0) : vec3(0,1,0))), y = cross(d, x);
  vec3 off = (x * cos(a + t * 3.) + y * sin(a + t * 3.)) * r;
  vec4 c = uView * vec4(p + off, 1), e = uView * vec4(p + off + d, 1);
  vec2 dir = normalize((e.xy / e.w - c.xy / c.w) * vec2(uAspect, 1.) + 1e-6);
  vAcross = float(gl_VertexID % 2) * 2. - 1.;
  c.xy += vec2(-dir.y / uAspect, dir.x) * vAcross * uWide * (1. - s * .8);
  gl_Position = c;
  float show = k.w * step(0., t) * step(t, 1.) * smoothstep(0., .12, t) * smoothstep(1., .8, t);
  vTint = vec4(uTint[run], show * (1. - s) );
}`

export const STREAK_FRAGMENT = HEAD + `
in vec4 vTint; in float vAcross; out vec4 outColor;
void main() {
  float a = vTint.a * (1. - vAcross * vAcross);
  outColor = vec4(vTint.rgb * a * .7, 0.);
}`
