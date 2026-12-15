export type Point = { x: number; y: number }
export type Box = Point & { w: number; h: number }
export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
export const approach = (v: number, target: number, step: number) => v + clamp(target - v, -step, step)
export const length = (x: number, y: number) => Math.hypot(x, y)
export const dist = (a: Point, b: Point) => length(a.x - b.x, a.y - b.y)
export const TAU = Math.PI * 2

/** Identical decoration for a given room after every retry. */
export function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
