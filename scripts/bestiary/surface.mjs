import { readFileSync } from 'node:fs'
import { add, sub, blend, cos, sin, tau, mix, min, rotate, sat, tint } from './mesh.mjs'

// Sample the user's reference in its original pixel coordinates. Tinting leaves enough
// local contrast for the far limbs and the cooler light in the combat rooms.
export function swatch(name) {
  let pixels
  return ([x, y], base, amount = 0.71) => {
    pixels ??= readFileSync('artifacts/combat/reference/' + name + '.rgb')
    const i = 3 * (Math.floor(x / 4) + 1200 * Math.floor(y / 4))
    const r = pixels[i],
      g = pixels[i + 1],
      b = pixels[i + 2]
    if (r === undefined || (r > 213 && g > 207 && b > 199)) return base
    const rgb =
      (min(255, Math.round(r * 1.21)) << 16) |
      (min(255, Math.round(g * 1.13)) << 8) |
      min(255, Math.round(b * 1.08))
    return tint(base, rgb, amount)
  }
}

// A station is [axis, low, high, depth radius, depth center]. Interpolate the
// measurements along the spine for the body and tail, along gravity for the legs and throat.
export const sections = (world) =>
  function loft(m, axis, stations, bone, paint, sides = 22, steps = 2) {
    const point = (u, v) => {
      const a = u * (stations.length - 1),
        i = min(stations.length - 2, Math.floor(a))
      const [s, lo, hi, r, z] = blend(stations[i], stations[i + 1], a - i)
      const p = mix(lo, hi, 0.5 - 0.5 * cos(tau * v))
      const w = (z || 0) + sin(tau * v) * r
      return axis === 'x' ? [s, p, w] : [p, s, w]
    }
    m.grid(
      (stations.length - 1) * steps,
      sides,
      (u, v) => bone(world(point(u, v))),
      (u, v) => paint(point(u, v), u, v),
    )
  }

export function limb(from, to, start, end) {
  const angle = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0])
  const a = angle(start, end) - angle(from, to)
  return (q) => {
    const u = sat((from[1] - q[1]) / (from[1] - to[1]))
    return add(blend(start, end, u), rotate(sub(q, blend(from, to, u)), a))
  }
}
