// EM 059 · reconstructed from the supplied 4800×4128 right / front / rear sheet.
// The raw measurements below are in sheet pixels. Each loft is a closed 3D cross section.
// Colors are sampled in the rest pose, before posing the mesh, so they follow the skin.
import { limb, sections, swatch } from './surface.mjs'
import {
  Mesh,
  PI,
  tau,
  sin,
  cos,
  abs,
  min,
  max,
  add,
  sub,
  offset,
  rotate,
  turn,
  tint,
  blend,
  mix,
  sat,
  smooth,
} from './mesh.mjs'
import { stride, knee, sides } from './anatomy.mjs'
import { motion } from './wroggi-motion.mjs'

const unit = 0.107
const world = ([x, y, z = 0]) => [(x - 2890) * unit, (2176 - y) * unit, z * unit]
const ref = (x, y, z = 0) => world([x, y, z])
const orange = 0xe6772c,
  chestnut = 0xa44121,
  chocolate = 0x552333,
  coal = 0x251e2b
const cream = 0xd8af65,
  stone = 0xb1a5a7
const sample = swatch('em059-orthographic')
const loft = sections(world)

function rig(p) {
  const hip = ref(2890, 1180),
    root = ref(3650, 1325),
    hinge = ref(4110, 810)
  const pelvis = offset(hip, p.hipX, p.hipY)
  const body = (q) => {
    const u = smooth((q[0] - hip[0]) / (root[0] - hip[0]))
    return offset(q, p.hipX + p.lean * u, p.hipY + p.chest * u, 0)
  }
  const pivot = body(root)
  const neck = (q) => add(pivot, rotate(sub(q, root), p.neck))
  const skull = (q) => add(neck(hinge), rotate(sub(q, hinge), p.look))
  const throat = (q) => blend(neck(q), skull(q), smooth((q[1] - 130) / 22))
  const tail = (q) => {
    const u = sat((hip[0] - q[0]) / 285)
    const v = sin(7 * u - p.wag)
    return add(
      pelvis,
      turn(offset(sub(q, hip), 0, u * (p.lift + 5 * v * sin(p.wag)), u * (13 * v)), p.trail * u),
    )
  }
  return { hip, pelvis, body, neck, skull, throat, tail }
}

function trunk(m, b) {
  loft(
    m,
    'x',
    [
      [2210, 1108, 1165, 24],
      [2350, 995, 1240, 100],
      [2510, 929, 1308, 151],
      [2660, 892, 1496, 178],
      [2770, 865, 1511, 192],
      [2900, 846, 1508, 205],
      [2990, 857, 1545, 221],
      [3110, 899, 1540, 223],
      [3240, 957, 1552, 232],
      [3354, 1014, 1562, 239],
      [3454, 1019, 1586, 242],
      [3560, 1040, 1587, 214],
      [3640, 1102, 1574, 181],
      [3750, 1177, 1539, 141],
      [3860, 1305, 1440, 36],
      [3870, 1370, 1370, 0],
    ],
    b.body,
    (q, u, v) => {
      const h = cos(tau * v)
      if (h < -0.66) return tint(cream, 0xffdb79, -h - 0.6)
      if (h < -0.43) return tint(chestnut, cream, (-0.43 - h) * 4)
      return sample(q, h > 0.46 ? 0xc94f32 : chestnut)
    },
    42,
    6,
  )
  loft(
    m,
    'y',
    [
      [672, 3990, 4040, 36],
      [717, 3901, 4093, 96],
      [786, 3795, 4103, 146],
      [858, 3751, 4091, 168],
      [960, 3737, 4109, 172],
      [1067, 3741, 4078, 180],
      [1167, 3707, 4034, 176],
      [1253, 3570, 3970, 182],
      [1357, 3491, 3937, 198],
      [1449, 3427, 3878, 193],
      [1525, 3419, 3800, 148],
      [1577, 3490, 3647, 72],
      [1583, 3550, 3550, 0],
    ],
    (q) => blend(b.body(q), b.throat(q), smooth((q[1] - 78) / 24)),
    (q, u, v) => {
      if (cos(v * tau) < -0.59) return sample(q, cream, 0.54)
      return sample(q, orange, 0.73)
    },
    34,
    5,
  )
  // An inner volume maintains the thickness at the bend when the throat snaps forward.
  m.tube(
    [
      [...b.body(ref(3512, 1320)), 3],
      [...b.body(ref(3628, 1339)), 17],
      [...b.neck(ref(3790, 1245)), 17],
      [...b.neck(ref(3904, 1070)), 16.2],
      [...b.neck(ref(3930, 910)), 15.1],
      [...b.skull(ref(4048, 810)), 13],
      [...b.skull(ref(4090, 800)), 0],
    ],
    (u, v) => (cos(v * tau) < -0.5 ? 0xb28f52 : cos(v * tau) < -0.3 ? chestnut : 0xc6602b),
    20,
  )
  // Two broken files of amber nodules on the spine, then the paler shoulder seam.
  const ridge = [
    [2202, 1056, 53, 14],
    [2317, 1018, 82, 17],
    [2440, 984, 90, 21],
    [2561, 963, 101, 27],
    [2670, 950, 116, 29],
    [2780, 928, 126, 34],
    [2885, 921, 137, 31],
    [3028, 966, 145, 32],
    [3114, 1024, 180, 23],
    [3190, 1091, 192, 19],
    [3274, 1194, 221, 18],
    [3330, 1241, 237, 14],
    [3412, 1278, 243, 19],
    [3500, 1324, 228, 23],
    [3557, 1405, 211, 25],
  ]
  for (const d of sides)
    for (const [x, y, z, r] of ridge) {
      m.oval(
        b.body(ref(x, y, d * z)),
        [r * unit * 1.36, r * unit * 0.72, r * unit * 0.69],
        0xdf9046,
        0.15,
        8,
      )
      if (x < 3100)
        m.oval(
          b.body(ref(x + 34, y - 51, d * z * 0.59)),
          [r * unit, r * unit * 0.68, r * unit * 0.66],
          0xefad5e,
          0.17,
          8,
        )
    }
}

function caudal(m, b) {
  const stations = [
    [204, 1594, 1594, 0],
    [550, 1444, 1480, 17],
    [923, 1299, 1374, 36],
    [1100, 1231, 1307, 42],
    [1225, 1197, 1277, 46],
    [1390, 1156, 1243, 57],
    [1541, 1130, 1237, 70],
    [1716, 1101, 1230, 74],
    [1935, 1085, 1234, 76],
    [2126, 1048, 1245, 83],
    [2320, 995, 1249, 100],
    [2524, 925, 1321, 143],
    [2704, 902, 1412, 172],
    [2873, 875, 1468, 181],
    [2914, 1110, 1110, 0],
  ]
  loft(
    m,
    'x',
    stations,
    b.tail,
    (q, u, v) => {
      const h = cos(v * tau)
      if (q[0] < 1550) return sample(q, 0x382337, 0.54)
      if (h < -0.67) return tint(chocolate, cream, (q[0] - 1560) / 420)
      return sample(q, chestnut, 0.85)
    },
    22,
    5,
  )
  loft(
    m,
    'x',
    [
      [918, 1170, 1170, 0],
      [1026, 1163, 1186, 14],
      [1162, 1151, 1203, 29],
      [1323, 1141, 1221, 53],
      [1511, 1150, 1221, 46],
    ],
    b.tail,
    (q) => sample(q, coal, 0.74),
    12,
    3,
  )
  for (const d of sides) {
    // A broad rusty fin and a smaller black lappet on each side of the tail.
    const fin = (a, z, base) => {
      const pt = (u, v) => {
        const s = u * (a.length - 1),
          i = min(a.length - 2, Math.floor(s))
        const [x, y, dx, dy] = blend(a[i], a[i + 1], s - i)
        return [x + v * dx, y + v * (dy - 12), d * (46 + z * v + 13 * sin(v * PI))]
      }
      m.grid(
        17,
        7,
        (u, v) => b.tail(world(pt(u, v))),
        (u, v) => sample(pt(u, v), base, 0.76),
      )
    }
    fin(
      [
        [1702, 1161, -125, 138],
        [1884, 1143, -123, 165],
        [2056, 1101, -130, 218],
        [2187, 1098, -141, 220],
        [2333, 1134, -137, 106],
        [2417, 1187, -44, 24],
      ],
      224,
      0xe6783d,
    )
    fin(
      [
        [1388, 1187, -25, 62],
        [1475, 1170, -32, 117],
        [1562, 1160, -48, 128],
        [1685, 1143, -21, 54],
      ],
      114,
      0x603842,
    )
  }
}

function head(m, p, b) {
  // Two cheek lobes flow into one hanging gular pouch. Only the flexible tissue scales.
  // Radius peaks at +9% in profile and +12% transversely. Skull, eye and snout are rigid.
  const sac = (q) => {
    const u = smooth((q[1] - 96) / 25)
    const v = 1 - smooth((q[1] - 154) / 15)
    const s = p.sac * v
    return b.skull(offset(q, (q[0] - 126) * 0.09 * s, -(151 - q[1]) * 0.083 * s, q[2] * 0.12 * s * u))
  }
  const sacPaint = (q, u, v) => {
    const shade = smooth((q[1] - 657) / 126)
    const raw = sample(q, tint(0x493438, 0xdcced5, shade), 0.48)
    const soft = tint(raw, stone, sat((q[1] - 1095) / 350))
    return tint(soft, 0xecbeff, p.sac * 0.17)
  }
  loft(
    m,
    'y',
    [
      [630, 4020, 4091, 58],
      [692, 3939, 4167, 148],
      [812, 3888, 4241, 196],
      [899, 3895, 4244, 190],
      [994, 3935, 4215, 169],
      [1081, 3967, 4190, 140],
      [1149, 4006, 4150, 103],
      [1195, 4037, 4096, 45],
      [1205, 4051, 4051, 0],
    ],
    sac,
    sacPaint,
    32,
    5,
  )
  for (const d of sides) {
    loft(
      m,
      'y',
      [
        [600, 4044, 4057, 0, d * 151],
        [628, 3954, 4115, 46, d * 146],
        [682, 3901, 4171, 67, d * 142],
        [763, 3856, 4201, 88, d * 129],
        [854, 3869, 4208, 86, d * 121],
        [947, 3931, 4170, 71, d * 112],
        [1028, 4016, 4122, 48, d * 105],
        [1047, 4070, 4070, 0, d * 99],
      ],
      sac,
      sacPaint,
      22,
      4,
    )
  }
  // Upper jaw and the upturned nostrils at the end of the narrow snout.
  loft(
    m,
    'x',
    [
      [3985, 660, 728, 56],
      [4040, 635, 828, 90],
      [4128, 634, 872, 103],
      [4202, 678, 860, 138],
      [4265, 687, 848, 129],
      [4323, 703, 854, 127],
      [4372, 754, 861, 107],
      [4440, 788, 871, 86],
      [4511, 817, 878, 66],
      [4556, 826, 892, 61],
      [4594, 826, 888, 55],
      [4599, 849, 861, 20],
    ],
    b.skull,
    (q, u, v) => sample(q, cos(tau * v) > 0.7 ? orange : u < 0.7 ? 0xb75a28 : 0x603933, 0.79),
    26,
    5,
  )
  const jawHinge = ref(4174, 837)
  const jaw = (q) => b.skull(add(jawHinge, rotate(sub(q, jawHinge), -p.jaw)))
  loft(
    m,
    'x',
    [
      [4133, 849, 870, 29],
      [4185, 837, 906, 101],
      [4240, 845, 933, 121],
      [4330, 858, 923, 113],
      [4416, 873, 908, 88],
      [4492, 886, 915, 66],
      [4541, 893, 923, 57],
      [4563, 901, 923, 45],
      [4566, 911, 911, 0],
    ],
    jaw,
    (q, u, v) => (cos(v * tau) > 0.62 ? 0x552031 : sample(q, u < 0.58 ? 0xcbb897 : 0x804b32, 0.6)),
    20,
    3,
  )
  for (const d of sides) {
    m.oval(b.skull(ref(4580, 864, 48 * d)), [1.44, 2.19, 1.2], 0x190f1b, -0.42)
    for (let i = 0; i < 2; i++) {
      const x = 4251 + 91 * i
      m.thorn(
        b.skull(ref(x, 831, d * 114)),
        b.skull(ref(x + 8, 840, d * 134)),
        b.skull(ref(x + 32, 851, d * (169 - i * 22))),
        1.97,
        0x6b4838,
        coal,
      )
    }
    const eye = (x, y, z) => b.skull(ref(x, y, z * d))
    m.oval(eye(4292, 763, 116), [4.9, 5.1, 2.6], 0x532326, 0, 16)
    m.oval(eye(4293, 763, 130), [3.79, 4.1 * (1 - 0.96 * p.lid), 1.89], 0x1ffaf27, -0.19, 14)
    m.oval(eye(4294, 763, 145), [0.92, 3.52 * (1 - 0.91 * p.lid), 0.74], 0x161222, -0.21)
    if (p.lid < 0.7) m.oval(eye(4304, 744, 148), [0.8, 1.1, 0.75], 0x1fff9d2)
    for (let i = 0; i < 4; i++) {
      const x = 4232 + i * 65
      m.thorn(
        jaw(ref(x, 857 + i * 10, d * (91 - i * 10))),
        jaw(ref(x, 842 + i * 11, d * (91 - i * 10))),
        jaw(ref(x + 9, 819 + i * 12, d * (91 - i * 10))),
        1.13,
        cream,
        0xfff3da,
      )
    }
  }
  return blend(b.skull(ref(4581, 883)), jaw(ref(4545, 899)), 0.47)
}

function legs(m, p, b, d) {
  // Fit three leg segments to the hind feet. Footfall uses distance, not the animation clock.
  const z = 181 * d
  const gait = p.step + (d > 0 ? 0 : PI)
  const footOffset = stride(gait, 39, 29)
  const base = ref(2675, 2114, z)
  const shoe = offset(
    base,
    (d < 0 ? 18 : 0) +
      p.run * (footOffset[0] + 15 - (d < 0 ? 18 : 0)) +
      p.jump * (d * 13 - 19) +
      p.fall * d * 9,
    1.4 + d * 0.99 + p.run * footOffset[1] + p.jump * (27 + d * 8) + p.fall * 5,
    d * 2,
  )
  const joint = ref(2618, 1841, z)
  const thigh = ref(2870, 1650, z)
  const hip = ref(2868, 1179, z)
  const socket = offset(hip, p.hipX, p.hipY)
  const lifted = p.jump + p.run * sin(gait)
  const ankle = offset(shoe, -6 - 12 * lifted - 11 * p.fall, 29 - 12 * p.fall - 10 * abs(lifted))
  const k = knee(socket, ankle, 50, 34, 1)
  k[0] += d < 0 ? 7 : 0
  k[1] = max(k[1], 16)
  k[2] += 6 * d
  const femur = limb(hip, thigh, socket, k),
    shin = limb(thigh, joint, k, ankle),
    heel = limb(joint, base, ankle, shoe)
  const deform = (q) => {
    const v = smooth((thigh[1] - q[1] + 10) / 20),
      u = smooth((joint[1] - q[1] + 8) / 16)
    const pos = blend(blend(femur(q), shin(q), v), heel(q), u)
    pos[1] = max(3, pos[1])
    return pos
  }
  loft(
    m,
    'y',
    [
      [927, 2859, 2864, 0, z],
      [981, 2730, 2968, 98, z],
      [1135, 2646, 3067, 148, z],
      [1269, 2645, 3061, 161, z],
      [1426, 2706, 3025, 148, z],
      [1558, 2748, 2986, 130, z],
      [1648, 2746, 2959, 110, z],
      [1721, 2643, 2876, 93, z],
      [1805, 2541, 2752, 89, z],
      [1852, 2526, 2696, 75, z],
      [1901, 2569, 2698, 69, z],
      [2016, 2590, 2712, 64, z],
      [2088, 2601, 2742, 76, z],
      [2138, 2633, 2780, 65, z],
      [2159, 2692, 2693, 0, z],
    ],
    deform,
    (q, u, v) => {
      const h = smooth((q[1] - 1428) / 213)
      const shade = tint(0xdd632e, coal, h)
      const c = sample(q, shade, u < 0.22 ? 0.54 : 0.82)
      return cos(v * tau) > 0.62 && u > 0.61 ? tint(c, cream, 0.44) : c
    },
    32,
    5,
  )
  for (let i = -1; i <= 1; i++) {
    const toe = offset(shoe, 7, 0, i * 2)
    const reach = i ? 24 : 31
    const tip = offset(toe, reach, 0, i * 5)
    m.tube(
      [
        [...offset(toe, -8, 0), 2],
        [...toe, 7, 4],
        [...offset(toe, 13, -1, 3 * i), 5, 4.5],
        [...offset(tip, -5, 1), 5.7, 5],
        [...tip, 3.5],
        [...offset(tip, 2, 0), 0],
      ],
      (u, v) => (cos(v * tau) < -0.45 ? 0x906552 : u > 0.65 ? 0x6d493b : 0x4c3435),
      10,
    )
    m.thorn(offset(tip, 0, 1), offset(tip, 4, 1), offset(tip, 8, -2), 2.6, 0x9a7955, 0xe6c486)
  }
}

function arms(m, p, b, d) {
  const z = d * 148,
    socket = ref(3427, 1245, z)
  const root = b.body(socket)
  const elbow = ref(3257, 1656, z)
  const swing = p.arms + 0.026 * d - p.run * 0.57 * cos(p.step + (d === 1 ? 0 : PI))
  const wrist = ref(3535, 1895, z)
  const fore = add(root, rotate(sub(elbow, socket), swing))
  fore[1] = max(fore[1], 13)
  const paw = add(fore, rotate(sub(wrist, elbow), swing - p.arms * 0.45))
  paw[1] = max(12, paw[1])
  const upper = limb(socket, elbow, root, fore)
  const lower = limb(elbow, wrist, fore, paw)
  const hand = (q) => blend(upper(q), lower(q), smooth((elbow[1] - q[1] + 10) / 20))
  loft(
    m,
    'y',
    [
      [1085, 3412, 3440, 0, z],
      [1154, 3326, 3514, 86, z],
      [1291, 3257, 3583, 103, z],
      [1400, 3233, 3584, 95, z],
      [1514, 3240, 3507, 90, z],
      [1598, 3198, 3413, 81, z],
      [1658, 3180, 3366, 74, z],
      [1705, 3218, 3449, 70, z],
      [1768, 3352, 3536, 69, z],
      [1848, 3480, 3584, 56, z],
      [1908, 3492, 3590, 48, z],
      [1944, 3530, 3530, 0, z],
    ],
    hand,
    (q, u) => sample(q, tint(chestnut, coal, smooth((u - 0.42) * 4)), 0.53),
    18,
    3,
  )
  const palm = hand(ref(3535, 1895, z))
  for (let i = -1; i <= 1; i++) {
    const a = offset(palm, i * 4, 0, i * 4)
    const delta = min(13, palm[1] - 1)
    m.tube(
      [
        [...a, 3.4],
        [...offset(a, 0, -delta * 0.51), 3.7],
        [...offset(a, -4, -delta * 0.88), 2.7],
        [...offset(a, -9, -delta * 0.79), 0.2],
      ],
      (u) => (u > 0.66 ? 0xd1ab74 : 0x452f25),
      8,
    )
  }
}

export function wroggi(clip, t) {
  const p = motion(clip, t),
    m = new Mesh()
  const b = rig(p)
  let mouth
  m.joint(
    [0, 0, 0],
    0,
    () => {
      trunk(m, b)
      caudal(m, b)
      mouth = head(m, p, b)
      for (const d of sides) {
        legs(m, p, b, d)
        arms(m, p, b, d)
      }
    },
    p.yaw,
  )
  const marker = (q) => {
    const [x, y, z] = turn(q, p.yaw)
    return [Math.round(x), Math.round(y - 0.052 * z)]
  }
  const markers = [
    ...marker(b.skull(ref(4150, 888))),
    ...marker(mouth),
    ...marker(b.tail(ref(225, 1588))),
    ...marker(b.body(ref(3430, 1300))),
    ...marker(b.tail(ref(1410, 1180))),
    ...marker(b.pelvis),
    Math.round(p.sac * 100),
  ]
  return { mesh: m, markers }
}
