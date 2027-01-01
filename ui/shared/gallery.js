// The scenes: every design is a different 3D world with its own controls. One button, always in reach, opens the
// gallery; choosing a scene replaces the whole page. The colour theme is a separate setting and stays as it is.
import { ask, h, icon } from './dom.js'

const SCENES = {
  rig: ['Rig', 'Your computer in a dark studio. Click a part to light it.'],
  console: ['Console', 'A mixing desk with knobs, pads and faders you can turn and push.'],
  halo: ['Halo', 'A wall of rings. Every device waits in front of it.'],
  room: ['Room', 'A desk in the evening. Lamps, records and posters are the controls.'],
  swarm: ['Swarm', 'Thousands of points of light that become your devices.'],
  singularity: ['Singularity', 'A black hole. Each ring around it is one of your devices.'],
}
const here = () => document.documentElement.dataset.design
const picture = name => { const el = document.getElementById('preview-' + name); return el ? 'data:image/jpeg;base64,' + el.textContent : '' }
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// The page that opens after a change starts with the picture of its scene, so the change has no gap.
export function arrive(cover) {
  if (!/#scene/.test(location.hash)) return
  cover.classList.add('arriving')
  cover.style.backgroundImage = `url(${picture(here())})`
  cover.textContent = ''
  history.replaceState(null, '', location.href.replace(/#scene/, ''))
}

export function gallery({ app }) {
  let box = null
  const choose = async (name, card) => {
    if (name === here()) return box.close()
    if ((app.preview || Object.keys(app.drafts).length) && !await ask('Change the scene?', 'You have changes that are not applied yet. They are lost when the scene changes.', [['', 'Stay here'], ['yes', 'Change it', 'main']])) return
    // The picture grows until it fills the window, then the page behind it is replaced.
    const from = card.querySelector('i').getBoundingClientRect(), big = h('div.leaving', { style: { 'background-image': `url(${picture(name)})` } })
    box.append(big)
    box.classList.add('growing')
    const { innerWidth: W, innerHeight: H } = window
    const grow = big.animate([{ clipPath: `inset(${from.top}px ${W - from.right}px ${H - from.bottom}px ${from.left}px round 8px)`, transform: 'none' }, { clipPath: 'inset(0px 0px 0px 0px round 0px)', transform: 'none' }], { duration: calm() ? 1 : 620, easing: 'cubic-bezier(.7,0,.2,1)', fill: 'forwards' })
    const size = big.animate([{ backgroundSize: `${from.width}px ${from.height}px`, backgroundPosition: `${from.left}px ${from.top}px` }, { backgroundSize: `${Math.max(W, H * 1.5)}px ${Math.max(H, W / 1.5)}px`, backgroundPosition: `${(W - Math.max(W, H * 1.5)) / 2}px ${(H - Math.max(H, W / 1.5)) / 2}px` }], { duration: calm() ? 1 : 620, easing: 'cubic-bezier(.7,0,.2,1)', fill: 'forwards' })
    await Promise.all([grow.finished, size.finished])
    // The hardware goes back to the saved lighting first, and a request that is still running finishes.
    if (app.preview) app.restore()
    while (app.busy) await new Promise(done => setTimeout(done, 50))
    app.request('design', { name })
    // The page is still here when the change did not work.
    setTimeout(() => { big.remove(); box?.classList.remove('growing') }, 4000)
  }
  const open = () => {
    const cards = Object.entries(SCENES).map(([name, [title, text]], i) => {
      const card = h('button.scene', { type: 'button', 'aria-current': name === here() ? 'true' : null, style: { '--i': i }, onclick: () => choose(name, card) },
        h('i', { style: { 'background-image': `url(${picture(name)})` } }), h('b', title, name === here() && h('em', 'In use')), h('span', text))
      // The card leans towards the pointer.
      card.addEventListener('pointermove', e => { const r = card.getBoundingClientRect(); card.style.setProperty('--x', ((e.clientX - r.left) / r.width - 0.5).toFixed(3)); card.style.setProperty('--y', ((e.clientY - r.top) / r.height - 0.5).toFixed(3)) })
      card.addEventListener('pointerleave', () => { card.style.setProperty('--x', 0); card.style.setProperty('--y', 0) })
      return card
    })
    box = h('dialog.gallery', { 'aria-label': 'Scenes', onclose: () => { box.remove(); box = null } },
      h('header', h('h2', 'Scenes'), h('p', 'Each one is a different 3D world with its own controls.'), h('button.quiet', { type: 'button', 'aria-label': 'Close the scenes', onclick: () => box.close() }, icon('close'))),
      h('div.scenes', cards))
    box.addEventListener('keydown', e => {
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 }[e.key], at = cards.indexOf(document.activeElement)
      if (step) { e.preventDefault(); cards[Math.min(cards.length - 1, Math.max(0, at + step))].focus() }
    })
    document.body.append(box)
    box.showModal()
    cards[Object.keys(SCENES).indexOf(here())]?.focus({ focusVisible: false })
  }
  return h('button.scenes-open', { type: 'button', title: 'Change the whole 3D scene', onclick: open }, icon('scenes'), 'Scenes')
}
