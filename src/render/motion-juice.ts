import type { Hunter } from '../character/hunter.ts'
import { clamp } from '../core/math.ts'
import type { Signal } from '../core/trial.ts'
import { floor } from '../levels/arenas.ts'
import type { AuraLevel } from '../combat/actions.ts'
import { frameOf, sheets, type Species } from '../combat/atlas.ts'
import type { Beast } from '../combat/enemies.ts'
import type { Fight } from '../combat/fight.ts'
import { LS_STRIKES } from '../combat/ls-blade-points.ts'
import type { Art, Context } from './assets.ts'

const { sin, round, max, min, abs } = Math

const WROGGI_RUN = frameOf('wroggi', 'run', 0)

function lsGhostFilter(aura: AuraLevel) {
  if (aura === 3) return 'sepia(1) hue-rotate(-42deg) saturate(4.2) brightness(1.35)'
  if (aura === 2) return 'sepia(1) hue-rotate(8deg) saturate(3.2) brightness(1.5)'
  if (aura === 1) return 'saturate(0.35) brightness(1.85) contrast(1.1)'
  return 'sepia(1) hue-rotate(152deg) saturate(2.5) brightness(1.38)'
}

function auraRimColor(tier: number) {
  if (tier >= 3) return '#ff4a38'
  if (tier === 2) return '#ffd452'
  if (tier === 1) return '#b8faff'
  return '#78fff8'
}

export type ImpactKind = 'cut' | 'weak' | 'rupture' | 'break' | 'slain'

type BeastState = {
  s: number
  vs: number
  rx: number
  vrx: number
  jitter: number
  flashKind: ImpactKind
  ghostCd: number
  lastFrame: number
  lastPhase: string
  wasAirborne: boolean
  wasCrashed: boolean
}

type BeastGhost = {
  kind: Species
  frame: number
  x: number
  y: number
  face: number
  sx: number
  sy: number
  age: number
  life: number
  filter: string
}

type HunterGhost = {
  pose: number
  x: number
  y: number
  face: number
  sx: number
  sy: number
  age: number
  life: number
  filter: string
  ls?: boolean
}

export type BeastTransform = {
  ox: number
  oy: number
  sx: number
  sy: number
  flashKind: ImpactKind
  predatorGlint: number
}

export type HunterTransform = {
  ox: number
  sx: number
  sy: number
}

function stepSpring(
  val: number,
  vel: number,
  stiffness: number,
  damping: number,
  dt: number,
): [number, number] {
  const acc = -stiffness * val - damping * vel
  const nv = vel + acc * dt
  const nx = val + nv * dt
  if (abs(nx) < 0.0005 && abs(nv) < 0.002) return [0, 0]
  return [nx, nv]
}

export class MotionJuice {
  private beasts = new WeakMap<Beast, BeastState>()
  private beastGhosts: BeastGhost[] = []
  private hunterGhosts: HunterGhost[] = []
  private lastClock = -1
  private lastActionKey?: string
  private wasPlunging = false
  private hS = 0
  private hVs = 0
  private hJitter = 0
  private hGhostCd = 0
  private hGhostCount = 0

  // Camera punch & dramatic contrast pop (purely visual)
  zoomPunch = 0
  kickX = 0
  kickY = 0
  dim = 0
  rimFlash = 0
  rimColor = '#78fff8'

  private getState(e: Beast): BeastState {
    let st = this.beasts.get(e)
    if (!st) {
      st = {
        s: 0,
        vs: 0,
        rx: 0,
        vrx: 0,
        jitter: 0,
        flashKind: 'cut',
        ghostCd: 0,
        lastFrame: e.frame,
        lastPhase: e.phase,
        wasAirborne: !e.flying && floor - e.y > 4,
        wasCrashed: false,
      }
      this.beasts.set(e, st)
    }
    return st
  }

  private reset() {
    this.beasts = new WeakMap<Beast, BeastState>()
    this.beastGhosts.length = 0
    this.hunterGhosts.length = 0
    this.hS = this.hVs = this.hJitter = this.hGhostCd = this.hGhostCount = 0
    this.zoomPunch = this.kickX = this.kickY = this.dim = this.rimFlash = 0
    this.lastActionKey = undefined
    this.wasPlunging = false
  }

  private nearestEnemy(f: Fight, x: number): Beast | undefined {
    let best: Beast | undefined
    let bestD = Infinity
    for (const e of f.enemies) {
      const d = abs(e.x - x)
      if (d < bestD) {
        bestD = d
        best = e
      }
    }
    return best
  }

  signal(e: Signal, f: Fight, p: Hunter, reduced: boolean) {
    const { type, x } = e
    const target = this.nearestEnemy(f, x)
    const dir = target ? Math.sign(target.x - p.x) || p.face : p.face

    if (type === 'cut' || type === 'weak' || type === 'rupture' || type === 'break' || type === 'slain') {
      if (target) {
        const st = this.getState(target)
        st.flashKind = type
        if (type === 'cut') {
          st.s = -0.055
          st.vs = -0.4
          st.rx = dir * 4.5
          st.jitter = max(st.jitter, 3.2)
        } else if (type === 'weak') {
          st.s = -0.1
          st.vs = -0.8
          st.rx = dir * 7.5
          st.jitter = max(st.jitter, 5.2)
        } else if (type === 'break') {
          st.s = -0.13
          st.vs = -1.1
          st.rx = dir * 10
          st.jitter = max(st.jitter, 6.2)
        } else if (type === 'rupture') {
          st.s = -0.14
          st.vs = -1.2
          st.rx = dir * 11
          st.jitter = max(st.jitter, 6.8)
        } else {
          st.s = -0.15
          st.vs = -1.2
          st.rx = dir * 12
          st.jitter = max(st.jitter, 7.2)
        }
      }
      if (!reduced) {
        if (type === 'cut') {
          this.kickX += dir * 2.4
        } else if (type === 'weak') {
          this.zoomPunch = max(this.zoomPunch, 0.02)
          this.kickX += dir * 4.8
        } else if (type === 'break') {
          this.zoomPunch = max(this.zoomPunch, 0.032)
          this.kickX += dir * 6.5
          this.dim = max(this.dim, 0.34)
          this.rimFlash = max(this.rimFlash, 0.72)
          this.rimColor = '#ffe485'
        } else if (type === 'rupture') {
          this.zoomPunch = max(this.zoomPunch, 0.044)
          this.kickX += dir * 7.5
          this.dim = max(this.dim, 0.44)
          this.rimFlash = max(this.rimFlash, 0.92)
          this.rimColor = '#fe8fff'
        } else {
          this.zoomPunch = max(this.zoomPunch, 0.048)
          this.kickX += dir * 8.5
          this.dim = max(this.dim, 0.48)
          this.rimFlash = max(this.rimFlash, 1)
          this.rimColor = '#fff2b2'
        }
      }
      return
    }

    if (type === 'parry') {
      this.hS = -0.085
      this.hVs = -0.7
      this.hJitter = max(this.hJitter, 4.8)
      if (target) {
        const st = this.getState(target)
        st.s = -0.08
        st.rx = dir * 6.5
        st.jitter = max(st.jitter, 4.8)
      }
      if (!reduced) {
        this.zoomPunch = max(this.zoomPunch, 0.038)
        this.kickX += -p.face * 5.2
        this.dim = max(this.dim, 0.4)
        this.rimFlash = max(this.rimFlash, 0.95)
        this.rimColor = '#78fff8'
      }
      return
    }

    if (type === 'spiritParry') {
      this.hS = -0.11
      this.hVs = -0.85
      this.hJitter = max(this.hJitter, 5.5)
      if (target) {
        const st = this.getState(target)
        st.s = -0.09
        st.rx = dir * 7.5
        st.jitter = max(st.jitter, 5.2)
      }
      if (!reduced) {
        this.zoomPunch = max(this.zoomPunch, 0.042)
        this.kickX += -p.face * 5.8
        this.dim = max(this.dim, 0.42)
        this.rimFlash = max(this.rimFlash, 0.95)
        this.rimColor = '#78fff8'
      }
      return
    }

    if (type === 'auraUp') {
      const tier = e.amount ?? f.auraLevel
      this.hS = -0.055
      this.hVs = -0.4
      if (!reduced) {
        this.zoomPunch = max(this.zoomPunch, 0.022 + tier * 0.004)
        this.rimFlash = max(this.rimFlash, 0.82)
        this.rimColor = auraRimColor(tier)
      }
      return
    }

    if (type === 'spiritGlint') {
      this.hS = -0.035
      return
    }

    if (type === 'guard') {
      this.hS = 0.065
      this.hJitter = max(this.hJitter, 2.8)
      if (!reduced) this.kickX += -p.face * 3.2
      return
    }

    if (type === 'wound') {
      this.hS = -0.1
      this.hJitter = max(this.hJitter, 4.8)
      if (!reduced) {
        this.kickX += -p.face * 6
        this.kickY += 3.5
      }
      return
    }

    if (type === 'roar' && !reduced) {
      this.zoomPunch = max(this.zoomPunch, 0.03)
      this.kickY += 4.5
      this.dim = max(this.dim, 0.24)
    }
  }

  update(f: Fight, p: Hunter, dt: number, reduced: boolean) {
    const step = clamp(dt, 0, 0.05)
    if (f.clock < this.lastClock) this.reset()
    this.lastClock = f.clock

    // Decay visual camera punch & contrast pop
    this.zoomPunch *= Math.exp(-step * 10.5)
    this.kickX *= Math.exp(-step * 15)
    this.kickY *= Math.exp(-step * 15)
    this.dim *= Math.exp(-step * 9.5)
    this.rimFlash *= Math.exp(-step * 26)
    if (this.zoomPunch < 0.0004) this.zoomPunch = 0
    if (abs(this.kickX) < 0.05) this.kickX = 0
    if (abs(this.kickY) < 0.05) this.kickY = 0
    if (this.dim < 0.005) this.dim = 0
    if (this.rimFlash < 0.01) this.rimFlash = 0

    // Update hunter springs & burst ghosts
    ;[this.hS, this.hVs] = stepSpring(this.hS, this.hVs, 290, 21, step)
    if (f.freeze <= 0) this.hJitter *= Math.exp(-step * 28)
    if (this.hJitter < 0.15) this.hJitter = 0

    const actionKey = f.action?.key
    if (actionKey !== this.lastActionKey) {
      this.hGhostCount = 0
      this.hGhostCd = 0
      if (actionKey === 'counter') {
        this.hS = 0.11
        this.hVs = 0.7
      } else if (actionKey === 'reap') {
        this.hS = 0.09
        this.hVs = 0.5
      } else if (actionKey === 'gpCounter') {
        this.hS = 0.13
        this.hVs = 0.85
        if (!reduced) this.kickX += p.face * 6
      } else if (actionKey === 'fade') {
        this.hS = -0.1
        this.hVs = -0.6
      } else if (actionKey === 'airPlungeLand') {
        this.hS = 0.16
        this.hVs = 1.2
        if (!reduced) this.kickY += 5.5
      }
    }
    if (this.wasPlunging && p.grounded) {
      this.hS = 0.15
      this.hVs = 1.1
      if (!reduced) this.kickY += 4
    }
    this.wasPlunging = actionKey === 'plunge' && !p.grounded
    this.lastActionKey = actionKey

    // Spawn hunter high-speed afterimage ghosts on burst actions
    this.hGhostCd -= step
    if (f.freeze <= 0 && f.action && this.hGhostCd <= 0) {
      if (f.weapon === 'longsword') {
        const a = f.action
        let cd = 0
        let life = 0.15
        let cap = 0
        if (a.key === 'gpCounter' && a.age >= 4 && a.age <= 28) {
          cd = 0.032
          life = 0.16
          cap = 3
        } else if (a.key === 'spiritParry' && a.age >= 3 && a.age <= 18) {
          cd = 0.036
          life = 0.15
          cap = 2
        } else if (a.key === 'fade' && a.age >= 10 && a.age <= 28) {
          cd = 0.042
          life = 0.15
          cap = 2
        } else if (a.key === 'airPlunge' && !p.grounded && a.age >= 6) {
          cd = 0.045
          life = 0.13
          cap = 99
        }
        if (cd > 0 && this.hGhostCount < cap) {
          this.hGhostCd = cd
          this.hGhostCount++
          const sx = clamp(1 + this.hS, 0.86, 1.16)
          const sy = clamp(1 / sx, 0.85, 1.15)
          this.hunterGhosts.push({
            pose: a.frame,
            x: p.x,
            y: p.y,
            face: p.face,
            sx,
            sy,
            age: 0,
            life,
            filter: lsGhostFilter(f.auraLevel),
            ls: true,
          })
        }
      } else if (f.action.key === 'counter' || f.action.key === 'plunge' || f.action.key === 'reap') {
        this.hGhostCd = 0.042
        const sx = clamp(1 + this.hS, 0.86, 1.16)
        const sy = clamp(1 / sx, 0.85, 1.15)
        this.hunterGhosts.push({
          pose: f.action.frame,
          x: p.x,
          y: p.y,
          face: p.face,
          sx,
          sy,
          age: 0,
          life: 0.15,
          filter:
            f.action.key === 'counter'
              ? 'sepia(1) hue-rotate(138deg) saturate(3.2) brightness(1.5)'
              : 'sepia(1) hue-rotate(168deg) saturate(2.5) brightness(1.35)',
        })
      }
    }

    // Update beast springs, landing thumps, foot-plant settle & burst afterimages
    for (const e of f.enemies) {
      if (!e.hp && e.age >= e.duration && !e.boss) continue
      const st = this.getState(e)
      ;[st.s, st.vs] = stepSpring(
        st.s,
        st.vs,
        e.boss || e.dummy ? 210 : 270,
        e.boss || e.dummy ? 18 : 21,
        step,
      )
      ;[st.rx, st.vrx] = stepSpring(st.rx, st.vrx, 260, 22, step)
      if (f.freeze <= 0) st.jitter *= Math.exp(-step * 28)
      if (st.jitter < 0.15) st.jitter = 0

      const frame = e.frame
      const airborne = !e.flying && floor - e.y > 4
      const frameChanged = frame !== st.lastFrame

      // Ground landing weight compression + subtle vertical camera thump
      if (st.wasAirborne && !airborne) {
        st.s = e.boss ? 0.135 : 0.115
        st.vs = e.boss ? 1.0 : 0.8
        if (!reduced) this.kickY += e.boss ? 5.5 : 2.2
      }
      // Remobra floor crash compression
      const crashed = e.flying && (e.phase === 'break' || e.phase === 'down') && floor - e.y < 38
      if (crashed && !st.wasCrashed) {
        st.s = 0.12
        st.vs = 0.9
        if (!reduced) this.kickY += 2.6
      }

      // Boss heavy stride weight settle on Wroggi run foot-plant frames (0, 7)
      if (e.boss && e.phase === 'chase' && e.clock > 0 && frameChanged) {
        if (frame === WROGGI_RUN || frame === WROGGI_RUN + 7) {
          st.s = max(st.s, 0.032)
          if (!reduced) this.kickY += 1.3
        }
      }

      // Toadversary mechanical stomp impact compression
      if (e.dummy && e.phase === 'strike' && e.attack === 'stomp') {
        const slammed = e.fraction >= 0.16
        if (slammed && !st.wasCrashed) {
          st.s = 0.095
          st.vs = 0.85
          if (!reduced) this.kickY += 3.8
        }
        st.wasCrashed = slammed
      } else if (e.dummy) {
        st.wasCrashed = false
      }

      // High-speed afterimage ghosts during burst strike frames ONLY
      st.ghostCd -= step
      if (f.freeze <= 0 && e.hp > 0 && st.ghostCd <= 0) {
        const u = e.fraction
        const isWroggiBurst =
          e.boss &&
          ((e.phase === 'strike' &&
            ((e.attack === 'spin' && u > 0.22 && u < 0.76) ||
              (e.attack === 'tackle' && u > 0.08 && u < 0.64) ||
              (e.attack === 'pounce' && u > 0.1 && u < 0.78))) ||
            (e.enraged && e.phase === 'chase' && frame >= WROGGI_RUN && frame < WROGGI_RUN + 12))
        const isJagrasBurst =
          !e.boss &&
          !e.flying &&
          !e.dummy &&
          e.phase === 'strike' &&
          e.attack === 'bite' &&
          u > 0.12 &&
          u < 0.76

        if (isWroggiBurst || isJagrasBurst) {
          st.ghostCd = e.enraged && e.phase === 'chase' ? 0.095 : 0.044
          const sx = clamp(1 + st.s, 0.85, 1.16)
          const sy = clamp(1 / sx, 0.85, 1.16)
          this.beastGhosts.push({
            kind: e.kind,
            frame,
            x: e.x + st.rx,
            y: e.y,
            face: e.face,
            sx,
            sy,
            age: 0,
            life: e.enraged && e.phase === 'chase' ? 0.12 : 0.16,
            filter: e.boss
              ? e.attack === 'spin'
                ? 'sepia(1) hue-rotate(-14deg) saturate(2.9) brightness(1.38)'
                : e.enraged
                  ? 'sepia(1) hue-rotate(-28deg) saturate(3.2) brightness(1.3)'
                  : 'sepia(1) hue-rotate(155deg) saturate(2.2) brightness(1.28)'
              : 'sepia(1) hue-rotate(140deg) saturate(2.2) brightness(1.32)',
          })
        }
      }

      st.lastFrame = frame
      st.lastPhase = e.phase
      st.wasAirborne = airborne
      if (!e.dummy) st.wasCrashed = crashed
    }

    for (const g of this.beastGhosts) g.age += step
    this.beastGhosts = this.beastGhosts.filter((g) => g.age < g.life)
    for (const g of this.hunterGhosts) g.age += step
    this.hunterGhosts = this.hunterGhosts.filter((g) => g.age < g.life)
  }

  beastTransform(e: Beast, f: Fight, t: number, reduced: boolean): BeastTransform {
    const st = this.getState(e)
    let ox = st.rx
    let s = st.s
    let predatorGlint = 0

    // Windup coiled tension micro-tremor & MH predator danger glint
    if (e.hp > 0 && e.phase === 'wind' && e.attack !== 'spit') {
      const u = e.fraction
      if (u > 0.68) {
        const w = clamp((u - 0.68) / 0.32, 0, 1)
        s += 0.028 * w
        if (!reduced) ox += sin(t * 175) * (e.boss ? 1.8 : 1.2) * w
      }
      if (u > 0.74 && u < 0.97) {
        predatorGlint = sin(((u - 0.74) / 0.23) * Math.PI)
      }
    }

    // Hitstop micro-vibration (high-frequency shudder during freeze frames)
    if (!reduced && st.jitter > 0.15) {
      const amp = f.freeze > 0 ? st.jitter : st.jitter * 0.65
      ox += sin(t * 255) * amp
    }

    const sx = clamp(1 + s, 0.84, 1.17)
    const sy = clamp(1 / sx, 0.84, 1.17)
    return {
      ox: round(ox),
      oy: 0,
      sx,
      sy,
      flashKind: st.flashKind,
      predatorGlint,
    }
  }

  hunterTransform(f: Fight, t: number, reduced: boolean): HunterTransform {
    let ox = 0
    if (!reduced && this.hJitter > 0.15) {
      const amp = f.freeze > 0 ? this.hJitter : this.hJitter * 0.6
      ox = round(sin(t * 265) * amp)
    }
    const sx = clamp(1 + this.hS, 0.86, 1.16)
    const sy = clamp(1 / sx, 0.85, 1.15)
    return { ox, sx, sy }
  }

  drawBeastGhosts(c: Context, art: Art) {
    for (const g of this.beastGhosts) {
      const u = clamp(g.age / g.life, 0, 1)
      const alpha = (1 - u) * (1 - u) * 0.36
      if (alpha <= 0.02) continue
      const s = sheets[g.kind]
      c.save()
      c.translate(round(g.x), round(g.y))
      c.scale(g.face * g.sx, g.sy)
      c.globalAlpha = alpha
      c.imageSmoothingEnabled = false
      c.filter = g.filter
      c.drawImage(
        art[g.kind],
        s.w * (g.frame % s.columns),
        s.h * Math.floor(g.frame / s.columns),
        s.w,
        s.h,
        -s.x,
        -s.y,
        s.w / s.ratio,
        s.h / s.ratio,
      )
      c.restore()
    }
  }

  drawHunterGhosts(c: Context, art: Art) {
    for (const g of this.hunterGhosts) {
      const u = clamp(g.age / g.life, 0, 1)
      const alpha = (1 - u) * (1 - u) * (g.ls ? 0.42 : 0.38)
      if (alpha <= 0.02) continue
      c.save()
      c.translate(round(g.x), round(g.y))
      c.globalAlpha = alpha
      c.imageSmoothingEnabled = false
      c.filter = g.filter
      if (g.ls) {
        c.scale(g.face * g.sx, g.sy)
        c.drawImage(
          art.lsStrikes,
          LS_STRIKES.width * (g.pose % LS_STRIKES.columns),
          LS_STRIKES.height * Math.floor(g.pose / LS_STRIKES.columns),
          LS_STRIKES.width,
          LS_STRIKES.height,
          -LS_STRIKES.footX,
          -LS_STRIKES.footY,
          LS_STRIKES.width,
          LS_STRIKES.height,
        )
      } else {
        c.scale(1.375 * g.face * g.sx, 1.375 * g.sy)
        c.drawImage(
          art.strikes,
          192 * (g.pose % 12),
          152 * Math.floor(g.pose / 12),
          192,
          152,
          -80,
          -132,
          192,
          152,
        )
      }
      c.restore()
    }
  }

  drawPredatorGlint(c: Context, e: Beast, intensity: number) {
    if (intensity <= 0.04) return
    const h = e.head
    const gx = round(h.x + e.face * (e.boss || e.dummy ? 10 : 6))
    const gy = round(h.y - (e.boss || e.dummy ? 4 : 2))
    const r = (e.boss || e.dummy ? 22 : 16) * (0.65 + 0.45 * intensity)
    const w = max(2, round(4 * intensity))
    const toxic = e.attack === 'dart'
    const water = e.attack === 'spout'
    c.save()
    c.translate(gx, gy)
    c.globalAlpha = min(1, intensity * 1.1)
    c.fillStyle = water ? '#38d2ff' : toxic ? '#e04cff' : '#ff4530'
    c.beginPath()
    c.moveTo(0, -r)
    c.lineTo(w, -w)
    c.lineTo(r * 1.25, 0)
    c.lineTo(w, w)
    c.lineTo(0, r)
    c.lineTo(-w, w)
    c.lineTo(-r * 1.25, 0)
    c.lineTo(-w, -w)
    c.closePath()
    c.fill()

    c.fillStyle = water ? '#d4ffff' : toxic ? '#ffd6ff' : '#ffe885'
    c.beginPath()
    c.moveTo(0, -r * 0.62)
    c.lineTo(w * 0.5, -w * 0.5)
    c.lineTo(r * 0.8, 0)
    c.lineTo(w * 0.5, w * 0.5)
    c.lineTo(0, r * 0.62)
    c.lineTo(-w * 0.5, w * 0.5)
    c.lineTo(-r * 0.8, 0)
    c.lineTo(-w * 0.5, -w * 0.5)
    c.closePath()
    c.fill()

    c.fillStyle = '#ffffff'
    c.fillRect(-2, -2, 4, 4)
    c.restore()
  }

  /** Drawn BEHIND combatants/foreground VFX so parry/rupture/break bursts POP off a dimmed arena backdrop! */
  drawContrastDim(c: Context) {
    if (this.dim <= 0.005) return
    c.save()
    c.fillStyle = '#030818'
    c.globalAlpha = this.dim
    c.fillRect(-600, -400, 2600, 1400)
    c.restore()
  }

  /** Drawn in screen-space (1280x720) for a crisp viewport-edge impact rim pop without world-space lines. */
  drawScreenRim(c: Context) {
    if (this.rimFlash <= 0.02) return
    c.save()
    c.strokeStyle = this.rimColor
    c.globalAlpha = this.rimFlash * 0.42
    c.lineWidth = 8
    c.strokeRect(4, 4, 1272, 712)
    c.restore()
  }
}
