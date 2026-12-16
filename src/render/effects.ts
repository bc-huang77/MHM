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
  streak?: boolean
}
export class Effects {
  private sparks: Spark[] = []
  emit(e: Signal) {
    if (
      ['swingBlade', 'swingShield', 'snap', 'screech', 'wave', 'spiritGlint', 'auraDown'].includes(e.type)
    )
      return
    const dust = ['land', 'jump', 'slide', 'slope', 'roll', 'wall', 'vault', 'kick', 'mantle'].includes(
      e.type,
    )
    const hot = e.type === 'fall' || e.type === 'hit' || e.type === 'wound'
    const amber = ['win', 'amber', 'spring', 'weak', 'break', 'cut', 'slain'].includes(e.type)
    const purple = e.type === 'venom' || e.type === 'burst' || e.type === 'rupture'
    const parry = e.type === 'parry' || e.type === 'guard' || e.type === 'spiritParry'
    const aura = e.type === 'auraUp'
    const combat = [
      'cut',
      'weak',
      'break',
      'slain',
      'parry',
      'spiritParry',
      'auraUp',
      'guard',
      'rupture',
      'wound',
    ].includes(e.type)
    const count =
      e.type === 'win'
        ? 65
        : e.type === 'weak' || e.type === 'rupture' || e.type === 'spiritParry'
          ? 24
          : hot || amber || parry || aura
            ? 18
            : dust
              ? 8
              : 12
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * (dust ? Math.PI : TAU)
      const power =
        (dust ? 120 : e.type === 'win' ? 460 : combat ? 330 : 275) * (0.24 + Math.random() * 0.76)
      const tint =
        e.type === 'parry' || e.type === 'spiritParry'
          ? i % 2
            ? '#8efffa'
            : '#ffe680'
          : aura
            ? e.amount === 3
              ? i % 3 === 0
                ? '#fff0cc'
                : i % 2
                  ? '#ff5230'
                  : '#c4142c'
              : e.amount === 2
                ? i % 2
                  ? '#fff5b0'
                  : '#ffb838'
                : i % 2
                  ? '#ffffff'
                  : '#7ee8ff'
            : e.type === 'guard'
              ? '#a4f8ff'
              : e.type === 'rupture'
                ? i % 3 === 0
                  ? '#ffe480'
                  : '#f882ff'
                : purple
                  ? '#f882ff'
                  : hot
                    ? '#ff6d47'
                    : amber
                      ? i % 3 === 0 && combat
                        ? '#fffbe6'
                        : '#ffe580'
                      : dust
                        ? '#a4eaff'
                        : '#6bffff'
      this.sparks.push({
        x: e.x,
        y: e.type === 'win' ? e.y - 62 : e.y,
        vx: Math.cos(theta) * power,
        vy: -Math.sin(theta) * power,
        life: (0.24 + Math.random() * 0.22) * (e.type === 'win' ? 2 : dust ? 0.6 : 1),
        t: 0,
        tint,
        size: (combat ? 2 : 1.7) + Math.random() * (combat ? 2.6 : 3.2),
        gravity: dust ? 550 : combat ? 290 : 230,
        streak: combat,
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
      const a = Math.max(0, 1 - v.t / v.life)
      c.globalAlpha = a
      if (v.streak) {
        const spd = Math.hypot(v.vx, v.vy) || 1
        const len = Math.max(3, Math.min(12, spd * 0.032)) * a
        c.strokeStyle = v.tint
        c.lineWidth = Math.max(1.5, Math.min(3, v.size * 0.65))
        c.beginPath()
        c.moveTo(Math.round(v.x), Math.round(v.y))
        c.lineTo(Math.round(v.x - (v.vx / spd) * len), Math.round(v.y - (v.vy / spd) * len))
        c.stroke()
      } else {
        c.fillStyle = v.tint
        const size = Math.ceil(v.size)
        c.fillRect(Math.round(v.x), Math.round(v.y), size, size)
      }
    }
    c.restore()
    this.sparks = this.sparks.filter((v) => v.t < v.life)
  }
}
