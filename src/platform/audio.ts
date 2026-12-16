import type { Cue } from '../core/trial.ts'

type Sound = Cue | 'select' | 'open' | 'unlock'

// A soft plucked pentatonic score. Gameplay signals use a separate, brighter register.
const phrases = [
  [62, 69, 74, 76, 0, 74, 69, 66, 59, 66, 69, 74, 78, 76, 74, 0],
  [55, 62, 67, 71, 0, 69, 67, 62, 57, 64, 69, 71, 76, 74, 69, 0],
  [62, 69, 74, 78, 0, 81, 78, 74, 59, 66, 71, 74, 0, 76, 74, 69],
  [55, 62, 69, 71, 74, 71, 69, 0, 57, 64, 71, 69, 66, 64, 62, 0],
]
export class Soundtrack {
  private audio?: AudioContext
  private master?: GainNode
  private beat = 0
  private next = 0
  private mute = false

  activate(mute: boolean) {
    if (!window.AudioContext) return
    if (!this.audio) {
      this.audio = new AudioContext()
      this.master = this.audio.createGain()
      this.master.connect(this.audio.destination)
      this.master.gain.value = mute ? 0 : 0.52
      this.next = this.audio.currentTime + 0.12
    }
    this.mute = mute
    if (this.audio.state === 'suspended') void this.audio.resume()
    this.master!.gain.setTargetAtTime(mute ? 0 : 0.52, this.audio.currentTime, 0.025)
  }
  visible(show: boolean) {
    if (!this.audio) return
    if (!show) void this.audio.suspend()
    else void this.audio.resume()
  }
  private tone(
    hz: number,
    duration: number,
    volume: number,
    type: OscillatorType = 'sine',
    offset = 0,
    to?: number,
    attack = 0.007,
  ) {
    const a = this.audio
    if (!a || this.mute) return
    const osc = a.createOscillator(),
      gain = a.createGain()
    const t = a.currentTime + offset
    osc.type = type
    osc.frequency.setValueAtTime(hz, t)
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + duration * 0.75)
    gain.gain.setValueAtTime(0.00001, t)
    gain.gain.exponentialRampToValueAtTime(volume, t + attack)
    gain.gain.exponentialRampToValueAtTime(0.00001, t + duration)
    osc.connect(gain).connect(this.master!)
    osc.start(t)
    osc.stop(t + 0.03 + duration)
  }

  update(rank: number, fight = false) {
    const a = this.audio
    if (!a || this.mute || a.state !== 'running') return
    if (this.next < a.currentTime) this.next = a.currentTime
    if (this.next > a.currentTime + 0.1) return
    const step = this.beat++ % 64
    const note = phrases[step >> 4][step % 16]
    const f = 440 * 2 ** ((note - 69 + (rank === 2 || rank === 5 ? -5 : 0)) / 12)
    const delay = this.next - a.currentTime
    if (fight) {
      if (!(step % 4)) this.tone(118, 0.34, 0.15, 'sine', delay, 43)
      if (step % 8 === 3 || step % 8 === 6) this.tone(230, 0.13, 0.076, 'triangle', delay, 67)
    }
    if (note) {
      this.tone(f, 1.5, 0.051, 'sine', delay, undefined, 0.015)
      this.tone(f * 2.002, 0.75, 0.013, 'triangle', delay)
      this.tone(f, 1.1, 0.018, 'sine', delay + 0.235)
      if (!(step % 8)) {
        this.tone(f * 0.5, 3.8, 0.084, 'sine', delay, undefined, 0.24)
        this.tone(f * 0.75, 3.2, 0.047, 'sine', delay, undefined, 0.26)
      }
    }
    this.next += fight ? 0.198 : rank === 6 ? 0.245 : 0.318
  }
  cue(name: Sound, amount?: number) {
    if (!this.audio || this.mute) return
    switch (name) {
      case 'swingBlade':
        this.tone(370, 0.105, 0.057, 'triangle', 0, 1310, 0.036)
        break
      case 'swingShield':
        this.tone(146, 0.124, 0.13, 'triangle', 0, 63)
        break
      case 'cut':
      case 'weak':
        this.tone(340, 0.17, 0.17, 'triangle', 0, 62)
        this.tone(name === 'weak' ? 1510 : 876, 0.14, 0.094, 'triangle', 0.012, 306)
        break
      case 'parry':
      case 'guard':
        this.tone(621, 0.18, 0.16, 'triangle', 0, 149)
        this.tone(1397, 0.51, 0.092, 'sine', 0.012)
        if (name === 'parry') this.tone(2093, 0.74, 0.1, 'sine', 0.035)
        break
      case 'spiritGlint':
        this.tone(2480, 0.14, 0.092, 'sine', 0, 2960, 0.004)
        this.tone(3720, 0.11, 0.05, 'triangle', 0.008, 3420, 0.004)
        break
      case 'spiritParry':
        this.tone(740, 0.16, 0.17, 'triangle', 0, 185, 0.004)
        this.tone(1760, 0.54, 0.125, 'sine', 0.006, 1740, 0.004)
        this.tone(2637, 0.72, 0.108, 'sine', 0.018, 2610, 0.005)
        this.tone(3951, 0.36, 0.056, 'triangle', 0.01, 3520, 0.004)
        break
      case 'auraUp': {
        const tier = Math.max(1, Math.min(3, amount ?? 1))
        const base = [587, 698, 880][tier - 1]
        this.tone(base, 0.34, 0.11, 'triangle', 0, base * 1.25, 0.008)
        this.tone(base * 1.5, 0.46, 0.1, 'sine', 0.045, undefined, 0.008)
        this.tone(base * 2, 0.62, 0.095 + tier * 0.012, 'sine', 0.092, undefined, 0.01)
        if (tier === 3) this.tone(base * 0.5, 0.52, 0.088, 'sawtooth', 0.02, base * 0.75, 0.02)
        break
      }
      case 'auraDown':
        this.tone(620, 0.34, 0.072, 'sine', 0, 310, 0.02)
        this.tone(465, 0.38, 0.048, 'triangle', 0.045, 220, 0.025)
        break
      case 'snap':
      case 'roar':
        this.tone(89, 0.55, 0.09, 'sawtooth', 0, 206, 0.046)
        this.tone(135, 0.6, 0.13, 'triangle', 0.12, 47)
        if (name === 'roar') this.tone(74, 1.3, 0.11, 'sawtooth', 0.2, 37)
        break
      case 'screech':
        this.tone(683, 0.39, 0.079, 'triangle', 0, 266, 0.04)
        this.tone(828, 0.2, 0.058, 'triangle', 0.093, 412)
        break
      case 'venom':
      case 'burst':
        this.tone(147, 0.23, 0.089, 'sine', 0, 574)
        this.tone(327, 0.25, 0.085, 'sine', 0.093, 65)
        break
      case 'wound':
      case 'break':
      case 'slain':
      case 'rupture':
        this.tone(201, 0.36, 0.16, 'triangle', 0, 49)
        this.tone(167, 0.4, 0.063, 'sawtooth', 0.018, 59)
        break
      case 'wave':
        this.tone(330, 0.42, 0.12)
        this.tone(494, 0.42, 0.12, 'sine', 0.14)
        break
      case 'select':
        this.tone(880, 0.11, 0.078)
        break
      case 'open':
        this.tone(554, 0.22, 0.14)
        this.tone(830, 0.29, 0.11, 'sine', 0.052)
        break
      case 'jump':
      case 'kick':
      case 'flip':
        this.tone(318, 0.19, 0.18, 'triangle', 0, 774)
        break
      case 'wall':
      case 'land':
      case 'vault':
      case 'mantle':
        this.tone(145, 0.115, 0.18, 'triangle', 0, 59)
        break
      case 'slide':
      case 'slope':
      case 'drop':
      case 'roll':
        this.tone(280, 0.26, 0.11, 'triangle', 0, 63)
        break
      case 'dash':
      case 'release':
        this.tone(995, 0.3, 0.16, 'sine', 0, 179)
        this.tone(343, 0.21, 0.16, 'triangle', 0, 1455)
        break
      case 'swing':
      case 'hang':
        this.tone(650, 0.44, 0.105)
        this.tone(1305, 0.48, 0.095, 'sine', 0.035)
        break
      case 'spring':
        this.tone(210, 0.26, 0.19, 'triangle', 0, 990)
        this.tone(1350, 0.36, 0.11, 'sine', 0.08)
        break
      case 'amber':
        this.tone(1175, 0.35, 0.13)
        this.tone(1760, 0.52, 0.1, 'sine', 0.057)
        break
      case 'fall':
      case 'hit':
        this.tone(310, 0.33, 0.23, 'triangle', 0, 84)
        this.tone(165, 0.27, 0.13, 'sine', 0.06, 61)
        break
      case 'win':
      case 'unlock':
        for (const [i, f] of [587, 740, 880, 1175, 1760].entries())
          this.tone(f, 0.9, 0.15, 'sine', i * 0.082)
        break
    }
  }
}
