import { axis, held, Key } from './input.ts'
import { approach, clamp, dist, length } from './math.ts'
import type { Point } from './math.ts'
import { Hunter } from '../character/hunter.ts'
import { DT, TUNE as T, VIEW } from '../character/tuning.ts'
import { move } from '../character/collision.ts'
import type { Contact } from '../character/collision.ts'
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
import type { Room } from '../levels/model.ts'

export type Cue =
  | Contact
  | 'jump'
  | 'slide'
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
export type Signal = Point & { type: Cue }
export type Outcome = 'live' | 'win' | 'fall' | 'hit'

/** No browser clock, storage or RNG enters the simulation. One call equals one tick. */
export class Trial {
  readonly room: Room
  readonly p: Hunter
  readonly cooldown: number[]
  readonly events: Signal[] = []
  ticks = 0
  picked = 0
  outcome: Outcome = 'live'
  previous = 0

  constructor(room: Room) {
    this.room = room
    this.p = new Hunter(room.spawn, room.rank)
    this.cooldown = (room.springs ?? []).map(() => 0)
    this.p.ground = room.platforms.findIndex(
      (s) => spans(s, this.p.x) && Math.abs(top(s, this.p.x) - this.p.y) < 0.01,
    )
    if (this.p.airborne) throw new Error('Unsupported start: ' + room.id)
    this.p.coyote = T.coyote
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
    if (this.outcome !== 'live' || (!this.ticks && !mask)) return
    this.ticks++
    const { p, room } = this
    const pressed = mask & ~this.previous
    this.previous = mask
    const steer = axis(mask, 'left', 'right')
    const vertical = axis(mask, 'up', 'down')
    const silk = held(mask, 'silk')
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
    if (p.wall >= 0 && p.canKick) p.wallGrace = 0.09
    if (!silk) p.silkLatch = false
    if (p.low) {
      p.tuck = Math.max(0, p.tuck - DT)
      if ((p.tuck === 0 || p.buffer > 0) && !fits(room.platforms, p.x, p.y, T.height)) {
        p.tuck = Math.max(DT, p.tuck)
        p.rolling = false
      } else if (p.buffer > 0) p.tuck = 0
    }
    if (p.swing && (!silk || p.buffer > 0 || pressed & Key.dash)) {
      release(p, p.buffer > 0)
      this.emit('release')
    }
    if (p.hang > 0) {
      p.hang = Math.max(0, p.hang - DT)
      if (steer) p.face = steer
      if (p.buffer > 0) {
        p.vx = steer * T.hangLaunch
        p.vy = -T.hangJump
        p.hang = p.buffer = 0
        this.emit('flip')
      } else if (!silk || down) {
        p.hang = 0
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
    if (silk && !p.silkLatch && !p.swing && p.airborne && !p.dash && !p.hang && !p.low) {
      if (p.hangWindow > 0 && !down) {
        p.hang = T.hang
        p.hangWindow = p.vx = p.vy = p.buffer = 0
        p.silkLatch = true
        this.emit('hang', p.center)
      } else if (room.rings) {
        const i = this.targetRing
        if (i >= 0) {
          grab(p, i, room.rings[i])
          this.emit('swing', room.rings[i])
        }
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
    const expectedX = p.x + delta.x,
      expectedY = p.y + delta.y
    move(p, room.platforms, delta.x, delta.y, steer, (type) => this.emit(type))
    if (p.dash) finishDash(p, room.rank)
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
    this.resolve()
  }

  private normal(steer: number, down: boolean, jump: boolean, pressed: number) {
    const { p, room } = this
    if (steer && p.steeringLock <= 0 && !p.low) p.face = steer
    if (p.grounded && !p.low && p.rollLock <= 0 && pressed & (Key.down | Key.roll)) {
      p.rolling = !!(pressed & Key.roll) && !down
      p.tuck = p.rolling ? T.rollTime : T.slideTime
      p.rollLock = p.tuck + 0.14
      p.vx = p.face * Math.max(Math.abs(p.vx), p.rolling ? T.roll : T.slide)
      this.emit(p.rolling ? 'roll' : 'slide')
    }
    if (p.buffer > 0 && !p.low) {
      const i = this.targetSpring
      if (i >= 0) {
        const obj = room.springs![i]
        const target = at(obj, this.time)
        springOff(p, steer, (target.x - at(obj, this.time - DT).x) / DT)
        this.cooldown[i] = this.time + T.springLock
        this.emit('spring', target)
      } else if (p.canKick && p.wallGrace > 0) {
        p.detach()
        p.canKick = false
        p.climbLeft = p.buffer = 0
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
      const grade = room.platforms[p.ground].rise ?? 0
      if (grade && steer * grade > 0) {
        p.vx = approach(p.vx, steer * T.maxSlope, 530 * DT)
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
    if (down && p.airborne && p.springBoost <= 0) {
      p.canCut = false
      p.vy = Math.min(T.fastFall, Math.max(220, p.vy) + T.gravity * 3 * DT)
    } else p.vy = Math.min(p.vy + T.gravity * DT, T.fall)
    if (p.wall >= 0 && steer === p.wallSide && !down && !p.low) {
      p.canCut = false
      if (p.climbLeft > 0.01) {
        p.vy = -Math.min(T.climb, p.climbLeft / DT)
        p.climbLeft += p.vy * DT
      } else {
        p.vy = clamp(p.vy, 0, T.cling)
      }
    }
  }

  private resolve() {
    const { p, room } = this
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
      spans(room.platforms[p.ground], room.exit.x) &&
      (p.x - room.exit.x) * direction > -37 &&
      Math.abs(p.y - room.exit.y) < 8
    ) {
      this.outcome = 'win'
      this.emit('win', room.exit)
    }
  }
}
