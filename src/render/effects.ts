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
    const dust = ['land', 'jump', 'slide', 'slope', 'roll', 'wall', 'vault', 'kick', 'mantle'].includes(
      e.type,
    )
    const hot = e.type === 'fall' || e.type === 'hit'
    const amber = ['win', 'amber', 'spring'].includes(e.type)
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
        tint: hot ? '#ff6d47' : amber ? '#ffe580' : dust ? '#fff2c9' : '#6bffff',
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
      c.beginPath()
      c.ellipse(v.x, v.y, v.size, v.size * 0.57, v.t * 12, 0, TAU)
      c.fill()
    }
    c.restore()
    this.sparks = this.sparks.filter((v) => v.t < v.life)
  }
}
