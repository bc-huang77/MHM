import { VIEW } from '../character/tuning.ts'
import { clamp, seeded, TAU } from '../core/math.ts'
import type { Point } from '../core/math.ts'
import type { Signal, Trial } from '../core/trial.ts'
import { chapters } from '../levels/chapters.ts'
import { at } from '../levels/model.ts'
import type { Mobile, Room } from '../levels/model.ts'
import { halo, path, sprite } from './assets.ts'
import type { Art, Context } from './assets.ts'
import { hunter, pose, poseIndex } from './actor.ts'
import { paintTerrain } from './terrain.ts'
import { Effects } from './effects.ts'

const random = seeded(531)
const pollen = Array.from({ length: 65 }, () => ({
  x: random() * VIEW.w,
  y: random() * VIEW.h,
  s: 0.7 + random() * 1.7,
  phase: random() * TAU,
}))
type Afterimage = Point & { face: number; frame: number; life: number }

export class World {
  private c: Context
  private art: Art
  private terrain?: HTMLCanvasElement
  private room?: Room
  private fx = new Effects()
  private clock = 0
  private trail: Afterimage[] = []
  private lastTrail = 0

  constructor(canvas: HTMLCanvasElement, art: Art) {
    this.c = canvas.getContext('2d', { alpha: false })!
    this.art = art
    this.resize()
  }

  resize() {
    const { canvas } = this.c
    const scale = clamp((canvas.getBoundingClientRect().width * devicePixelRatio) / VIEW.w, 1, 2)
    canvas.width = Math.round(VIEW.w * scale)
    canvas.height = Math.round(VIEW.h * scale)
    this.c.setTransform(scale, 0, 0, scale, 0, 0)
    this.c.imageSmoothingQuality = 'high'
  }

  reset() {
    this.fx = new Effects()
    this.trail = []
  }

  signal(e: Signal) {
    this.fx.emit(e)
  }

  draw(sim: Trial, dt: number) {
    const { c, art } = this
    const { p, room } = sim
    if (this.room !== room) {
      this.room = room
      this.terrain = paintTerrain(room, art)
    }
    this.clock += dt
    const t = this.clock
    const bg = chapters[room.rank].art
    const inset = 14 + Number(room.id.at(-1)) * 5
    const panX = -inset - (p.x / VIEW.w - 0.5) * inset
    const panY = -inset - (p.y / VIEW.h - 0.5) * inset
    c.drawImage(art[bg], panX, panY, VIEW.w + inset * 2, VIEW.h + inset * 2)
    const wash = c.createLinearGradient(0, 0, 0, VIEW.h)
    wash.addColorStop(0, '#061f3754')
    wash.addColorStop(0.25, '#568a9a12')
    wash.addColorStop(0.66, '#22647923')
    wash.addColorStop(1, '#0b283d88')
    c.fillStyle = wash
    c.fillRect(0, 0, VIEW.w, VIEW.h)

    c.save()
    c.fillStyle = room.rank === 2 ? '#abfffd' : '#fff6ae'
    for (const dot of pollen) {
      c.globalAlpha = 0.36 + 0.29 * Math.sin(t * 2 + dot.phase)
      c.beginPath()
      c.arc((dot.x + t * 13 * dot.s) % VIEW.w, dot.y + Math.sin(t + dot.phase) * 23, dot.s, 0, TAU)
      c.fill()
    }
    c.restore()
    c.drawImage(this.terrain!, 0, 0, VIEW.w, VIEW.h)
    for (const [i, origin] of room.platforms.entries()) {
      if (!origin.path) continue
      trace(c, { ...origin, x: origin.x + origin.w / 2 }, '#d4ffffbd')
      const { x, y, w, h } = sim.surfaces[i]
      c.save()
      path(
        c,
        [
          [x, y - 4],
          [x + w, y - 4],
          [x + w - 4, y + 29],
          [x + w * 0.77, y + h - 6],
          [x + w * 0.56, y + h],
          [x + w * 0.42, y + h - 8],
          [x + w * 0.22, y + h - 4],
          [x + 4, y + 34],
        ],
        true,
      )
      c.clip()
      c.drawImage(art.crystal, i % 2 ? 100 : 620, 40, 270, 150, x, y - 4, w, h + 7)
      c.fillStyle = '#aafff1'
      c.fillRect(x, y, w, 2)
      c.restore()
    }
    const { exit } = room
    halo(c, exit.x, exit.y - 65, 80, '#fff6b899')
    sprite(c, art.flag, exit.x, exit.y + 4, 108, 0.32, 1)
    marker(c, exit.x, exit.y - 126 + 3 * Math.sin(t * 4), '#ffe996')
    room.amber.forEach(({ x, y }, i) => {
      if (sim.picked & (1 << i)) return
      const fy = y + 4 * Math.sin(t * 3 + i * 1.4)
      halo(c, x, fy, 33, '#ffd464c0')
      c.save()
      c.shadowColor = '#6a2502'
      c.shadowBlur = 4
      sprite(c, art.amber, x, fy, 21.5)
      c.restore()
      const s = Math.max(0, Math.cos(t * 3 + i * 2)) ** 8 * 8
      path(
        c,
        [
          [x + 5, fy - 10 - s],
          [x + 6, fy - 11],
          [x + 5 + s, fy - 10],
          [x + 6, fy - 9],
          [x + 5, fy - 10 + s],
          [x + 4, fy - 9],
          [x + 5 - s, fy - 10],
          [x + 4, fy - 11],
        ],
        true,
      )
      c.fillStyle = '#fff9dc'
      c.fill()
    })
    const selected = sim.targetRing
    for (const [i, r] of (room.rings ?? []).entries()) {
      const near = selected === i || i === p.swing?.index
      c.save()
      c.strokeStyle = '#482821b8'
      c.lineWidth = 4
      path(c, [
        [r.x, 0],
        [r.x, r.y - 11],
      ])
      c.stroke()
      c.setLineDash([2, 3])
      c.lineWidth = 2.5
      c.strokeStyle = '#efc079'
      c.stroke()
      c.restore()
      if (near) ring(c, r.x, r.y, 42, t, '#ffe688')
      halo(c, r.x, r.y, near ? 74 : 40, near ? '#ffff679f' : '#ffbd507f')
      sprite(c, art.ring, r.x, r.y, near ? 78 : 69, 0.5, 0.395)
    }
    const spring = sim.targetSpring
    for (const [i, o] of (room.monsters ?? []).entries()) {
      trace(c, o, '#fff5b39e')
      const { x, y } = at(o, sim.time)
      const active = sim.cooldown[i] <= sim.time
      c.save()
      if (!active) c.globalAlpha = 0.45
      sprite(c, art.ray, x, y + 12, 131, 0.51, 0.38)
      if (active) {
        marker(c, x, y - 22, '#ffdc68')
        if (spring === i) ring(c, x, y + 2, 51, t, '#fffdbc')
        else {
          c.beginPath()
          c.ellipse(x, y + 4, 37, 10, 0, 0, TAU)
          c.strokeStyle = '#ffe588'
          c.lineWidth = 2.5
          c.stroke()
        }
      }
      c.restore()
    }
    for (const h of room.hazards ?? []) {
      trace(c, h, '#81213e96')
      const pos = at(h, sim.time)
      c.save()
      c.translate(pos.x, pos.y)
      c.rotate(0.42 * t + pos.x)
      halo(c, 0, 0, h.r * 1.76, '#ff433ac9')
      sprite(c, art.thorn, 0, 0, h.r * 2.34)
      c.restore()
    }
    if (
      !p.slideGrade &&
      (p.dash || p.springBoost > 0 || Math.abs(p.vx) > 430) &&
      t - this.lastTrail > 0.024
    ) {
      this.lastTrail = t
      this.trail.push({ x: p.x, y: p.y, face: p.face, frame: poseIndex(p), life: 0.15 })
    }
    c.save()
    for (const v of this.trail) {
      v.life -= dt
      c.globalAlpha = Math.max(0, v.life * 1.9)
      pose(c, art, v.frame, v.x, v.y, v.face)
    }
    this.trail = this.trail.filter((v) => v.life > 0)
    c.restore()
    if (sim.outcome !== 'hit' && sim.outcome !== 'fall') {
      hunter(c, art, p, t, p.swing ? room.rings?.[p.swing.index] : undefined)
    }
    this.fx.draw(c, dt)
    const fog = c.createLinearGradient(0, 580, 0, 720)
    fog.addColorStop(0, '#00142200')
    fog.addColorStop(1, '#061523bb')
    c.fillStyle = fog
    c.fillRect(0, 580, 1280, 140)
  }
}

function ring(c: Context, x: number, y: number, r: number, t: number, color: string) {
  c.save()
  c.beginPath()
  c.arc(x, y, r + 3 * Math.cos(8 * t), 0, TAU)
  c.strokeStyle = '#5b3308a3'
  c.lineWidth = 5
  c.stroke()
  c.strokeStyle = color
  c.lineWidth = 3
  c.stroke()
  c.restore()
}

function trace(c: Context, obj: Mobile, color: string) {
  if (!obj.path) return
  const { x, y, path: m } = obj
  c.save()
  path(c, [
    [x - m.dx, y - m.dy],
    [x + m.dx, y + m.dy],
  ])
  c.strokeStyle = color
  c.lineWidth = 3.8
  c.lineCap = 'round'
  c.setLineDash([0.25, 11])
  c.stroke()
  c.restore()
}

function marker(c: Context, x: number, y: number, fill: string) {
  path(
    c,
    [
      [x - 10, y - 3],
      [x, y + 7],
      [x + 10, y - 3],
      [x, y],
    ],
    true,
  )
  c.lineWidth = 3.4
  c.strokeStyle = '#66310b'
  c.stroke()
  c.fillStyle = fill
  c.fill()
}
