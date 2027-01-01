// Reads a scene file made by ui/engine/forge.
export async function openScene(base64) {
  const packed = Uint8Array.from(atob(base64), c => c.charCodeAt(0))
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))
  return readScene(await new Response(stream).arrayBuffer())
}

export function readScene(buffer) {
  const headSize = new DataView(buffer).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headSize)))
  let at = 4 + headSize
  const take = (Type, count) => {
    const part = new Type(buffer, at, count)
    at += part.byteLength
    return part
  }
  const n = head.verts
  const scene = {
    ...head,
    place: take(Int16Array, n * 4),
    normal: take(Int8Array, n * 4),
    uv: take(Uint16Array, n * 2),
    tag: take(Uint16Array, n * 2), // LED position in 1/32 steps, then material
    index: take(Uint32Array, head.indices),
    light: take(Uint8Array, n * head.stride),
  }
  scene.leds = head.routes.length
  scene.partIndex = Object.fromEntries(head.parts.map((p, i) => [p.name, i]))
  scene.lamps = lamps(scene)
  return scene
}

// The middle of every LED strip, for highlights on glossy surfaces.
function lamps(scene) {
  const list = Object.entries(scene.strips).map(([name, [base, count]]) => ({ name, base, count, sum: [0, 0, 0], n: 0 }))
  const owner = new Int16Array(scene.leds)
  list.forEach((s, i) => owner.fill(i, s.base, s.base + s.count))
  for (let v = 0; v < scene.verts; v++) {
    if (scene.tag[v * 2 + 1] !== 2) continue
    const s = list[owner[Math.min(scene.leds - 1, scene.tag[v * 2] >> 5)]]
    for (let k = 0; k < 3; k++) s.sum[k] += scene.place[v * 4 + k] / 32767 * scene.size + scene.mid[k]
    s.n++
  }
  return list.filter(s => s.n).map(s => ({ name: s.name, base: s.base, count: s.count, at: s.sum.map(x => x / s.n) }))
}
