// The whole app without 3D, for computers whose graphics driver cannot draw it.
import { h, icon } from './dom.js'
import { about, applyBar, applyFan, channels, colors, curve, effects, hint, mapping, nothing, painter, presets, profiles, readings, system, targets, themes, tuning, warnings } from './panels.js'

export function flat(ctx, reason) {
  const { app } = ctx
  const pages = {
    light: ['Lighting', () => [nothing(app), warnings(ctx), targets(ctx), effects(ctx), painter(ctx), colors(ctx), tuning(ctx), hint(ctx), applyBar(ctx)]],
    cooling: ['Cooling', () => [mapping(ctx), readings(ctx), presets(ctx), channels(ctx), curve(ctx), applyFan(ctx)]],
    profiles: ['Profiles', () => [profiles(ctx)]],
    themes: ['Themes', () => [themes(ctx)]],
    system: ['This computer', () => [system(ctx)]],
    about: ['About', () => [about(ctx)]],
  }
  const main = h('main.scroll'), made = {}, nav = h('nav')
  const go = key => {
    main.replaceChildren(...(made[key] ??= pages[key][1]()))
    for (const b of nav.children) b.setAttribute('aria-pressed', b.dataset.key === key)
  }
  for (const [key, [label]] of Object.entries(pages)) { const b = h('button', { type: 'button', onclick: () => go(key) }, icon(key), label); b.dataset.key = key; nav.append(b) }
  document.body.prepend(h('div.flat', nav, h('p.notice.hint', `The 3D view is off because this computer cannot draw it (${reason}). Everything else works.`), main))
  app.on('state stats', () => { nav.children[1].hidden = app.cooling === 'none' })
  nav.children[1].hidden = app.cooling === 'none'
  go('light')
  // Previews need a clock.
  const tick = now => { ctx.lights.begin(now); ctx.previews.tick(now); requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
}
