import { clamp } from '../core/math.ts'
import type { Point } from '../core/math.ts'
import type { Surface } from '../levels/model.ts'
import { TUNE } from './tuning.ts'

export const top = (s: Surface, x: number) => s.y + (s.rise ?? 0) * clamp((x - s.x) / s.w, 0, 1)

export function spans(s: Surface, x: number) {
  return x + TUNE.half > s.x + 0.001 && x - TUNE.half < s.x + s.w - 0.001
}

export function fits(solids: Surface[], x: number, feet: number, h: number, omit = -1) {
  return solids.every(
    (s, i) =>
      i === omit || !!s.path || !spans(s, x) || feet <= top(s, x) + 0.01 || feet - h >= s.y + s.h - 0.01,
  )
}

// Check a straight strand against solid faces, including sloping tops.
export function clearLine(platforms: Surface[], a: Point, b: Point) {
  for (const s of platforms) {
    if (s.path) continue
    let enter = 0,
      leave = 1
    const clip = (start: number, end: number) => {
      if (start < 0 && end < 0) return false
      if (start < 0) enter = Math.max(enter, -start / (end - start))
      if (end < 0) leave = Math.min(leave, start / (start - end))
      return enter < leave
    }
    const above = (p: Point) => p.y - s.y - ((p.x - s.x) / s.w) * (s.rise ?? 0)
    if (
      clip(a.x - s.x, b.x - s.x) &&
      clip(s.x + s.w - a.x, s.x + s.w - b.x) &&
      clip(s.y + s.h - a.y, s.y + s.h - b.y) &&
      clip(above(a), above(b))
    )
      return false
  }
  return true
}
