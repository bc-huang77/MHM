import { TAU } from '../core/math.ts'
import type { Signal } from '../core/trial.ts'
import type { Context } from './assets.ts'

type Spark = {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  t: number
  tint: string
  size: number
  gravity: number
}
export class Effects {
  private sparks: Spark[] = []
  emit(e: Signal) {
    if (['swingBlade', 'swingShield', 'snap', 'screech', 'wave'].includes(e.type)) return
    const dust = ['land', 'jump', 'slide', 'slope', 'roll', 'wall', 'vault', 'kick', 'mantle'].includes(
      e.type,
    )
    const hot = e.type === 'fall' || e.type === 'hit' || e.type === 'wound'
    const amber = ['win', 'amber', 'spring', 'weak', 'break', 'cut', 'slain'].includes(e.type)
    const purple = e.type === 'venom' || e.type === 'burst'
    const count = e.type === 'win' ? 65 : hot || amber ? 21 : dust ? 8 : 12
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * (dust ? Math.PI : TAU)
      const power = (dust ? 120 : e.type === 'win' ? 460 : 275) * (0.22 + Math.random() * 0.78)
      this.sparks.push({
        x: e.x,
        y: e.type === 'win' ? e.y - 62 : e.y,
        vx: Math.cos(theta) * power,
        vy: -Math.sin(theta) * power,
        life: (0.27 + Math.random() * 0.24) * (e.type === 'win' ? 2 : dust ? 0.6 : 1),
        t: 0,
        tint: purple ? '#f882ff' : hot ? '#ff6d47' : amber ? '#ffe580' : dust ? '#a4eaff' : '#6bffff',
        size: 1.7 + Math.random() * 3.2,
        gravity: dust ? 550 : 230,
      })
    }
  }
  draw(c: Context, dt: number) {
    c.save()
    for (const v of this.sparks) {
      v.t += dt
      v.vy += v.gravity * dt
      v.x += v.vx * dt
      v.y += v.vy * dt
      v.vx *= Math.exp(-dt * 2.4)
      c.globalAlpha = Math.max(0, 1 - v.t / v.life)
      c.fillStyle = v.tint
      const size = Math.ceil(v.size)
      c.fillRect(Math.round(v.x), Math.round(v.y), size, size)
    }
    c.restore()
    this.sparks = this.sparks.filter((v) => v.t < v.life)
  }
}
