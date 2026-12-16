import { TAU } from '../core/math.ts'
import type { Box, Point } from '../core/math.ts'

export type Rank = 0 | 1 | 2 | 3 | 4 | 5 | 6
export type Surface = Box & {
  /** Difference in height at the right edge. Only ground can be sloped. */
  rise?: number
  /** A rock deck moves on a continuous path. Its upper edge is one-way. */
  path?: Motion
  bark?: boolean
  skin?: 'moss' | 'wood' | 'shale'
}
export type Motion = { dx: number; dy: number; period: number; phase: number }
export type Mobile = Point & { path?: Motion }
export type Hazard = Mobile & { r: number }
export type Monster = Mobile & { kind: 'ray' }
type Terrain = {
  id: string
  rank: Rank
  title: string
  /** Inline [action] tokens are translated by the active input device. */
  lesson: string
  tip: string
  spawn: Point
  platforms: Surface[]
  hazards?: Hazard[]
  rings?: Point[]
  monsters?: Monster[]
}
export type Room = Terrain & {
  arena?: never
  exit: Point
  amber: [Point, Point, Point]
  backdrop?: 'molt'
}
export type Arena = Terrain & { arena: 'shower' | 'cistern' | 'training' }
export type Stage = Room | Arena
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
export const ray = (x: number, y: number, path?: Motion): Monster => ({
  kind: 'ray',
  x,
  y,
  path,
})
export const rock = (x: number, y: number, w: number, path: Motion): Surface => ({
  x,
  y,
  w,
  h: 65,
  path,
})
export function at(obj: Mobile, t: number): Point {
  const m = obj.path
  if (!m) return obj
  const u = t / m.period + m.phase
  const s = Math.sin(u * TAU)
  return { x: obj.x + m.dx * s, y: obj.y + m.dy * s }
}
