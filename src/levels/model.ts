import { TAU } from '../core/math.ts'
import type { Box, Point } from '../core/math.ts'

export type Rank = 0 | 1 | 2 | 3 | 4 | 5 | 6
export type Surface = Box & {
  /** Difference in height at the right edge. Only ground can be sloped. */
  rise?: number
  bark?: boolean
  skin?: 'moss' | 'wood' | 'crystal' | 'beam'
}
export type Motion = { dx: number; dy: number; period: number; phase: number; loop?: boolean }
export type Mobile = Point & { path?: Motion }
export type Hazard = Mobile & { r: number }
export type Spring = Mobile & { kind: 'mushroom' | 'ray' | 'stone' }
export type Room = {
  id: string
  rank: Rank
  title: string
  /** Inline [action] tokens are translated by the active input device. */
  lesson: string
  tip: string
  spawn: Point
  exit: Point
  platforms: Surface[]
  amber: [Point, Point, Point]
  hazards?: Hazard[]
  rings?: Point[]
  springs?: Spring[]
  scenery?: (Point & { image: 'tent' | 'sign' | 'crate' | 'lamp'; width: number })[]
}
export const point = (x: number, y: number): Point => ({ x, y })
export const ground = (x: number, y: number, w: number, h = 798 - y): Surface => ({ x, y, w, h })
export const bark = (x: number, y: number, w: number, h = 798 - y): Surface => ({
  x,
  y,
  w,
  h,
  bark: true,
})
export const slope = (x: number, y: number, w: number, rise: number): Surface => ({
  ...ground(x, y, w),
  rise,
})
export const orbit = (dx: number, dy: number, period: number, phase = 0): Motion => ({
  dx,
  dy,
  period,
  phase,
})
export const thorn = (x: number, y: number, r: number, path?: Motion): Hazard => ({ x, y, r, path })
export const spring = (kind: Spring['kind'], x: number, y: number, path?: Motion): Spring => ({
  kind,
  x,
  y,
  path,
})
export function at(obj: Mobile, t: number): Point {
  const m = obj.path
  if (!m) return obj
  const u = t / m.period + m.phase
  const s = m.loop ? 2 * (u - Math.floor(u)) - 1 : Math.sin(u * TAU)
  return { x: obj.x + m.dx * s, y: obj.y + m.dy * s }
}
