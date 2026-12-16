import { SHEET } from './sheet.ts'
import { traction } from '../character/abilities.ts'
import { TUNE } from '../character/tuning.ts'
import type { Hunter } from '../character/hunter.ts'
import type { Point } from '../core/math.ts'
import { TAU } from '../core/math.ts'
import { halo, sprite } from './assets.ts'
import type { Art, Context } from './assets.ts'

export type MotionCue = { type: 'dash' | 'slope' | 'slopeJump' | 'flip'; start: number }

// 8 columns. Frame coordinates and the foot anchor match scripts/hunter.mjs.
export function poseIndex(p: Hunter, t: number, landAge: number, strideOrigin = 0, cue?: MotionCue) {
  const age = cue ? t - cue.start : Infinity
  const loop = Math.floor(t * 10) % 4
  const speed = Math.abs(p.vx)
  if (landAge < 0.104 && p.grounded && !p.low && !p.dash) {
    // Fast contact, hold the compression, then drive up through the hips.
    const beat = landAge < 0.018 ? 0 : landAge < 0.05 ? 1 : landAge < 0.076 ? 2 : 3
    return (speed > 110 ? 72 : 52) + beat
  }
  switch (p.pose) {
    case 'stand':
      return Math.floor(t * 6) % 8
    case 'ready':
      return 20
    case 'run':
      if (p.vx * p.face < 0) return speed > 120 ? 76 : 77
      if (speed < 160) return speed < 95 ? 78 : 79
      return 8 + (Math.floor(Math.max(0, p.stride - strideOrigin) / 12) % 12)
    case 'leap':
    case 'fall': {
      if (p.vy > 820) return 63
      if (p.vy < 0) {
        if (p.springBoost > 0) return 68 + Math.min(3, Math.floor((0.2 - p.springBoost) * 20))
        if (p.steeringLock > 0)
          return 64 + Math.min(3, Math.floor(((TUNE.turnLock - p.steeringLock) * 4) / TUNE.turnLock))
      }
      if (cue?.type === 'dash' && age < TUNE.cast + TUNE.pull + 0.081) {
        if (p.vy < -80) return 106
        if (p.vy < 150) return age < TUNE.cast + TUNE.pull + 0.038 ? 104 : 105
      }
      if (cue?.type === 'slopeJump' && age < 0.12 && p.vy < -250)
        return age < 0.027 ? 107 : age < 0.065 ? 108 : 109
      if (cue?.type === 'flip' && age < 0.086 && p.vy < 0) return age < 0.035 ? 110 : 111
      const phase =
        p.vy < -419
          ? 0
          : p.vy < -283
            ? 1
            : p.vy < -107
              ? 2
              : p.vy < 91
                ? 3
                : p.vy < 234
                  ? 4
                  : p.vy < 364
                    ? 5
                    : 6
      return (speed < 95 ? 56 : 21) + phase
    }
    case 'wall':
      return 28 + loop
    case 'slide':
      return 32 + loop
    case 'slope': {
      const slopeAge = cue?.type === 'slope' ? age : 0
      // Lean back at the lip, fold, then keep the leading heel planted.
      if (slopeAge < 0.13) return slopeAge < 0.034 ? 80 : slopeAge < 0.084 ? 81 : 82
      return 83 + (Math.floor((slopeAge - 0.13) * 10) % 5)
    }
    case 'roll':
      return 36 + Math.min(3, Math.floor(4 * (1 - p.tuck / TUNE.rollTime)))
    case 'dash': {
      const d = p.dash!
      const u = (d.elapsed - TUNE.cast) / TUNE.pull
      const beat = u < 0 ? 0 : u < 0.14 ? 1 : u < 0.32 ? 2 : u < 0.68 ? 3 : u < 0.86 ? 4 : 5
      return d.y < 0 ? 98 + beat : [40, 96, 41, 42, 97, 43][beat]
    }
    case 'hang': {
      const age = TUNE.hang - p.hang
      if (age < 0.25) return age < 0.042 ? 88 : age < 0.1 ? 89 : age < 0.183 ? 90 : 91
      const swing = Math.floor((age - 0.25) * 8) % 8
      return swing < 4 ? 44 + swing : 92 + swing - 4
    }
    case 'swing':
      // The simulation turns to face the tangential velocity. Use the arc,
      // so the legs trail on entry and reach ahead on the upswing.
      return 48 + Math.max(0, Math.min(3, Math.floor(2 + p.swing!.theta * p.face * 1.85)))
  }
}

export function pose(
  c: Context,
  art: Art,
  frame: number,
  x: number,
  y: number,
  facing: number,
  angle = 0,
  sheet: HTMLImageElement = art.poses,
) {
  const slide = (frame >= 32 && frame < 36) || (frame >= 80 && frame < 88),
    rolling = frame >= 36 && frame < 40
  const pivot = rolling ? 16 : slide ? 0 : 30
  const scale = rolling ? 0.61 : slide ? 0.84 : 1
  c.save()
  c.translate(Math.round(x), Math.round(y) - pivot)
  c.scale(facing, 1)
  c.rotate(angle)
  c.scale(scale, scale)
  c.imageSmoothingEnabled = false
  c.drawImage(
    sheet,
    (frame % SHEET.columns) * SHEET.width,
    Math.floor(frame / SHEET.columns) * SHEET.height,
    SHEET.width,
    SHEET.height,
    -SHEET.footX,
    pivot / scale - SHEET.footY,
    SHEET.width,
    SHEET.height,
  )
  c.restore()
}

export function poseAngle(p: Hunter) {
  if (p.dash) {
    const { x, y } = p.dash
    // Rising poses are authored facing up. Only turn them through the remaining angle.
    return Math.atan2(y, Math.abs(x)) + (y < 0 ? Math.PI / 2 : 0)
  }
  if (p.swing) return -p.swing.theta * p.face
  if (p.rolling && p.low) return TAU * (1 - p.tuck / TUNE.rollTime)
  return 0
}

export function silk(c: Context, a: Point, b: Point, t: number) {
  c.save()
  c.beginPath()
  c.moveTo(a.x, a.y)
  c.lineTo(b.x, b.y)
  c.shadowColor = '#11fff1'
  c.shadowBlur = 7
  c.strokeStyle = '#00d3c5ce'
  c.lineWidth = 5
  c.stroke()
  c.strokeStyle = '#f2ffef'
  c.lineWidth = 2
  c.stroke()
  c.fillStyle = '#fffee5'
  for (let i = 0; i < 6; i++) {
    const f = (t * 2 + i / 6) % 1
    c.beginPath()
    c.arc(a.x + (b.x - a.x) * f + Math.sin(t * 12 + i) * 3, a.y + (b.y - a.y) * f, 1.65, 0, TAU)
    c.fill()
  }
  c.restore()
}

export function hunter(
  c: Context,
  art: Art,
  p: Hunter,
  t: number,
  frame: number,
  anchor?: Point,
  sheet: HTMLImageElement = art.poses,
) {
  const { x, y, face } = p
  const angle = poseAngle(p)
  if (p.slideGrade) {
    c.save()
    c.translate(x, y)
    c.rotate(Math.atan(p.slideGrade))
    c.scale(face, 1)
    // The feet stay on the incline. Dust travels back along the contact line.
    c.fillStyle = '#12252986'
    c.beginPath()
    c.ellipse(0, 1, 28, 4, 0, 0, TAU)
    c.fill()
    for (let i = 0; i < 12; i++) {
      const u = (p.stride / 94 + i / 12) % 1
      c.globalAlpha = 1 - u
      c.fillStyle = i % 2 ? '#83ebff' : '#fffce7'
      c.beginPath()
      c.ellipse(
        -10 - u * 61,
        -2 - Math.sin(u * Math.PI) * (5 + (i % 5) * 2),
        3 + u * 5,
        1.6 + u * 2,
        0,
        0,
        TAU,
      )
      c.fill()
    }
    c.globalAlpha = 1
    pose(c, art, frame, 0, 0, 1, 0, sheet)
    c.restore()
    return
  }
  if (p.grounded) {
    c.beginPath()
    c.ellipse(x, y + 2, 22, 4.5, 0, 0, TAU)
    c.fillStyle = '#14282ebb'
    c.fill()
  }
  if (p.dash) {
    const d = p.dash
    const [sx, sy] = SHEET.dashHands[frame]
    const hand = {
      x: x + face * (sx * Math.cos(angle) - (sy + 30) * Math.sin(angle)),
      y: y - 30 + sx * Math.sin(angle) + (sy + 30) * Math.cos(angle),
    }
    // Integrate the same acceleration, cruise and braking as the pull.
    const remaining = TUNE.distance * (1 - traction(d.elapsed))
    const tip = {
      x: x + d.x * (remaining + 20),
      y: y - 33 + d.y * (remaining + 20),
    }
    // Reel the bug into the glove instead of drawing a reversed strand.
    const gap = (tip.x - hand.x) * d.x + (tip.y - hand.y) * d.y
    if (gap < 18) {
      tip.x = hand.x + d.x * 18
      tip.y = hand.y + d.y * 18
    }
    silk(c, hand, tip, t)
    halo(c, tip.x, tip.y, 52, '#40fff8')
    sprite(c, art.bug, tip.x, tip.y, 41)
  } else if (p.hang > 0) {
    const hand = { x: x + SHEET.hangX * face, y: y - SHEET.hangY }
    const tip = { x: x + SHEET.hangX * face, y: y - 134 }
    silk(c, hand, tip, t)
    halo(c, tip.x, tip.y, 45, '#32ffe2')
    sprite(c, art.bug, tip.x, tip.y, 43)
    c.beginPath()
    c.arc(tip.x, tip.y, 26, -Math.PI / 2, (TAU * p.hang) / TUNE.hang - Math.PI / 2)
    c.lineWidth = 4
    c.strokeStyle = p.hang < 0.52 ? '#ff8b62' : '#fcffdc'
    c.stroke()
  } else if (p.swing && anchor) {
    const a = p.swing.theta
    const reach = SHEET.tetherY - 30
    silk(
      c,
      {
        x: x - Math.sin(a) * reach + SHEET.tetherX * face * Math.cos(a),
        y: y - 30 - Math.cos(a) * reach - SHEET.tetherX * face * Math.sin(a),
      },
      anchor,
      t,
    )
  }
  c.save()
  c.shadowColor = '#061322b8'
  c.shadowBlur = 5
  c.shadowOffsetY = 2
  pose(c, art, frame, x, y, face, angle, sheet)
  c.restore()
}
