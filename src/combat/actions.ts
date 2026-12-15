import { Key } from '../core/input.ts'
import type { Box, Point } from '../core/math.ts'
import { clamp } from '../core/math.ts'
import type { Hunter } from '../character/hunter.ts'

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
function action(name: string, start: number, exposures: number[], travel: number, ...strikes: Strike[]) {
  const frames = exposures.flatMap((ticks, i) => Array<number>(ticks).fill(start + i))
  const activeEnd = frames.lastIndexOf(strikes.at(-1)!.last) + 1
  return { name, frames, strikes, activeEnd, travel }
}

export const moves = {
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
export type Move = keyof typeof moves
export const swingKeys = Key.slash | Key.bash

export function followUp(input: number, prior: Move | undefined, airborne: boolean): Move {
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

export class Swing {
  readonly key: Move
  readonly facing: number
  readonly motion: (typeof moves)[Move]
  private touched = new Map<object, Strike>()
  age = 0
  constructor(key: Move, facing: number) {
    this.key = key
    this.facing = facing
    this.motion = moves[key]
  }
  get airborne() {
    return this.key === 'skycut' || this.key === 'plunge'
  }
  get frame() {
    return this.motion.frames[this.age]
  }
  get active() {
    return this.motion.strikes.find((beat) => this.frame >= beat.first && this.frame <= beat.last)
  }
  get canEvade() {
    return this.age >= this.motion.activeEnd
  }
  get travel() {
    const first = this.motion.frames.indexOf(this.motion.strikes[0].first)
    const start = Math.max(0, first - 8)
    return this.age >= start && this.age < first + 5
      ? (this.motion.travel * this.facing) / (first + 5 - start)
      : 0
  }
  contact(p: Hunter, target: object, volumes: Box[]) {
    const beat = this.active
    if (!beat || this.touched.get(target) === beat) return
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
