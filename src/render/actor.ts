import { TUNE } from '../character/tuning.ts'
import type { Hunter } from '../character/hunter.ts'
import type { Point } from '../core/math.ts'
import { TAU } from '../core/math.ts'
import { halo, sprite } from './assets.ts'
import type { Art, Context } from './assets.ts'

// Pivots are measured in a 200 × 200 art cell. X marks the pelvis, Y the feet.
// This keeps the scarf, forward-reaching hands and ponytail out of collision math.
const pivots = [
  [119, 194],
  [116, 194],
  [118, 173],
  [117, 193],
  [114, 182],
  [110, 186],
  [117, 182],
  [113, 186],
  [113, 181],
  [115, 184],
  [119, 183],
  [114, 187],
  [104, 159],
  [106, 157],
  [116, 174],
  [109, 187],
]

export function poseIndex(p: Hunter) {
  switch (p.pose) {
    case 'stand':
      return 0
    case 'ready':
      return 1
    case 'leap':
      return 2
    case 'fall':
      return 3
    case 'run':
      return 4 + (Math.floor(p.stride / 13) % 8)
    case 'roll':
      return 2
    case 'slide':
    case 'slope':
      return 12
    case 'dash':
      return 13
    case 'swing':
    case 'hang':
      return 14
    case 'wall':
      return 15
  }
}

export function pose(
  c: Context,
  art: Art,
  frame: number,
  x: number,
  y: number,
  facing: number,
  scale = 1,
  angle = 0,
) {
  const side = art.poses.width / 4
  const [px, py] = pivots[frame]
  c.save()
  c.translate(x, y - 30 * scale)
  c.scale(facing, 1)
  c.rotate(angle)
  c.scale(0.407 * scale, 0.407 * scale)
  c.drawImage(
    art.poses,
    side * (frame % 4),
    side * Math.floor(frame / 4),
    side,
    side,
    -px,
    30 / 0.407 - py,
    200,
    200,
  )
  c.restore()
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

export function hunter(c: Context, art: Art, p: Hunter, t: number, anchor?: Point) {
  const { x, y, face } = p
  const frame = poseIndex(p)
  let angle = 0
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
      c.fillStyle = i % 2 ? '#f9f5b7' : '#fffce7'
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
    pose(c, art, frame, 0, 1 + Math.sin(p.stride * 0.09), 1, 0.94)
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
    const remaining = Math.max(0, 1 - Math.max(0, d.elapsed - TUNE.cast) / TUNE.pull)
    const tip = {
      x: x + d.x * (TUNE.distance * remaining + 20),
      y: y - 33 + d.y * (TUNE.distance * remaining + 20),
    }
    angle = Math.atan2(d.y, Math.abs(d.x))
    silk(c, { x, y: y - 34 }, tip, t)
    halo(c, tip.x, tip.y, 52, '#40fff8')
    sprite(c, art.bug, tip.x, tip.y, 41)
  } else if (p.hang > 0) {
    const hand = { x: x + 7 * face, y: y - 61 }
    const tip = { x: x + 7 * face, y: y - 115 }
    silk(c, hand, tip, t)
    halo(c, tip.x, tip.y, 45, '#32ffe2')
    sprite(c, art.bug, tip.x, tip.y, 43)
    c.beginPath()
    c.arc(tip.x, tip.y, 26, -Math.PI / 2, (TAU * p.hang) / TUNE.hang - Math.PI / 2)
    c.lineWidth = 4
    c.strokeStyle = p.hang < 0.52 ? '#ff8b62' : '#fcffdc'
    c.stroke()
  } else if (p.swing && anchor) {
    angle = -p.swing.theta * face
    const a = p.swing.theta
    silk(c, { x: x - Math.sin(a) * 30 + 7 * face, y: y - 30 - Math.cos(a) * 30 }, anchor, t)
  } else if (p.rolling && p.low) {
    angle = TAU * (1 - p.tuck / TUNE.rollTime)
  }
  c.save()
  c.shadowColor = '#061322b8'
  c.shadowBlur = 5
  c.shadowOffsetY = 2
  const bob = frame === 0 ? Math.sin(t * 4) * 0.011 : 0
  // Tuck the entire pose inside the 35 px opening in the forest.
  const scale = p.low ? (p.rolling ? 0.52 : 0.69) : 1 + bob
  pose(c, art, frame, x, y + 1, face, scale, angle)
  c.restore()
}
