// Packs a design into one HTML file: node ui/build.mjs [--demo] [design…]
// The app gets Luma.AppDir/pages/<design>.html. With --demo it is ui/dist/<design>.html, which runs in any browser.
// Qt loads the page from a file, where browsers refuse separate modules, so everything goes inside.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url)), at = (...p) => join(here, ...p)
const DESIGNS = {
  rig: { scenes: ['rig', 'rig-water'], fonts: { Inter: { 400: 'inter-400', 600: 'inter-600' } } },
  console: { scenes: ['console'], fonts: { Legend: { 400: 'condensed-400', 700: 'condensed-700' }, Display: { 400: 'mono-400' } } },
  halo: { scenes: ['halo'], fonts: { Michroma: { 400: 'michroma' }, Roboto: { 300: 'roboto-300', 500: 'roboto-500' } } },
  swarm: { scenes: ['rig', 'rig-water'], fonts: { Swarm: { 300: 'swarm-300', 400: 'swarm-400', 600: 'swarm-600' } } },
  singularity: { scenes: ['rig', 'rig-water'], fonts: { Gelasio: { 400: 'gelasio-400', 600: 'gelasio-600' }, 'Gelasio Italic': { 400: 'gelasio-italic' } } },
  room: { scenes: ['room', 'room-water'], fonts: { Outfit: { 400: 'outfit-400', 700: 'outfit-700' } } },
}
const args = process.argv.slice(2), demo = args.includes('--demo'), names = args.filter(a => a[0] !== '-')

// Turns modules into nested functions, in the order they need each other.
export function bundle(entry) {
  const ids = new Map(), known = new Map(), out = []
  const visit = file => {
    if (ids.has(file)) return ids.get(file)
    const id = 'm' + ids.size
    ids.set(file, id)
    const names = []
    known.set(file, names)
    let code = readFileSync(file, 'utf8')
    code = code.replace(/^import\s+(?:\*\s+as\s+(\w+)|\{([^}]*)\})\s+from\s+'(\.[^']+)';?$/gm, (_, whole, list, path) => {
      const target = resolve(dirname(file), path), from = visit(target)
      const missing = (list || '').split(',').map(n => n.trim().split(/\s+as\s+/)[0]).filter(n => n && !known.get(target)?.includes(n))
      if (missing.length) throw new Error(`${relative(here, file)}: ${path} does not export ${missing.join(', ')}`)
      return whole ? `const ${whole} = ${from}` : `const {${list.replace(/\s+as\s+/g, ': ')}} = ${from}`
    })
    code = code.replace(/^export\s*\{([^}]*)\};?$/gm, (_, list) => { names.push(...list.split(',').map(n => n.trim()).filter(Boolean)); return '' })
    code = code.replace(/^export\s+((?:async\s+)?function\*?|const|let|class)\s+(\w+)/gm, (_, kind, name) => { names.push(name); return kind + ' ' + name })
    const left = /^(import|export)\s.*$/m.exec(code)
    if (left) throw new Error(`${relative(here, file)}: cannot pack "${left[0].slice(0, 80)}"`)
    out.push(`// ${relative(here, file)}\nconst ${id} = (() => {\n${code}\nreturn { ${names.join(', ')} }\n})()`)
    return id
  }
  visit(entry)
  return `'use strict'\n${out.join('\n')}`.replace(/<\/script/g, '<\\/script')
}

function page(name) {
  const { scenes, fonts } = DESIGNS[name], base64 = path => readFileSync(path).toString('base64')
  const faces = Object.entries(fonts).flatMap(([family, files]) => Object.entries(files).map(([weight, file]) => `@font-face{font-family:'${family}';src:url(data:font/woff2;base64,${base64(at('fonts', file + '.woff2'))}) format('woff2');font-weight:${weight};font-display:block}`))
  const css = [...faces, readFileSync(at('shared/base.css'), 'utf8'), readFileSync(at('designs', name, 'style.css'), 'utf8')].join('\n')
  const data = [['pulse', base64(at('shared/pulse.wasm'))], ...scenes.map(s => ['scene-' + s, base64(at('scenes', s + '.bin.gz'))]),
    ...Object.keys(DESIGNS).map(d => ['preview-' + d, base64(at('designs', d, 'preview.jpg'))])]
  const policy = `default-src 'none'; script-src 'self' qrc: 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; font-src data:; img-src 'self' data: blob:`
  return `<!doctype html>
<html lang="en" data-design="${name}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<title>Luvra</title>
<style>
${css}
</style>
</head>
<body>
${demo ? ['typical', 'small', 'empty'].map(pc => `<script type="application/json" id="demo-${pc}">${readFileSync(at('demo', pc + '.json'), 'utf8').replace(/</g, '\\u003c')}</script>`).join('\n') + `\n<script>\n(() => {\n${readFileSync(at('demo/demo.js'), 'utf8')}\n})()\n</script>` : '<script src="qrc:///qtwebchannel/qwebchannel.js"></script>'}
${data.map(([id, text]) => `<script type="text/plain" id="${id}">${text}</script>`).join('\n')}
<script>
${bundle(at('designs', name, 'main.js'))}
</script>
</body>
</html>
`
}

for (const name of names.length ? names : Object.keys(DESIGNS)) {
  if (!existsSync(at('designs', name, 'main.js'))) { console.log(name + ': not written yet'); continue }
  const to = demo ? at('dist') : at('../Luma.AppDir/pages')
  mkdirSync(to, { recursive: true })
  const html = page(name)
  writeFileSync(join(to, name + '.html'), html)
  console.log(`${relative(process.cwd(), join(to, name + '.html'))}  ${(html.length / 1e6).toFixed(1)} MB`)
}
if (!demo) {
  copyFileSync(at('fonts/LICENSE.txt'), at('../Luma.AppDir/pages/fonts.txt'))
  copyFileSync(at('engine/BLOOD-LICENSE.txt'), at('../Luma.AppDir/pages/blood.txt'))
}
