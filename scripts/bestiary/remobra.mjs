// EMS 019. The two plates describe an extended specimen. In the air the spine
// curls down and forward in a C while the wing roots support the thorax.
import {
  Mesh,
  add,
  offset,
  rotate,
  turn,
  blend,
  mix,
  PI,
  tau,
  sin,
  cos,
  max,
  smooth,
  tint,
} from './mesh.mjs'
import { swatch } from './surface.mjs'
import { sides } from './anatomy.mjs'

const dorsal = swatch('ems019-detail')
const side = swatch('ems019-orthographic')
const blue = 0x1d4b6c,
  edge = 0x4791a3,
  ink = 0x151f36,
  red = 0xa22343,
  buff = 0xb69a5e

// Leading and trailing edges of one wing from the dorsal reference, measured from the spine.
const sail = [
  [88, 1355, 1607],
  [182, 1329, 1637],
  [310, 1278, 1687],
  [480, 1207, 1754],
  [681, 1133, 1854],
  [813, 1124, 1924],
  [933, 1133, 1922],
  [1088, 1093, 1882],
  [1248, 1111, 1855],
  [1396, 1122, 1799],
  [1590, 1173, 1721],
  [1790, 1246, 1620],
  [1999, 1345, 1511],
  [2112, 1396, 1440],
  [2192, 1451, 1451],
]
function wing(m, d, phase, fold) {
  const local = phase + (d < 0 ? 0.13 : 0)
  const palm = (u, v) => {
    const index = Math.min(sail.length - 2, Math.floor(u))
    const [z, a, b] = blend(sail[index], sail[index + 1], u - index)
    return [z, mix(a, b, v)]
  }
  function skin(u, v) {
    const [z, x] = palm(u, v),
      s = z / 2192
    const sweep = -17 * s - 9 * s * cos(local) - 10 * s * v
    const camber = (1 - v) * 5 * sin(PI * s) + v * 8 * cos(local + s * 1.8)
    const r = 0.079 * z
    // The outer wrist changes direction later than the upper arm.
    const angle = 0.075 + 0.82 * sin(local - s * 0.79) - 0.23 * v * cos(local) + 0.14 * (1 - s)
    const y = r * sin(angle) + 7 * sin(PI * s) + camber
    const height = mix(y, 16 * sin(PI * s) + 8 - 8 * v, fold)
    const depth = mix(r * cos(angle), 9 + 23 * sin(PI * s), fold)
    return [mix((1482 - x) * 0.081 + sweep, -r * 0.82 + 13 * (1 - v), fold), height, d * depth]
  }
  const leading = []
  for (let i = 0; i < sail.length; i++) leading.push([...skin(i, 0), max(0.36, 3.8 - i * 0.24)])
  m.grid(
    56,
    19,
    (u, v) => skin(u * 14, v),
    (u, v) => {
      const [z, x] = palm(u * 14, v)
      const paint = dorsal([2400 + d * z, x], blue, 0.84)
      const vein = paint >> 16 > (paint & 255) * 0.79
      const surface = vein ? tint(paint, red, 0.51) : tint(paint, blue, 0.44)
      const lining = tint(buff, 0x5b3832, v * 0.89)
      const underside = smooth((sin(local - 0.6 * u) * d + 0.13) * 1.3)
      return v > 0.935 ? tint(surface, ink, 0.56) : tint(surface, lining, underside * (1 - fold) * 0.82)
    },
  )
  m.tube(leading, (u, v, i) => (i % 3 === 0 && v < 0.45 ? 0xd4ab5e : blue), 9)
  const wrist = skin(5, 0)
  m.thorn(wrist, offset(wrist, 6, 2, d * 3), offset(wrist, 9, -3, d * 8), 2.5, ink, red)
  for (let i = 2; i < 10; i++) {
    const p = skin(i + 0.36, 0)
    m.oval(offset(p, 1.6, 1, 0), [1.15, 1.2, 1.3], 0xffc05f, 0, 6)
  }
}

function body(m, phase, lunge, aim, droop, fold) {
  const spine = []
  let p = [0, 0, 0]
  for (let i = 0; i <= 31; i++) {
    const s = i / 31,
      f = smooth(s * 4)
    const curl = 3.6 * s ** 0.87 + 0.14 * sin(phase - s * 5) * f + 0.1 * cos(phase) * s
    const a = PI + mix(curl - 0.11 - 0.47 * lunge, 0.055 + 0.13 * sin(s * 6), fold)
    if (i) p = offset(p, 4.82 * cos(a), 4.82 * sin(a), 1.4 * sin(phase * 0.74 + s * 5) * f)
    const r = (1 - s) ** 1.2 * 6.5 + 6.6 * (1 - smooth(s * 3.3)) + 1.4
    spine.push([...p, i === 31 ? 0 : r])
  }
  m.tube(
    spine,
    (s, v, i) => {
      const belly = cos(tau * v) > 0.21
      if (s > 0.79) return i % 2 ? 0x676074 : 0x897b80
      if (belly) return tint(buff, 0xecc98b, 0.53)
      if (i % 2 === 0 && v < 0.76) return tint(blue, red, 0.54)
      return blue
    },
    14,
  )
  for (const d of sides) {
    // Hind feet curl under the belly, separately from the wing spurs.
    const root = offset(spine[3], 0, 0, d * 6)
    const knee = offset(root, 6 + 3 * sin(phase), -11 + 4 * fold, d * 4)
    const hock = offset(knee, -9 + 3 * fold, -2, d * 2)
    const palm = offset(hock, 4 + 7 * sin(phase - 0.4), -12 + 9 * fold, d * 2)
    m.tube(
      [
        [...root, 7],
        [...knee, 4.5],
        [...hock, 2.4],
        [...palm, 1.8],
      ],
      (s, v) => (v < 0.3 ? buff : ink),
      8,
    )
    for (let j = -1; j <= 1; j++) {
      const end = offset(palm, 5 + j * 2, -5, j * 3)
      m.thorn(palm, offset(end, -3, -1), end, 1.35, buff, ink)
    }
  }
  // Lift the neck before discharge. The downward pitch exposes the jaw, not the whole torso.
  const neck = []
  for (let i = 0; i <= 15; i++) {
    const s = i / 15
    const x = 51 * s + 6 * lunge * s - 11 * aim * s
    const y =
      4 * sin(s * PI) - s * s * (18 + 13 * lunge + droop) + aim * 17 * s + sin(phase - s * 2) * 3 * s
    const z = 4 * sin(s * PI + phase)
    neck.push([x, y * (1 - fold * 0.86), z, 5.3 + 6.6 * (1 - s) ** 3 + 1.3 * s * s])
  }
  m.tube(neck, (s, v, i) => (cos(tau * v) < -0.29 ? buff : i % 2 ? blue : tint(blue, red, 0.55)), 14)
  for (let i = 3; i < 12; i += 2) {
    for (const d of sides)
      m.oval(offset(neck[i], 0, -1, d * neck[i][3]), [1.25, 1.1, 1.1], 0xfcc862, 0, 6)
  }
  const hinge = neck.at(-1).slice(0, 3),
    pitch = -0.2 - lunge * 0.24 + aim * 0.22
  m.joint(hinge, pitch, () => {
    m.tube(
      [
        [-6, 1, 0, 3],
        [1, 0, 0, 7.5, 8],
        [9, 1, 0, 8.3, 8],
        [17, 0, 0, 6.4, 6],
        [26, -2, 0, 3.8, 4.6],
        [28, -2, 0, 0],
      ],
      (s, v) => {
        const c = side([3518 + 286 * s, 1201 - 60 * cos(v * tau)], blue, 0.5)
        return cos(tau * v) < -0.71 ? 0x671f3a : tint(c, blue, 0.37)
      },
      14,
    )
    m.joint([0, -4, 0], -0.23 - 0.49 * lunge - 0.1 * aim, () => {
      m.tube(
        [
          [-3, 0, 0, 0],
          [3, -2, 0, 4.5, 7],
          [15, -2, 0, 2.7, 5],
          [26, -2, 0, 0.3],
        ],
        (s, v) => (cos(tau * v) > 0.54 ? 0xb86179 : 0xe1c48b),
        10,
      )
    })
    for (const d of sides) {
      m.thorn([9, 4, d * 7], [16, 7, d * 6], [20, 4, d * 4], 1.4, edge, blue)
      m.thorn([18, -3, d * 4], [18, -5, d * 4], [17, -8, d * 4], 1.2, 0xfff6d6)
      m.oval([13, 0.6, d * 6.9], [3.1, 2.4, 1.7], ink, -0.2, 8)
      m.oval([13, 0.6, d * 8], [2.1, 1.7, 1.3], 0x1ff722f, -0.2, 8)
      m.oval([13, 1, d * 9], [0.78, 1.26, 0.72], 0x1ffff79, 0, 6)
    }
  })
  return {
    head: add(hinge, rotate([12, 0, 0], pitch)),
    mouth: add(hinge, rotate([26, -6 - 5 * lunge, 0], pitch)),
    tail: spine[19],
  }
}

export function remobra(clip, t) {
  const m = new Mesh()
  const u = smooth(t)
  const phase =
    clip === 'idle'
      ? tau * t + 2
      : clip === 'crouch'
        ? tau * t + PI / 2
        : clip === 'spit'
          ? PI / 2 + PI * t
          : clip === 'settle'
            ? PI * 1.5 + PI * 1.5 * t
            : PI
  const aim = clip === 'crouch' ? u : clip === 'spit' ? 1 - smooth(t * 3) : 0
  const thrust = clip === 'spit' ? smooth(t * 3) : clip === 'settle' ? 1 - u : 0
  const fold =
    clip === 'down'
      ? smooth(t * 2.4)
      : clip === 'stagger'
        ? smooth(t * 3.7) * (1 - smooth((t - 0.68) * 3.125))
        : 0
  const yaw = 0.36 + 0.044 * sin(phase)
  let points
  m.joint(
    [0, 0, 0],
    0,
    () => {
      for (const d of sides) wing(m, d, phase, fold)
      points = body(m, phase, thrust, aim, 4 * cos(phase), fold)
    },
    yaw,
  )
  const marker = (v) => {
    const [x, y, z] = turn(v, yaw)
    return [Math.round(x), Math.round(y - 0.052 * z)]
  }
  return { mesh: m, markers: [...marker(points.head), ...marker(points.mouth), ...marker(points.tail)] }
}
