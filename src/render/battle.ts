import type { Hunter } from '../character/hunter.ts'
import { clamp, TAU, type Point } from '../core/math.ts'
import type { Signal } from '../core/trial.ts'
import { floor } from '../levels/arenas.ts'
import { frameOf, sheets } from '../combat/atlas.ts'
import { attacks, exhaleTick, type Beast } from '../combat/enemies.ts'
import type { Fight } from '../combat/fight.ts'
import { drift, plume, radius, type Mist } from '../combat/venom.ts'
import { wroggiPoints } from '../combat/wroggi-points.ts'
import { hunter } from './actor.ts'
import { halo, path, type Context, type Art } from './assets.ts'
import type { Effects } from './effects.ts'
import { CombatVfx } from './combat-vfx.ts'
import { MotionJuice, type BeastTransform, type HunterTransform } from './motion-juice.ts'
import { ArenaCamera, ripple, shelf, splashes } from './arena.ts'

const { cos, sin, PI } = Math

function warn(c: Context, x: number, r: number, u: number, toxic = false) {
  const color = toxic ? '#fe8fff' : '#ffb166'
  ripple(c, x, floor, r, toxic ? '#41184bbb' : '#731f379a')
  c.save()
  c.translate(x, floor - 1)
  c.scale(1, 0.18)
  for (const radius of [r, r * u]) {
    c.beginPath()
    c.arc(0, 0, Math.max(0, radius), 0, TAU)
    c.strokeStyle = color
    c.lineWidth = 6
    c.stroke()
  }
  c.restore()
  c.fillStyle = color
  c.fillRect(x - r - 1, floor - 10, 3, 16)
  c.fillRect(x + r - 1, floor - 10, 3, 16)
}

function smoke(
  c: Context,
  art: Art,
  x: number,
  y: number,
  r: number,
  h: number,
  t: number,
  opacity: number,
) {
  const i = Math.floor(t * 14) % 16
  c.save()
  c.globalAlpha = opacity
  c.drawImage(art.miasma, 160 * (i % 4), 88 * Math.floor(i / 4), 160, 88, x - r, y - h, r * 2, h * 2)
  c.restore()
}

function traceSweepHull(c: Context, x0: number, r0: number, x1: number, r1: number) {
  const dx = x1 - x0
  const d = Math.abs(dx)
  if (d <= Math.abs(r1 - r0) + 1) {
    const cx = r1 >= r0 ? x1 : x0
    const r = Math.max(r0, r1)
    c.beginPath()
    c.arc(cx, 0, r, 0, TAU)
    c.closePath()
    return
  }
  const base = Math.atan2(0, dx)
  const beta = Math.acos(clamp((r0 - r1) / d, -1, 1))
  c.beginPath()
  c.arc(x0, 0, r0, base + beta, base - beta, false)
  c.arc(x1, 0, r1, base - beta, base + beta, false)
  c.closePath()
}

function warnVenomSweep(c: Context, b: Beast, u: number, t: number) {
  const spitOrigin = wroggiPoints[frameOf('wroggi', 'spit', exhaleTick / attacks.spit.strike)]
  const startX = b.x + spitOrigin[2] * b.face
  const startY = floor - spitOrigin[3]
  const startR = radius * 0.16
  const endX = b.target
  const endR = radius
  const dir = Math.sign(endX - startX) || b.face
  const span = Math.abs(endX - startX)
  const color = '#fe8fff'

  // 1. Unified ground footprint: exact swept convex hull from lowered muzzle to landing pool.
  c.save()
  c.translate(0, floor - 1)
  c.scale(1, 0.18)
  traceSweepHull(c, startX, startR, endX, endR)
  c.fillStyle = '#41184bbb'
  c.fill()
  c.strokeStyle = color
  c.lineWidth = 6
  c.stroke()

  // Distinct inner lingering-pool ring & charge fill at b.target.
  if (span > endR - startR + 1) {
    c.save()
    c.setLineDash([12, 10])
    c.beginPath()
    c.arc(endX, 0, endR, 0, TAU)
    c.strokeStyle = '#fe8fff90'
    c.lineWidth = 4
    c.stroke()
    c.restore()
  }
  c.beginPath()
  c.arc(endX, 0, Math.max(0, endR * u), 0, TAU)
  c.strokeStyle = '#ffd2ff'
  c.lineWidth = 6
  c.stroke()
  c.restore()

  // 2. Crisp ground boundary ticks at muzzle-start rear edge and pool far edge.
  const nearEdge = startX - dir * startR
  const farEdge = endX + dir * endR
  c.fillStyle = color
  c.fillRect(Math.round(nearEdge) - 1, floor - 10, 3, 16)
  c.fillRect(Math.round(farEdge) - 1, floor - 10, 3, 16)

  // 3. Flowing forward chevrons along the jet corridor showing active breath travel direction.
  if (span > 24) {
    c.save()
    c.strokeStyle = '#ffd2ff'
    c.lineWidth = 2.5
    const count = Math.max(2, Math.min(5, Math.floor(span / 68)))
    for (let i = 0; i < count; i++) {
      const p = (t * 2.1 + i / count) % 1
      const cx = startX + (endX - startX) * (0.08 + 0.82 * p)
      const alpha = Math.sin(p * PI) * (0.45 + 0.45 * u)
      c.globalAlpha = alpha
      path(c, [
        [cx - dir * 8, floor - 9],
        [cx + dir * 4, floor - 4],
        [cx - dir * 8, floor + 1],
      ])
      c.stroke()
    }
    c.restore()
  }

  // 4. Subtle muzzle-to-corridor aim cue & low-altitude breath ceiling so jump/behind escapes read clearly.
  c.save()
  c.strokeStyle = '#fe8fff88'
  c.lineWidth = 2
  c.setLineDash([5, 7])
  path(c, [
    [b.mouth.x, b.mouth.y],
    [startX, startY],
    [startX, floor - 4],
  ])
  c.stroke()
  c.strokeStyle = '#fe8fff4a'
  path(c, [
    [startX, startY - 6],
    [endX, floor - 73],
  ])
  c.stroke()
  c.setLineDash([])
  c.restore()
}

function warnVenomDrift(c: Context, fog: Mist) {
  if (fog.age >= drift) return
  const g = plume(fog)
  const remain = clamp(1 - fog.age / drift, 0, 1)
  c.save()
  c.globalAlpha = remain * 0.72
  c.translate(0, floor - 1)
  c.scale(1, 0.18)
  traceSweepHull(c, g.x, g.r, fog.x, radius)
  c.fillStyle = '#41184b88'
  c.fill()
  c.strokeStyle = '#fe8fff'
  c.lineWidth = 5
  c.stroke()
  c.restore()
}

function venom(c: Context, art: Art, f: Fight, t: number) {
  const b = f.boss
  if (b?.attack === 'spit' && (b.phase === 'wind' || (b.phase === 'strike' && b.age < exhaleTick))) {
    const p = b.mouth
    // Keep the throat visible as pressure builds. Only wisps escape from the nostrils.
    for (let i = 0; i < 3; i++) {
      const u = (t * 1.6 + i / 3) % 1
      const r = 6 + u * 19
      smoke(
        c,
        art,
        p.x + b.face * (4 + u * 16),
        p.y - u * 37,
        r,
        r * 0.94,
        t + 0.34 * i,
        b.pressure * (1 - u),
      )
    }
  }
  for (const fog of f.mist) {
    const g = plume(fog)
    const fade = clamp((fog.duration - fog.age) / 42, 0, 1)
    const stream = clamp((drift + 9 - fog.age) / 16, 0, 1)
    if (stream) {
      for (let i = 0; i < 6; i++) {
        const u = (i + 1) / 6,
          r = 18 + 24 * u
        const a = b?.phase === 'strike' && b.attack === 'spit' ? b.mouth : fog.origin
        smoke(
          c,
          art,
          a.x + (g.x - a.x) * u,
          a.y + (g.y - a.y) * u - 6 * sin(u * PI),
          r,
          r * 0.6,
          t + i * 0.26,
          stream * 0.76,
        )
      }
    }
    ripple(c, g.x, floor, g.r, '#632292', 0.56 * fade)
    smoke(c, art, g.x, g.y, g.r * 1.25, g.h * 1.32, t, 0.95 * fade)
    for (let j = 0; j < 12; j++) {
      const u = (t * 1.26 + j * 0.77) % 1
      const x = Math.round(g.x + 0.93 * g.r * cos(2.38 * j + 0.31 * u))
      const y = Math.round(g.y + g.h * (0.83 - u * 2.1))
      c.globalAlpha = fade * (1 - u)
      c.fillStyle = j % 3 ? '#ffcaf6' : '#eb91ff'
      c.fillRect(x, y, 2 + (j % 3), 2 + (j % 3))
    }
    c.globalAlpha = 1
  }
  for (const s of f.darts) {
    const color = s.returned ? '#89fff0' : '#ffc1fb'
    const core = s.returned ? '#e6ffff' : '#fff0ff'
    const glow = s.returned ? '#5affd9b5' : '#da51ffcf'
    const angle = Math.atan2(s.vy, s.vx)
    // Crisp segmented velocity trail
    for (let i = 6; i >= 1; i--) {
      const tx = s.x - i * s.vx * 0.014
      const ty = s.y - i * s.vy * 0.014
      const sz = Math.max(2, Math.round(9 - i * 1.2))
      c.fillStyle = s.returned ? (i % 2 ? '#89fff0cc' : '#ffe680aa') : i % 2 ? '#e585f6b0' : '#8d2bc799'
      c.fillRect(Math.round(tx - sz / 2), Math.round(ty - sz / 2), sz, sz)
    }
    halo(c, s.x, s.y, s.returned ? 42 : 34, glow)
    c.save()
    c.translate(Math.round(s.x), Math.round(s.y))
    c.rotate(angle)
    // Faceted pixel-art spearhead dart
    c.fillStyle = s.returned ? '#0e3c45' : '#321440'
    c.beginPath()
    c.moveTo(14, 0)
    c.lineTo(-4, -9)
    c.lineTo(-12, 0)
    c.lineTo(-4, 9)
    c.closePath()
    c.fill()
    c.strokeStyle = color
    c.lineWidth = 2.5
    c.stroke()
    c.fillStyle = core
    c.fillRect(-3, -3, 10, 6)
    if (s.returned) {
      // Gold deflect wing-streaks on parried dart
      c.fillStyle = '#ffe680'
      c.fillRect(-14, -7, 10, 2)
      c.fillRect(-14, 5, 10, 2)
    }
    c.restore()
  }
}

function telegraph(c: Context, e: Beast, t: number) {
  const { x, face, fraction: u } = e
  if (e.phase === 'wind' && e.attack !== 'spit') {
    const missile = e.attack === 'dart'
    if (e.attack === 'spin') {
      const tail = e.tail
      halo(c, tail.x, tail.y, 60, '#ff9c43d3')
      warn(c, e.x, 279, u)
    } else {
      const start = missile ? e.mouth : { x, y: floor - 4 }
      const end = missile ? e.aimY : floor - 4
      c.save()
      c.strokeStyle = missile ? '#ffd3fc' : '#ffdd9c'
      c.shadowColor = missile ? '#691c99' : '#862414'
      c.shadowBlur = 3
      c.lineWidth = 2.3
      c.setLineDash([6, 9])
      path(c, [
        [start.x, start.y],
        [e.target, end],
      ])
      c.stroke()
      c.setLineDash([])
      if (missile) {
        c.beginPath()
        c.arc(e.target, end, 20 - u * 11, 0, TAU)
        c.stroke()
      } else {
        const dx = e.target - 10 * face
        path(c, [
          [dx, end - 7],
          [e.target + 2 * face, end],
          [dx, end + 7],
        ])
        c.lineWidth = 4
        c.stroke()
      }
      c.restore()
    }
    const p = e.attack === 'tackle' ? e.shoulder : e.mouth
    halo(c, p.x, p.y, 48 + u * 15, missile ? '#d442ffce' : '#ff5e28a6')
    for (let i = 0; i < 11; i++) {
      const q = (t * 2 + i * 0.43) % 1,
        a = i * 2.29,
        r = (1 - q) * 58
      c.fillStyle = missile ? '#ffd0ff' : '#ffe8ae'
      c.fillRect(Math.round(p.x + r * cos(a)), Math.round(p.y + r * sin(a)), 3, 3)
    }
  }
}

function drawGroundShadow(c: Context, e: Beast, x: number) {
  if (e.flying) {
    const alt = Math.max(0, floor - (e.y + 22))
    const a = clamp(1 - alt / 220, 0.25, 1)
    ripple(c, x, floor + 1, 62 * (0.65 + 0.35 * a), '#071126', 0.36 * a)
    const touch = clamp(1 - alt / 18, 0, 1)
    if (touch > 0.01) ripple(c, x, floor + 1, 52, '#040b1c', 0.52 * touch)
    return
  }
  const lift = Math.max(0, floor - e.y)
  const sprawl = e.phase === 'down' ? clamp((e.fraction - 0.35) / 0.3, 0, 1) : 0
  if (e.boss) {
    const a = clamp(1 - lift / 145, 0.42, 1)
    const touch = clamp(1 - lift / 20, 0, 1)
    const bodyX = x * 0.74 + e.shoulder.x * 0.26
    const footX = x + (5 + sprawl * 12) * e.face
    ripple(c, bodyX, floor + 1, (124 + sprawl * 42) * a, '#071126', 0.44 * a)
    if (touch > 0.01) {
      ripple(c, footX, floor + 1, 62 + sprawl * 84, '#040b1c', 0.58 * touch)
      c.save()
      c.globalAlpha *= 0.68 * touch
      c.fillStyle = '#030816'
      const half = Math.round(44 + sprawl * 76)
      c.fillRect(Math.round(footX - half), floor, half * 2, 3)
      c.restore()
    }
    return
  }
  // Quadruped Jagras: hind stance near x - 14*face, forepaws near x + 56*face.
  const a = clamp(1 - lift / 115, 0.42, 1)
  const touch = clamp(1 - lift / 15, 0, 1)
  const centerX = x + 22 * e.face
  ripple(c, centerX, floor + 1, (76 + sprawl * 14) * a, '#071126', 0.43 * a)
  if (touch > 0.01) {
    if (sprawl > 0.4) {
      ripple(c, centerX, floor + 1, 72, '#040b1c', 0.56 * touch)
    } else {
      const hindX = x - 14 * e.face
      const foreX = x + 54 * e.face
      ripple(c, hindX, floor + 1, 24, '#040b1c', 0.54 * touch)
      ripple(c, foreX, floor + 1, 27, '#040b1c', 0.56 * touch)
      c.save()
      c.globalAlpha *= 0.64 * touch
      c.fillStyle = '#030816'
      c.fillRect(Math.round(hindX - 15), floor, 30, 2)
      c.fillRect(Math.round(foreX - 17), floor, 34, 2)
      c.restore()
    }
  }
}

function drawBeast(c: Context, art: Art, e: Beast, t: number, xf: BeastTransform) {
  if (!e.hp && e.age >= e.duration && !e.boss) return
  const s = sheets[e.kind]
  const frame = e.clock ? e.frame : frameOf(e.kind, 'idle', (t / (e.flying ? 0.41 : 1.3)) % 1)
  const x = Math.round(e.x + xf.ox),
    y = Math.round(e.y + xf.oy)
  c.save()
  if (!e.hp) c.globalAlpha = 1 - e.fraction * (e.boss ? 0.27 : 1)
  drawGroundShadow(c, e, x)
  if (e.phase === 'roar') halo(c, e.head.x, e.head.y, 130, '#ff7d4d66')
  c.save()
  c.translate(x, y)
  c.scale(e.face * xf.sx, xf.sy)
  c.imageSmoothingEnabled = false
  if (e.flash > 0) {
    // Crisp 2-beat impact flash: blinding white-gold frames -> sharp colored decay
    if (e.flash > 7) c.filter = 'brightness(3.0) contrast(1.15) saturate(0.45)'
    else if (e.flash > 4)
      c.filter =
        xf.flashKind === 'rupture'
          ? 'brightness(1.75) saturate(1.7) hue-rotate(-18deg)'
          : xf.flashKind === 'weak' || xf.flashKind === 'break' || xf.flashKind === 'slain'
            ? 'brightness(1.8) saturate(1.55)'
            : 'brightness(1.55) saturate(1.2)'
    else c.filter = 'brightness(1.22)'
  } else if (e.enraged) {
    const heat = 1.24 + 0.08 * sin(t * 9)
    c.filter = `saturate(${heat.toFixed(2)}) contrast(1.1)`
  }
  c.shadowColor = e.enraged && e.hp > 0 ? '#ff552455' : '#07112477'
  c.shadowBlur = e.enraged && e.hp > 0 ? 7 : 4
  c.shadowOffsetY = 3
  c.drawImage(
    art[e.kind],
    s.w * (frame % s.columns),
    s.h * Math.floor(frame / s.columns),
    s.w,
    s.h,
    -s.x,
    -s.y,
    s.w / s.ratio,
    s.h / s.ratio,
  )
  c.restore()
  if (e.hp && !e.boss) {
    const height = e.flying ? 148 : 108
    const ux = x - 30,
      uy = y - height
    if (e.hp < e.maxHp) {
      c.fillStyle = '#071326e0'
      c.fillRect(ux - 2, uy - 2, 64, 8)
      c.fillStyle = '#ffad6e'
      c.fillRect(ux, uy, Math.round((60 * e.hp) / e.maxHp), 4)
    }
  }
  if (e.phase === 'wind' && e.attack !== 'spit') {
    const origin = e.attack === 'tackle' ? e.shoulder : e.attack === 'spin' ? e.tail : e.mouth
    const radius = 5 + e.fraction * 12
    const tone = e.attack === 'dart' ? '#ffd3ff' : '#ffecac'
    halo(c, origin.x, origin.y, radius * 2.6, e.attack === 'dart' ? '#df7dffee' : '#ff5926cc')
    if (e.fraction > 0.72) {
      c.save()
      c.translate(origin.x, origin.y)
      c.rotate(t * 2)
      path(
        c,
        [
          [0, -radius * 1.44],
          [3, -3],
          [radius, 0],
          [3, 3],
          [0, radius * 1.44],
          [-3, 3],
          [-radius, 0],
          [-3, -3],
        ],
        true,
      )
      c.fillStyle = tone
      c.fill()
      c.restore()
    }
  }
  if (e.phase === 'break') {
    const p = e.boss ? e.head : { x, y: y - (e.flying ? 0 : 40) }
    c.fillStyle = '#fff39e'
    for (let i = 0; i < 3; i++) {
      const a = t * 6 + (i * TAU) / 3
      c.fillRect(p.x + 29 * cos(a), p.y - 54 + 5 * sin(a), 6, 6)
    }
  }
  c.restore()
}

function fighter(
  c: Context,
  art: Art,
  p: Hunter,
  f: Fight,
  t: number,
  movingFrame: number,
  hxf: HunterTransform,
) {
  const { action, guard, hurt, invincible } = f
  const fallen = f.life === 0
  const pose = fallen
    ? 72
    : hurt
      ? hurt > 16
        ? 142
        : 143
      : guard
        ? guard < 5
          ? 131
          : guard < 11
            ? 132
            : 133
        : action?.frame
  c.save()
  if (invincible && !fallen && Math.floor(invincible / 7) % 2 === 1) c.globalAlpha = 0.69
  if (f.poison && !fallen) halo(c, p.x, p.y - 24, 65, '#dd41ffae')
  if (f.dodging) halo(c, p.x, p.y - 17, 49, '#62fff799')
  if (pose === undefined) {
    if (hxf.ox || Math.abs(hxf.sx - 1) > 0.005) {
      c.save()
      c.translate(Math.round(p.x + hxf.ox), Math.round(p.y))
      c.scale(hxf.sx, hxf.sy)
      c.translate(-Math.round(p.x), -Math.round(p.y))
      hunter(c, art, p, t, movingFrame)
      c.restore()
    } else {
      hunter(c, art, p, t, movingFrame)
    }
  } else {
    if (p.grounded) ripple(c, p.x + hxf.ox, p.y + 2, 30, '#0b1a29b5')
    const behind = pose >= 134 && pose <= 139
    c.translate(Math.round(p.x + hxf.ox), Math.round(p.y))
    c.scale(1.375 * p.face * hxf.sx, 1.375 * hxf.sy)
    if (fallen) c.rotate(0.08)
    if (guard) halo(c, 21, -28, 35, f.perfect ? '#ffdd8999' : '#75ebff77')
    const layer = (image: HTMLImageElement) =>
      c.drawImage(image, 192 * (pose % 12), 152 * Math.floor(pose / 12), 192, 152, -80, -132, 192, 152)
    if (behind) layer(art.arcs)
    c.shadowColor = '#031023bb'
    c.shadowBlur = 5
    c.shadowOffsetY = 2
    if (hurt > 21 && !fallen) c.filter = 'brightness(1.7)'
    layer(art.strikes)
    c.shadowBlur = 0
    c.shadowOffsetY = 0
    if (!behind && !fallen) layer(art.arcs)
  }
  c.restore()
}

type Label = Point & { age: number; value: string; color: string; size: number }

export class BattleScene {
  private camera = new ArenaCamera()
  private vfx = new CombatVfx()
  private juice = new MotionJuice()
  private fight: Fight
  private lastHunter?: Hunter
  private ground: HTMLCanvasElement
  private reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  private shake = 0
  private hit = 0
  private labels: Label[] = []
  private idle = 0
  constructor(art: Art, f: Fight) {
    this.fight = f
    this.ground = shelf(art, f.isBoss)
  }

  signal(e: Signal) {
    this.vfx.signal(e)
    if (this.lastHunter) this.juice.signal(e, this.fight, this.lastHunter, this.reduced)
    const { type, x, y } = e
    const player = type === 'venom' || type === 'wound' || type === 'guard'
    if (type === 'wound') this.hit = 0.24
    if (e.amount !== undefined || type === 'parry' || type === 'break' || type === 'rupture') {
      const weak = type === 'weak'
      const value =
        type === 'parry'
          ? '反击'
          : type === 'rupture'
            ? '毒袋受损'
            : type === 'break'
              ? '失衡'
              : (player ? '−' : '') + e.amount
      const color =
        type === 'venom'
          ? '#ffd2ff'
          : type === 'parry'
            ? '#95fff3'
            : player
              ? '#ffac91'
              : weak || type === 'break'
                ? '#ffe485'
                : '#fffef1'
      const size = weak || type === 'parry' ? 28 : 22
      let labelY = y - (player ? 47 : type === 'break' ? 42 : 27)
      for (const existing of this.labels) {
        const other = existing.y - 90 * existing.age
        if (
          Math.abs(existing.x - x) < (value.length > 2 ? 90 : 44) &&
          Math.abs(labelY - other) < size + 5
        )
          labelY = other - size - 6
      }
      this.labels.push({
        x,
        y: labelY,
        value,
        color,
        size,
        age: 0,
      })
    }
    if (this.reduced) return
    if (type === 'wound' || type === 'parry' || type === 'slain' || type === 'rupture') this.shake = 6.2
    else if (type === 'weak' || type === 'break' || type === 'roar') this.shake = 4.2
    else if (type === 'cut') this.shake = Math.max(this.shake, 1.9)
  }

  draw(c: Context, art: Art, f: Fight, p: Hunter, dt: number, frame: number, effects: Effects) {
    this.fight = f
    this.lastHunter = p
    const cam = this.camera
    cam.track(f, p, dt)
    this.idle += dt
    const t = this.idle
    this.vfx.update(f, dt)
    this.juice.update(f, p, dt, this.reduced)
    cam.background(c, art, f, t)
    c.save()
    this.shake *= Math.exp(-dt * 18)
    cam.enter(
      c,
      {
        x: sin(t * 133) * this.shake + this.juice.kickX,
        y: cos(t * 84) * this.shake * 0.76 + this.juice.kickY,
      },
      1 + this.juice.zoomPunch,
    )
    c.drawImage(this.ground, -260, floor - 80)
    splashes(c, t, f.isBoss)
    this.juice.drawContrastDim(c)
    this.vfx.drawBack(c, f)
    for (const e of f.enemies) telegraph(c, e, t)
    const boss = f.boss
    if (
      boss?.attack === 'spit' &&
      (boss.phase === 'wind' || (boss.phase === 'strike' && boss.age < exhaleTick))
    ) {
      warnVenomSweep(c, boss, boss.phase === 'wind' ? boss.fraction : 1, t)
    }
    for (const fog of f.mist) warnVenomDrift(c, fog)
    this.juice.drawBeastGhosts(c, art)
    for (const e of f.enemies) {
      const xf = this.juice.beastTransform(e, f, t, this.reduced)
      drawBeast(c, art, e, t, xf)
      if (xf.predatorGlint > 0.04) this.juice.drawPredatorGlint(c, e, xf.predatorGlint)
    }
    this.vfx.drawFront(c, f, t)
    venom(c, art, f, t)
    this.juice.drawHunterGhosts(c, art)
    fighter(c, art, p, f, t, frame, this.juice.hunterTransform(f, t, this.reduced))
    effects.draw(c, dt)
    c.textAlign = 'center'
    c.lineJoin = 'round'
    for (const v of this.labels) {
      const u = v.age / 0.67
      c.globalAlpha = clamp(3 - 3 * u, 0, 1)
      c.fillStyle = v.color
      c.strokeStyle = '#11132b'
      c.lineWidth = 4
      c.font =
        '900 ' + Math.round(v.size * (1 + Math.max(0, 0.28 - u))) + 'px "Microsoft YaHei UI", sans-serif'
      const y = Math.round(v.y - 61 * u + 13 * u * u)
      c.strokeText(v.value, v.x, y)
      c.fillText(v.value, v.x, y)
      v.age += dt
    }
    this.labels = this.labels.filter((v) => v.age < 0.67)
    c.restore()
    this.juice.drawScreenRim(c)
    if (this.hit > 0) {
      this.hit = Math.max(0, this.hit - dt)
      const g = c.createRadialGradient(640, 360, 200, 640, 360, 731)
      g.addColorStop(0, '#e7254100')
      g.addColorStop(1, '#e72541a1')
      c.globalAlpha = this.hit * 3
      c.fillStyle = g
      c.fillRect(0, 0, 1280, 720)
      c.globalAlpha = 1
    }
  }
}
