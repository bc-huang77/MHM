import { clamp } from '../core/math.ts'
import type { Surface } from '../levels/model.ts'
import { TUNE as T, VIEW } from './tuning.ts'
import { top, spans, fits } from './geometry.ts'
import type { Hunter } from './hunter.ts'

export type Contact = 'vault' | 'mantle' | 'land' | 'wall' | 'ceiling'
export type ContactSurface = Surface & { previousY?: number }

// At 120 Hz the largest displacement is well below the thinnest supported solid.
// Sweep the two axes separately. The previous support keeps downhill steps glued.
export function move(
  p: Hunter,
  surfaces: ContactSurface[],
  dx: number,
  dy: number,
  steer: number,
  report: (type: Contact) => void,
) {
  const oldX = p.x,
    oldFloor = p.ground,
    wasAirborne = p.airborne
  const oldWall = p.wall
  p.wall = -1
  p.x = clamp(p.x + dx, T.half, VIEW.w - T.half)
  if (p.x !== oldX + dx) p.vx = 0

  for (const [i, s] of surfaces.entries()) {
    if (s.path) continue
    const side = oldX + T.half <= s.x + 0.01 ? 1 : oldX - T.half >= s.x + s.w - 0.01 ? -1 : 0
    if (!side || i === oldFloor || !spans(s, p.x) || p.y - p.height >= s.y + s.h - 0.01) continue
    const lip = top(s, p.x)
    const step = p.y - lip
    if (step <= 0.01) continue
    const canStand = !p.low && !p.swing && !p.dash && steer === side
    const vault = !wasAirborne && step <= T.vault
    const mantle = wasAirborne && !s.bark && step <= T.ledge && p.vy >= -205 && p.vy < 570
    if ((canStand || s.rise) && (vault || mantle) && fits(surfaces, p.x, lip, T.height, i)) {
      p.y = lip
      p.ground = i
      p.vy = 0
      dy = Math.max(0, dy)
      report(vault ? 'vault' : 'mantle')
      continue
    }
    p.x = side === 1 ? s.x - T.half : s.x + s.w + T.half
    p.vx = 0
  }

  const oldY = p.y
  p.y += dy
  if (p.y < p.height + 5) {
    p.y = p.height + 5
    p.vy = Math.max(0, p.vy)
  }
  const onFloor = p.ground
  p.ground = -1
  for (const [i, s] of surfaces.entries()) {
    if (!spans(s, p.x)) continue
    const y = top(s, p.x)
    if (s.path) {
      // Compare feet and deck over the same tick. A rider follows both halves
      // of the cycle, including the moment the deck reverses direction.
      const crossing = oldY <= (s.previousY ?? y) + 0.01 && p.y >= y - 0.01
      if ((i === onFloor || (crossing && dy >= 0)) && (!p.grounded || p.y >= y)) {
        p.ground = i
        p.y = y
        p.vy = p.hang = 0
      }
      continue
    }
    // At a seam the toes overlap both solids before the center reaches the
    // incline. Allow the height difference across that footprint as well.
    const follow = onFloor >= 0 && Math.abs(oldY - y) <= 5 + T.half * Math.abs((s.rise ?? 0) / s.w)
    // Running uphill can overtake the floor even during the end of a short
    // upward jump. Test against the slope at BOTH ends of the tick.
    const crosses = oldY <= top(s, oldX) + 0.01 && p.y >= y - 0.01
    if ((crosses && (dy >= 0 || s.rise)) || (follow && dy >= 0)) {
      if (p.grounded && p.y <= y) continue
      p.y = y
      p.ground = i
      p.vy = 0
    } else if (dy < 0 && oldY - p.height >= s.y + s.h - 0.01 && p.y - p.height < s.y + s.h) {
      p.y = s.y + s.h + p.height
      p.vy = 0
      report('ceiling')
    }
  }

  if (p.grounded) {
    if (wasAirborne) report('land')
    p.canCut = false
    p.coyote = T.coyote
    p.refreshWall()
    return
  }
  if (p.rank < 1 || p.hang || p.swing) return
  // Releasing the stick leaves the hunter on the wall. Steering away lets go.
  const toward = steer || (oldWall >= 0 ? p.wallSide : Math.sign(dx))
  if (!toward) return
  for (const [i, s] of surfaces.entries()) {
    if (!s.bark || p.y <= top(s, p.x) + 0.01 || p.y - p.height >= s.y + s.h - 1) continue
    const faceX = toward > 0 ? s.x : s.x + s.w
    if (Math.abs(p.x + T.half * toward - faceX) > 0.1) continue
    p.wall = i
    p.wallSide = p.face = toward
    p.vx = 0
    if (oldWall !== i) p.vy = T.wallSlide
    p.coyote = p.hangWindow = 0
    p.canCut = false
    if (p.lastWall !== i) {
      p.lastWall = i
      p.canKick = true
    }
    if (oldWall !== i) report('wall')
    break
  }
}
