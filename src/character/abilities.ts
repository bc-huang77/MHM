import { clamp, dist, length } from '../core/math.ts'
import type { Point } from '../core/math.ts'
import { DT, TUNE as T } from './tuning.ts'
import type { Hunter } from './hunter.ts'
import { clearLine } from './geometry.ts'
import { at } from '../levels/model.ts'
import type { Stage } from '../levels/model.ts'

export function startDash(p: Hunter, x: number, y: number) {
  if (!x && !y) x = p.face
  const mag = length(x, y)
  p.detach()
  p.refreshWall()
  p.dash = { x: x / mag, y: y / mag, elapsed: 0 }
  p.queuedSwing = 0
  p.bugs--
  p.buffer = p.queuedDash = p.steeringLock = p.vx = p.vy = 0
  if (x) p.face = x
}

// Integrate a trapezoidal velocity curve analytically so changing tick rate
// never changes the requested pull distance.
export function traction(t: number) {
  const u = clamp((t - T.cast) / T.pull, 0, 1)
  if (u < 0.25) return (8 / 3) * u * u
  if (u > 0.75) return 1 - (8 / 3) * (1 - u) ** 2
  return ((u - 0.125) * 4) / 3
}

export function dashMotion(p: Hunter): Point {
  const d = p.dash!
  const prev = traction(d.elapsed)
  d.elapsed += DT
  const speed = (T.distance * (traction(d.elapsed) - prev)) / DT
  p.vx = speed * d.x
  p.vy = speed * d.y
  return { x: p.vx * DT, y: p.vy * DT }
}
export function finishDash(p: Hunter, rank: number) {
  const d = p.dash!
  if (d.elapsed + 0.00001 < T.cast + T.pull && p.wall < 0) return
  p.vx = d.x * T.carry
  p.vy = d.y * T.carryUp
  p.dash = null
  if (p.wall >= 0) {
    p.vx = 0
    p.vy = T.wallSlide
  } else if (rank >= 3 && p.airborne) p.hangWindow = T.hangWindow
}

export function ringInReach(p: Hunter, room: Stage): number {
  if (
    room.rank < 4 ||
    !room.rings ||
    !p.bugs ||
    p.swing ||
    p.grounded ||
    p.low ||
    p.dash ||
    p.hangWindow > 0 ||
    p.hang > 0
  )
    return -1
  let result = -1,
    best: number = T.tether
  const center = p.center
  for (const [i, ring] of room.rings.entries()) {
    const distance = dist(center, ring)
    if (
      ring.y > center.y ||
      distance < T.minRope ||
      distance > best ||
      !clearLine(room.platforms, center, ring)
    )
      continue
    result = i
    best = distance
  }
  return result
}

export function grab(p: Hunter, index: number, ring: Point) {
  const c = p.center
  const theta = Math.atan2(c.x - ring.x, c.y - ring.y)
  const speed = p.vx * Math.cos(theta) - p.vy * Math.sin(theta)
  p.detach()
  p.bugs--
  p.swing = { index, theta, speed, radius: Math.max(dist(c, ring), T.minRope) }
  p.queuedSwing = p.buffer = 0
}

export function swingMotion(p: Hunter, ring: Point, steer: number): Point {
  const s = p.swing!
  // Keep only the tangential component at attachment. Pumping contributes a
  // horizontal force projected onto the tangent of the pendulum.
  const acc = -T.gravity * Math.sin(s.theta) + steer * T.pump * Math.cos(s.theta)
  s.speed = clamp(s.speed + (acc - 0.09 * s.speed) * DT, -T.swingCap, T.swingCap)
  s.radius = Math.max(Math.min(s.radius, T.maxRope), s.radius - 160 * DT)
  s.theta += (s.speed * DT) / s.radius
  if (Math.abs(s.theta) > 1.52) {
    s.theta = Math.sign(s.theta) * 1.52
    s.speed *= -0.3
  }
  const sin = Math.sin(s.theta),
    cos = Math.cos(s.theta)
  p.vx = s.speed * cos
  p.vy = -s.speed * sin
  if (Math.abs(p.vx) > 28) p.face = Math.sign(p.vx)
  return { x: ring.x + s.radius * sin - p.x, y: ring.y + s.radius * cos - p.center.y }
}
export function release(p: Hunter, jump: boolean) {
  if (!p.swing) return
  p.bugs = Math.min(p.bugs + 1, p.capacity)
  p.swing = null
  if (jump) {
    p.vy = Math.min(p.vy - 165, -260)
    p.buffer = 0
  }
}

export function springInReach(p: Hunter, room: Stage, time: number, cooldown: number[]) {
  if (room.rank < 5 || !room.monsters || p.grounded) return -1
  let best = -1,
    range: number = T.springRange
  for (const [i, obj] of room.monsters.entries()) {
    if (obj.kind !== 'ray' || cooldown[i] > time) continue
    const pos = at(obj, time)
    const d = dist(p, pos)
    if (p.y > pos.y + 41 || d > range || !clearLine(room.platforms, p.center, pos)) continue
    best = i
    range = d
  }
  return best
}
export function springOff(p: Hunter, steer: number, drift: number) {
  p.detach()
  p.refreshWall()
  p.buffer = 0
  p.springBoost = 0.2
  p.bugs = Math.min(p.capacity, p.bugs + 1)
  p.vx = steer * T.springSide + clamp(drift * 0.35, -110, 110)
  p.vy = -T.springUp
  if (steer) p.face = steer
}
