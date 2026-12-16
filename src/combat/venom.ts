import type { Point } from '../core/math.ts'
import { clamp } from '../core/math.ts'
import { DT } from '../character/tuning.ts'
import { floor } from '../levels/arenas.ts'
import type { Beast } from './enemies.ts'

export const drift = 41
export const linger = 332
export const radius = 96
export type Mist = { origin: Point; x: number; age: number; duration: number }

// The visible plume and the damaging volume share one centre and one expansion curve.
export function plume(fog: Mist) {
  const u = clamp(fog.age / drift, 0, 1)
  const f = u * (2 - u)
  const size = Math.max(0, Math.min(1, 0.16 + u * 0.84, (fog.duration - fog.age) / 48))
  return {
    x: fog.origin.x + (fog.x - fog.origin.x) * f,
    y: fog.origin.y + (floor - 36 - fog.origin.y) * f,
    r: radius * size,
    h: 37 * size,
  }
}

export class Dart {
  x: number
  y: number
  vx = 0
  vy = 0
  age = 0
  returned = false
  readonly owner: Beast
  constructor(e: Beast) {
    this.owner = e
    const { x, y } = e.mouth
    this.x = x
    this.y = y
    this.aim(e.target, e.aimY, 443)
  }
  private aim(x: number, y: number, speed: number) {
    const dx = x - this.x,
      dy = y - this.y
    const scale = speed / Math.max(1, Math.hypot(dx, dy))
    this.vx = dx * scale
    this.vy = dy * scale
  }
  deflect() {
    this.returned = true
    const tx = this.owner.dummy ? this.owner.torso.x : this.owner.x
    const ty = this.owner.dummy ? this.owner.torso.y : this.owner.y
    this.aim(tx, ty, 684)
  }
  advance() {
    this.age++
    this.x += this.vx * DT
    this.y += this.vy * DT
  }
}
