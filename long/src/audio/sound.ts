/**
 * Everything here is synthesised. Nothing is created until the visitor turns
 * sound on, so browsers never see an AudioContext without a click.
 */
const SCALE = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99] // D gong pentatonic

export class Sound {
  private ctx: AudioContext | null = null
  private out!: GainNode
  private wet!: GainNode
  on = false

  async toggle(next: boolean) {
    this.on = next
    if (next && !this.ctx) this.start()
    const c = this.ctx
    if (!c) return
    if (next) await c.resume().catch(() => {})
    this.out.gain.cancelScheduledValues(c.currentTime)
    this.out.gain.setTargetAtTime(next ? 0.85 : 0, c.currentTime, next ? 0.8 : 0.18)
    if (next) this.chime('waypoint', 0)
  }

  private start() {
    const c = (this.ctx = new AudioContext())
    this.out = c.createGain()
    this.out.gain.value = 0
    const comp = c.createDynamicsCompressor()
    this.out.connect(comp).connect(c.destination)

    // short synthetic hall
    const len = c.sampleRate * 3.4
    const ir = c.createBuffer(2, len, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch)
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.8)
    }
    const rev = c.createConvolver()
    rev.buffer = ir
    this.wet = c.createGain()
    this.wet.gain.value = 0.5
    this.wet.connect(rev).connect(this.out)

    // wind: looped noise through two slowly wandering band-passes
    const nb = c.createBuffer(1, c.sampleRate * 6, c.sampleRate)
    const n = nb.getChannelData(0)
    let b = 0
    for (let i = 0; i < n.length; i++) {
      b = 0.985 * b + 0.015 * (Math.random() * 2 - 1)
      n[i] = b * 9
    }
    for (const [f, q, g, r] of [[320, 1.1, 0.16, 0.07], [760, 3.2, 0.05, 0.11]] as const) {
      const src = c.createBufferSource()
      src.buffer = nb
      src.loop = true
      src.playbackRate.value = 0.8 + q * 0.08
      const bp = c.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = f
      bp.Q.value = q
      const lfo = c.createOscillator()
      lfo.frequency.value = r
      const depth = c.createGain()
      depth.gain.value = f * 0.45
      lfo.connect(depth).connect(bp.frequency)
      const amp = c.createGain()
      amp.gain.value = g
      src.connect(bp).connect(amp).connect(this.out)
      src.start()
      lfo.start()
    }

    // pad: open fifths, detuned, breathing out of phase
    ;[73.42, 110, 146.83, 220].forEach((f, i) => {
      const amp = c.createGain()
      amp.gain.value = 0.028 / (1 + i * 0.35)
      const lp = c.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 520
      for (const det of [-5, 4]) {
        const o = c.createOscillator()
        o.type = i % 2 ? 'sine' : 'triangle'
        o.frequency.value = f
        o.detune.value = det
        o.connect(lp)
        o.start()
      }
      const lfo = c.createOscillator()
      lfo.frequency.value = 0.045 + i * 0.017
      const d = c.createGain()
      d.gain.value = amp.gain.value * 0.6
      lfo.connect(d).connect(amp.gain)
      lfo.start()
      lp.connect(amp)
      amp.connect(this.out)
      amp.connect(this.wet)
    })
  }

  chime(kind: 'waypoint' | 'shard' | 'dragon', n: number) {
    if (!this.on || !this.ctx) return
    if (kind === 'waypoint') [0, 2].forEach((d, i) => this.bell(SCALE[(n + d) % SCALE.length] * (i ? 2 : 1), 0.09 - i * 0.035, i * 0.12, 3.6))
    else if (kind === 'shard') this.bell(SCALE[3 + n * 2] * 2, 0.045, 0, 1.6)
    else this.purr()
  }

  private bell(f: number, vol: number, at: number, dur: number) {
    const c = this.ctx!
    const t = c.currentTime + at
    ;[[1, 1], [2.756, 0.34], [5.404, 0.13]].forEach(([r, a]) => {
      const o = c.createOscillator()
      o.frequency.value = f * r
      const g = c.createGain()
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(vol * a, t + 0.004)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur / r ** 0.7)
      o.connect(g)
      g.connect(this.out)
      g.connect(this.wet)
      o.start(t)
      o.stop(t + dur)
    })
  }

  /** A low, contented rumble that rises into the yawn. */
  private purr() {
    const c = this.ctx!
    const t = c.currentTime
    const o = c.createOscillator()
    o.type = 'sawtooth'
    o.frequency.setValueAtTime(52, t)
    o.frequency.linearRampToValueAtTime(96, t + 0.9)
    o.frequency.linearRampToValueAtTime(44, t + 2.5)
    const am = c.createOscillator()
    am.frequency.value = 23
    const ad = c.createGain()
    ad.gain.value = 0.5
    const vca = c.createGain()
    vca.gain.value = 0.5
    am.connect(ad).connect(vca.gain)
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(180, t)
    lp.frequency.linearRampToValueAtTime(620, t + 0.9)
    lp.frequency.linearRampToValueAtTime(140, t + 2.5)
    const g = c.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.2, t + 0.35)
    g.gain.linearRampToValueAtTime(0, t + 2.6)
    o.connect(lp).connect(vca).connect(g)
    g.connect(this.out)
    g.connect(this.wet)
    o.start(t)
    am.start(t)
    o.stop(t + 2.7)
    am.stop(t + 2.7)
    this.bell(SCALE[5] * 2, 0.04, 0.95, 2.4)
    this.bell(SCALE[7] * 2, 0.03, 1.1, 2.4)
  }
}
