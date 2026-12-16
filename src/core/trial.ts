import { axis, combatKeys, held, Key } from './input.ts'
import { Fight } from '../combat/fight.ts'
import type { Weapon } from '../combat/actions.ts'
import type { BattleCue } from '../combat/events.ts'
import { approach, clamp, dist, length } from './math.ts'
import type { Point } from './math.ts'
import { Hunter } from '../character/hunter.ts'
import { DT, TUNE as T, VIEW } from '../character/tuning.ts'
import { move } from '../character/collision.ts'
import type { Contact, ContactSurface } from '../character/collision.ts'
import { clearLine, fits, spans, top } from '../character/geometry.ts'
import {
  dashMotion,
  finishDash,
  grab,
  release,
  ringInReach,
  springInReach,
  springOff,
  startDash,
  swingMotion,
} from '../character/abilities.ts'
import { at } from '../levels/model.ts'
import type { Stage } from '../levels/model.ts'

export type Cue =
  | Contact
  | BattleCue
  | 'jump'
  | 'slide'
  | 'slope'
  | 'drop'
  | 'roll'
  | 'kick'
  | 'dash'
  | 'hang'
  | 'flip'
  | 'swing'
  | 'release'
  | 'spring'
  | 'amber'
  | 'win'
  | 'fall'
  | 'hit'
export type Signal = Point & { type: Cue; amount?: number }
export type Outcome = 'live' | 'win' | 'fall' | 'hit'

/** No browser clock, storage or RNG enters the simulation. One call equals one tick. */
export class Trial {
  readonly room: Stage
  readonly fight?: Fight
  readonly p: Hunter
  readonly cooldown: number[]
  readonly surfaces: ContactSurface[]
  private readonly moving: number[] = []
  readonly events: Signal[] = []
  ticks = 0
  picked = 0
  outcome: Outcome = 'live'
  previous = 0

  constructor(room: Stage, weapon: Weapon = 'sns') {
    this.room = room
    this.p = new Hunter(room.spawn, room.rank)
    this.cooldown = (room.monsters ?? []).map(() => 0)
    this.surfaces = room.platforms.map((surface, i) => {
      if (!surface.path) return surface
      this.moving.push(i)
      return { ...surface, ...at(surface, 0) }
    })
    this.p.ground = this.surfaces.findIndex(
      (s) => spans(s, this.p.x) && Math.abs(top(s, this.p.x) - this.p.y) < 0.01,
    )
    if (this.p.airborne) throw new Error('Unsupported start: ' + room.id)
    this.p.coyote = T.coyote
    if (room.arena) this.fight = new Fight(room, this.p, this.events, weapon)
  }

  get time() {
    return this.ticks * DT
  }
  get targetRing() {
    return ringInReach(this.p, this.room)
  }
  get targetSpring() {
    return springInReach(this.p, this.room, this.time, this.cooldown)
  }

  private emit(type: Cue, at: Point = this.p) {
    this.events.push({ type, x: at.x, y: at.y })
  }

  step(mask: number) {
    this.events.length = 0
    if (!this.fight) mask &= ~combatKeys
    const trainingActive =
      this.fight?.isTraining && this.fight.trainingMode !== 'idle' && this.fight.trainingMode !== 'bow'
    if (this.outcome !== 'live' || (!this.ticks && !mask && !trainingActive)) return
    this.ticks++
    const pressed = mask & ~this.previous
    this.previous = mask
    if (this.fight) {
      const motion = this.fight.prepare(mask, pressed)
      if (!motion) return
      this.moveHunter(motion.mask, motion.pressed)
      this.outcome = this.fight.advance()
    } else {
      this.moveHunter(mask, pressed)
      this.resolve()
    }
  }

  private moveHunter(mask: number, pressed: number) {
    const { p, room } = this
    const steer = axis(mask, 'left', 'right')
    const vertical = axis(mask, 'up', 'down')
    const silkPressed = !!(pressed & Key.silk)
    const rollPressed = !!(pressed & Key.roll)
    const wasSwinging = p.swing !== null
    const jump = held(mask, 'jump')
    const down = vertical === 1

    p.coyote -= DT
    p.wallGrace -= DT
    p.steeringLock -= DT
    p.hangWindow -= DT
    p.rollLock -= DT
    p.springBoost -= DT
    p.queuedDash -= DT
    p.buffer = pressed & Key.jump ? T.buffer : p.buffer - DT
    if (p.wall >= 0 && p.canKick) p.wallGrace = T.wallGrace
    if (!down) p.suppressDive = false
    p.queuedSwing -= DT
    if (wasSwinging && (silkPressed || pressed & (Key.jump | Key.dash))) {
      release(p, !!(pressed & Key.jump))
      this.emit('release')
    }
    if (p.hang > 0) {
      p.hang = Math.max(0, p.hang - DT)
      if (steer) p.face = steer
      if (p.buffer > 0 && down) {
        p.hang = p.buffer = p.vx = 0
        p.vy = T.fastFall
        this.emit('drop')
      } else if (p.buffer > 0) {
        p.vx = steer * T.hangLaunch
        p.vy = -T.hangJump
        p.hang = p.buffer = 0
        this.emit('flip')
      }
    }
    if (pressed & Key.dash && p.bugs > 0) {
      p.queuedDash = T.buffer
      p.dashAim = { x: steer || (vertical ? 0 : p.face), y: vertical }
    }
    if (p.queuedDash > 0 && !p.dash && !p.low && !p.swing && p.bugs > 0) {
      startDash(p, p.dashAim.x, p.dashAim.y)
      this.emit('dash', p.center)
    }
    // Consume a tap exactly once. A release must not reattach on the same tick,
    // even when a second ring is within reach.
    if (rollPressed && !wasSwinging && !p.hang && room.rank >= 3 && (p.dash || p.hangWindow > 0)) {
      p.pendingHang = true
    }
    if (silkPressed && !wasSwinging && !p.hang && room.rank >= 4 && room.rings && p.bugs > 0) {
      p.queuedSwing = T.buffer
    }
    if (p.pendingHang && !p.dash) this.suspend()
    // Allow tapping slightly before the ring lights up, including on takeoff.
    if (p.queuedSwing > 0 && room.rings) {
      const i = this.targetRing
      if (i >= 0) {
        grab(p, i, room.rings[i])
        this.emit('swing', room.rings[i])
      }
    }

    let delta: Point
    if (p.dash) delta = dashMotion(p)
    else if (p.swing) delta = swingMotion(p, room.rings![p.swing.index], steer)
    else if (p.hang > 0) delta = { x: 0, y: 0 }
    else {
      this.normal(steer, down, jump, pressed)
      delta = { x: p.vx * DT, y: p.vy * DT }
    }
    // Only carry someone still standing on the rock after input. Each Trial
    // owns its moving surfaces so previewing a demo can't move a paused rider.
    for (const i of this.moving) {
      const deck = this.surfaces[i]
      const next = at(room.platforms[i], this.time)
      if (p.ground === i) delta.x += next.x - deck.x
      deck.previousY = deck.y
      deck.x = next.x
      deck.y = next.y
    }
    const expectedX = p.x + delta.x,
      expectedY = p.y + delta.y
    move(p, this.surfaces, delta.x, delta.y, steer, (type) => this.emit(type))
    if (p.slideGrade && !this.surfaces[p.ground]?.rise) p.slideGrade = 0
    if (p.dash) {
      finishDash(p, room.rank)
      if (!p.dash && p.pendingHang) this.suspend()
    }
    if (
      p.swing &&
      (p.grounded ||
        Math.abs(expectedX - p.x) > 0.1 ||
        Math.abs(expectedY - p.y) > 0.1 ||
        !clearLine(room.platforms, p.center, room.rings![p.swing.index]))
    ) {
      release(p, false)
      this.emit('release')
    }
    if (p.grounded && !p.dash) {
      p.bugs = p.capacity
      p.hangWindow = 0
      p.stride += Math.abs(p.vx) * DT
    }
  }

  private suspend() {
    const p = this.p
    p.pendingHang = false
    if (p.hangWindow <= 0 || p.grounded || p.wall >= 0) return
    p.hang = T.hang
    p.hangWindow = p.vx = p.vy = p.buffer = 0
    this.emit('hang', p.center)
  }

  private normal(steer: number, down: boolean, jump: boolean, pressed: number) {
    const { p, room } = this
    const floor = this.surfaces[p.ground]
    const grade = floor?.rise ? floor.rise / floor.w : 0
    const downhill = Math.sign(grade)
    // A low ceiling can leave exactly one tick of slide time. Transfer it to
    // the downhill slide before testing whether the hunter can stand up.
    if (p.slideGrade && (!grade || steer === -downhill || p.buffer > 0)) p.slideGrade = 0
    if (
      grade &&
      !p.slideGrade &&
      steer !== -downhill &&
      p.buffer <= 0 &&
      (down || (p.tuck > 0 && !p.rolling && p.vx * downhill > 0))
    ) {
      p.slideGrade = grade
      p.tuck = 0
      p.rolling = false
      p.face = downhill
      p.vx = downhill * Math.max(T.slide, downhill * p.vx)
      this.emit('slope')
    }
    if (p.slideGrade && down) p.suppressDive = true
    if (p.tuck > 0) {
      p.tuck = Math.max(0, p.tuck - DT)
      if ((p.tuck === 0 || p.buffer > 0) && !fits(room.platforms, p.x, p.y, T.height)) {
        p.tuck = Math.max(DT, p.tuck)
        p.rolling = false
      } else if (p.buffer > 0) p.tuck = 0
    }
    if (steer && p.steeringLock <= 0 && !p.low) p.face = steer
    const roll = !!(pressed & Key.roll)
    const startSlide = !grade && !!(pressed & Key.down)
    if (p.grounded && !p.low && p.rollLock <= 0 && (roll || startSlide)) {
      p.rolling = roll && !down
      p.tuck = p.rolling ? T.rollTime : T.slideTime
      p.rollLock = p.tuck + 0.14
      p.vx = p.face * Math.max(Math.abs(p.vx), p.rolling ? T.roll : T.slide)
      this.emit(p.rolling ? 'roll' : 'slide')
    }
    if (p.buffer > 0 && !p.low) {
      const i = this.targetSpring
      if (i >= 0) {
        const obj = room.monsters![i]
        const target = at(obj, this.time)
        springOff(p, steer, (target.x - at(obj, this.time - DT).x) / DT)
        this.cooldown[i] = this.time + T.springLock
        this.emit('spring', target)
      } else if (p.canKick && p.wallGrace > 0) {
        p.detach()
        p.canKick = false
        p.buffer = 0
        p.face = -p.wallSide
        p.vx = p.face * T.kick
        p.vy = -T.kickUp
        p.steeringLock = T.turnLock
        this.emit('kick')
      } else if (p.grounded || p.coyote > 0) {
        p.detach()
        p.vy = -T.jump
        p.canCut = true
        p.buffer = 0
        this.emit('jump')
      }
    }
    if (!jump && p.canCut) {
      p.vy = Math.max(p.vy, -T.release)
      p.canCut = false
    }
    if (p.grounded) {
      if (p.slideGrade) {
        p.vx = approach(p.vx, downhill * T.maxSlope, T.slopeAccel * DT)
      } else if (!p.low) {
        const carry = steer * p.vx > T.run
        const accel = !steer ? T.stop : carry ? 250 : T.acceleration
        p.vx = approach(p.vx, steer * T.run, accel * DT)
      }
    } else if (p.steeringLock <= 0 && !p.low) {
      const coast = steer * p.vx > T.run
      const accel = !steer ? 1050 : coast ? T.airDrag : T.airControl
      p.vx = approach(p.vx, steer * T.run, accel * DT)
    }
    if (down && !p.suppressDive && p.airborne && p.springBoost <= 0) {
      p.canCut = false
      p.vy = Math.min(T.fastFall, Math.max(220, p.vy) + T.gravity * 3 * DT)
    } else p.vy = Math.min(p.vy + T.gravity * DT, T.fall)
    if (p.wall >= 0 && (!steer || steer === p.wallSide)) {
      p.vy = down ? T.fall : T.wallSlide
    }
  }

  private resolve() {
    const { p, room } = this
    if (room.arena) return
    if (p.y > VIEW.h + 48) {
      this.outcome = 'fall'
      this.emit('fall')
      return
    }
    for (const h of room.hazards ?? []) {
      const pos = at(h, this.time)
      const dx = Math.max(0, Math.abs(p.x - pos.x) - T.half + 2)
      const dy = pos.y - clamp(pos.y, p.y - p.height + 4, p.y - 3)
      if (length(dx, dy) < h.r) {
        this.outcome = 'hit'
        this.emit('hit', p.center)
        return
      }
    }
    room.amber.forEach((token, i) => {
      if (!(this.picked & (1 << i)) && dist(p.center, token) <= 42) {
        this.picked |= 1 << i
        this.emit('amber', token)
      }
    })
    // The flag marks a finish line on its own platform. High-speed arrivals
    // beyond the pole should not force the player to turn back.
    const direction = Math.sign(room.exit.x - room.spawn.x) || 1
    if (
      p.grounded &&
      spans(this.surfaces[p.ground], room.exit.x) &&
      (p.x - room.exit.x) * direction > -37 &&
      Math.abs(p.y - room.exit.y) < 8
    ) {
      this.outcome = 'win'
      this.emit('win', room.exit)
    }
  }
}
