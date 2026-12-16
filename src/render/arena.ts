import { floor } from '../levels/arenas.ts'
import { clamp, seeded, TAU, type Point } from '../core/math.ts'
import { VIEW } from '../character/tuning.ts'
import type { Hunter } from '../character/hunter.ts'
import type { Fight } from '../combat/fight.ts'
import { sprite, type Art, type Context } from './assets.ts'

// Paint the whole shelf, including the extra scenery exposed at the widest boss zoom.
export function shelf(art: Art, boss: boolean) {
  const layer = document.createElement('canvas')
  layer.width = 1800
  layer.height = 365
  const c = layer.getContext('2d')!
  c.imageSmoothingEnabled = false
  const rng = seeded(boss ? 43 : 92)
  c.translate(260, 80)
  const plants = boss ? [art.rock, art.fungus] : [art.bloom, art.flower, art.fern, art.rock]
  for (let x = -205; x < 1530; x += 25 + rng() * 96) {
    const side = x < 79 || x > 1201
    if (!side && rng() < (boss ? 0.83 : 0.45)) continue
    sprite(
      c,
      plants[Math.floor(rng() * plants.length)],
      x,
      9,
      (side ? 62 : 28) + rng() * (side ? 72 : 23),
      0.5,
      1,
    )
  }
  const rock = boss ? art.shale : art.moss
  c.drawImage(rock, -260, boss ? 5 : -13, 1800, 1080)
  // Staggered rings of reflected skylight on the wet contact strip.
  const water = c.createLinearGradient(0, -3, 0, 35)
  water.addColorStop(0, boss ? '#92e7ff' : '#bcebd5')
  water.addColorStop(0.12, boss ? '#326789' : '#308582')
  water.addColorStop(0.28, boss ? '#204167' : '#113852')
  water.addColorStop(1, '#061c2c00')
  c.fillStyle = water
  c.fillRect(-260, -2, 1800, 37)
  for (let i = 0; i < 540; i++) {
    const u = rng()
    c.fillStyle = i % 3 === 1 ? '#edffff' : boss ? '#7ce0ff' : '#aef3d6'
    c.globalAlpha = (1 - u) * 0.81
    c.fillRect(
      -260 + Math.floor(rng() * 1800),
      Math.floor(u * u * 17) - 2,
      Math.floor(rng() * 24) + 3,
      1 + rng(),
    )
  }
  c.globalAlpha = 1
  if (!boss) {
    for (let x = -161; x < 1432; x += 110 + rng() * 315)
      sprite(c, rng() > 0.45 ? art.ivy : art.bloom, x, 12, 82 + rng() * 57, 0.5, 0)
  }
  const shade = c.createLinearGradient(0, 14, 0, 175)
  shade.addColorStop(0, '#06132516')
  shade.addColorStop(0.46, '#031328b6')
  shade.addColorStop(1, '#020e1fef')
  c.fillStyle = shade
  c.fillRect(-260, 14, 1800, 258)
  return layer
}

const rand = seeded(5272)
const motes = Array.from({ length: 155 }, () => ({ x: rand() * VIEW.w, y: rand() * VIEW.h, r: rand() }))

export class ArenaCamera {
  center = 640
  zoom = 1
  ground = floor
  private ready = false

  track(f: Fight, p: Hunter, dt: number) {
    let lo = p.x,
      hi = p.x
    let left = p.x - 92,
      right = p.x + 92
    for (const e of f.enemies) {
      if (!e.hp) continue
      lo = Math.min(lo, e.x)
      hi = Math.max(hi, e.x)
      const tail = e.boss ? 305 : e.flying ? 119 : 137
      const nose = e.boss ? 210 : e.flying ? 109 : 130
      left = Math.min(left, e.x - (e.face === 1 ? tail : nose))
      right = Math.max(right, e.x + (e.face === 1 ? nose : tail))
    }
    const span = hi - lo
    const natural = f.isBoss
      ? clamp(1.17 - (span - 288) * 0.00053, 0.87, 1.17)
      : clamp(1.4 - (span - 408) * 0.0006, 1.02, 1.4)
    const fit = 1280 / (right - left + 94)
    const height = floor - p.y
    const zoom = Math.min(natural, fit, 520 / (height + 97))
    const smooth = this.ready ? 1 - Math.exp(-dt * 3.8) : 1
    this.zoom = Math.min(this.zoom + (zoom - this.zoom) * smooth, 565 / (height + 84))
    const half = 640 / this.zoom
    const mid = (hi + lo) * 0.5
    const focus = clamp(mid * 0.79 + p.x * 0.21, right - half + 24, left + half - 24)
    const target = clamp(focus, half - 174, 1280 - half + 174)
    this.center += (target - this.center) * (this.ready ? 1 - Math.exp(-dt * 6) : 1)
    this.center = clamp(this.center, p.x - half + 104, p.x + half - 104)
    const rise = height * this.zoom
    const base = f.isBoss ? 538 : 552
    this.ground += (base + clamp(rise - 302, 0, 127) - this.ground) * smooth
    this.ground = Math.max(this.ground, Math.min(682, rise + 164))
    this.ready = true
  }

  background(c: Context, art: Art, f: Fight, t: number) {
    const x = -40 - (this.center - 640) * 0.073
    const y = -38 + (this.ground - 540) * 0.17
    c.drawImage(art[f.arena.arena], x, y, 1360, 784)
    const mist = c.createLinearGradient(0, 245, 0, 560)
    mist.addColorStop(0, '#0917360c')
    mist.addColorStop(0.77, f.isBoss ? '#829bd452' : '#77d7e45c')
    mist.addColorStop(1, '#11335465')
    c.fillStyle = mist
    c.fillRect(0, 0, 1280, 720)
    for (const m of motes) {
      const { r } = m
      if (f.isBoss) {
        const ratio = 0.5 + r * 0.8
        const a = t * ratio
        const u = Math.round((m.x + a * 21 + 19 * Math.sin(a * 0.7) + 1280) % 1280)
        const v = Math.round((m.y + 12 * Math.cos(a) + 720 - ((a * 12) % 720)) % 720)
        c.globalAlpha = 0.67 + 0.3 * Math.sin(a * 2 + m.x)
        c.fillStyle = r > 0.66 ? '#ffc3fe' : '#d5fbff'
        c.fillRect(u, v, 1 + r * 2, 1 + r * 2)
      } else {
        const u = Math.round((m.x - ((t * (0.78 + r) * 56) % 1280) + 1280) % 1280)
        const v = Math.round((m.y + t * (0.75 + r) * 380) % 720)
        c.globalAlpha = 0.13 + 0.26 * r
        c.fillStyle = '#dbffff'
        for (let i = 0; i < 2 + r * 2; i++) c.fillRect(u - i, v + i * 5, 1.3, 5)
      }
    }
    c.globalAlpha = 1
  }

  enter(c: Context, shake: Point, zoomMul = 1) {
    c.translate(Math.round(640 + shake.x), Math.round(this.ground + shake.y))
    c.scale(this.zoom * zoomMul, this.zoom * zoomMul)
    c.translate(-Math.round(this.center), -floor)
  }
}

export function ripple(c: Context, x: number, y: number, r: number, color: string, alpha = 1) {
  c.save()
  c.globalAlpha *= alpha
  c.fillStyle = color
  c.beginPath()
  c.ellipse(x, y, r, Math.max(3, r * 0.136), 0, 0, TAU)
  c.fill()
  c.restore()
}

export function splashes(c: Context, t: number, boss: boolean) {
  c.save()
  c.fillStyle = '#c3ffff'
  for (let i = 0; i < (boss ? 11 : 53); i++) {
    const n = t * 1.85 + i * 2.45
    const u = n % 1
    if (u > 0.36) continue
    const x = Math.round(640 + 800 * Math.sin(i * 42 + Math.floor(n) * 21))
    c.globalAlpha = 0.6 - u * 1.55
    for (const d of [-1, 1])
      c.fillRect(x + Math.round(d * 27 * u), floor + 1 - Math.round(8 * Math.sin(u * 8)), 3, 2)
  }
  c.restore()
}
