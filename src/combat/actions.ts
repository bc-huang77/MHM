import { Key } from '../core/input.ts'
import type { Box, Point } from '../core/math.ts'
import { clamp } from '../core/math.ts'
import type { Hunter } from '../character/hunter.ts'

export type Weapon = 'sns' | 'longsword'
export type AuraLevel = 0 | 1 | 2 | 3

export const AURA_MULTIPLIERS = [1.0, 1.1, 1.2, 1.35] as const
export const AURA_DURATIONS = [0, 3600, 3360, 3000] as const
export const AURA_NAMES = ['无刃', '白刃', '黄刃', '红刃'] as const
export const GP_WINDOW = 20
export const GP_LOCK = 48
export const GP_FOLLOW_UP = 42

export const lsStateFrames = {
  hurt: [57, 58],
  down: [59, 60, 61],
  ready: [62, 63],
} as const

type Strike = {
  first: number
  last: number
  power: number
  stagger: number
  reach: number
  high: number
  low: number
  behind: number
}

export type Motion = {
  name: string
  weapon: Weapon
  frames: number[]
  strikes: Strike[]
  activeEnd: number
  travel: number
  travelWindow?: readonly [number, number]
  evadeCancel: number
  specialCancel: number
  attackCancel: number
}

function hit(
  first: number,
  last: number,
  power: number,
  stagger: number,
  reach: number,
  high: number,
  low = 5,
  behind = 10,
): Strike {
  return { first, last, power, stagger, reach, high, low, behind }
}

// Per-drawing exposures are measured in 120 Hz ticks. A strike is live only while its
// contact drawings are exposed. The two beats of 'pair' have independent hit sets.
function action(
  name: string,
  start: number,
  exposures: number[],
  travel: number,
  ...strikes: Strike[]
): Motion {
  const frames = exposures.flatMap((ticks, i) => Array<number>(ticks).fill(start + i))
  const activeEnd = frames.lastIndexOf(strikes.at(-1)!.last) + 1
  return {
    name,
    weapon: 'sns',
    frames,
    strikes,
    activeEnd,
    travel,
    evadeCancel: activeEnd,
    specialCancel: frames.length,
    attackCancel: frames.length,
  }
}

type LsOptions = {
  travel: number
  travelWindow?: readonly [number, number]
  evadeCancel?: number
  specialCancel?: number
  attackCancel?: number
}

function lsAction(
  name: string,
  frameIds: readonly number[],
  exposures: readonly number[],
  opts: LsOptions,
  ...strikes: Strike[]
): Motion {
  const frames = exposures.flatMap((ticks, i) => Array<number>(ticks).fill(frameIds[i]))
  const activeEnd = frames.lastIndexOf(strikes.at(-1)!.last) + 1
  return {
    name,
    weapon: 'longsword',
    frames,
    strikes,
    activeEnd,
    travel: opts.travel,
    travelWindow: opts.travelWindow,
    evadeCancel: opts.evadeCancel ?? frames.length,
    specialCancel: opts.specialCancel ?? frames.length,
    attackCancel: opts.attackCancel ?? frames.length,
  }
}

export const snsMoves = {
  chop: action('劈斩', 0, [3, 4, 4, 4, 4, 2, 2, 2, 2, 3, 6, 4, 4], 18, hit(7, 10, 16, 4, 84, 107)),
  side: action('横斩', 13, [4, 3, 2, 2, 5, 6, 7], 13, hit(16, 18, 18, 5, 91, 72, 14, 24)),
  pair: action(
    '剑盾连击',
    20,
    [5, 4, 4, 6, 4, 4, 5, 2, 4, 7, 6, 8],
    24,
    hit(22, 23, 10, 19, 65, 72),
    hit(28, 30, 27, 9, 91, 103),
  ),
  shield: action('盾击', 54, [4, 6, 3, 4, 6, 5, 6], 25, hit(57, 58, 13, 24, 64, 72)),
  backhand: action('里拳', 61, [5, 4, 3, 6, 6, 6], 16, hit(63, 65, 15, 26, 63, 95)),
  hard: action('强锤', 67, [7, 10, 2, 3, 8, 7, 6, 9], 23, hit(70, 72, 25, 42, 68, 87, 0)),
  reap: action('旋风刈', 98, [6, 6, 5, 4, 2, 3, 8, 5, 9, 9], 30, hit(101, 106, 31, 13, 104, 80, 3, 68)),
  skycut: action('跳跃斩', 166, [4, 3, 4, 5, 5, 5, 5], 0, hit(167, 170, 26, 12, 91, 100, -14, 17)),
  plunge: action('下坠盾击', 173, [4, 4, 5, 5, 9, 6, 7], 0, hit(175, 177, 30, 47, 64, 71, -23, 25)),
  counter: action('反击斩', 134, [3, 3, 4, 6, 5, 8], 32, hit(136, 138, 44, 48, 115, 102, 0, 25)),
}

// Long Sword 64-frame atlas (ls-strikes.webp, 8x8 grid): 0..56 combat, 57..63 state poses.
export const lsMoves = {
  overhead: lsAction(
    '纵斩',
    [0, 1, 2, 3, 4, 5, 6],
    [8, 8, 5, 5, 6, 5, 5],
    { travel: 26, travelWindow: [6, 20], evadeCancel: 26, specialCancel: 26, attackCancel: 26 },
    hit(2, 3, 20, 6, 134, 148, 6, 18),
  ),
  thrust: lsAction(
    '突刺',
    [7, 8, 9, 10, 11, 12],
    [5, 5, 4, 4, 6, 6],
    { travel: 16, travelWindow: [2, 13], evadeCancel: 18, specialCancel: 18, attackCancel: 18 },
    hit(9, 10, 14, 5, 146, 88, 26, 6),
  ),
  rising: lsAction(
    '上挑',
    [13, 14, 15, 16, 17, 18, 19],
    [7, 6, 5, 5, 6, 6, 5],
    { travel: 18, travelWindow: [5, 18], evadeCancel: 23, specialCancel: 23, attackCancel: 23 },
    hit(15, 16, 22, 8, 136, 158, 10, 22),
  ),
  fade: lsAction(
    '袈裟斩',
    [20, 21, 22, 23, 24, 25, 26],
    [7, 7, 4, 4, 4, 9, 9],
    { travel: -72, travelWindow: [10, 34], evadeCancel: 30, specialCancel: 26, attackCancel: 26 },
    hit(22, 24, 24, 9, 142, 96, 12, 34),
  ),
  spiritGP: lsAction(
    '刚气刃斩',
    [27, 28, 29, 31, 32, 33, 34],
    [7, 8, 7, 5, 5, 14, 14],
    { travel: 22, travelWindow: [10, 26], evadeCancel: 46, specialCancel: 54, attackCancel: 54 },
    hit(31, 32, 22, 8, 138, 118, 8, 16),
  ),
  spiritParry: lsAction(
    '刚气刃弹反',
    [30, 31, 32, 33, 34],
    [4, 5, 5, 7, 7],
    { travel: 42, travelWindow: [0, 14], evadeCancel: 14, specialCancel: 6, attackCancel: 14 },
    hit(31, 32, 32, 24, 152, 126, 4, 28),
  ),
  gpCounter: lsAction(
    '刚气刃强化反击斩',
    [35, 36, 37, 38, 39, 40, 41, 42],
    [6, 6, 5, 5, 4, 7, 7, 6],
    { travel: 74, travelWindow: [4, 20], evadeCancel: 30, specialCancel: 30, attackCancel: 46 },
    hit(37, 39, 48, 38, 162, 122, 0, 42),
  ),
  airSlash: lsAction(
    '跳跃纵斩',
    [43, 44, 45, 46, 47, 48],
    [4, 4, 7, 7, 6, 6],
    { travel: 0, evadeCancel: 22, specialCancel: 34, attackCancel: 34 },
    hit(45, 46, 24, 13, 132, 124, -22, 22),
  ),
  airPlunge: lsAction(
    '下坠重劈',
    [49, 50, 51, 52],
    [5, 5, 6, 6],
    { travel: 0, evadeCancel: 999, specialCancel: 999, attackCancel: 999 },
    hit(51, 52, 34, 28, 118, 96, -36, 24),
  ),
  airPlungeLand: lsAction(
    '下坠重劈',
    [53, 54, 55, 56],
    [4, 4, 9, 9],
    { travel: 20, travelWindow: [0, 8], evadeCancel: 12, specialCancel: 12, attackCancel: 26 },
    hit(53, 54, 34, 28, 146, 112, 0, 28),
  ),
}

export const moves = { ...snsMoves, ...lsMoves }
export type SnsMove = keyof typeof snsMoves
export type LsMove = keyof typeof lsMoves
export type Move = keyof typeof moves
export const swingKeys = Key.slash | Key.bash
export const lsSwingKeys = Key.slash | Key.bash | Key.special

export function followUp(input: number, prior: Move | undefined, airborne: boolean): SnsMove {
  if (airborne) return input & Key.bash ? 'plunge' : 'skycut'
  if ((input & swingKeys) === swingKeys) return 'reap'
  if (input & Key.bash) {
    if (prior === 'shield') return 'backhand'
    if (prior === 'backhand') return 'hard'
    return 'shield'
  }
  if (prior === 'chop') return 'side'
  if (prior === 'side') return 'pair'
  return 'chop'
}

export function lsFollowUp(
  input: number,
  prior: Move | undefined,
  airborne: boolean,
  gpReady: boolean,
): LsMove | undefined {
  if (airborne) {
    if (input & Key.bash) return 'airPlunge'
    if (input & Key.slash) return 'airSlash'
    return undefined
  }
  if (input & Key.special) return 'spiritGP'
  if (input & Key.bash) return gpReady ? 'gpCounter' : 'fade'
  if (input & Key.slash) {
    if (prior === 'overhead' || prior === 'fade') return 'thrust'
    if (prior === 'thrust') return 'rising'
    return 'overhead'
  }
  return undefined
}

export class Swing {
  readonly key: Move
  readonly facing: number
  readonly motion: Motion
  private readonly travelDist: number
  private touched = new Map<object, Strike>()
  private skipTargets?: Set<object>
  leveledAura = false
  age = 0
  constructor(key: Move, facing: number, travelOverride?: number, preTouched?: Iterable<object>) {
    this.key = key
    this.facing = facing
    this.motion = moves[key]
    this.travelDist = travelOverride ?? this.motion.travel
    if (preTouched) this.skipTargets = new Set(preTouched)
  }
  get airborne() {
    return (
      this.key === 'skycut' ||
      this.key === 'plunge' ||
      this.key === 'airSlash' ||
      this.key === 'airPlunge'
    )
  }
  get frame() {
    return this.motion.frames[this.age]
  }
  get active() {
    return this.motion.strikes.find((beat) => this.frame >= beat.first && this.frame <= beat.last)
  }
  get canEvade() {
    return this.age >= this.motion.evadeCancel
  }
  get canSpecial() {
    return this.age >= this.motion.specialCancel
  }
  get canAttack() {
    return this.age >= this.motion.attackCancel
  }
  get travel() {
    if (!this.travelDist) return 0
    if (this.motion.travelWindow) {
      const [start, end] = this.motion.travelWindow
      return this.age >= start && this.age < end ? (this.travelDist * this.facing) / (end - start) : 0
    }
    const first = this.motion.frames.indexOf(this.motion.strikes[0].first)
    const start = Math.max(0, first - 8)
    return this.age >= start && this.age < first + 5
      ? (this.travelDist * this.facing) / (first + 5 - start)
      : 0
  }
  hitTargets() {
    return [...this.touched.keys()]
  }
  contact(p: Hunter, target: object, volumes: Box[]) {
    const beat = this.active
    if (!beat || this.touched.get(target) === beat || this.skipTargets?.has(target)) return
    const near = p.x - (this.facing > 0 ? beat.behind : beat.reach)
    const far = p.x + (this.facing > 0 ? beat.reach : beat.behind)
    const top = p.y - beat.high,
      bottom = p.y - beat.low
    for (const [part, v] of volumes.entries()) {
      if (far < v.x || near > v.x + v.w || bottom < v.y || top > v.y + v.h) continue
      const pos: Point = {
        x: clamp(p.x + this.facing * beat.reach * 0.75, v.x, v.x + v.w),
        y: clamp(p.y - (beat.high + beat.low) * 0.5, v.y, v.y + v.h),
      }
      this.touched.set(target, beat)
      return { beat, pos, part }
    }
    return
  }
}
