// Stands in for main.py so a page runs in any browser with an example computer: ?pc=typical, small or empty.

const pc = (/pc=(\w+)/.exec(location.search + location.hash) || [])[1] || 'typical'
const { state, looks, fans } = JSON.parse(document.getElementById('demo-' + pc).textContent)
const FAN_MOST = [1950, 1500, 1500, 2900]
let answer = () => {}
let editor = structuredClone(state.editor)
state.editor = editor
state.cooler = sessionStorage.cooler || state.cooler
// The colors of a saved profile, like main.py lists them.
const tones = look => [...new Set(Object.entries(look || {}).filter(([k, a]) => /^\d+$/.test(k) && a.effect).flatMap(([, a]) => a.pattern ? a.pattern.pixels.filter((_, i, l) => i % Math.ceil(l.length / 3) === 0) : [a.color, a.second]).filter(c => c && c !== '#000000'))].slice(0, 5)
state.looks = Object.fromEntries((state.scenes || []).map(n => [n, tones(looks[n])]))

const parents = { all: () => true, ram: d => d.type === 1 }

function apply(a) {
  const { op, target, ...look } = a
  const ids = state.targets.find(t => t[0] === target)[2].ids
  editor[target] = look
  if (!/^z/.test(target)) for (const i of ids) {
    if (target !== String(i)) editor[i] = structuredClone(look)
    state.devices[i].zones.forEach((_, j) => { editor[`z${i}_${j}`] = structuredClone(look) })
  } else editor[ids[0]] = { effect: '', mixed: true }
  for (const [key, test] of Object.entries(parents)) if (key !== target && editor[key] && ids.some(i => test(state.devices[i]))) editor[key] = { effect: '', mixed: true }
}

const operations = {
  load() {},
  scan() {},
  preview() { return {} },
  apply,
  restore() {},
  scene(a) { state.editor = editor = structuredClone(looks[a.name]) },
  save(a) { looks[a.name] = structuredClone(editor); state.looks[a.name] = tones(editor); if (!state.scenes.includes(a.name)) state.scenes.push(a.name) },
  remove(a) { state.scenes = state.scenes.filter(n => n !== a.name) },
  theme(a) { state.theme = a.name },
  fan(a) { state.selected = a.name; state.running = a.name !== 'Default'; if (a.curves) state.graphs.Luma = state.graphs.Quiet.map((line, c) => line.map((p, i) => ({ ...p, percent: a.curves[c][i] }))) },
  fanLogin(a) { state.fanLogin = a.enabled },
  frame(a) { state.nativeFrame = a.native },
  cooler(a) { state.cooler = sessionStorage.cooler = a.name },
  design(a) { location.href = `${a.name}.html?pc=${pc}#scene` },
  bootColor() {},
  open() {},
}

const wave = (t, ...parts) => parts.reduce((sum, [size, period, shift = 0]) => sum + size * Math.sin(2 * Math.PI * (t / period) + shift), 0)

function percent(channel, temp) {
  const line = (state.running && state.selected === 'Max') ? null : state.graphs[state.running ? state.selected : 'Quiet']?.[channel]
  if (!line) return 100
  const i = line.findIndex(p => temp <= p.temp)
  if (i <= 0) return line[i < 0 ? line.length - 1 : 0].percent
  const a = line[i - 1], b = line[i]
  return a.percent + (b.percent - a.percent) * (temp - a.temp) / (b.temp - a.temp)
}

function stats() {
  const t = performance.now() / 1000, none = !state.devices?.length
  const cpu = 58 + wave(t, [5, 23], [2.2, 7.1, 1]), gpu = 55 + wave(t, [6, 31, 2], [1.5, 9.3])
  const duty = [percent(0, cpu), percent(1, Math.max(cpu, gpu))]
  const rpm = fans.map(([, label], i) => Math.round(FAN_MOST[i % 4] * (i ? i === 3 ? 0.42 : duty[1] / 100 : duty[0] / 100) + wave(t, [9, 3.1, i])))
  return {
    cpu: none ? null : cpu, gpu: none || !state.mapped ? null : gpu, load: state.mapped ? Math.round(46 + wave(t, [22, 17], [9, 5])) : null, gpuFan: state.mapped ? rpm[3] : null,
    rpm1: rpm[0] ?? null, rpm2: rpm[1] ?? null, mode1: state.running ? 1 : 2, mode2: state.running ? 1 : 2, duty1: duty[0], duty2: duty[1],
    more: none ? [] : [['nvme', 'Composite', 44 + wave(t, [1, 40])], ['spd5118', 'Memory', 41 + wave(t, [1, 33, 1])]],
    fans: fans.map(([chip, label], i) => [chip, label, rpm[i]]),
    channels: fans.filter(f => f[0] !== 'amdgpu').map(([chip, label], i) => [chip, 'pwm' + (i + 1), label, true]),
    issues: state.issues, topology: state.topology,
  }
}

window.LuvraDemo = {
  reply: { connect: fn => { answer = fn } },
  request(text) {
    const a = JSON.parse(text)
    setTimeout(() => {
      const reply = operations[a.op](a)
      answer(JSON.stringify(reply || state))
    }, { preview: 40, load: 80 }[a.op] ?? 260)
  },
  stats: done => setTimeout(() => done(JSON.stringify(stats())), 8),
  patterns(text, done) {
    const { op, item } = JSON.parse(text), same = p => p.name === item?.name
    if (op === 'save') state.patterns = [...state.patterns.filter(p => !same(p)), item]
    if (op === 'remove') state.patterns = state.patterns.filter(p => !same(p))
    const message = { save: 'Effect saved', remove: 'Effect moved to the trash', export: 'Example only: nothing was exported', import: 'Example only: nothing was imported', folder: 'Example only: no folder was opened' }[op]
    setTimeout(() => done(JSON.stringify({ items: state.patterns, message })), 60)
  },
  mouseFrame: (key, done) => done('null'),
  copyReport(text) { navigator.clipboard?.writeText(text).catch(() => {}) },
}
