import { TUNE as T } from './tuning.ts'
import type { Point } from '../core/math.ts'

export type Dash = Point & { elapsed: number }
export type Swing = { index: number; theta: number; radius: number; speed: number }
export type Pose =
  | 'stand'
  | 'ready'
  | 'run'
  | 'leap'
  | 'fall'
  | 'slide'
  | 'slope'
  | 'roll'
  | 'dash'
  | 'hang'
  | 'wall'
  | 'swing'

/** Coordinates are the center of the feet. Animation bounds never affect movement. */
export class Hunter {
  x: number
  y: number
  vx = 0
  vy = 0
  face = 1
  bugs: number
  readonly rank: number
  readonly capacity: number
  ground = -1
  coyote = 0
  buffer = 0
  canCut = false
  tuck = 0
  slideGrade = 0
  suppressDive = false
  rolling = false
  rollLock = 0
  stride = 0

  wall = -1
  wallSide = 0
  lastWall = -1
  canKick = false
  wallGrace = 0
  steeringLock = 0
  dash: Dash | null = null
  queuedDash = 0
  dashAim: Point = { x: 1, y: 0 }
  hangWindow = 0
  pendingHang = false
  hang = 0
  swing: Swing | null = null
  queuedSwing = 0
  springBoost = 0

  constructor(spawn: Point, rank: number) {
    this.x = spawn.x
    this.y = spawn.y
    this.rank = rank
    this.capacity = rank >= 6 ? 2 : rank >= 2 ? 1 : 0
    this.bugs = this.capacity
  }

  get low() {
    return this.tuck > 0 || this.slideGrade !== 0
  }
  get height() {
    return this.low ? T.crouch : T.height
  }
  get center(): Point {
    return { x: this.x, y: this.y - this.height / 2 }
  }
  get grounded() {
    return this.ground >= 0
  }
  get airborne() {
    return this.ground < 0
  }
  get pose(): Pose {
    if (this.dash) return 'dash'
    if (this.swing) return 'swing'
    if (this.hang > 0) return 'hang'
    if (this.wall >= 0 && this.airborne) return 'wall'
    if (this.slideGrade) return 'slope'
    if (this.low) return this.rolling ? 'roll' : 'slide'
    if (this.airborne) return this.vy < 0 ? 'leap' : 'fall'
    if (Math.abs(this.vx) > 40) return 'run'
    return Math.abs(this.vx) > 2 ? 'ready' : 'stand'
  }

  refreshWall() {
    this.lastWall = this.wall = -1
    this.wallGrace = 0
    this.canKick = false
  }

  detach() {
    this.ground = this.wall = -1
    this.coyote = this.wallGrace = this.hang = this.hangWindow = this.tuck = 0
    this.slideGrade = 0
    this.pendingHang = false
    this.canCut = false
  }
}
