// Starts a design: connects to the app, waits for the first answer, then builds the 3D scene that fits this computer.
import { App, THEMES, isLight } from './app.js'
import { rgb } from './color.js'
import { h } from './dom.js'
import { flat } from './flat.js'
import { arrive, gallery } from './gallery.js'
import { connect } from './host.js'
import { Lights, Previews } from './light.js'
import { calibration, messages } from './panels.js'
import { openPulse } from './pulse.js'
import { openScene } from './scene.js'
import { Show } from './show.js'
import { Stage } from './stage.js'

const block = id => document.getElementById(id).textContent
const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0))

// `scenes` names the scene for each cooler, `look` sets up the renderer, and `design` builds the page.
export async function boot({ scenes, look, limits, design }) {
  const cover = h('div.loading', 'Luvra')
  document.body.append(cover)
  arrive(cover)
  const [host, pulse] = await Promise.all([connect(), openPulse(bytes(block('pulse')))]).catch(e => { cover.textContent = e.message; throw e })
  const app = new App(host), previews = new Previews(app, pulse), ctx = { app, pulse, previews }
  window.luvra = ctx
  const first = (events, ready) => new Promise(done => app.on(events, () => ready() && done()))
  const ready = Promise.all([first('busy', () => !app.busy), first('stats', () => true)])
  app.start()
  await ready
  document.body.append(messages(ctx))
  calibration(ctx)
  app.on('state', () => dress(app))
  dress(app)

  const cooler = app.cooler, canvas = h('canvas.stage', { tabIndex: -1 })
  document.body.prepend(canvas)
  try {
    if (/flat/.test(location.hash)) throw new Error('3D is turned off')
    ctx.scene = await openScene(block('scene-' + (scenes[cooler] || scenes.air)))
    ctx.stage = new Stage(canvas, ctx.scene, typeof look === 'function' ? look(app) : look)
  } catch (e) {
    console.warn('No 3D: ' + e.message)
    canvas.remove()
    ctx.lights = new Lights(app, pulse, { strips: {}, partIndex: {} })
    flat(ctx, e.message)
    cover.remove()
    return ctx
  }
  // The graphics driver can drop the picture, for example after sleep. A second time in a row the page goes on without 3D.
  canvas.addEventListener('webglcontextlost', () => {
    const again = performance.now() < 20000 && /again/.test(location.hash)
    setTimeout(() => { location.hash = again ? 'flat' : 'again'; location.reload() }, 600)
  })
  ctx.lights = new Lights(app, pulse, ctx.scene)
  ctx.show = new Show({ canvas, stage: ctx.stage, app, lights: ctx.lights, previews, limits })
  design(ctx)
  document.body.append(gallery(ctx))
  const detect = () => { for (const [part, on] of Object.entries(ctx.lights.visible())) if (part in ctx.scene.partIndex) ctx.stage.show(part, on) }
  app.on('state stats', detect)
  detect()
  // Another cooler means another model.
  app.on('state', () => { if (app.cooler !== cooler && scenes[app.cooler] !== scenes[cooler]) location.reload() })
  ctx.show.start()
  requestAnimationFrame(() => cover.classList.add('gone'))
  setTimeout(() => cover.remove(), 1000)
  return ctx
}

// The colors of the chosen theme.
function dress(app) {
  const [bg, card, a, b] = THEMES[app.theme], root = document.documentElement, [r, g, u] = rgb(a)
  root.classList.toggle('light', isLight(app.theme))
  root.dataset.theme = app.theme.toLowerCase()
  for (const [k, v] of Object.entries({ bg, card, accent: a, accent2: b, on: r * 0.3 + g * 0.59 + u * 0.11 > 130 ? '#0b0d12' : '#ffffff' })) root.style.setProperty('--' + k, v)
}
