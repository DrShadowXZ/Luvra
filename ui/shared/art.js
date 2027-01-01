// Draws the labels printed on the 3D models.
const KEYS = [
  'Esc F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 Prt Scr Pau', '` 1 2 3 4 5 6 7 8 9 0 - = ⌫ Ins Hom PgU', '⇥ Q W E R T Y U I O P [ ] \\ Del End PgD',
  '⇪ A S D F G H J K L ; \' ↵', '⇧ Z X C V B N M , . / ⇧ ↑', 'Ctrl ❖ Alt  Alt Fn ☰ Ctrl ← ↓ →',
].flatMap(row => row.split(' '))

// The legends of the 87 keys, in 17 columns and 6 rows.
export function legends(g, x, y, w, h, font = 'sans-serif') {
  const cw = w / 17, ch = h / 6
  g.save()
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'
  KEYS.forEach((key, i) => {
    g.font = `600 ${ch * (key.length > 2 ? 0.34 : key.length > 1 ? 0.42 : 0.62)}px ${font}`
    g.fillText(key, x + (i % 17 + 0.5) * cw, y + (Math.floor(i / 17) + 0.54) * ch)
  })
  g.restore()
}

export function sheet(w, h, draw) {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
  draw(canvas.getContext('2d'), w, h)
  return canvas
}
