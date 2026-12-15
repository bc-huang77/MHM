import { tau, mix, sat, cos, sin, hypot } from './mesh.mjs'

export const sides = [-1, 1]

// A foot spends half a step planted. Solve the elbow or knee from the foot and socket,
// bending the foreleg backward and the hindleg forward.
export function stride(angle, span, lift, stretch = 0) {
  const f = (((angle / tau) % 1) + 1) % 1
  const x = f < 0.5 ? 1 - 4 * f : -cos((f - 0.5) * tau)
  return [span * x, f < 0.5 ? 0 : lift * sin((f - 0.5) * tau), stretch * sin(angle)]
}
export function knee(a, b, l1, l2, sign) {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    d = hypot(x, y) || 1
  const u = sat((l1 * l1 - l2 * l2 + d * d) / (2 * d * d))
  const v = (Math.sqrt(Math.max(0, l1 * l1 - u * u * d * d)) * sign) / d
  return [a[0] + x * u - y * v, a[1] + y * u + x * v, mix(a[2], b[2], 0.52)]
}
