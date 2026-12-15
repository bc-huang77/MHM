// EMS 049 · striped dorsum, blue gular fold, four planted feet and a low, forward-reaching bite.
import {
  Mesh,
  sin,
  cos,
  PI,
  tau,
  add,
  sub,
  offset,
  rotate,
  blend,
  mix,
  max,
  sat,
  smooth,
  tint,
} from './mesh.mjs'
import { knee, sides, stride } from './anatomy.mjs'
import { swatch, sections, limb } from './surface.mjs'

const scale = 0.054
const world = ([x, y, z = 0]) => [(x - 2600) * scale, (2274 - y) * scale, z * scale]
const ref = (x, y, z = 0) => world([x, y, z])
const loft = sections(world)
const pigment = swatch('ems049-orthographic')
const dorsal = swatch('ems049-detail')
const gold = 0xf1c545,
  lake = 0x3e8071,
  cream = 0xffdf75,
  ink = 0x172338,
  slate = 0x2e4750

function posture(clip, t) {
  const u = smooth(t)
  const stride = clip === 'run' ? t * tau : 0
  const attack = clip === 'pounce',
    land = clip === 'settle'
  const low = clip === 'crouch' ? u : attack ? 1 - smooth(t * 3.6) : land ? 0.43 * sin(t * PI) : 0
  const reach = attack ? 1 - low : land ? 1 - u : 0
  const press = clip === 'down' ? u : clip === 'stagger' ? 0.54 * (1 - u) + 0.33 * sin(t * PI) : 0
  const breath = clip === 'idle' ? sin(t * tau) * 1.8 : 0
  const swing = clip === 'idle' || stride ? t * tau : 0
  const sky = attack ? sin(t * PI) : 0
  const recoil = clip === 'stagger' ? 1 - u : 0
  const jaw = low * 0.35 + sky * 0.61 + 0.13 * reach + recoil * 0.3
  const look = 0.34 * low + 0.2 * sky + 0.25 * recoil + breath * 0.022 + 0.14 * press
  return { stride, low, reach, press, breath, swing, sky, recoil, jaw, look }
}

function rig(p) {
  const body = (q) => {
    const u = smooth((q[0] + 45) / 94)
    const crouch = 18 * p.low + 20 * p.press
    const y = p.breath * (0.57 + 0.5 * u) - crouch * (0.68 + 0.32 * u) + 2.7 * sin(p.stride * 2)
    return offset(q, -9 * p.low + 12 * p.reach - 8 * p.recoil, y, 3.7 * sin(p.stride) * (1 - u * 2))
  }
  const hinge = ref(3611, 1452)
  const skull = (q) => add(body(hinge), rotate(sub(q, hinge), p.look))
  const neck = (q) => blend(body(q), skull(q), smooth((q[0] - 28) / 37))
  const joint = ref(3870, 1560)
  const jaw = (q) => skull(add(joint, rotate(sub(q, joint), -p.jaw)))
  const wave = (q) => {
    const u = sat((-q[0] - 14) / 115)
    const rest = body(q)
    return offset(
      rest,
      0,
      u * (4 * sin(6 * u - p.swing) * sin(p.swing) + 13 * p.low + 16 * p.reach + 19 * p.press),
      u * 17 * sin(5 * u - p.swing),
    )
  }
  return { body, neck, skull, jaw, wave }
}

function torso(m, b, p) {
  loft(
    m,
    'x',
    [
      [216, 1795, 1795, 0],
      [278, 1777, 1815, 28],
      [510, 1772, 1845, 67],
      [805, 1731, 1827, 88],
      [1116, 1604, 1746, 109],
      [1466, 1433, 1604, 147],
      [1780, 1271, 1465, 161],
      [2002, 1149, 1394, 202],
      [2251, 1059, 1445, 232],
      [2390, 1053, 1428, 221],
      [2512, 1078, 1394, 207],
      [2712, 1008, 1442, 225],
      [2934, 922, 1555, 262],
      [3165, 872, 1606, 313],
      [3330, 875, 1600, 305],
      [3480, 971, 1578, 261],
      [3612, 1091, 1581, 212],
      [3782, 1253, 1618, 184],
      [3947, 1382, 1697, 146],
      [4082, 1557, 1661, 76],
      [4123, 1589, 1589, 0],
    ],
    (q) => (q[0] < 0 ? b.wave(q) : b.neck(q)),
    (q, u, v) => {
      const h = cos(v * tau)
      const data = pigment(q, slate, 0.6)
      if (h > 0.79) {
        const attr = dorsal(
          [216 + (q[0] - 216) * 0.99, 917 + q[2] * 0.92],
          q[0] < 1290 ? 0xcd8053 : gold,
          0.63,
        )
        return tint(data, attr, 0.84)
      }
      if (h > 0.52) return tint(data, lake, 0.55)
      if (h > 0.27 && q[0] > 1180) return tint(data, gold, 0.76)
      if (h > 0.09) return tint(data, 0x396750, 0.35)
      return tint(data, ink, 0.18)
    },
    26,
    5,
  )
  // The two longest swept horns rise from the shoulders. The neck spines are much shorter.
  for (const [x, y, dx, dy, r] of [
    [3020, 942, -103, -111, 38],
    [3140, 931, -210, -135, 48],
    [3239, 914, -245, -206, 52],
    [3337, 948, -316, -371, 83],
    [3440, 991, -222, -389, 76],
    [3522, 1060, -25, -214, 42],
    [3602, 1126, -24, -153, 39],
    [3684, 1204, -42, -166, 36],
    [3760, 1284, -55, -111, 32],
    [3841, 1338, -63, -107, 28],
    [3946, 1416, -51, -80, 26],
  ]) {
    const root = b.neck(ref(x, y))
    const tip = offset(root, scale * (dx - p.low * 68), -scale * dy * (1 - p.low * 0.31), 0)
    m.thorn(root, offset(blend(root, tip, 0.52), 2, 1.6), tip, r * scale, 0xd48e39, 0x9c4e34)
  }
  for (let j = 0; j < 13; j++)
    for (const d of sides) {
      const x = 2575 + j * 99
      const y = 1102 - 95 * sin((j / 12) * PI) + (j > 8 ? (j - 8) * 67 : 0)
      const root = b.neck(ref(x, y, d * (j > 3 && j < 10 ? 210 : 137)))
      m.thorn(root, offset(root, -2, 3), offset(root, -5, 6.5, d * 3), 2.3, 0xdcb641, 0x99533b)
    }
}

function head(m, b, p) {
  loft(
    m,
    'x',
    [
      [3472, 1419, 1475, 61],
      [3617, 1343, 1575, 155],
      [3762, 1310, 1605, 169],
      [3940, 1382, 1633, 168],
      [4104, 1402, 1666, 178],
      [4258, 1439, 1703, 166],
      [4414, 1468, 1712, 134],
      [4520, 1503, 1701, 102],
      [4586, 1553, 1673, 54],
      [4592, 1589, 1628, 1],
    ],
    b.skull,
    (q, u, v) => {
      if (cos(v * tau) < -0.78) return ink
      return tint(pigment(q, gold, 0.67), cream, 0.15)
    },
    22,
    4,
  )
  loft(
    m,
    'x',
    [
      [3541, 1510, 1550, 45],
      [3660, 1522, 1712, 124],
      [3824, 1543, 1855, 144],
      [3986, 1573, 1885, 129],
      [4120, 1631, 1847, 126],
      [4251, 1662, 1784, 147],
      [4451, 1692, 1769, 111],
      [4542, 1681, 1721, 71],
      [4554, 1707, 1707, 0],
    ],
    b.jaw,
    (q, u, v) => (cos(v * tau) > 0.6 ? 0x8f4355 : u < 0.62 ? pigment(q, 0x344275, 0.5) : 0xd2b45f),
    20,
    4,
  )
  for (const d of sides) {
    const e = b.skull(ref(4341, 1543, d * 143))
    m.oval(e, [3.5, 3.6, 1.9], 0x482322, -0.4)
    if (p.press < 0.8) {
      m.oval(offset(e, 0.1, 0, 1.2 * d), [2.3, 2.6, 1.1], 0x1ffbd52, 0.24)
      m.oval(offset(e, 0, 0, 2.5 * d), [0.65, 2.4, 0.49], ink, 0.23)
    }
    m.oval(b.skull(ref(4517, 1559, d * 91)), [1.9, 0.96, 0.9], ink, -0.44, 8)
    const stripe = [ref(4293, 1553, d * 165), ref(4253, 1615, d * 160), ref(4232, 1667, d * 155)]
    m.tube(
      stripe.map((q, i) => [...b.skull(q), i === 2 ? 0.48 : 1.24]),
      ink,
      6,
    )
    for (let i = 0; i < 6; i++) {
      const a = b.skull(ref(4128 + 64 * i, 1657 + i * 7, (115 - i * 6) * d))
      m.thorn(a, offset(a, 1, -2), offset(a, 0.5, -5 + 1.1 * (i % 2)), 1.6, 0xe4ce9b, 0xfdf3c6)
    }
    for (let j = 0; j < 4; j++) {
      const a = b.jaw(ref(3751 + 103 * j, 1744 + j * 15, (116 - j * 2) * d))
      m.oval(a, [1.6, 2, 1.3], 0xefd75a, 0, 7)
    }
  }
  for (let i = 0; i < 4; i++) {
    const base = b.jaw(ref(3766 + i * 105, 1813 + 25 * sin(i), 0))
    m.thorn(base, offset(base, -1, -4), offset(base, -3, -8), 1.66, 0xc99041, 0x70372b)
  }
}

// Four limbs with independent sockets, toe planting and a second joint in the hind foot.
// Each cross section starts in the measured bent pose, then follows its pair of bones.
function leg(m, d, fore, b, p, running) {
  const z = d * (fore ? 234 : 179)
  const strideAngle = p.stride + (fore ? PI : 0) + (d > 0 ? 0 : PI)
  const step = stride(strideAngle, 19, 12)
  const footX = fore ? (d > 0 ? 3344 : 3844) : d > 0 ? 2240 : 1788
  const toe = ref(fore ? 3344 : 2240, 2208, d * 146)
  const rest = running ? add(ref(fore ? 3540 : 2012, 2208, d * 146), step) : ref(footX, 2208, d * 146)
  const foot = offset(
    rest,
    (fore ? 17 : -14) * p.sky + (fore ? 11 : -7) * p.press + (fore ? -2 : 3) * p.low,
    p.sky * (13 - d * 3) + d * 0.6 + 0.45,
  )
  const socket = ref(fore ? 3216 : 2144, fore ? 1258 : 1306, z)
  const root = b.body(socket)
  const mid = ref(fore ? 2846 : 2252, fore ? 1688 : 1587, z)
  const hock = ref(2014, 1812, z)
  const ankle = fore ? foot : offset(foot, d === 1 ? -12 : -3, 20 - 9 * p.press - 4 * p.low, d * 1.3)
  const joint = knee(root, ankle, fore ? 30 : 17, fore ? 39 : 19, fore ? -1 : 1)
  joint[1] = max(12, joint[1])
  joint[2] += d * (fore ? 2 : 3)
  const upper = limb(socket, mid, root, joint)
  const lower = limb(mid, fore ? toe : hock, joint, ankle)
  const heel = limb(hock, toe, ankle, foot)
  const skin = (q) => {
    const elbow = blend(upper(q), lower(q), smooth((mid[1] - q[1] + 7) / 14))
    const point = fore ? elbow : blend(elbow, heel(q), smooth((hock[1] - q[1] + 6) / 12))
    point[1] = max(point[1], 1.1)
    return point
  }
  const form = fore
    ? [
        [1057, 3190, 3205, 0, z],
        [1087, 3102, 3304, 67, z],
        [1165, 3033, 3350, 126, z],
        [1268, 3003, 3332, 144, z],
        [1390, 2908, 3243, 123, z],
        [1547, 2775, 3054, 92, z],
        [1630, 2740, 2946, 98, z],
        [1704, 2738, 2961, 93, z],
        [1811, 2864, 3052, 80, z],
        [1931, 2984, 3162, 71, z * 0.91],
        [2054, 3111, 3278, 76, z * 0.79],
        [2175, 3209, 3412, 89, d * 155],
        [2217, 3293, 3463, 82, d * 146],
        [2234, 3340, 3380, 0, d * 146],
      ]
    : [
        [1129, 2150, 2174, 0, z],
        [1162, 2050, 2274, 85, z],
        [1261, 1986, 2371, 144, z],
        [1406, 2075, 2398, 143, z],
        [1530, 2153, 2402, 121, z],
        [1596, 2096, 2366, 117, z],
        [1690, 1971, 2219, 85, z],
        [1780, 1939, 2131, 90, z],
        [1859, 1953, 2120, 76, z],
        [1954, 2032, 2154, 63, z * 0.92],
        [2081, 2113, 2231, 53, z * 0.88],
        [2184, 2180, 2304, 63, d * 148],
        [2222, 2199, 2313, 59, d * 146],
        [2235, 2253, 2267, 0, d * 146],
      ]
  loft(
    m,
    'y',
    form,
    skin,
    (q, u, v) => {
      const base = pigment(q, slate, 0.66)
      if (u < 0.17 && fore) return tint(base, lake, 0.36)
      if (u > 0.48 && cos(v * tau) < -0.39) return tint(base, 0xbea363, 0.4)
      return tint(base, ink, 0.18)
    },
    16,
    3,
  )
  for (let i = -1; i <= 1; i++) {
    const len = fore ? 15 : 7
    const q = offset(foot, 0, 0, i * 3.6)
    const end = offset(q, len + (i ? 0 : 2), 0, i * 2)
    m.tube(
      [
        [...offset(q, -3, 1), 0],
        [...q, 3.1],
        [...blend(q, end, 0.67), 3.6],
        [...end, 2.7],
        [...offset(end, 2, 0), 0],
      ],
      (u) => (u < 0.51 ? slate : 0x786043),
      9,
    )
    m.thorn(
      offset(end, 0, 1),
      offset(end, 4, 2.4),
      offset(end, 7, -1.6, i * 1.3),
      1.9,
      0xab7255,
      0xf2c398,
    )
  }
}

export function jagras(clip, t) {
  const pose = posture(clip, t)
  const b = rig(pose)
  const m = new Mesh()
  torso(m, b, pose)
  head(m, b, pose)
  for (const d of sides) for (const fore of [true, false]) leg(m, d, fore, b, pose, clip === 'run')
  const marker = ([x, y, z]) => [Math.round(x), Math.round(y - 0.052 * z)]
  return {
    mesh: m,
    markers: [
      ...marker(b.skull(ref(4283, 1573))),
      ...marker(b.skull(ref(4573, 1629))),
      ...marker(b.wave(ref(221, 1797))),
    ],
  }
}
