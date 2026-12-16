import type { Hunter } from '../character/hunter.ts'
import { clamp, TAU } from '../core/math.ts'
import type { Signal } from '../core/trial.ts'
import { floor } from '../levels/arenas.ts'
import type { AuraLevel } from '../combat/actions.ts'
import { frameOf } from '../combat/atlas.ts'
import { dartTick, exhaleTick, spoutTick, type Beast } from '../combat/enemies.ts'
import type { Fight } from '../combat/fight.ts'
import type { Context } from './assets.ts'

const { cos, sin, PI, round, max, min, abs } = Math

type LsPalette = {
  outer: string
  mid: string
  core: string
  wind: string
  ember: string
}

function lsPalette(tier: AuraLevel): LsPalette {
  if (tier === 3) {
    return {
      outer: '#c4142c',
      mid: '#ff5230',
      core: '#fff2c4',
      wind: '#ff7a52',
      ember: '#ff4a2e',
    }
  }
  if (tier === 2) {
    return {
      outer: '#ff9c2a',
      mid: '#ffd257',
      core: '#fff5b0',
      wind: '#ffe078',
      ember: '#ffb838',
    }
  }
  if (tier === 1) {
    return {
      outer: '#7ee8ff',
      mid: '#a8f6ff',
      core: '#ffffff',
      wind: '#d8ffff',
      ember: '#e8ffff',
    }
  }
  return {
    outer: '#54d8f2',
    mid: '#8cf0ff',
    core: '#e8ffff',
    wind: '#6ff0ff',
    ember: '#9ef6ff',
  }
}

const WROGGI_RUN = frameOf('wroggi', 'run', 0)
const WROGGI_PIVOT = frameOf('wroggi', 'pivot', 0)
const JAGRAS_RUN = frameOf('jagras', 'run', 0)
const REMOBRA_IDLE = frameOf('remobra', 'idle', 0)

type Puff = {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  grow: number
  age: number
  life: number
  color: string
  rim: string
  back?: boolean
}

type Streak = {
  x: number
  y: number
  vx: number
  vy: number
  len: number
  w: number
  age: number
  life: number
  color: string
  gravity: number
  drag: number
  back?: boolean
}

type Ring = {
  x: number
  y: number
  r0: number
  r1: number
  sy: number
  w: number
  age: number
  life: number
  color: string
  inner?: string
  notches?: number
  back?: boolean
}

type Burst = {
  kind:
    | 'cut'
    | 'weak'
    | 'rupture'
    | 'parry'
    | 'guard'
    | 'break'
    | 'slain'
    | 'spiritGlint'
    | 'spiritParry'
    | 'auraUp'
  x: number
  y: number
  angle: number
  scale: number
  age: number
  life: number
  color?: string
  mid?: string
  core?: string
}

type Wisp = {
  x: number
  y: number
  vx: number
  vy: number
  rx: number
  ry: number
  flip: number
  age: number
  life: number
}

type Track = {
  frame: number
  phase: string
  attack: string
  y: number
  airborne: boolean
  exhaled: boolean
  darted: boolean
  crashed: boolean
  roarBeat: number
  scrapeCd: number
  spinSprayCd: number
  braked: boolean
  sporeCd: number
  emberCd: number
}

function snap(v: number) {
  return round(v)
}

function drawTaperedCrescent(
  c: Context,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  a0: number,
  a1: number,
  peakWidth: number,
  color: string,
  steps = 18,
  alpha = 1,
) {
  if (alpha <= 0.01 || abs(a1 - a0) < 0.04) return
  const outer: [number, number][] = []
  const inner: [number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    const a = a0 + (a1 - a0) * u
    // Sharp razor taper: thin tail, wide swept belly near leading 74%, crisp point at leading tip.
    const belly = sin(Math.pow(u, 0.72) * PI)
    const leadBoost = 0.55 + 0.65 * u
    const w = peakWidth * belly * leadBoost
    const ca = cos(a)
    const sa = sin(a)
    outer.push([snap(cx + ca * (rx + w * 0.42)), snap(cy + sa * (ry + w * 0.24))])
    inner.push([snap(cx + ca * max(8, rx - w * 0.58)), snap(cy + sa * max(4, ry - w * 0.34))])
  }
  c.save()
  c.globalAlpha *= alpha
  c.fillStyle = color
  c.beginPath()
  for (let i = 0; i < outer.length; i++) {
    const [x, y] = outer[i]
    if (i === 0) c.moveTo(x, y)
    else c.lineTo(x, y)
  }
  for (let i = inner.length - 1; i >= 0; i--) {
    c.lineTo(inner[i][0], inner[i][1])
  }
  c.closePath()
  c.fill()
  c.restore()
}

function drawKatanaCrescent(
  c: Context,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  a0: number,
  a1: number,
  peakWidth: number,
  pal: LsPalette,
  alpha: number,
  windShear = true,
  steps = 20,
) {
  if (alpha <= 0.02 || abs(a1 - a0) < 0.05) return
  const span = a1 - a0
  const dir = Math.sign(span) || 1
  if (windShear) {
    drawTaperedCrescent(
      c,
      cx,
      cy,
      rx + 10,
      ry + 8,
      a0 + span * 0.14,
      a1 + dir * 0.06,
      max(3, peakWidth * 0.24),
      '#6ff0ff',
      14,
      0.58 * alpha,
    )
    drawTaperedCrescent(
      c,
      cx,
      cy,
      rx + 17,
      ry + 13,
      a0 + span * 0.34,
      a1 + dir * 0.04,
      max(2, peakWidth * 0.12),
      '#c8ffff',
      10,
      0.38 * alpha,
    )
  }
  drawTaperedCrescent(c, cx, cy, rx, ry, a0, a1, peakWidth, pal.outer, steps, 0.85 * alpha)
  drawTaperedCrescent(
    c,
    cx,
    cy,
    rx - 1,
    ry - 1,
    a0 + span * 0.12,
    a1,
    peakWidth * 0.62,
    pal.mid,
    steps,
    0.94 * alpha,
  )
  drawTaperedCrescent(
    c,
    cx,
    cy,
    rx - 2,
    ry - 2,
    a0 + span * 0.32,
    a1 + dir * 0.02,
    max(3, peakWidth * 0.3),
    pal.core,
    max(10, steps - 4),
    0.98 * alpha,
  )
}

function drawThrustLance(c: Context, x: number, y: number, face: number, u: number, pal: LsPalette) {
  const pulse = sin(clamp(u, 0, 1) * PI)
  if (pulse <= 0.03) return
  const extend = min(1, u * 3.1)
  const reach = 148 * (0.45 + 0.55 * extend)
  c.save()
  c.translate(snap(x + face * 16), snap(y - 45))
  c.scale(face, 1)

  // Outer aura needle-lance cone
  c.globalAlpha = 0.78 * pulse
  c.fillStyle = pal.outer
  c.beginPath()
  c.moveTo(0, -13 * pulse)
  c.lineTo(snap(reach * 0.65), -8 * pulse)
  c.lineTo(snap(reach), 0)
  c.lineTo(snap(reach * 0.65), 8 * pulse)
  c.lineTo(0, 13 * pulse)
  c.lineTo(14, 0)
  c.closePath()
  c.fill()

  // Mid bright lance
  c.globalAlpha = 0.92 * pulse
  c.fillStyle = pal.mid
  c.beginPath()
  c.moveTo(8, -7.5 * pulse)
  c.lineTo(snap(reach * 0.72), -4.5 * pulse)
  c.lineTo(snap(reach * 0.96), 0)
  c.lineTo(snap(reach * 0.72), 4.5 * pulse)
  c.lineTo(8, 7.5 * pulse)
  c.lineTo(18, 0)
  c.closePath()
  c.fill()

  // Crisp elongated diamond core
  c.globalAlpha = 0.98 * pulse
  c.fillStyle = pal.core
  c.beginPath()
  c.moveTo(22, 0)
  c.lineTo(snap(reach * 0.56), -3.5 * pulse)
  c.lineTo(snap(reach * 0.94), 0)
  c.lineTo(snap(reach * 0.56), 3.5 * pulse)
  c.closePath()
  c.fill()

  // Concentric tip shock-rings along the lance axis
  const rings = [
    [0.52, 18, 3, pal.wind],
    [0.78, 25, 2.5, pal.mid],
    [0.95, 16, 2, pal.core],
  ] as const
  for (let i = 0; i < rings.length; i++) {
    const [pos, maxR, lw, col] = rings[i]
    const ru = clamp((u - i * 0.1) / 0.75, 0, 1)
    if (ru <= 0.02) continue
    const rad = (6 + maxR * ru) * (0.8 + 0.2 * pulse)
    c.save()
    c.translate(snap(reach * pos), 0)
    c.scale(0.28, 1)
    c.globalAlpha = (1 - ru * 0.75) * pulse
    c.strokeStyle = col
    c.lineWidth = lw
    c.beginPath()
    c.arc(0, 0, rad, 0, TAU)
    c.stroke()
    c.restore()
  }

  // Cyan wind-shear speed hairlines flanking the thrust
  c.globalAlpha = 0.72 * pulse
  c.fillStyle = '#6ff0ff'
  c.fillRect(snap(reach * 0.14), -17, snap(reach * 0.54), 2)
  c.fillRect(snap(reach * 0.24), 15, snap(reach * 0.48), 2)
  c.restore()
}

function drawGpCounterCross(c: Context, x: number, y: number, face: number, age: number, pal: LsPalette) {
  if (age < 10 || age > 35) return
  const u = clamp((age - 10) / 24, 0, 1)
  const fade = clamp(1 - max(0, age - 23) / 12, 0, 1)
  const prog1 = clamp((age - 10) / 11, 0, 1)
  const prog2 = clamp((age - 13) / 11, 0, 1)
  const tilt = (14 * PI) / 180

  c.save()
  c.translate(snap(x + face * 18), snap(y - 48))
  c.scale(face, 1)

  // Crescent 1 (+14 deg)
  if (prog1 > 0.02) {
    c.save()
    c.rotate(tilt)
    const aEnd = -PI * 0.76 + prog1 * PI * 1.14
    const aStart = max(-PI * 0.84, aEnd - (0.95 + 0.4 * sin(prog1 * PI)))
    drawKatanaCrescent(c, 0, 0, 162, 58, aStart, aEnd, 24, pal, fade, true, 20)
    c.restore()
  }

  // Crescent 2 (-14 deg, crossed MHR ID 155 Iai Spirit Slash twin ribbons)
  if (prog2 > 0.02) {
    c.save()
    c.rotate(-tilt)
    const aEnd = PI * 0.38 - prog2 * PI * 1.14
    const aStart = min(PI * 0.46, aEnd + (0.95 + 0.4 * sin(prog2 * PI)))
    drawKatanaCrescent(c, 4, -2, 162, 58, aStart, aEnd, 22, pal, fade * 0.96, true, 20)
    c.restore()
  }

  // 200px razor horizontal cut-line across the slash plane (-36..+164)
  if (age >= 12) {
    const cutU = clamp((age - 12) / 23, 0, 1)
    const cutAlpha = sin(min(1, cutU * 3.8) * (PI / 2)) * clamp(1 - max(0, cutU - 0.42) / 0.58, 0, 1)
    if (cutAlpha > 0.02) {
      const halfSpan = 100 * (0.45 + 0.55 * min(1, cutU * 4.2))
      const cx = 64
      const thickOut = max(2, 7 * (1 - cutU * 0.55))
      const thickCore = max(1.5, 3 * (1 - cutU * 0.45))

      // Outer aura cut bar
      c.globalAlpha = 0.78 * cutAlpha
      c.fillStyle = pal.outer
      c.beginPath()
      c.moveTo(snap(cx - halfSpan), 0)
      c.lineTo(snap(cx), -thickOut)
      c.lineTo(snap(cx + halfSpan), 0)
      c.lineTo(snap(cx), thickOut)
      c.closePath()
      c.fill()

      // Mid luminous ribbon
      c.globalAlpha = 0.92 * cutAlpha
      c.fillStyle = pal.mid
      c.beginPath()
      c.moveTo(snap(cx - halfSpan * 0.96), 0)
      c.lineTo(snap(cx), -thickOut * 0.56)
      c.lineTo(snap(cx + halfSpan * 0.96), 0)
      c.lineTo(snap(cx), thickOut * 0.56)
      c.closePath()
      c.fill()

      // Blinding 200px white-core razor line
      c.globalAlpha = cutAlpha
      c.fillStyle = '#ffffff'
      c.beginPath()
      c.moveTo(snap(cx - halfSpan), 0)
      c.lineTo(snap(cx), -thickCore)
      c.lineTo(snap(cx + halfSpan), 0)
      c.lineTo(snap(cx), thickCore)
      c.closePath()
      c.fill()

      // Sharp central cross-glint along the cut plane
      const glintH = 26 * cutAlpha
      c.fillStyle = pal.core
      c.fillRect(snap(cx - 2), snap(-glintH), 4, snap(glintH * 2))
    }
  }
  c.restore()
  void u
}

function drawFangCrescent(c: Context, x: number, y: number, face: number, scale: number, alpha: number) {
  if (alpha <= 0.02) return
  c.save()
  c.translate(snap(x), snap(y))
  c.scale(face * scale, scale)
  c.globalAlpha *= alpha

  // Upper & lower predatory bite arcs framing the jaw
  for (const dir of [-1, 1]) {
    c.fillStyle = '#ffb454'
    c.beginPath()
    c.moveTo(-26, dir * 24)
    c.quadraticCurveTo(6, dir * 32, 30, dir * 4)
    c.quadraticCurveTo(4, dir * 20, -26, dir * 24)
    c.closePath()
    c.fill()

    c.fillStyle = '#fffce0'
    c.beginPath()
    c.moveTo(-14, dir * 22)
    c.quadraticCurveTo(9, dir * 26, 28, dir * 4)
    c.quadraticCurveTo(7, dir * 18, -14, dir * 22)
    c.closePath()
    c.fill()

    // Twin razor fang gleams
    for (const fx of [4, 15]) {
      const fy = dir * (fx === 4 ? 17 : 12)
      c.fillStyle = '#fffef0'
      c.beginPath()
      c.moveTo(fx - 3, fy)
      c.lineTo(fx + 2, fy - dir * 10)
      c.lineTo(fx + 4, fy)
      c.closePath()
      c.fill()
    }
  }
  c.restore()
}

function drawShockCone(c: Context, x: number, y: number, face: number, u: number) {
  const pulse = sin(clamp((u - 0.06) / 0.62, 0, 1) * PI)
  if (pulse <= 0.04) return
  c.save()
  c.translate(snap(x + face * 18), snap(y))
  c.scale(face, 1)

  // Outer cold-cyan air-shear chevron
  c.globalAlpha = 0.78 * pulse
  c.fillStyle = '#6ff0ff'
  c.beginPath()
  c.moveTo(52, 0)
  c.lineTo(6, -54)
  c.lineTo(-10, -48)
  c.lineTo(30, 0)
  c.lineTo(-10, 48)
  c.lineTo(6, 54)
  c.closePath()
  c.fill()

  // Mid amber-orange kinetic shock wave
  c.globalAlpha = 0.9 * pulse
  c.fillStyle = '#ff8c38'
  c.beginPath()
  c.moveTo(42, 0)
  c.lineTo(2, -41)
  c.lineTo(-8, -36)
  c.lineTo(24, 0)
  c.lineTo(-8, 36)
  c.lineTo(2, 41)
  c.closePath()
  c.fill()

  // Hot white-cream impact crest
  c.globalAlpha = 0.95 * pulse
  c.fillStyle = '#fff5cc'
  c.beginPath()
  c.moveTo(37, 0)
  c.lineTo(7, -28)
  c.lineTo(2, -23)
  c.lineTo(24, 0)
  c.lineTo(2, 23)
  c.lineTo(7, 28)
  c.closePath()
  c.fill()

  // Crisp trailing flank speed-lines
  const lines = [
    [-26, -34, 58, '#7ae8ff'],
    [-50, -18, 76, '#fff5cc'],
    [-40, 2, 68, '#ff9c38'],
    [-58, 20, 82, '#7ae8ff'],
    [-32, 34, 52, '#fff5cc'],
  ] as const
  for (let i = 0; i < lines.length; i++) {
    const [lx, ly, len, col] = lines[i]
    const shift = ((u * 5.2 + i * 0.37) % 1) * 28
    c.globalAlpha = 0.76 * pulse
    c.fillStyle = col
    c.fillRect(snap(lx - len - shift), snap(ly), snap(len), i % 2 ? 2 : 3)
  }

  c.restore()
}

function drawSacGlow(c: Context, e: Beast, t: number) {
  const p = e.pressure
  if (p <= 0.04) return
  const sx = e.shoulder.x * 0.44 + e.head.x * 0.56 + e.face * 10
  const sy = e.shoulder.y * 0.42 + e.head.y * 0.58 + 10
  const pulse = 0.85 + 0.15 * sin(t * 28)
  const r = (14 + p * 22) * pulse
  c.save()
  // Crisp stepped pixel glow rings (no muddy blur)
  c.globalAlpha = 0.24 * p
  c.fillStyle = '#b43cff'
  c.beginPath()
  c.ellipse(snap(sx), snap(sy), snap(r * 1.15), snap(r * 0.92), 0, 0, TAU)
  c.fill()

  c.globalAlpha = 0.34 * p
  c.fillStyle = '#fe8fff'
  c.beginPath()
  c.ellipse(snap(sx + e.face * 3), snap(sy + 2), snap(r * 0.7), snap(r * 0.58), 0, 0, TAU)
  c.fill()

  // Tiny pressurized venom bubbles around jaw
  c.globalAlpha = 0.78 * p
  for (let i = 0; i < 4; i++) {
    const phase = (t * 2.4 + i * 0.27) % 1
    const bx = snap(e.mouth.x + e.face * (4 + i * 4 - phase * 5))
    const by = snap(e.mouth.y - 2 - phase * 18 + (i % 2) * 5)
    const sz = phase < 0.6 ? 4 : 3
    c.fillStyle = i % 2 ? '#ffd2ff' : '#d254ff'
    c.fillRect(bx, by, sz, sz)
    c.fillStyle = '#fff5ff'
    c.fillRect(bx, by, 1, 1)
  }
  c.restore()
}

function drawToxinJet(c: Context, e: Beast, t: number) {
  const jetAge = e.age - exhaleTick
  if (jetAge < 0 || jetAge > 36) return
  const u = jetAge / 36
  const fade = clamp(1 - (u - 0.55) / 0.45, 0, 1)
  const m = e.mouth
  const distToTarget = max(60, abs(e.target - m.x))
  const reach = min(distToTarget * 0.92, (74 + 148 * min(1, u * 3.1)) * clamp(1.12 - u * 0.28, 0.5, 1))
  const dx = e.target - m.x
  const targetY = min(floor - 20, max(m.y + 4, floor - 32))
  const dy = targetY - m.y
  const angle = Math.atan2(dy, dx)
  const jitter = sin(t * 70) * 0.024

  c.save()
  // Never penetrate below the solid stone shelf
  c.beginPath()
  c.rect(-400, -400, 2200, floor + 402)
  c.clip()

  c.translate(snap(m.x), snap(m.y))
  c.rotate(angle + jitter)

  // Outer faceted toxic-violet pressurized cone
  const wOut = 15 + u * 11
  c.globalAlpha = 0.56 * fade
  c.fillStyle = '#7e22bd'
  c.beginPath()
  c.moveTo(0, -4)
  c.lineTo(snap(reach * 0.58), snap(-wOut * 0.72))
  c.lineTo(snap(reach), snap(-wOut))
  c.lineTo(snap(reach + 14), 0)
  c.lineTo(snap(reach), snap(wOut))
  c.lineTo(snap(reach * 0.58), snap(wOut * 0.72))
  c.lineTo(0, 4)
  c.closePath()
  c.fill()

  // Mid vivid magenta pressurized core stream
  const wMid = 9 + u * 6
  c.globalAlpha = 0.8 * fade
  c.fillStyle = '#e563ff'
  c.beginPath()
  c.moveTo(0, -3)
  c.lineTo(snap(reach * 0.78), snap(-wMid))
  c.lineTo(snap(reach * 0.9), 0)
  c.lineTo(snap(reach * 0.78), snap(wMid))
  c.lineTo(0, 3)
  c.closePath()
  c.fill()

  // Bright pressurized white-pink core jet
  c.globalAlpha = 0.94 * fade
  c.fillStyle = '#ffe6ff'
  c.beginPath()
  c.moveTo(0, -2)
  c.lineTo(snap(reach * 0.52), -4)
  c.lineTo(snap(reach * 0.62), 0)
  c.lineTo(snap(reach * 0.52), 4)
  c.lineTo(0, 2)
  c.closePath()
  c.fill()

  // Fast streaking venom needles inside jet
  for (let i = 0; i < 6; i++) {
    const p = (t * 6.5 + i * 0.21) % 1
    const sx = snap(p * reach * 0.88)
    const sy = snap((i - 2.5) * 4.5 * (0.28 + p))
    c.fillStyle = i % 2 ? '#fff0ff' : '#ff99ff'
    c.fillRect(sx, sy, 12, 2)
  }
  c.restore()
}

export class CombatVfx {
  private puffs: Puff[] = []
  private streaks: Streak[] = []
  private rings: Ring[] = []
  private bursts: Burst[] = []
  private wisps: Wisp[] = []
  private tracks = new WeakMap<Beast, Track>()
  private seed = 1337
  private lastClock = -1
  private lastHunterKey?: string
  private lsTrailCd = 0

  private rng() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0
    return this.seed / 0x100000000
  }

  private clear() {
    this.puffs.length = 0
    this.streaks.length = 0
    this.rings.length = 0
    this.bursts.length = 0
    this.wisps.length = 0
    this.tracks = new WeakMap<Beast, Track>()
    this.lastHunterKey = undefined
    this.lsTrailCd = 0
  }

  private spawnDust(
    x: number,
    y: number,
    count: number,
    dir: number,
    speed: number,
    scale = 1,
    wet = true,
    back = false,
  ) {
    for (let i = 0; i < count; i++) {
      const spread = (this.rng() - 0.5) * (dir ? 0.9 : PI)
      const vx = dir
        ? dir * speed * (0.45 + this.rng() * 0.75) + spread * 40
        : (this.rng() - 0.5) * speed * 1.9
      const vy = -speed * (0.28 + this.rng() * 0.52)
      const isWater = wet && this.rng() < 0.58
      this.puffs.push({
        x: x + (this.rng() - 0.5) * 16 * scale,
        y: y - 2 - this.rng() * 5,
        vx,
        vy,
        r: (2.2 + this.rng() * 2.6) * scale,
        grow: (4.5 + this.rng() * 5.5) * scale,
        age: 0,
        life: 0.2 + this.rng() * 0.16,
        color: isWater ? '#8adcf5' : '#7ea8be',
        rim: isWater ? '#e8ffff' : '#d2ebf7',
        back,
      })
    }
  }

  private spawnSplashDroplets(
    x: number,
    y: number,
    count: number,
    dir: number,
    speed: number,
    color: string,
    back = false,
  ) {
    for (let i = 0; i < count; i++) {
      const angle = dir
        ? (dir > 0 ? -0.15 : PI + 0.15) + (this.rng() - 0.5) * 0.85 * -dir
        : -0.25 - this.rng() * (PI - 0.5)
      const spd = speed * (0.5 + this.rng() * 0.7)
      this.streaks.push({
        x: x + (this.rng() - 0.5) * 10,
        y: y - this.rng() * 6,
        vx: cos(angle) * spd,
        vy: sin(angle) * spd - 45,
        len: 4 + this.rng() * 6,
        w: 2,
        age: 0,
        life: 0.2 + this.rng() * 0.18,
        color,
        gravity: 540,
        drag: 1.6,
        back,
      })
    }
  }

  private spawnSporeInward(tx: number, ty: number, radius: number, count: number, color: string) {
    for (let i = 0; i < count; i++) {
      const a = this.rng() * TAU
      const r = radius * (0.65 + this.rng() * 0.45)
      const x = tx + cos(a) * r
      const y = ty + sin(a) * r
      const life = 0.2 + this.rng() * 0.14
      this.streaks.push({
        x,
        y,
        vx: (tx - x) / life,
        vy: (ty - y) / life,
        len: 4 + this.rng() * 4,
        w: 2,
        age: 0,
        life,
        color,
        gravity: 0,
        drag: 0,
      })
    }
  }

  signal(e: Signal) {
    const { type, x, y } = e
    if (type === 'cut') {
      this.bursts.push({
        kind: 'cut',
        x,
        y,
        angle: -0.55 + (this.rng() - 0.5) * 0.9,
        scale: 1,
        age: 0,
        life: 0.17,
      })
      for (let i = 0; i < 8; i++) {
        const a = this.rng() * TAU
        const spd = 190 + this.rng() * 240
        this.streaks.push({
          x,
          y,
          vx: cos(a) * spd,
          vy: sin(a) * spd,
          len: 8 + this.rng() * 10,
          w: 2,
          age: 0,
          life: 0.16 + this.rng() * 0.12,
          color: i % 3 ? '#ffe88a' : '#ffffff',
          gravity: 160,
          drag: 4.5,
        })
      }
      return
    }
    if (type === 'weak') {
      this.bursts.push({ kind: 'weak', x, y, angle: 0.2, scale: 1.28, age: 0, life: 0.26 })
      this.rings.push({
        x,
        y,
        r0: 8,
        r1: 58,
        sy: 1,
        w: 4,
        age: 0,
        life: 0.22,
        color: '#ff9d36',
        inner: '#fff8cc',
      })
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU + (this.rng() - 0.5) * 0.22
        const spd = 230 + this.rng() * 270
        this.streaks.push({
          x,
          y,
          vx: cos(a) * spd,
          vy: sin(a) * spd,
          len: 11 + this.rng() * 13,
          w: i % 2 ? 2 : 3,
          age: 0,
          life: 0.2 + this.rng() * 0.16,
          color: i % 3 === 0 ? '#fffbe0' : i % 3 === 1 ? '#ffd052' : '#ff7b29',
          gravity: 140,
          drag: 3.8,
        })
      }
      return
    }
    if (type === 'rupture') {
      this.bursts.push({ kind: 'rupture', x, y, angle: 0, scale: 1.45, age: 0, life: 0.34 })
      this.rings.push(
        {
          x,
          y,
          r0: 12,
          r1: 96,
          sy: 1,
          w: 6,
          age: 0,
          life: 0.3,
          color: '#fe8fff',
          inner: '#fff2ff',
          notches: 8,
        },
        {
          x,
          y,
          r0: 6,
          r1: 68,
          sy: 1,
          w: 4,
          age: 0,
          life: 0.24,
          color: '#ffbe47',
        },
      )
      for (let i = 0; i < 18; i++) {
        const a = this.rng() * TAU
        const spd = 160 + this.rng() * 310
        this.streaks.push({
          x,
          y,
          vx: cos(a) * spd,
          vy: sin(a) * spd - 40,
          len: 9 + this.rng() * 12,
          w: 3,
          age: 0,
          life: 0.26 + this.rng() * 0.22,
          color: i % 3 === 0 ? '#ffe680' : i % 3 === 1 ? '#fe8fff' : '#b23cff',
          gravity: 340,
          drag: 2.2,
        })
      }
      this.spawnDust(x, y, 7, 0, 120, 1.35, false)
      return
    }
    if (type === 'parry') {
      this.bursts.push({ kind: 'parry', x, y, angle: 0, scale: 1.35, age: 0, life: 0.28 })
      this.rings.push(
        {
          x,
          y,
          r0: 10,
          r1: 78,
          sy: 1,
          w: 5,
          age: 0,
          life: 0.24,
          color: '#78fff8',
          inner: '#ffffff',
          notches: 4,
        },
        {
          x,
          y,
          r0: 6,
          r1: 48,
          sy: 1,
          w: 3,
          age: 0,
          life: 0.19,
          color: '#ffe680',
        },
      )
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU + (this.rng() - 0.5) * 0.18
        const spd = 250 + this.rng() * 240
        this.streaks.push({
          x,
          y,
          vx: cos(a) * spd,
          vy: sin(a) * spd,
          len: 12 + this.rng() * 12,
          w: 2,
          age: 0,
          life: 0.18 + this.rng() * 0.14,
          color: i % 2 ? '#8efffa' : '#ffe680',
          gravity: 80,
          drag: 4.2,
        })
      }
      return
    }
    if (type === 'spiritGlint') {
      const gy = y - 14
      this.bursts.push({ kind: 'spiritGlint', x, y: gy, angle: 0, scale: 1.05, age: 0, life: 0.22 })
      this.rings.push({
        x,
        y: gy,
        r0: 26,
        r1: 6,
        sy: 1,
        w: 3,
        age: 0,
        life: 0.18,
        color: '#78fff8',
        inner: '#ffffff',
      })
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + 0.25
        const spd = 150 + this.rng() * 140
        this.streaks.push({
          x,
          y: gy,
          vx: cos(a) * spd,
          vy: sin(a) * spd,
          len: 8 + this.rng() * 6,
          w: 2,
          age: 0,
          life: 0.14 + this.rng() * 0.08,
          color: i % 2 ? '#ffffff' : '#78fff8',
          gravity: 40,
          drag: 5,
        })
      }
      return
    }
    if (type === 'spiritParry') {
      this.bursts.push({ kind: 'spiritParry', x, y, angle: 0, scale: 1.45, age: 0, life: 0.3 })
      this.rings.push(
        {
          x,
          y,
          r0: 12,
          r1: 96,
          sy: 1,
          w: 6,
          age: 0,
          life: 0.26,
          color: '#78fff8',
          inner: '#ffffff',
          notches: 6,
        },
        {
          x,
          y,
          r0: 6,
          r1: 58,
          sy: 1,
          w: 3.5,
          age: 0,
          life: 0.21,
          color: '#ffe680',
        },
      )
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU + (this.rng() - 0.5) * 0.18
        const spd = 270 + this.rng() * 260
        this.streaks.push({
          x,
          y,
          vx: cos(a) * spd,
          vy: sin(a) * spd,
          len: 13 + this.rng() * 13,
          w: i % 3 === 0 ? 3 : 2,
          age: 0,
          life: 0.2 + this.rng() * 0.14,
          color: i % 3 === 0 ? '#ffffff' : i % 2 ? '#78fff8' : '#ffe680',
          gravity: 70,
          drag: 4,
        })
      }
      return
    }
    if (type === 'auraUp') {
      const tier = clamp(e.amount ?? 1, 1, 3) as AuraLevel
      const pal = lsPalette(tier)
      this.bursts.push({
        kind: 'auraUp',
        x,
        y: y - 8,
        angle: 0,
        scale: 1 + tier * 0.12,
        age: 0,
        life: 0.36,
        color: pal.outer,
        mid: pal.mid,
        core: pal.core,
      })
      this.rings.push(
        {
          x,
          y: y - 6,
          r0: 14,
          r1: 112 + tier * 10,
          sy: 1,
          w: 6,
          age: 0,
          life: 0.34,
          color: pal.mid,
          inner: pal.core,
          notches: 8,
        },
        {
          x,
          y: floor,
          r0: 18,
          r1: 124 + tier * 10,
          sy: 0.16,
          w: 4,
          age: 0,
          life: 0.32,
          color: pal.outer,
          inner: pal.core,
          back: true,
        },
      )
      for (let i = 0; i < 14; i++) {
        const ox = (this.rng() - 0.5) * 58
        const oy = (this.rng() - 0.5) * 44
        this.streaks.push({
          x: x + ox,
          y: y + oy,
          vx: ox * 1.4,
          vy: -240 - this.rng() * 240,
          len: 14 + this.rng() * 18,
          w: i % 2 ? 2.5 : 2,
          age: 0,
          life: 0.28 + this.rng() * 0.2,
          color: i % 3 === 0 ? pal.core : i % 2 ? pal.mid : pal.outer,
          gravity: -90,
          drag: 1.6,
        })
      }
      return
    }
    if (type === 'guard') {
      this.bursts.push({ kind: 'guard', x, y, angle: 0, scale: 0.9, age: 0, life: 0.18 })
      this.rings.push({ x, y, r0: 6, r1: 36, sy: 1, w: 3, age: 0, life: 0.16, color: '#8ef5ff' })
      for (let i = 0; i < 9; i++) {
        const a = -PI * 0.8 + this.rng() * PI * 1.6
        const spd = 160 + this.rng() * 180
        this.streaks.push({
          x,
          y,
          vx: cos(a) * spd,
          vy: sin(a) * spd,
          len: 7 + this.rng() * 8,
          w: 2,
          age: 0,
          life: 0.15 + this.rng() * 0.1,
          color: i % 2 ? '#c4ffff' : '#ffd875',
          gravity: 220,
          drag: 4,
        })
      }
      return
    }
    if (type === 'break' || type === 'slain') {
      const heavy = type === 'slain'
      this.bursts.push({ kind: type, x, y, angle: 0, scale: heavy ? 1.45 : 1.15, age: 0, life: 0.3 })
      this.rings.push({
        x,
        y,
        r0: 14,
        r1: heavy ? 112 : 84,
        sy: 1,
        w: heavy ? 6 : 4,
        age: 0,
        life: heavy ? 0.32 : 0.25,
        color: heavy ? '#ffe485' : '#ffab52',
        inner: '#fffbe6',
        notches: 6,
      })
      for (let i = 0; i < (heavy ? 16 : 10); i++) {
        const a = this.rng() * TAU
        const spd = 190 + this.rng() * 250
        this.streaks.push({
          x,
          y,
          vx: cos(a) * spd,
          vy: sin(a) * spd,
          len: 10 + this.rng() * 12,
          w: 2.5,
          age: 0,
          life: 0.22 + this.rng() * 0.16,
          color: i % 2 ? '#fff4b8' : '#ff9a3d',
          gravity: 180,
          drag: 3.5,
        })
      }
      return
    }
    if (type === 'burst') {
      this.rings.push({
        x,
        y: floor,
        r0: 16,
        r1: 112,
        sy: 0.18,
        w: 4,
        age: 0,
        life: 0.3,
        color: '#fe8fff',
        back: true,
      })
      this.spawnSplashDroplets(x, floor - 4, 12, 0, 185, '#fe8fff')
      this.spawnSplashDroplets(x, floor - 4, 8, 0, 130, '#a634df')
    }
  }

  private emitRoarWave(e: Beast, index: number) {
    const h = e.head
    const warm = index % 2 === 1
    this.rings.push(
      {
        x: h.x,
        y: h.y,
        r0: 20,
        r1: 255 + index * 32,
        sy: 0.88,
        w: warm ? 6 : 5,
        age: 0,
        life: 0.46,
        color: warm ? '#ff8b4a' : '#88ecff',
        inner: warm ? '#ffe8a8' : '#e6ffff',
        notches: 12,
        back: index === 2,
      },
      {
        x: h.x,
        y: h.y,
        r0: 10,
        r1: 185 + index * 24,
        sy: 0.88,
        w: 3,
        age: 0,
        life: 0.4,
        color: warm ? '#ffe49e' : '#c8ffff',
      },
    )
    // Sweeping cavern floor sonic ripple
    this.rings.push({
      x: e.x,
      y: floor,
      r0: 36,
      r1: 310 + index * 40,
      sy: 0.14,
      w: 4,
      age: 0,
      life: 0.42,
      color: '#88ecff',
      back: true,
    })
    // Radial wind-shear streaks
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + index * 0.4
      const spd = 340 + this.rng() * 140
      this.streaks.push({
        x: h.x + cos(a) * 26,
        y: h.y + sin(a) * 20,
        vx: cos(a) * spd,
        vy: sin(a) * spd,
        len: 18 + this.rng() * 14,
        w: 2,
        age: 0,
        life: 0.24,
        color: i % 2 ? '#88ecff' : '#ffd285',
        gravity: 0,
        drag: 1.5,
      })
    }
    this.spawnDust(e.x - 45, floor, 3, -1, 160, 1.15, true, true)
    this.spawnDust(e.x + 45, floor, 3, 1, 160, 1.15, true, true)
  }

  update(f: Fight, p: Hunter, dt: number) {
    const step = clamp(dt, 0, 0.05)
    if (f.clock < this.lastClock) this.clear()
    this.lastClock = f.clock

    // Long Sword action-driven ground/air particles (fade slide dust, plunge wind & touchdown shock)
    if (f.weapon === 'longsword') {
      const a = f.action
      const key = a?.key
      this.lsTrailCd -= step
      if (key === 'fade' && p.grounded && a && a.age >= 10 && a.age <= 28 && this.lsTrailCd <= 0) {
        this.lsTrailCd = 0.038
        this.spawnDust(p.x + p.face * 10, floor, 3, p.face, 145, 0.95, true)
        this.spawnSplashDroplets(p.x + p.face * 12, floor - 2, 2, p.face, 155, '#b8f4ff')
      } else if (
        key === 'gpCounter' &&
        p.grounded &&
        a &&
        a.age >= 4 &&
        a.age <= 18 &&
        this.lsTrailCd <= 0
      ) {
        this.lsTrailCd = 0.036
        const pal = lsPalette(f.auraLevel)
        this.spawnDust(p.x - p.face * 14, floor, 3, -p.face, 165, 1.05, true)
        this.streaks.push({
          x: p.x - p.face * 8,
          y: p.y - 18 - this.rng() * 34,
          vx: -p.face * (180 + this.rng() * 140),
          vy: -30 - this.rng() * 50,
          len: 14 + this.rng() * 14,
          w: 2,
          age: 0,
          life: 0.16,
          color: this.rng() < 0.5 ? pal.core : pal.mid,
          gravity: 40,
          drag: 3,
        })
      } else if (key === 'airPlunge' && !p.grounded && a && a.age >= 6 && this.lsTrailCd <= 0) {
        this.lsTrailCd = 0.024
        const pal = lsPalette(f.auraLevel)
        for (const side of [-1, 1]) {
          this.streaks.push({
            x: p.x + side * (22 + this.rng() * 14),
            y: p.y - 24 - this.rng() * 44,
            vx: side * 12,
            vy: -340 - this.rng() * 140,
            len: 20 + this.rng() * 16,
            w: side > 0 ? 2 : 2.5,
            age: 0,
            life: 0.14 + this.rng() * 0.07,
            color: this.rng() < 0.45 ? '#78f2ff' : pal.mid,
            gravity: 0,
            drag: 1.4,
          })
        }
      }
      if (key === 'airPlungeLand' && this.lastHunterKey !== 'airPlungeLand') {
        const pal = lsPalette(f.auraLevel)
        const ix = p.x + p.face * 52
        this.rings.push(
          {
            x: ix,
            y: floor,
            r0: 16,
            r1: 138,
            sy: 0.16,
            w: 5,
            age: 0,
            life: 0.3,
            color: pal.mid,
            inner: pal.core,
            notches: 8,
            back: true,
          },
          {
            x: ix,
            y: floor - 14,
            r0: 10,
            r1: 72,
            sy: 0.65,
            w: 4,
            age: 0,
            life: 0.22,
            color: pal.outer,
            inner: pal.core,
          },
        )
        this.spawnDust(ix - 18, floor, 6, -1, 165, 1.25, true)
        this.spawnDust(ix + 18, floor, 6, 1, 165, 1.25, true)
        this.spawnSplashDroplets(ix, floor - 2, 10, 0, 215, '#9abfd4')
        this.spawnSplashDroplets(ix, floor - 3, 8, 0, 185, '#c4f7ff')
        this.spawnSplashDroplets(ix, floor - 4, 8, 0, 240, pal.ember)
      }
      this.lastHunterKey = key
    } else {
      this.lastHunterKey = undefined
    }

    for (const e of f.enemies) {
      if (!e.hp && e.age >= e.duration && !e.boss) continue
      const frame = e.frame
      const airborne = !e.flying && floor - e.y > 4
      let tr = this.tracks.get(e)
      if (!tr) {
        tr = {
          frame,
          phase: e.phase,
          attack: e.attack,
          y: e.y,
          airborne,
          exhaled: false,
          darted: false,
          crashed: false,
          roarBeat: 0,
          scrapeCd: 0,
          spinSprayCd: 0,
          braked: false,
          sporeCd: 0,
          emberCd: 0,
        }
        this.tracks.set(e, tr)
      }

      const phaseChanged = e.phase !== tr.phase
      const frameChanged = frame !== tr.frame

      if (phaseChanged) {
        tr.exhaled = false
        tr.darted = false
        tr.roarBeat = 0
        tr.braked = false
        // Takeoff dust for pounce / bite / tackle
        if (
          e.phase === 'strike' &&
          (e.attack === 'pounce' || e.attack === 'bite' || e.attack === 'tackle')
        ) {
          const heavy = e.boss
          this.spawnDust(e.origin.x, floor, heavy ? 8 : 5, -e.face, heavy ? 175 : 125, heavy ? 1.3 : 0.95)
          this.spawnSplashDroplets(
            e.origin.x,
            floor - 2,
            heavy ? 8 : 5,
            -e.face,
            heavy ? 210 : 145,
            '#b8f4ff',
          )
        }
        // Braced foot scuff when entering brace
        if (e.phase === 'wind' && e.attack === 'tackle') {
          this.spawnDust(e.x + e.face * 24, floor, 5, e.face, 95, 1.1)
        }
        if (e.phase !== 'break' && e.phase !== 'down') tr.crashed = false
      }

      // Ground landing impact dust (when airborne arc ends)
      if (tr.airborne && !airborne) {
        const heavy = e.boss
        this.spawnDust(e.x - 16, floor, heavy ? 5 : 3, -1, heavy ? 145 : 95, heavy ? 1.25 : 0.9)
        this.spawnDust(e.x + 16, floor, heavy ? 5 : 3, 1, heavy ? 145 : 95, heavy ? 1.25 : 0.9)
        this.spawnSplashDroplets(e.x, floor - 2, heavy ? 10 : 6, 0, heavy ? 175 : 125, '#c2f6ff')
        this.rings.push({
          x: e.x,
          y: floor,
          r0: 14,
          r1: heavy ? 96 : 56,
          sy: 0.16,
          w: heavy ? 3 : 2,
          age: 0,
          life: 0.24,
          color: '#a8ecff',
          back: true,
        })
      }

      // Grounded footsteps & pivot dust
      if (frameChanged && e.clock > 0) {
        if (e.boss && e.phase === 'chase') {
          if (frame === WROGGI_RUN || frame === WROGGI_RUN + 7) {
            const fx = e.x + (frame === WROGGI_RUN ? 26 : 18) * e.face
            this.spawnDust(fx, floor, 4, -e.face, 85, 0.95, true, true)
            this.spawnSplashDroplets(fx, floor - 1, 3, -e.face, 105, '#c4f5ff', true)
          }
        } else if (e.boss && e.phase === 'pivot') {
          if (frame === WROGGI_PIVOT + 2 || frame === WROGGI_PIVOT + 5) {
            this.spawnDust(e.x, floor, 4, 0, 75, 0.9, true, true)
          }
        } else if (!e.boss && !e.flying && !e.dummy && e.phase === 'chase') {
          if (
            frame === JAGRAS_RUN ||
            frame === JAGRAS_RUN + 1 ||
            frame === JAGRAS_RUN + 5 ||
            frame === JAGRAS_RUN + 7
          ) {
            const fore = frame === JAGRAS_RUN || frame === JAGRAS_RUN + 5
            const fx = e.x + (fore ? 52 : -14) * e.face
            this.spawnDust(fx, floor, 2, -e.face, 65, 0.68, true, true)
            this.spawnSplashDroplets(fx, floor - 1, 2, -e.face, 80, '#b8f2ff', true)
          }
        } else if (e.flying && e.phase === 'chase') {
          // Remobra wingbeat downstroke air-wisps
          if (frame === REMOBRA_IDLE + 2) {
            this.wisps.push(
              {
                x: e.x - 24 * e.face,
                y: e.y + 8,
                vx: -38 * e.face,
                vy: 92,
                rx: 26,
                ry: 10,
                flip: -1,
                age: 0,
                life: 0.34,
              },
              {
                x: e.x + 14 * e.face,
                y: e.y + 12,
                vx: 24 * e.face,
                vy: 104,
                rx: 22,
                ry: 9,
                flip: 1,
                age: 0,
                life: 0.32,
              },
            )
          }
        }
      }

      // Wroggi tail-whip tangential sparks & wet floor spray
      if (e.boss && e.phase === 'strike' && e.attack === 'spin') {
        const u = e.fraction
        tr.spinSprayCd -= step
        if (u > 0.36 && u < 0.78 && tr.spinSprayCd <= 0) {
          tr.spinSprayCd = 0.028
          const tail = e.tail
          this.streaks.push({
            x: tail.x,
            y: tail.y,
            vx: (tail.x - e.x) * 1.4 + (this.rng() - 0.5) * 90,
            vy: -50 - this.rng() * 80,
            len: 9 + this.rng() * 9,
            w: 2,
            age: 0,
            life: 0.18 + this.rng() * 0.1,
            color: this.rng() < 0.45 ? '#6ff0ff' : '#ffe38a',
            gravity: 210,
            drag: 2.5,
          })
          this.spawnSplashDroplets(
            e.x + (tail.x - e.x) * 0.72,
            floor - 2,
            3,
            Math.sign(tail.x - e.x) || e.face,
            135,
            '#a8f2ff',
          )
        }
      }

      // Wroggi tackle continuous ground scrape & braking burst
      if (e.boss && e.phase === 'strike' && e.attack === 'tackle') {
        const u = e.fraction
        tr.scrapeCd -= step
        if (u > 0.08 && u < 0.62 && tr.scrapeCd <= 0) {
          tr.scrapeCd = 0.032
          this.spawnDust(e.x - e.face * 24, floor, 3, -e.face, 145, 1.05, true, true)
          this.spawnSplashDroplets(e.x - e.face * 10, floor - 2, 3, -e.face, 180, '#b5f4ff')
        }
        if (u >= 0.62 && !tr.braked) {
          tr.braked = true
          this.spawnDust(e.x + e.face * 36, floor, 7, e.face, 130, 1.25)
          this.spawnSplashDroplets(e.x + e.face * 34, floor - 2, 6, e.face, 165, '#c4f7ff')
        }
      }

      // Wroggi inhale inward spores & spit exhale burst
      if (e.boss && e.attack === 'spit') {
        if (e.phase === 'wind' || (e.phase === 'strike' && e.age < exhaleTick)) {
          tr.sporeCd -= step
          if (e.pressure > 0.15 && tr.sporeCd <= 0) {
            tr.sporeCd = 0.05
            const m = e.mouth
            this.spawnSporeInward(
              m.x,
              m.y,
              44 + e.pressure * 22,
              2,
              this.rng() < 0.5 ? '#fe8fff' : '#c44dff',
            )
          }
        }
        if (e.phase === 'strike' && e.age >= exhaleTick && !tr.exhaled) {
          tr.exhaled = true
          const m = e.mouth
          this.rings.push({
            x: m.x,
            y: m.y,
            r0: 6,
            r1: 42,
            sy: 0.72,
            w: 4,
            age: 0,
            life: 0.22,
            color: '#fe8fff',
            inner: '#ffffff',
          })
          this.spawnSplashDroplets(m.x, m.y, 12, e.face, 240, '#fe8fff')
        }
      }

      // Enraged Wroggi rising rage embers aura
      if (e.boss && e.enraged && e.hp > 0) {
        tr.emberCd -= step
        if (tr.emberCd <= 0) {
          tr.emberCd = 0.055
          const sx = e.x + (this.rng() - 0.35) * 145 * e.face
          const sy = e.y - 38 - this.rng() * 88
          this.streaks.push({
            x: sx,
            y: sy,
            vx: (this.rng() - 0.5) * 34 - e.face * 18,
            vy: -78 - this.rng() * 72,
            len: 4 + this.rng() * 5,
            w: 2,
            age: 0,
            life: 0.32 + this.rng() * 0.24,
            color: this.rng() < 0.35 ? '#fff3b0' : this.rng() < 0.72 ? '#ff8b3d' : '#ff4d2e',
            gravity: -40,
            drag: 1.2,
            back: this.rng() < 0.4,
          })
        }
      }

      // Wroggi enrage roar staggered sonic shockwaves
      if (e.boss && e.phase === 'roar') {
        const beats = [8, 24, 42, 64]
        while (tr.roarBeat < beats.length && e.age >= beats[tr.roarBeat]) {
          this.emitRoarWave(e, tr.roarBeat)
          tr.roarBeat++
        }
      }

      // Toadversary mechanical stomp shockwave & water spout muzzle burst
      if (e.dummy) {
        if (e.phase === 'strike' && e.attack === 'stomp' && e.fraction >= 0.16 && !tr.braked) {
          tr.braked = true
          const cx = e.x + e.face * 95
          this.rings.push(
            {
              x: cx,
              y: floor,
              r0: 28,
              r1: 175,
              sy: 0.18,
              w: 6,
              age: 0,
              life: 0.3,
              color: '#ff9e4a',
              inner: '#fff2be',
              notches: 8,
              back: true,
            },
            {
              x: e.x + e.face * 24,
              y: floor - 8,
              r0: 14,
              r1: 72,
              sy: 0.45,
              w: 4,
              age: 0,
              life: 0.22,
              color: '#ffd285',
            },
          )
          this.spawnDust(e.x - 24, floor, 6, -1, 165, 1.2, false)
          this.spawnDust(e.x + 24, floor, 6, 1, 165, 1.2, false)
        }
        if (e.attack === 'spout') {
          if (e.phase === 'wind') {
            tr.sporeCd -= step
            if (tr.sporeCd <= 0) {
              tr.sporeCd = 0.05
              this.spawnSporeInward(e.mouth.x, e.mouth.y, 44, 2, '#78eeff')
            }
          }
          if (e.phase === 'strike' && e.age >= spoutTick && !tr.darted) {
            tr.darted = true
            const m = e.mouth
            this.rings.push({
              x: m.x,
              y: m.y,
              r0: 6,
              r1: 38,
              sy: 1,
              w: 3.5,
              age: 0,
              life: 0.22,
              color: '#78eeff',
              inner: '#ffffff',
            })
            this.spawnSplashDroplets(m.x, m.y, 8, e.face, 195, '#9cf6ff')
          }
        }
      }

      // Remobra dart charge spores, muzzle pop, and floor crash dust
      if (e.flying) {
        if (e.phase === 'wind') {
          tr.sporeCd -= step
          if (tr.sporeCd <= 0) {
            tr.sporeCd = 0.045
            this.spawnSporeInward(e.mouth.x, e.mouth.y, 46, 2, '#f598ff')
          }
        }
        if (e.phase === 'strike' && e.age >= dartTick && !tr.darted) {
          tr.darted = true
          const m = e.mouth
          this.rings.push({
            x: m.x,
            y: m.y,
            r0: 5,
            r1: 32,
            sy: 1,
            w: 3,
            age: 0,
            life: 0.18,
            color: '#fe8fff',
            inner: '#ffffff',
          })
          this.spawnSplashDroplets(m.x, m.y, 7, e.face, 160, '#f598ff')
        }
        if ((e.phase === 'break' || e.phase === 'down') && !tr.crashed && floor - e.y < 38) {
          tr.crashed = true
          this.spawnDust(e.x, floor, 8, 0, 130, 1.15)
          this.spawnSplashDroplets(e.x, floor - 2, 9, 0, 165, '#c2f6ff')
          this.rings.push({
            x: e.x,
            y: floor,
            r0: 12,
            r1: 78,
            sy: 0.17,
            w: 3,
            age: 0,
            life: 0.25,
            color: '#a8ecff',
            back: true,
          })
        }
      }

      tr.frame = frame
      tr.phase = e.phase
      tr.attack = e.attack
      tr.y = e.y
      tr.airborne = airborne
    }

    // Step particles
    for (const p of this.puffs) {
      p.age += step
      p.x += p.vx * step
      p.y += p.vy * step
      p.vx *= Math.exp(-step * 5.2)
      p.vy += 240 * step
      p.r += p.grow * step
    }
    this.puffs = this.puffs.filter((p) => p.age < p.life)

    for (const s of this.streaks) {
      s.age += step
      s.x += s.vx * step
      s.y += s.vy * step
      s.vy += s.gravity * step
      if (s.drag > 0) {
        const d = Math.exp(-step * s.drag)
        s.vx *= d
        s.vy *= d
      }
    }
    this.streaks = this.streaks.filter((s) => s.age < s.life)

    for (const r of this.rings) r.age += step
    this.rings = this.rings.filter((r) => r.age < r.life)

    for (const b of this.bursts) b.age += step
    this.bursts = this.bursts.filter((b) => b.age < b.life)

    for (const w of this.wisps) {
      w.age += step
      w.x += w.vx * step
      w.y += w.vy * step
      w.rx += 34 * step
      w.ry += 10 * step
    }
    this.wisps = this.wisps.filter((w) => w.age < w.life)
  }

  private drawPuffs(c: Context, back: boolean) {
    for (const p of this.puffs) {
      if (!!p.back !== back) continue
      const u = p.age / p.life
      const a = clamp(1 - u * u, 0, 1) * 0.72
      const r = max(2, snap(p.r))
      const x = snap(p.x)
      const y = min(floor - 1, snap(p.y))
      const w = max(2, snap(r * 0.75))
      c.save()
      c.globalAlpha = a
      // 3-lobe pixel-art dust puff (cool slate base + cyan body + crisp top highlight)
      c.fillStyle = '#3b647d'
      c.fillRect(x - r, y - snap(r * 0.25), r * 2, max(2, snap(r * 0.65)))
      c.fillStyle = p.color
      c.fillRect(x - r, y - snap(r * 0.55), r * 2, snap(r * 0.9))
      c.fillRect(x - w, y - r, w * 2, snap(r * 1.25))
      c.fillStyle = p.rim
      c.fillRect(x - w + 1, y - r, max(2, w * 2 - 2), max(2, snap(r * 0.38)))
      c.restore()
    }
  }

  private drawStreaks(c: Context, back: boolean) {
    c.save()
    c.lineCap = 'butt'
    for (const s of this.streaks) {
      if (!!s.back !== back) continue
      const u = s.age / s.life
      const spd = Math.hypot(s.vx, s.vy) || 1
      const dx = (s.vx / spd) * s.len * (1 - u * 0.45)
      const dy = (s.vy / spd) * s.len * (1 - u * 0.45)
      c.globalAlpha = clamp(1 - u, 0, 1)
      c.strokeStyle = s.color
      c.lineWidth = s.w
      c.beginPath()
      c.moveTo(snap(s.x), snap(s.y))
      c.lineTo(snap(s.x - dx), snap(s.y - dy))
      c.stroke()
    }
    c.restore()
  }

  private drawRings(c: Context, back: boolean) {
    for (const r of this.rings) {
      if (!!r.back !== back) continue
      const u = clamp(r.age / r.life, 0, 1)
      const e = 1 - (1 - u) * (1 - u)
      const rad = r.r0 + (r.r1 - r.r0) * e
      const alpha = clamp(1 - u * 1.05, 0, 1)
      c.save()
      c.translate(snap(r.x), snap(r.y))
      c.scale(1, r.sy)
      c.globalAlpha = alpha
      c.strokeStyle = r.color
      c.lineWidth = max(1.5, r.w * (1 - u * 0.65))
      c.beginPath()
      c.arc(0, 0, rad, 0, TAU)
      c.stroke()
      if (r.inner) {
        c.strokeStyle = r.inner
        c.lineWidth = max(1, r.w * 0.45 * (1 - u * 0.6))
        c.beginPath()
        c.arc(0, 0, max(2, rad - r.w * 0.55), 0, TAU)
        c.stroke()
      }
      if (r.notches) {
        c.strokeStyle = r.inner ?? r.color
        c.lineWidth = 2
        for (let i = 0; i < r.notches; i++) {
          const a = (i / r.notches) * TAU
          c.beginPath()
          c.moveTo(cos(a) * (rad - 6), sin(a) * (rad - 6))
          c.lineTo(cos(a) * (rad + 7), sin(a) * (rad + 7))
          c.stroke()
        }
      }
      c.restore()
    }
  }

  private drawBursts(c: Context) {
    for (const b of this.bursts) {
      const u = clamp(b.age / b.life, 0, 1)
      const grow = 0.65 + 0.55 * (1 - (1 - u) * (1 - u))
      const alpha = clamp(1 - u * u, 0, 1)
      c.save()
      c.translate(snap(b.x), snap(b.y))
      c.globalAlpha = alpha

      if (b.kind === 'cut') {
        c.rotate(b.angle)
        const len = 34 * b.scale * grow
        const w = 7 * (1 - u * 0.7)
        c.fillStyle = '#ffbf47'
        c.beginPath()
        c.moveTo(-len, 0)
        c.lineTo(0, -w)
        c.lineTo(len, 0)
        c.lineTo(0, w)
        c.closePath()
        c.fill()
        c.fillStyle = '#fffef0'
        c.beginPath()
        c.moveTo(-len * 0.72, 0)
        c.lineTo(0, -w * 0.48)
        c.lineTo(len * 0.72, 0)
        c.lineTo(0, w * 0.48)
        c.closePath()
        c.fill()
      } else if (b.kind === 'weak' || b.kind === 'rupture' || b.kind === 'break' || b.kind === 'slain') {
        const primary = b.kind === 'rupture' ? '#fe8fff' : '#ff9830'
        const mid = b.kind === 'rupture' ? '#ffcf5c' : '#ffe47a'
        const core = '#fffef4'
        const rays = b.kind === 'rupture' ? 8 : 8
        const rMain = 42 * b.scale * grow
        const rDiag = 26 * b.scale * grow
        const w = 8 * (1 - u * 0.65)
        c.rotate(b.angle)
        c.fillStyle = primary
        c.beginPath()
        for (let i = 0; i < rays; i++) {
          const a = (i / rays) * TAU
          const rr = i % 2 === 0 ? rMain : rDiag
          const aL = a - 0.24
          const aR = a + 0.24
          if (i === 0) c.moveTo(cos(a) * rr, sin(a) * rr)
          else c.lineTo(cos(a) * rr, sin(a) * rr)
          c.lineTo(cos(aR) * w, sin(aR) * w)
          const nextA = ((i + 1) / rays) * TAU
          const nextL = nextA - 0.24
          c.lineTo(cos((aR + nextL) * 0.5) * w * 0.85, sin((aR + nextL) * 0.5) * w * 0.85)
          void aL
        }
        c.closePath()
        c.fill()

        // Inner bright starburst
        c.fillStyle = mid
        c.beginPath()
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU
          c.lineTo(cos(a) * rMain * 0.72, sin(a) * rMain * 0.72)
          c.lineTo(cos(a + PI / 4) * w * 0.75, sin(a + PI / 4) * w * 0.75)
        }
        c.closePath()
        c.fill()

        c.fillStyle = core
        const cs = max(3, snap(10 * (1 - u * 0.7)))
        c.fillRect(-cs, -cs, cs * 2, cs * 2)
      } else if (b.kind === 'parry' || b.kind === 'spiritParry') {
        // Ultra-crisp 4-point cyan-gold cross-gleam + diamond core
        const rH = 54 * b.scale * grow
        const rV = 62 * b.scale * grow
        const w = 7 * (1 - u * 0.7)
        c.fillStyle = '#6ff8ff'
        c.beginPath()
        c.moveTo(0, -rV)
        c.lineTo(w, -w)
        c.lineTo(rH, 0)
        c.lineTo(w, w)
        c.lineTo(0, rV)
        c.lineTo(-w, w)
        c.lineTo(-rH, 0)
        c.lineTo(-w, -w)
        c.closePath()
        c.fill()

        // Diagonal gold glint
        const rD = (b.kind === 'spiritParry' ? 36 : 30) * b.scale * grow
        c.fillStyle = '#ffe878'
        c.beginPath()
        for (let i = 0; i < 4; i++) {
          const a = PI / 4 + (i * PI) / 2
          c.lineTo(cos(a) * rD, sin(a) * rD)
          c.lineTo(cos(a + PI / 4) * w * 0.7, sin(a + PI / 4) * w * 0.7)
        }
        c.closePath()
        c.fill()

        c.fillStyle = '#ffffff'
        c.beginPath()
        c.moveTo(0, -rV * 0.6)
        c.lineTo(w * 0.45, -w * 0.45)
        c.lineTo(rH * 0.6, 0)
        c.lineTo(w * 0.45, w * 0.45)
        c.lineTo(0, rV * 0.6)
        c.lineTo(-w * 0.45, w * 0.45)
        c.lineTo(-rH * 0.6, 0)
        c.lineTo(-w * 0.45, -w * 0.45)
        c.closePath()
        c.fill()
      } else if (b.kind === 'spiritGlint') {
        const rH = 26 * b.scale * grow
        const rV = 32 * b.scale * grow
        const w = 4.5 * (1 - u * 0.65)
        c.fillStyle = '#78fff8'
        c.beginPath()
        c.moveTo(0, -rV)
        c.lineTo(w, -w)
        c.lineTo(rH, 0)
        c.lineTo(w, w)
        c.lineTo(0, rV)
        c.lineTo(-w, w)
        c.lineTo(-rH, 0)
        c.lineTo(-w, -w)
        c.closePath()
        c.fill()
        c.fillStyle = '#ffffff'
        c.beginPath()
        c.moveTo(0, -rV * 0.62)
        c.lineTo(w * 0.45, -w * 0.45)
        c.lineTo(rH * 0.62, 0)
        c.lineTo(w * 0.45, w * 0.45)
        c.lineTo(0, rV * 0.62)
        c.lineTo(-w * 0.45, w * 0.45)
        c.lineTo(-rH * 0.62, 0)
        c.lineTo(-w * 0.45, -w * 0.45)
        c.closePath()
        c.fill()
      } else if (b.kind === 'auraUp') {
        // Towering vertical spirit ignition flare in the new aura color
        const h = 112 * b.scale * grow
        const w = 15 * b.scale * (1 - u * 0.72)
        const hCross = 52 * b.scale * grow
        const colOut = b.color ?? '#7ee8ff'
        const colMid = b.mid ?? '#a8f6ff'
        const colCore = b.core ?? '#ffffff'

        c.fillStyle = colOut
        c.beginPath()
        c.moveTo(0, -h)
        c.lineTo(w, -w * 0.7)
        c.lineTo(hCross, 0)
        c.lineTo(w, w * 0.7)
        c.lineTo(0, h * 0.42)
        c.lineTo(-w, w * 0.7)
        c.lineTo(-hCross, 0)
        c.lineTo(-w, -w * 0.7)
        c.closePath()
        c.fill()

        c.fillStyle = colMid
        c.beginPath()
        c.moveTo(0, -h * 0.8)
        c.lineTo(w * 0.56, 0)
        c.lineTo(0, h * 0.3)
        c.lineTo(-w * 0.56, 0)
        c.closePath()
        c.fill()

        c.fillStyle = colCore
        c.fillRect(snap(-max(1.5, w * 0.22)), snap(-h * 0.68), snap(max(3, w * 0.44)), snap(h * 0.86))
      } else if (b.kind === 'guard') {
        const r = 24 * b.scale * grow
        const w = 5 * (1 - u * 0.7)
        c.fillStyle = '#8ef5ff'
        c.beginPath()
        c.moveTo(0, -r)
        c.lineTo(w, 0)
        c.lineTo(0, r)
        c.lineTo(-w, 0)
        c.closePath()
        c.fill()
        c.fillStyle = '#ffffff'
        c.fillRect(-3, -snap(r * 0.55), 6, snap(r * 1.1))
      }
      c.restore()
    }
  }

  private drawWisps(c: Context) {
    c.save()
    c.lineCap = 'butt'
    for (const w of this.wisps) {
      const u = clamp(w.age / w.life, 0, 1)
      const alpha = sin(u * PI) * 0.62
      if (alpha <= 0.02) continue
      c.globalAlpha = alpha
      c.strokeStyle = '#7ef2ff'
      c.lineWidth = 3 * (1 - u * 0.5)
      c.beginPath()
      c.ellipse(snap(w.x), snap(w.y), w.rx, w.ry, w.flip * 0.14, 0.25, PI - 0.25)
      c.stroke()
      c.strokeStyle = '#e4ffff'
      c.lineWidth = 1.5
      c.beginPath()
      c.ellipse(snap(w.x), snap(w.y - 2), w.rx * 0.72, w.ry * 0.7, w.flip * 0.14, 0.4, PI - 0.4)
      c.stroke()
    }
    c.restore()
  }

  /** Drawn BEHIND monsters (rear half of 2.5D tail-whip, rear dust & floor shock rings). */
  drawBack(c: Context, f: Fight) {
    this.drawRings(c, true)
    this.drawPuffs(c, true)
    this.drawStreaks(c, true)
    this.drawWisps(c)

    for (const e of f.enemies) {
      if (!e.hp) continue
      // Great Wroggi 2.5D Tail-Whip BACK half (sweeping behind the body before wrapping forward)
      if (e.boss && e.attack === 'spin' && e.phase === 'strike') {
        const u = e.fraction
        if (u >= 0.14 && u <= 0.54) {
          const prog = clamp((u - 0.14) / 0.34, 0, 1)
          const fade = clamp(1 - max(0, u - 0.4) / 0.14, 0, 1)
          c.save()
          c.translate(snap(e.x), snap(e.y - 68))
          c.scale(e.face, 1)
          const aStart = -PI * 0.96 + prog * 0.34
          const aEnd = -PI * 0.88 + prog * PI * 0.96
          // Cold cyan outer slipstream behind body
          drawTaperedCrescent(c, 0, -4, 278, 52, aStart, aEnd, 14, '#54d8f2', 14, 0.58 * fade)
          // Darker burnt-crimson rear body arc
          drawTaperedCrescent(c, 0, 0, 264, 48, aStart + 0.08, aEnd, 22, '#9e2c18', 16, 0.82 * fade)
          drawTaperedCrescent(c, 0, 0, 260, 46, aStart + 0.2, aEnd, 12, '#e06928', 14, 0.86 * fade)
          c.restore()
        }
      }
    }
  }

  /** Drawn IN FRONT of monsters (foreground 2.5D tail-whip crescent, tackle shock cone, bite gleams, toxin jet, bursts). */
  drawFront(c: Context, f: Fight, t: number) {
    for (const e of f.enemies) {
      if (!e.hp) continue
      const u = e.fraction

      // 1. Great Wroggi 2.5D Tail-Whip HERO FOREGROUND CRESCENT
      if (e.boss && e.attack === 'spin' && e.phase === 'strike' && u >= 0.22 && u <= 0.84) {
        const prog = clamp((u - 0.22) / 0.54, 0, 1)
        const fade = clamp(1 - max(0, u - 0.68) / 0.16, 0, 1)
        c.save()
        c.translate(snap(e.x), snap(e.y - 56))
        c.scale(e.face, 1)
        // Sweeps across front lower ellipse (angles -0.15 -> +1.08*PI = front whip across hunter lane!)
        const aEnd = 0.22 + prog * (PI * 0.92)
        const aStart = max(-0.22, aEnd - (0.85 + 0.55 * sin(prog * PI)))
        // Outer cold-cyan aerodynamic slipstream
        drawTaperedCrescent(c, 0, 4, 294, 58, aStart - 0.06, aEnd + 0.04, 15, '#6ff0ff', 18, 0.74 * fade)
        // Fiery crimson outer body
        drawTaperedCrescent(c, 0, 0, 282, 52, aStart, aEnd, 30, '#d94f1e', 18, 0.9 * fade)
        // Warm amber core
        drawTaperedCrescent(c, 0, 0, 278, 50, aStart + 0.12, aEnd, 20, '#ff9c38', 18, 0.96 * fade)
        // Razor cream-white leading edge
        drawTaperedCrescent(
          c,
          0,
          -1,
          275,
          48,
          aStart + (aEnd - aStart) * 0.36,
          aEnd + 0.02,
          9,
          '#fff8d6',
          14,
          0.98 * fade,
        )
        c.restore()
      }

      // 2. Great Wroggi Side Tackle / Hip-Check Shock Cone
      if (e.boss && e.attack === 'tackle' && e.phase === 'strike' && u > 0.06 && u < 0.72) {
        drawShockCone(c, e.shoulder.x, e.shoulder.y + 4, e.face, u)
      }

      // 3. Wroggi & Jagras Pounce / Bite Fang Crescent Gleam + Lunge Speed Lines
      if (
        (e.attack === 'pounce' || e.attack === 'bite') &&
        e.phase === 'strike' &&
        u > 0.14 &&
        u < 0.74
      ) {
        const pulse = sin(clamp((u - 0.14) / 0.6, 0, 1) * PI)
        drawFangCrescent(c, e.mouth.x + e.face * 6, e.mouth.y, e.face, e.boss ? 1.12 : 0.72, 0.92 * pulse)
        // Crisp lunge speed-lines trailing behind head/torso
        c.save()
        c.globalAlpha = 0.68 * pulse
        for (let i = 0; i < (e.boss ? 4 : 3); i++) {
          const ly = snap(e.y - (e.boss ? 48 + i * 24 : 24 + i * 16))
          const lx = snap(e.x - e.face * (18 + i * 22 + ((u * 40) % 24)))
          const len = e.boss ? 56 : 36
          c.fillStyle = i % 2 ? '#88ecff' : '#ffe8a6'
          c.fillRect(e.face > 0 ? lx - len : lx, ly, len, 2)
        }
        c.restore()
      }

      // 4. Wroggi Poison Sac Glow & Pressurized Toxin Jet Burst
      if (e.boss && e.attack === 'spit') {
        if (e.phase === 'wind' || (e.phase === 'strike' && e.age < exhaleTick + 10)) {
          drawSacGlow(c, e, t)
        }
        if (e.phase === 'strike') {
          drawToxinJet(c, e, t)
        }
      }
    }

    this.drawPuffs(c, false)
    this.drawStreaks(c, false)
    this.drawRings(c, false)
    this.drawBursts(c)
  }

  /** Drawn OVER the hunter for Long Sword layered pixel-art katana slash arcs & beams. */
  drawHunterSlash(c: Context, f: Fight, p: Hunter, t: number) {
    if (f.weapon !== 'longsword' || !f.action || f.life === 0) return
    const { key, age, facing } = f.action
    const pal = lsPalette(f.auraLevel)

    if (key === 'overhead' && age >= 14 && age <= 31) {
      const prog = clamp((age - 14) / 11, 0, 1)
      const fade = clamp(1 - max(0, age - 23) / 8, 0, 1)
      c.save()
      c.translate(snap(p.x + facing * 10), snap(p.y - 54))
      c.scale(facing, 1)
      const aEnd = -PI * 0.74 + prog * (PI * 0.98)
      const aStart = max(-PI * 0.82, aEnd - (0.92 + 0.36 * sin(prog * PI)))
      drawKatanaCrescent(c, 0, 0, 128, 142, aStart, aEnd, 22, pal, fade, true, 20)
      c.restore()
      return
    }

    if (key === 'rising' && age >= 11 && age <= 28) {
      const prog = clamp((age - 11) / 11, 0, 1)
      const fade = clamp(1 - max(0, age - 20) / 8, 0, 1)
      c.save()
      c.translate(snap(p.x + facing * 12), snap(p.y - 56))
      c.scale(facing, 1)
      const aEnd = 0.44 - prog * (PI * 1.12)
      const aStart = min(0.56, aEnd + (0.94 + 0.36 * sin(prog * PI)))
      drawKatanaCrescent(c, 0, 0, 126, 146, aStart, aEnd, 22, pal, fade, true, 20)
      c.restore()
      return
    }

    if (key === 'airSlash' && age >= 7 && age <= 26) {
      const prog = clamp((age - 7) / 12, 0, 1)
      const fade = clamp(1 - max(0, age - 19) / 7, 0, 1)
      c.save()
      c.translate(snap(p.x + facing * 8), snap(p.y - 50))
      c.scale(facing, 1)
      const aEnd = -PI * 0.68 + prog * (PI * 1.12)
      const aStart = max(-PI * 0.78, aEnd - (0.92 + 0.36 * sin(prog * PI)))
      drawKatanaCrescent(c, 0, 0, 130, 124, aStart, aEnd, 21, pal, fade, true, 18)
      c.restore()
      return
    }

    if (key === 'thrust' && age >= 9 && age <= 22) {
      const u = clamp((age - 9) / 13, 0, 1)
      drawThrustLance(c, p.x, p.y, facing, u, pal)
      return
    }

    if (key === 'fade' && age >= 13 && age <= 31) {
      const prog = clamp((age - 13) / 12, 0, 1)
      const fade = clamp(1 - max(0, age - 23) / 8, 0, 1)
      c.save()
      c.translate(snap(p.x + facing * 14), snap(p.y - 46))
      c.scale(facing, 1)
      c.rotate(-0.14)
      const aEnd = -PI * 0.72 + prog * (PI * 1.06)
      const aStart = max(-PI * 0.82, aEnd - (0.96 + 0.38 * sin(prog * PI)))
      drawKatanaCrescent(c, 0, 0, 144, 44, aStart, aEnd, 20, pal, fade, true, 18)
      c.restore()
      return
    }

    if (key === 'spiritGP' && age >= 21 && age <= 36) {
      const prog = clamp((age - 20) / 8, 0, 1)
      const fade = clamp(1 - max(0, age - 28) / 8, 0, 1)
      c.save()
      c.translate(snap(p.x + facing * 8), snap(p.y - 44))
      c.scale(facing, 1)
      // Overhead-to-low-ground clockwise cleave locked to MHR ID 159 (#29 -> #31 -> #32 tip)
      const aEnd = -PI * 0.62 + prog * (PI * 0.74)
      const aStart = max(-PI * 0.88, aEnd - (1.02 + 0.36 * sin(prog * PI)))
      drawKatanaCrescent(c, 0, 0, 108, 92, aStart, aEnd, 22, pal, fade, true, 18)
      // Low ground-skimming wind-shear streak as the low crouch sweep finishes (#32)
      if (age >= 26 && age <= 34) {
        const gAlpha = sin(clamp((age - 26) / 8, 0, 1) * PI)
        c.globalAlpha = 0.72 * gAlpha
        c.fillStyle = pal.mid
        c.fillRect(16, 33, 102, 4)
        c.globalAlpha = 0.94 * gAlpha
        c.fillStyle = pal.core
        c.fillRect(30, 34, 90, 2)
      }
      c.restore()
      return
    }

    if (key === 'spiritParry' && age >= 3 && age <= 20) {
      const prog = clamp((age - 2) / 8, 0, 1)
      const fade = clamp(1 - max(0, age - 12) / 8, 0, 1)
      c.save()
      c.translate(snap(p.x + facing * 10), snap(p.y - 44))
      c.scale(facing, 1)
      // Enhanced counter overhead-to-low-ground cleave crescent + cyan spirit slipstream
      const aEnd = -PI * 0.64 + prog * (PI * 0.78)
      const aStart = max(-PI * 0.92, aEnd - (1.12 + 0.4 * sin(prog * PI)))
      drawTaperedCrescent(c, 0, 0, 122, 102, aStart, aEnd, 14, '#78fff8', 18, 0.58 * fade)
      drawKatanaCrescent(c, 0, 0, 114, 96, aStart, aEnd, 26, pal, fade, true, 20)
      if (age >= 8 && age <= 17) {
        const gAlpha = sin(clamp((age - 8) / 9, 0, 1) * PI)
        c.globalAlpha = 0.78 * gAlpha
        c.fillStyle = '#78fff8'
        c.fillRect(8, 32, 122, 6)
        c.globalAlpha = 0.96 * gAlpha
        c.fillStyle = '#ffffff'
        c.fillRect(24, 34, 106, 2)
      }
      c.restore()
      return
    }

    if (key === 'gpCounter') {
      drawGpCounterCross(c, p.x, p.y, facing, age, pal)
      return
    }

    if (key === 'airPlunge' && age >= 6) {
      const shimmer = 0.72 + 0.24 * sin(t * 48)
      c.save()
      c.translate(snap(p.x + facing * 28), snap(p.y - 26))
      c.scale(facing, 1)
      // Vertical descent wind-shear ribbon around the diving tachi
      c.globalAlpha = 0.55 * shimmer
      c.fillStyle = '#78f2ff'
      c.beginPath()
      c.moveTo(0, 34)
      c.lineTo(-22, -46)
      c.lineTo(-14, -52)
      c.lineTo(0, 18)
      c.lineTo(14, -52)
      c.lineTo(22, -46)
      c.closePath()
      c.fill()
      c.globalAlpha = 0.78 * shimmer
      c.fillStyle = pal.mid
      c.beginPath()
      c.moveTo(0, 26)
      c.lineTo(-10, -34)
      c.lineTo(0, 8)
      c.lineTo(10, -34)
      c.closePath()
      c.fill()
      c.restore()
      return
    }

    if (key === 'airPlungeLand' && age <= 16) {
      const prog = clamp((age + 2) / 10, 0, 1)
      const fade = clamp(1 - max(0, age - 7) / 9, 0, 1)
      c.save()
      c.translate(snap(p.x + facing * 14), snap(p.y - 62))
      c.scale(facing, 1)
      // Towering vertical guillotine crescent slamming straight into the floor
      const aEnd = -PI * 0.76 + prog * (PI * 0.98)
      const aStart = max(-PI * 0.84, aEnd - (1.05 + 0.35 * sin(prog * PI)))
      drawKatanaCrescent(c, 0, 0, 140, 162, aStart, aEnd, 28, pal, fade, true, 22)
      // Vertical impact cleave seam at floor contact
      if (age <= 11) {
        const beamAlpha = clamp(1 - age / 11, 0, 1)
        const bx = 56
        c.globalAlpha = 0.75 * beamAlpha
        c.fillStyle = pal.mid
        c.fillRect(snap(bx - 5), -68, 10, 130)
        c.globalAlpha = beamAlpha
        c.fillStyle = pal.core
        c.fillRect(snap(bx - 2), -82, 4, 144)
      }
      c.restore()
    }
  }
}
