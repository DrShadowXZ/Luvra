// A tiny helper to build elements: h('button.main', { onclick }, 'Apply').
export function h(tag, props, ...kids) {
  const [name, ...classes] = tag.split('.')
  const el = document.createElement(name || 'div')
  if (classes.length) el.className = classes.join(' ')
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { kids.unshift(props); props = null }
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith('aria') && v != null) { el.setAttribute(k, v); continue }
    if (v == null || v === false) continue
    if (k === 'style' && typeof v === 'object') for (const [s, x] of Object.entries(v)) el.style.setProperty(s, x)
    else if (k in el && k !== 'list') el[k] = v
    else el.setAttribute(k, v === true ? '' : v)
  }
  el.append(...kids.flat(3).filter(x => x != null && x !== false))
  return el
}

const SVG = 'http://www.w3.org/2000/svg'
export function s(tag, props = {}, ...kids) {
  const el = document.createElementNS(SVG, tag)
  for (const [k, v] of Object.entries(props)) k.startsWith('on') ? el[k] = v : el.setAttribute(k, v)
  el.append(...kids.flat())
  return el
}

const ICONS = {
  light: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3Z',
  cooling: 'M12 12c0-4 .5-8 3.5-8S19 8 12 12Zm0 0c4 0 8 .5 8 3.5S16 19 12 12Zm0 0c0 4-.5 8-3.5 8S5 16 12 12Zm0 0c-4 0-8-.5-8-3.5S8 5 12 12Z',
  profiles: 'M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1Z',
  themes: 'M12 3a9 9 0 1 0 0 18c1.4 0 1.8-1 1.3-2-.7-1.4.2-2.6 1.7-2.6h2.2A3.8 3.8 0 0 0 21 12.6C21 7 17 3 12 3ZM7.5 12.5h.01M9.5 8h.01M14.5 8h.01',
  system: 'M4 5h16v11H4zM9 20h6M12 16v4',
  about: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5M12 8h.01',
  close: 'M6 6l12 12M18 6 6 18', back: 'M15 5l-7 7 7 7', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', play: 'M8 5v14l11-7z', pause: 'M8 5v14M16 5v14',
  left: 'M14 6l-6 6 6 6', right: 'M10 6l6 6-6 6', check: 'M5 12.5l4.5 4.5L19 7', undo: 'M4 9h10a5 5 0 0 1 0 10h-3M4 9l4-4M4 9l4 4', brush: 'M4 20c3 0 4-1 4-3a2 2 0 0 1 4 0c0 3-3 4-8 3ZM11 14 20 4',
  warn: 'M12 4 3 19h18zM12 10v4M12 16.5h.01', refresh: 'M20 11a8 8 0 1 0-2.3 6M20 5v6h-6', out: 'M14 5h5v5M19 5l-8 8M10 6H6v12h12v-4', trash: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12', scenes: 'M12 3 21 8l-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5', view: 'M12 5C6 5 3 12 3 12s3 7 9 7 9-7 9-7-3-7-9-7Zm0 4.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Z',
}
export const icon = name => s('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, s('path', { d: ICONS[name] }))

// Rebuilds the content of an element whenever one of the events fires.
export function live(app, events, el, build) {
  const draw = () => el.replaceChildren(...[build()].flat(3).filter(x => x != null && x !== false))
  app.on(events, draw)
  draw()
  return el
}

// A question in a dialog. Resolves with the value of the chosen button.
export function ask(title, text, choices) {
  return new Promise(done => {
    const box = h('dialog.ask', { onclose: () => { done(box.returnValue || null); box.remove() } },
      h('h2', title), h('p', text),
      h('form.row', { method: 'dialog' }, choices.map(([value, label, look]) => h('button' + (look ? '.' + look : ''), { value }, label))))
    document.body.append(box)
    box.showModal()
  })
}
