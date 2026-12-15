// Independent local motion channels. Only the body and neck steer the head pivot.
// The sac channel is reserved for the elastic cheek and throat surfaces.
import { sin, PI, tau, smooth } from './mesh.mjs'

const rest = {
  hipX: 0,
  hipY: 0,
  lean: 0,
  chest: 0,
  neck: 0,
  look: 0,
  jaw: 0,
  sac: 0,
  yaw: 0,
  wag: 0,
  lift: 0,
  trail: 0,
  arms: 0,
  step: 0,
  run: 0,
  jump: 0,
  fall: 0,
  lid: 0,
}

export function interpolate(keys, u) {
  const i = keys.findIndex(([t]) => u <= t)
  if (i <= 0) return { ...rest, ...keys[i === 0 ? 0 : keys.length - 1][1] }
  const [a, p] = keys[i - 1],
    [b, q] = keys[i]
  const v = smooth((u - a) / (b - a))
  const r = { ...rest }
  for (const k of Object.keys(rest)) r[k] = (p[k] ?? 0) * (1 - v) + (q[k] ?? 0) * v
  return r
}

const low = {
  hipX: -9,
  hipY: -26,
  lean: -5,
  chest: -11,
  neck: -0.46,
  look: -0.39,
  jaw: 0.22,
  lift: 28,
  arms: 0.42,
}
const land = {
  hipX: 7,
  hipY: -18,
  lean: 6,
  chest: -7,
  neck: -0.61,
  look: -0.15,
  jaw: 0.09,
  lift: 24,
  arms: 0.41,
}
const drawBreath = {
  hipX: -10,
  hipY: 3,
  lean: -31,
  chest: 36,
  neck: 0.72,
  look: 0.46,
  jaw: 0.1,
  sac: 0.95,
  lift: -29,
  arms: 0.48,
}
const brace = {
  hipX: -13,
  hipY: -20,
  lean: 1,
  chest: -2,
  neck: -0.61,
  look: -0.59,
  yaw: 1.22,
  trail: -0.46,
  arms: 0.13,
}
const coil = {
  hipX: -8,
  hipY: -20,
  chest: -6,
  neck: -0.45,
  yaw: -0.6,
  look: -0.14,
  trail: -0.24,
  arms: -0.45,
}
const stagger = {
  hipX: -6,
  hipY: -27,
  chest: -10,
  neck: -0.86,
  look: -0.4,
  jaw: 0.25,
  lift: -20,
  lid: 0.4,
  arms: 0.49,
}

export function motion(clip, t) {
  const a = t * tau
  switch (clip) {
    case 'idle':
      return {
        ...rest,
        hipY: sin(a) * 1.2,
        chest: sin(a) * 2.6,
        neck: 0.043 * sin(a),
        look: 0.069 * sin(a - 0.4),
        jaw: 0.036 * (1 - sin(a + 0.8)),
        wag: a,
        lift: sin(a) * 7,
        arms: 0.08 * sin(a),
        lid: t > 0.69 && t < 0.79 ? 0.94 : 0,
      }
    case 'run':
      return {
        ...rest,
        hipY: 4 * sin(2 * a - 0.68) - 5,
        chest: -2 + 2.7 * sin(2 * a - 1.5),
        lean: 4,
        neck: -0.48 + 0.07 * sin(2 * a),
        look: -0.12 + 0.12 * sin(2 * a - 1.4),
        jaw: 0.12 + 0.03 * sin(a),
        wag: a,
        lift: 19 + 7 * sin(a),
        trail: sin(a) * 0.09,
        run: 1,
        step: a,
      }
    case 'crouch':
      return interpolate(
        [
          [0, {}],
          [0.82, low],
          [1, { ...low, hipY: -30 }],
        ],
        t,
      )
    case 'pounce':
      return interpolate(
        [
          [0, low],
          [
            0.32,
            {
              hipX: 12,
              hipY: -12,
              lean: 9,
              chest: -14,
              neck: -1.13,
              look: -0.28,
              jaw: 0.6,
              arms: 0.9,
              lift: 40,
              jump: 1,
            },
          ],
          [
            0.67,
            {
              hipX: 17,
              hipY: -14,
              chest: -16,
              neck: -1.04,
              look: -0.21,
              jaw: 0.08,
              lift: 27,
              jump: 0.75,
            },
          ],
          [1, land],
        ],
        t,
      )
    case 'settle':
      return interpolate(
        [
          [0, land],
          [0.26, { ...land, hipY: -29, neck: -0.72 }],
          [1, {}],
        ],
        t,
      )
    case 'inhale':
      return interpolate(
        [
          [0, {}],
          [0.14, { hipY: -6, neck: -0.12, jaw: 0.04 }],
          [
            0.5,
            { hipY: 3, lean: -21, chest: 31, neck: 0.58, look: 0.32, jaw: 0.18, sac: 0.32, lift: -14 },
          ],
          [0.78, { ...drawBreath, look: 0.41, sac: 0.76 }],
          [1, drawBreath],
        ],
        t,
      )
    case 'spit':
      return interpolate(
        [
          [0, drawBreath],
          [0.08, { ...drawBreath, neck: 0.57, look: 0.38, sac: 1 }],
          [
            0.24,
            {
              hipX: 9,
              hipY: -19,
              chest: -20,
              neck: -1.02,
              look: -0.29,
              jaw: 0.57,
              sac: 1,
              arms: 0.73,
              lift: 36,
            },
          ],
          [
            0.43,
            {
              hipX: 13,
              hipY: -21,
              chest: -16,
              neck: -0.99,
              look: -0.18,
              jaw: 0.42,
              sac: 0.49,
              arms: 0.58,
              lift: 39,
            },
          ],
          [
            0.72,
            { hipX: 9, hipY: -9, chest: -11, neck: -0.76, look: -0.08, jaw: 0.1, sac: 0.07, lift: 21 },
          ],
          [1, {}],
        ],
        t,
      )
    case 'brace':
      return interpolate(
        [
          [0, {}],
          [0.35, { hipY: -8, neck: -0.41, yaw: 0.38 }],
          [0.87, brace],
          [1, brace],
        ],
        t,
      )
    case 'tackle':
      return interpolate(
        [
          [0, brace],
          [0.31, { ...brace, yaw: 1.59, neck: -0.91, look: -0.48, hipY: -15, trail: -0.18, jump: 0.78 }],
          [0.6, { ...brace, yaw: 1.46, hipY: -29, trail: 0.28, arms: 0.51 }],
          [0.83, { ...brace, yaw: 0.38, hipY: -13, trail: 0.31 }],
          [1, {}],
        ],
        t,
      )
    case 'pivot':
      return {
        ...rest,
        yaw: PI * smooth(t),
        neck: -0.28 * sin(PI * t),
        trail: -0.56 * sin(PI * t),
        jump: 0.51 * sin(PI * t),
      }
    case 'coil':
      return interpolate(
        [
          [0, {}],
          [1, coil],
        ],
        t,
      )
    case 'spin': {
      const p = interpolate(
        [
          [0, coil],
          [0.5, { hipY: -15, neck: -1.08, look: -0.4, arms: 0.77, lift: -14 }],
          [1, {}],
        ],
        t,
      )
      p.yaw = -0.6 + (tau + 0.6) * smooth(t)
      p.trail = -0.24 * (1 - t) - 0.32 * sin(t * PI)
      p.jump = 0.6 * sin(PI * t)
      return p
    }
    case 'roar':
      return interpolate(
        [
          [0, {}],
          [0.23, low],
          [0.44, { hipY: 9, chest: 17, neck: 0.41, look: 0.58, jaw: 0.85, lift: -38, arms: -0.6 }],
          [0.71, { hipY: 6, chest: 13, neck: 0.31, look: 0.45, jaw: 0.74, lift: -25, arms: -0.43 }],
          [1, {}],
        ],
        t,
      )
    case 'stagger':
      return interpolate(
        [
          [0, { hipX: -12, neck: 0.11, look: 0.4, jaw: 0.34, lid: 0.85 }],
          [0.24, stagger],
          [0.79, { ...stagger, hipY: -33 }],
          [1, {}],
        ],
        t,
      )
    case 'down':
      return interpolate(
        [
          [0, stagger],
          [0.46, { hipY: -14, neck: 0.05, look: -0.32, jaw: 0.28, lid: 0.4 }],
          [0.83, { hipY: -62, chest: 14, neck: -0.81, look: -0.18, fall: 1, lid: 1, lift: 10 }],
          [1, { hipY: -62, chest: 14, neck: -0.83, look: -0.2, fall: 1, lid: 1, lift: 8 }],
        ],
        t,
      )
    default:
      throw new Error(clip)
  }
}
