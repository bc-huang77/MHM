import { approach, clamp, TAU, type Box, type Point } from '../core/math.ts'
import { DT, VIEW } from '../character/tuning.ts'
import type { Hunter } from '../character/hunter.ts'
import type { Signal } from '../core/trial.ts'
import { floor } from '../levels/arenas.ts'
import { frameOf, type Species, type Clip } from './atlas.ts'
import { wroggiPoints } from './wroggi-points.ts'
import { remobraPoints } from './remobra-points.ts'
import { jagrasPoints } from './jagras-points.ts'

export const species = {
  jagras: { name: '贼龙', hp: 49, speed: 147, range: 295, stride: 186 },
  remobra: { name: '翼蛇龙', hp: 37, speed: 151, range: 564, stride: 0 },
  wroggi: { name: '毒狗龙王', hp: 660, speed: 183, range: 517, stride: 305 },
}
const markers = { wroggi: wroggiPoints, remobra: remobraPoints, jagras: jagrasPoints }

// Ticks at 120 Hz. The attack locks the aim at the beginning of anticipation.
export const attacks = {
  bite: { name: '扑咬', wind: 67, strike: 48, rest: 112, power: 13 },
  dart: { name: '毒弹', wind: 93, strike: 44, rest: 139, power: 10 },
  pounce: { name: '前扑', wind: 88, strike: 62, rest: 110, power: 21 },
  tackle: { name: '侧撞', wind: 62, strike: 65, rest: 102, power: 23 },
  spin: { name: '甩尾', wind: 75, strike: 72, rest: 104, power: 19 },
  spit: { name: '喷毒', wind: 153, strike: 88, rest: 60, power: 13 },
}
export const exhaleTick = 22
export const dartTick = 17
export const breakPoint = 152
type Attack = keyof typeof attacks
type Phase = 'chase' | 'wind' | 'strike' | 'rest' | 'break' | 'roar' | 'down' | 'pivot'
const ease = (u: number) => u * u * (3 - 2 * u)
const box = (x: number, y: number, w: number, h: number): Box => ({ x: x - w / 2, y: y - h / 2, w, h })
const bridge = (a: Point, b: Point, pad: number) =>
  box((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(a.x - b.x) + pad, Math.abs(a.y - b.y) + pad)

export class Beast {
  readonly kind: Species
  readonly maxHp: number
  hp: number
  x: number
  y: number
  face: number
  phase: Phase = 'chase'
  attack: Attack
  age = 0
  duration: number
  clock = 0
  flash = 0
  stagger = 0
  headDamage = 0
  enraged = false
  connected = false
  target = 0
  aimY = floor - 36
  origin: Point
  private distance = 0
  private cycle = 0
  private moving = false
  private cooldown = 0
  private poise = 0
  private turnWait = 0

  constructor(kind: Species, x: number, delay: number, face = -1) {
    this.kind = kind
    this.x = x
    this.face = face
    this.maxHp = this.hp = species[kind].hp
    this.duration = delay
    this.y = this.flying ? floor - 181 : floor
    this.origin = { x, y: this.y }
    this.attack = this.boss ? 'spit' : this.flying ? 'dart' : 'bite'
  }
  get boss() {
    return this.kind === 'wroggi'
  }
  get flying() {
    return this.kind === 'remobra'
  }
  get weakened() {
    return this.headDamage >= breakPoint
  }
  get fraction() {
    return clamp(this.age / this.duration, 0, 1)
  }
  get frame() {
    let clip: Clip,
      u = this.fraction
    switch (this.phase) {
      case 'chase':
        if (this.moving && !this.flying) {
          clip = 'run'
          u = (this.distance / species[this.kind].stride) % 1
        } else {
          clip = 'idle'
          u = (this.clock / (this.flying ? 62 : 173)) % 1
        }
        break
      case 'pivot':
        clip = 'pivot'
        break
      case 'wind':
        clip =
          this.attack === 'spit'
            ? 'inhale'
            : this.attack === 'spin'
              ? 'coil'
              : this.attack === 'tackle'
                ? 'brace'
                : 'crouch'
        if (!this.flying && this.attack !== 'spit') u = Math.min(1, u * 1.26)
        break
      case 'strike':
        clip =
          this.attack === 'spit' || this.flying
            ? 'spit'
            : this.attack === 'spin'
              ? 'spin'
              : this.attack === 'tackle'
                ? 'tackle'
                : 'pounce'
        break
      case 'rest':
        clip = this.flying || this.attack === 'bite' || this.attack === 'pounce' ? 'settle' : 'idle'
        if (!this.flying && clip === 'settle') u = Math.min(1, u * 2.15)
        break
      case 'roar':
        clip = 'roar'
        break
      case 'break':
        clip = 'stagger'
        if (this.flying)
          u = this.age < 28 ? (0.5 * this.age) / 28 : 0.5 + 0.5 * clamp((u - 0.64) / 0.36, 0, 1)
        break
      case 'down':
        clip = 'down'
        if (this.flying) u = Math.max(u, clamp((this.origin.y - floor + 143) / 220, 0, 0.55))
        break
    }
    return frameOf(this.kind, clip, u)
  }
  private point(i: number): Point {
    const p: readonly number[] = markers[this.kind][this.frame]
    return { x: this.x + p[i] * this.face, y: this.y - p[i + 1] }
  }
  get head() {
    return this.point(0)
  }
  get mouth() {
    return this.point(2)
  }
  get tail() {
    return this.point(4)
  }
  get shoulder() {
    return this.point(6)
  }
  get pressure() {
    return this.boss ? wroggiPoints[this.frame][12] / 100 : 0
  }

  get volumes(): Box[] {
    const { x, y, head, mouth } = this
    if (this.flying) return [box(x, y + 2, 83, 47), bridge(head, mouth, 29), bridge(this, this.tail, 15)]
    if (!this.boss)
      return [
        bridge(head, mouth, 38),
        box(x + this.face * 5, y - 39, 136, 59),
        box(x - this.face * 80, y - 31, 63, 22),
      ]
    const pelvis = this.point(10),
      mid = this.point(8)
    return [
      bridge(head, mouth, 58),
      bridge(this.shoulder, head, 34),
      box(this.shoulder.x, this.shoulder.y, 84, 80),
      box(pelvis.x, (pelvis.y + y) / 2, 95, y - pelvis.y + 32),
      bridge(pelvis, mid, 28),
      bridge(mid, this.tail, 12),
    ]
  }
  get danger(): Box | undefined {
    if (this.phase !== 'strike' || this.connected) return
    const { x, y, fraction: u } = this
    switch (this.attack) {
      case 'spit':
      case 'dart':
        return
      case 'bite':
        if (u > 0.13 && u < 0.92) return bridge(this.head, this.mouth, 37)
        break
      case 'pounce':
        if (u > 0.17 && u < 0.93) return bridge(this.head, this.mouth, 57)
        break
      case 'tackle':
        if (u > 0.12 && u < 0.65) return box(this.shoulder.x, y - 47, 108, 76)
        break
      case 'spin': {
        if (u < 0.34 || u > 0.7) return
        const tail = this.tail
        return box((x + tail.x) / 2, y - 54, Math.abs(tail.x - x) + 33, 34)
      }
    }
    return
  }
  private begin(phase: Phase, duration: number) {
    this.phase = phase
    this.age = 0
    this.duration = duration
    this.origin = { x: this.x, y: this.y }
  }

  private choose(gap: number): Attack {
    if (this.flying) return 'dart'
    if (!this.boss) return 'bite'
    if (this.cycle % 4 === 0) return 'spit'
    if (gap > 337) return 'pounce'
    if (this.cycle % 4 === 1) return gap < 212 ? 'spin' : 'tackle'
    if (this.cycle % 4 === 2) return this.attack === 'tackle' ? 'spin' : 'tackle'
    return gap < 122 ? 'spin' : 'pounce'
  }

  private stalk(p: Hunter, events: Signal[]) {
    const { speed, range } = species[this.kind]
    const dx = p.x - this.x,
      gap = Math.abs(dx)
    this.moving = false
    if (gap > 8 && Math.sign(dx) !== this.face) {
      if (this.boss) {
        this.turnWait = Math.max(4, this.duration - this.age)
        this.begin('pivot', 31)
        return
      }
      this.face = Math.sign(dx)
    }
    if (this.flying) {
      this.y = approach(this.y, floor - 181 - 15 * Math.sin((this.clock * TAU) / 151), 2.5)
    }
    if (gap > range || this.age < this.duration) {
      // Remobra backs off, but more slowly than the hunter can run. It holds still to fire.
      const desired = this.flying ? 336 : this.boss ? 201 : 142
      const delta =
        gap > desired
          ? Math.min(gap - desired, speed * DT * (this.enraged ? 1.29 : 1))
          : this.flying && gap < 171
            ? -77 * DT
            : 0
      const margin = this.boss ? 159 : 87
      const next = clamp(this.x + delta * this.face, margin, VIEW.w - margin)
      this.distance += Math.abs(next - this.x)
      this.moving = next !== this.x
      this.x = next
      return
    }
    this.attack = this.choose(gap)
    this.cycle++
    this.aimY = clamp(p.y - 38, floor - 320, floor - 30)
    if (this.attack === 'spit') {
      // Breath flows forward from the muzzle. A hunter who already got behind the head is safe.
      this.target = clamp(this.x + this.face * clamp(gap, 294, 500), 54, VIEW.w - 54)
    } else if (this.flying) this.target = p.x
    else {
      const reach = this.attack === 'bite' ? 266 : this.attack === 'tackle' ? 278 : 449
      const margin = this.boss ? 161 : 85
      this.target = clamp(this.x + this.face * Math.min(reach, gap + 35), margin, VIEW.w - margin)
    }
    this.begin('wind', Math.round(attacks[this.attack].wind * (this.enraged ? 0.82 : 1)))
    events.push({ type: this.flying ? 'screech' : 'snap', ...this.head })
  }

  update(p: Hunter, events: Signal[]) {
    this.age++
    this.clock++
    if (this.flash > 0) this.flash--
    if (this.poise > 0) this.poise--
    if (this.cooldown > 0) this.cooldown--
    else this.stagger = Math.max(0, this.stagger - 0.09)
    const { fraction: u, origin: o } = this
    switch (this.phase) {
      case 'chase':
        this.stalk(p, events)
        break
      case 'pivot':
        if (this.age >= this.duration) {
          this.face = -this.face
          this.begin('chase', this.turnWait)
        }
        break
      case 'wind':
        if (this.flying) this.y = o.y - 13 * ease(u)
        if (this.age >= this.duration) {
          this.connected = false
          this.begin('strike', attacks[this.attack].strike)
        }
        break
      case 'strike': {
        if (this.flying) this.y = o.y + 41 * ease(u)
        if (this.attack === 'bite' || this.attack === 'pounce' || this.attack === 'tackle') {
          const v = this.attack === 'tackle' ? clamp((u - 0.04) / 0.65, 0, 1) : u
          this.x = o.x + (this.target - o.x) * ease(v)
          const height = this.attack === 'bite' ? 19 : this.attack === 'tackle' ? 5 : 27
          this.y = floor - 4 * v * (1 - v) * height
        }
        if (this.age >= this.duration)
          this.begin('rest', Math.round(attacks[this.attack].rest * (this.enraged ? 0.78 : 1)))
        break
      }
      case 'rest':
        if (this.flying) this.y = o.y + 21 * Math.sin(Math.PI * u) - (o.y - floor + 181) * ease(u)
        if (this.age >= this.duration) this.begin('chase', this.flying ? 107 : this.enraged ? 23 : 47)
        break
      case 'break':
      case 'down': {
        if (this.flying) {
          this.y = approach(this.y, floor - 22, 7)
          if (this.phase === 'break' && u > 0.61) this.y = floor - 22 - 159 * ease((u - 0.61) / 0.39)
        } else this.y = approach(this.y, floor, 5)
        if (this.age >= this.duration && this.phase !== 'down') this.begin('chase', 46)
        break
      }
      case 'roar':
        if (this.age >= this.duration) this.begin('chase', 24)
        break
    }
    if (this.flying) this.y = Math.min(this.y, floor - remobraPoints[this.frame][6])
    if (
      this.boss &&
      !this.enraged &&
      this.hp > 0 &&
      this.hp <= this.maxHp / 2 &&
      this.phase === 'chase'
    ) {
      this.enraged = true
      this.stagger = 0
      this.cycle = 0
      this.begin('roar', 116)
      events.push({ type: 'roar', ...this.head })
    }
  }

  hurt(power: number, stagger: number, events: Signal[], weak = false) {
    this.hp = Math.max(0, this.hp - power)
    this.flash = 10
    this.cooldown = 134
    if (weak && !this.weakened) {
      this.headDamage += power
      if (this.weakened && this.hp) events.push({ type: 'rupture', ...this.head })
    }
    if (!this.poise && this.phase !== 'roar' && this.phase !== 'break') this.stagger += stagger
    if (!this.hp) {
      this.begin('down', this.boss ? 88 : 55)
      events.push({ type: 'slain', x: this.x, y: this.y - (this.boss ? 80 : 30) })
    } else if (this.stagger >= (this.boss ? 105 : this.flying ? 12 : 18)) {
      this.stagger = 0
      this.begin('break', this.boss ? 178 : this.flying ? 158 : 74)
      this.poise = this.duration + (this.boss ? 175 : 35)
      events.push({ type: 'break', x: this.x, y: this.y - (this.boss ? 146 : 69) })
    }
  }
}
