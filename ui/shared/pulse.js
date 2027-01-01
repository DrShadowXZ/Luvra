// LED effects from ui/engine/pulse, plus the names engine.py knows them by.
const EFFECTS = {
  Random: 1, Ocean: 2, Sunset: 3, Twinkle: 4, Comet: 5, Heartbeat: 6, Candle: 7, Aurora: 8, Rain: 9, Marquee: 10, Visor: 11,
  Sequential: 12, 'Color Wave': 13, 'Color Shift': 14, 'Color Pulse': 15, Loop: 16, 'Hardware loop': 16, Breathing: 17, Breath: 17, Pulsing: 17,
  'Color Cycle': 18, Rainbow: 18, 'Spectrum cycle': 18, 'Spectrum Cycling': 18, 'Rainbow Wave': 19, 'Rainbow wave': 19, 'Wave 1': 19,
}
const MOTIONS = { Still: 32, Spin: 33, Reverse: 34, Pulse: 35, Bounce: 36, Ripple: 37, Sparkle: 38, Meet: 39, Split: 40, Sweep: 41, Return: 42, Blend: 43 }
const CHANGES = { Smooth: 0, Linear: 1, Cut: 2 }
const MOST = 1024

export const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
export const hex = values => '#' + values.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')
export const clockPhase = (action, elapsed) => action.pattern?.motion === 'Travel' ? elapsed : elapsed * (0.08 + action.speed * 0.006)
export const known = effect => effect in EFFECTS

export function openPulse(bytes) {
  const e = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports
  e.__wasm_call_ctors?.()
  const nums = e.blood_alloc(18 * 8, 16) >>> 0
  const pixels = e.blood_alloc(32 * 512 * 3 * 8, 16) >>> 0
  const made = e.blood_alloc(MOST * 12, 16) >>> 0
  const laid = e.blood_alloc(MOST * 12, 16) >>> 0

  // Colours (0..255) of `n` LEDs for one lighting action at a phase.
  function simulate(action, n, phase) {
    let a = action
    if (a.pattern?.motion === 'Travel') {
      let left = phase % a.pattern.steps.reduce((sum, s) => sum + s.seconds, 0)
      const step = a.pattern.steps.find(s => left < s.seconds || (left -= s.seconds, false)) || a.pattern.steps[0]
      phase = left * (0.08 + step.speed * 0.006)
      a = { ...a, ...step, pattern: null }
      if (step.effect === 'Fill') a.effect = 'Sequential'
    }
    const p = a.pattern, rows = p ? [p.pixels, ...(p.frames || [])] : []
    const plain = rgb(a.color || '#000000')
    new Float64Array(e.memory.buffer, nums, 18).set([
      phase, n, a.effect === 'Off' ? 0 : a.brightness, (a.direction || 0) % 2, a.random ? 1 : 0, ...plain, ...rgb(a.second || '#ffffff'),
      p?.width ?? 45, p?.floor ?? 12, ...rgb(p?.accent || '#ffffff'), rows.length, CHANGES[p?.transition || 'Smooth'],
    ])
    if (p) {
      const to = new Float64Array(e.memory.buffer, pixels, 32 * 512 * 3)
      let at = 0
      for (const row of rows) for (let i = 0; i < n; i++) {
        const c = rgb(row[Math.floor(i * row.length / n)])
        to[at++] = c[0]; to[at++] = c[1]; to[at++] = c[2]
      }
    }
    e.pulse(p ? MOTIONS[p.motion] : EFFECTS[a.effect] || 0, nums, 18, pixels, Math.max(1, rows.length) * n * 3, made, n * 3)
    const out = new Float32Array(e.memory.buffer, made, n * 3)
    if (a.led) for (let i = 0; i < n; i++) if (i !== a.led - 1) out.fill(0, i * 3, i * 3 + 3)
    return out
  }

  // The last simulated colours laid over `count` lamps, as linear light.
  function spread(n, count, ring = false) {
    e.spread(made, n * 3, n, ring ? 1 : 0, laid, count * 3)
    return new Float32Array(e.memory.buffer, laid, count * 3)
  }

  // The same for colours that came from somewhere else.
  function lay(values, count, ring = false) {
    new Float32Array(e.memory.buffer, made, values.length).set(values)
    return spread(values.length / 3, count, ring)
  }

  return { simulate, spread, lay }
}
