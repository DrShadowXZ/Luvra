// Keeps the scene smooth. It measures what a picture costs the graphics chip, and tells when to draw with less or more detail.
const ROOM = 12.5, FRAME = 17     // milliseconds a picture can safely take, and the time between two of them

export class Pace {
  constructor(gl) {
    this.gl = gl
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2')
    this.open = []
    this.wait = 3000
    this.reset(0)
  }

  reset(now) { this.since = now; this.costs = []; this.late = this.seen = 0 }

  // Runs `draw` and measures it. The answer arrives a few pictures later.
  run(draw) {
    const { gl, timer, open } = this
    if (!timer || open.length > 3) return draw()
    const q = gl.createQuery()
    gl.beginQuery(timer.TIME_ELAPSED_EXT, q)
    draw()
    gl.endQuery(timer.TIME_ELAPSED_EXT)
    open.push(q)
  }

  read() {
    const { gl, timer, open } = this
    while (open.length && gl.getQueryParameter(open[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = open.shift()
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) this.costs.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6)
      gl.deleteQuery(q)
    }
  }

  // How many steps of detail to take away (or to give back, when negative) after a picture that came `gap` ms after the last one.
  judge(now, gap) {
    this.read()
    if (gap > 250) { this.reset(now); return 0 }
    this.seen++
    if (gap > FRAME * 1.35) this.late++
    if (this.seen < 14) return 0
    const costs = this.costs.slice(-10).sort((a, b) => a - b), cost = costs.length > 4 ? costs[costs.length >> 1] : 0, late = this.late / this.seen
    // A slow clock makes a light picture look costly, so only late pictures count. They must be the graphics chip's fault.
    if (this.late > 2 && late > (cost ? 0.1 : 0.3) && !(cost && cost < ROOM * 0.7)) {
      // Detail that had to go again right after it came back stays away for longer.
      if (this.raised && now - this.raised < 10000) this.wait = Math.min(60000, this.wait * 2)
      this.raised = 0
      this.reset(now)
      return cost > ROOM * 1.5 ? 2 : 1
    }
    if (now - this.since > this.wait && late < 0.05) {
      this.reset(now)
      if (cost && cost < ROOM * 0.6) { this.raised = now; return -1 }
    } else if (this.seen > 90) { this.seen = this.late = 0; this.costs = this.costs.slice(-10) }
    return 0
  }
}
