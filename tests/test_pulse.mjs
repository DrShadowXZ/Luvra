// Compares the browser's LED effects with engine.py, LED by LED.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { openPulse } from '../ui/shared/pulse.js'

const at = path => new URL(path, import.meta.url)
const script = `
import json,random,sys
sys.path.insert(0,sys.argv[1])
from engine import paint
random.seed(7)
def color():return '#%06x'%random.randrange(1<<24)
effects='Direct Off Random Ocean Sunset Twinkle Comet Heartbeat Candle Aurora Rain Marquee Visor Sequential Breathing Rainbow'.split()+['Color Wave','Color Shift','Color Pulse','Color Cycle','Rainbow Wave']
motions='Still Spin Reverse Pulse Bounce Ripple Sparkle Meet Split Sweep Return Blend'.split()
cases=[]
for name in effects+motions:
    for n in (1,2,3,8,17,87):
        for _ in range(12):
            a=dict(target='z0_0',effect=name,color=color(),second=color(),brightness=random.randrange(101),speed=50,led=0,direction=random.randrange(2),random=random.random()<.5)
            if name in motions:
                a.update(effect='Direct',pattern=dict(version=1,name='x',shape='Strip',motion=name,pixels=[color() for _ in range(n)],accent=color(),
                    width=random.randrange(5,101),floor=random.randrange(101),transition=random.choice(['Smooth','Linear','Cut']),
                    frames=[[color() for _ in range(n)] for _ in range(random.randrange(4))]))
            zones=[dict(name='a',leds_count=n),dict(name='b',leds_count=1)]
            p=dict(controllers=[dict(type=0,name='x',colors=[0]*(n+1),active_mode=0,modes=[dict(name='Direct',flags=32)],zones=zones)])
            t=random.random()*9
            colors=paint(p,a,t)['controllers'][0]['colors'][:n]
            cases.append([a,n,t,[[c&255,c>>8&255,c>>16&255] for c in colors]])
print(json.dumps(cases))`
const cases = JSON.parse(execFileSync('python3', ['-B', '-c', script, at('../Luma.AppDir').pathname], { maxBuffer: 1 << 28 }))
const pulse = openPulse(readFileSync(at('../ui/shared/pulse.wasm')))
let worst = 0
for (const [action, n, phase, expected] of cases) {
  const got = pulse.simulate(action, n, phase)
  expected.flat().forEach((v, i) => {
    const off = Math.abs(v - got[i])
    worst = Math.max(worst, off)
    if (off > 0.51) throw new Error(`${action.pattern?.motion || action.effect}: LED ${i} of ${n} at ${phase} is ${got[i]}, the engine sends ${v}`)
  })
}
console.log(`${cases.length} effect frames match (largest difference ${worst.toFixed(3)})`)
