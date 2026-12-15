import { VIEW } from '../character/tuning.ts'
import { clamp, seeded, TAU } from '../core/math.ts'
import type { Point } from '../core/math.ts'
import type { Signal, Trial } from '../core/trial.ts'
import { chapters } from '../levels/chapters.ts'
import { at } from '../levels/model.ts'
import type { Mobile, Room } from '../levels/model.ts'
import { halo, path, sprite } from './assets.ts'
import type { Art, Context } from './assets.ts'
import { hunter, pose, poseAngle, poseIndex, type MotionCue } from './actor.ts'
import { paintTerrain } from './terrain.ts'
import { Effects } from './effects.ts'
import { BattleScene } from './battle.ts'

const random = seeded(531)
const rain = Array.from({ length: 156 }, () => ({
  x: random() * VIEW.w,
  y: random() * VIEW.h,
  s: random(),
}))
const pollen = Array.from({ length: 65 }, () => ({
  x: random() * VIEW.w,
  y: random() * VIEW.h,
  s: 0.7 + random() * 1.7,
  phase: random() * TAU,
}))
type Afterimage = Point & { face: number; frame: number; angle: number; life: number }

export class World {
  private c: Context
  private art: Art
  private terrain?: HTMLCanvasElement
  private room?: Room
  private battle?: BattleScene
  private fx = new Effects()
  private clock = 0
  private trail: Afterimage[] = []
  private lastTrail = 0
  private motion?: MotionCue
  private landed = -1
  private strideOrigin = 0
  private plantFoot = false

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
    this.c.imageSmoothingEnabled = false
  }

  reset() {
    this.battle = undefined
    this.fx = new Effects()
    this.trail = []
    this.motion = undefined
    this.landed = -1
    this.strideOrigin = 0
    this.plantFoot = false
  }

  signal(e: Signal) {
    this.battle?.signal(e)
    if (e.type === 'slope' || e.type === 'dash' || e.type === 'flip') {
      this.motion = { type: e.type, start: this.clock }
    } else if (e.type === 'jump' && this.motion?.type === 'slope') {
      this.motion = { type: 'slopeJump', start: this.clock }
    } else if (e.type !== 'amber') this.motion = undefined
    if (e.type === 'land') {
      this.landed = this.clock
      this.plantFoot = true
    }
    this.fx.emit(e)
  }

  draw(sim: Trial, dt: number) {
    const { c, art } = this
    const { p, room } = sim
    this.clock += dt
    const t = this.clock
    // Start the distance cycle on the supporting leg after contact.
    if (this.plantFoot || p.low || (p.grounded && p.vx * p.face < 40)) this.strideOrigin = p.stride
    this.plantFoot = false
    if (this.motion?.type === 'slope' && !p.slideGrade) this.motion = undefined
    const frame = poseIndex(p, t, t - this.landed, this.strideOrigin, this.motion)
    if (room.arena) {
      this.battle ??= new BattleScene(art, sim.fight!)
      return this.battle.draw(c, art, sim.fight!, p, dt, frame, this.fx)
    }
    if (this.room !== room) {
      this.room = room
      this.terrain = paintTerrain(room, art)
    }
    const bg = room.backdrop ?? chapters[room.rank].art
    const inset = 14 + Number(room.id.at(-1)) * 5
    const panX = -inset - (p.x / VIEW.w - 0.5) * inset
    const panY = -inset - (p.y / VIEW.h - 0.5) * inset
    c.drawImage(art[bg], panX, panY, VIEW.w + inset * 2, VIEW.h + inset * 2)
    const wash = c.createLinearGradient(0, 0, 0, VIEW.h)
    wash.addColorStop(0, '#03142388')
    wash.addColorStop(0.25, '#15243225')
    wash.addColorStop(0.66, '#12304a28')
    wash.addColorStop(1, '#041222b0')
    c.fillStyle = wash
    c.fillRect(0, 0, VIEW.w, VIEW.h)

    c.save()
    const wet = room.rank === 0 || room.rank === 3
    if (wet) {
      const gust = room.rank === 0 ? 62 : 12
      c.fillStyle = '#acffff'
      for (const drop of rain) {
        const speed = 1 + drop.s
        const y = (drop.y + t * speed * 350) % VIEW.h
        const x = (drop.x - ((t * speed * gust) % VIEW.w) + VIEW.w) % VIEW.w
        c.globalAlpha = 0.09 + 0.2 * drop.s
        for (let i = 0; i < speed * 2; i++)
          c.fillRect(Math.round(x - (i * gust) / 96), Math.round(y + 4 * i), 1, 4)
      }
    }
    // The first traces of scale dust appear on the far side of the falls.
    const scales = bg === 'molt' ? 65 : [0, 0, 0, 0, 6, 17, 42][room.rank]
    const count = scales || (room.rank === 2 ? 54 : 14)
    for (let i = 0; i < count; i++) {
      const dot = pollen[i]
      const drift = t * dot.s
      const x = Math.round((dot.x + drift * (scales ? 24 : 11)) % VIEW.w)
      const y = Math.round(dot.y + Math.sin(t + dot.phase) * 23 + 12 * Math.cos(drift))
      const size = Math.round(dot.s * 1.6)
      const turn = Math.cos(drift * 2 + dot.phase)
      if (scales) {
        const width = 2 + Math.round(Math.abs(turn) * size)
        c.globalAlpha = 0.64
        c.fillStyle = '#180f29'
        c.fillRect(x, y, width, size + 2)
        c.fillStyle = turn > 0 ? '#b657ca' : '#522065'
        c.fillRect(x + 1, y, width - 1, 2)
      } else {
        c.fillStyle = '#b8fff1'
        c.globalAlpha = 0.36 + 0.29 * turn
        c.fillRect(x, y, size, size)
      }
    }
    c.restore()
    c.drawImage(this.terrain!, 0, 0, VIEW.w, VIEW.h)
    for (const [i, origin] of room.platforms.entries()) {
      if (!origin.path) continue
      trace(c, { ...origin, x: origin.x + origin.w / 2 }, '#d4ffffbd')
      const { x, y, w, h } = sim.surfaces[i]
      springWater(c, x + w / 2, y + h - 19, t)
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
      c.drawImage(art.shale, i % 2 ? 100 : 620, 40, 270, 150, x, y - 4, w, h + 7)
      c.fillStyle = '#aafff1'
      c.fillRect(x, y, w, 2)
      c.restore()
    }
    // Short splashes on the visible collision plane.
    if (wet) {
      c.fillStyle = '#d4fbff'
      for (const s of sim.surfaces) {
        for (let i = 0; i < s.w / 44; i++) {
          const phase = t * 1.8 + i * 5.63 + s.x
          const age = phase % 1
          if (age > 0.32) continue
          const u = (Math.sin(Math.floor(phase) * 33.7) + 1) * 0.5
          const x = Math.round(s.x + s.w * u)
          const y = Math.round(s.y + (s.rise ?? 0) * u)
          c.globalAlpha = (0.32 - age) * 2.5
          for (const dir of [-1, 1])
            c.fillRect(x + dir * Math.round(26 * age), y - Math.round(7 * Math.sin(age * 10)), 2, 2)
        }
      }
      c.globalAlpha = 1
    }
    const { exit } = room
    halo(c, exit.x, exit.y - 65, 80, '#fff6b899')
    sprite(c, art.flag, exit.x, exit.y + 4, 93, 0.19, 1)
    marker(c, exit.x, exit.y - 126 + 3 * Math.sin(t * 4), '#ffe996')
    room.amber.forEach(({ x, y }, i) => {
      if (sim.picked & (1 << i)) return
      const fy = y + 4 * Math.sin(t * 3 + i * 1.4)
      halo(c, x, fy, 33, '#ffd464c0')
      c.save()
      c.shadowColor = '#6a2502'
      c.shadowBlur = 4
      sprite(c, art.amber, x, fy, 24)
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
      if (near) ring(c, r.x, r.y, 42, t, '#ffe688')
      halo(c, r.x, r.y, near ? 74 : 40, near ? '#ffff679f' : '#ffbd507f')
      sprite(c, art.ring, r.x, r.y, near ? 58 : 52, 0.5, 0.5)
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
      sprite(c, art.thorn, 0, 0, h.r * 2.19)
      c.restore()
    }
    if (
      !p.slideGrade &&
      (p.dash || p.springBoost > 0 || Math.abs(p.vx) > 430) &&
      t - this.lastTrail > 0.024
    ) {
      this.lastTrail = t
      this.trail.push({ x: p.x, y: p.y, face: p.face, frame, angle: poseAngle(p), life: 0.15 })
    }
    c.save()
    for (const v of this.trail) {
      v.life -= dt
      c.globalAlpha = Math.max(0, v.life * 1.9)
      pose(c, art, v.frame, v.x, v.y, v.face, v.angle)
    }
    this.trail = this.trail.filter((v) => v.life > 0)
    c.restore()
    if (sim.outcome !== 'hit' && sim.outcome !== 'fall') {
      hunter(c, art, p, t, frame, p.swing ? room.rings?.[p.swing.index] : undefined)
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

// Water rises to the moving rock, then spills over its lower facets.
function springWater(c: Context, x: number, y: number, t: number) {
  c.save()
  c.translate(Math.round(x), Math.round(y))
  const plume = c.createLinearGradient(-45, 0, 45, 0)
  plume.addColorStop(0, '#61cde100')
  plume.addColorStop(0.5, '#a3efff9c')
  plume.addColorStop(1, '#61cde100')
  c.fillStyle = plume
  c.fillRect(-45, 0, 90, VIEW.h - y)
  for (let i = 0; i < 65; i++) {
    const offset = Math.round(Math.sin(17 * i) * (25 + Math.sin(5 * t + i) * 5))
    const h = Math.round((i * 119 + (1 - ((t * (0.8 + (i % 3) * 0.14)) % 1)) * 420) % 420)
    c.fillStyle = i % 2 ? '#82def86e' : '#ceffff99'
    c.fillRect(offset, h, 2 + (i % 4), 10 + (i % 6) * 8)
    const f = (i * 0.37 + t * 1.8) % 1
    const dx = (i % 2 ? -1 : 1) * (24 + f * (23 + (i % 5) * 8))
    c.fillStyle = '#c3f6ffae'
    c.fillRect(Math.round(dx), Math.round(12 + f * (f * 118 - 92 - (i % 7) * 8)), 3, 3)
  }
  c.restore()
}
