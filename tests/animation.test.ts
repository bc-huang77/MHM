import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Hunter } from '../src/character/hunter.ts'
import { Trial } from '../src/core/trial.ts'
import { inputs } from '../src/core/route.ts'
import { rooms } from '../src/levels/index.ts'
import { routes } from '../src/levels/routes.ts'
import { SHEET } from '../src/render/sheet.ts'
import { poseIndex, poseAngle } from '../src/render/actor.ts'

test('06A atlas contains all sampled poses and rotations on every flight path', () => {
  const png = readFileSync(new URL('../public/assets/hunter/poses.png', import.meta.url))
  assert.equal(png.readUInt32BE(16), SHEET.columns * SHEET.width)
  assert.equal(png.readUInt32BE(20), SHEET.rows * SHEET.height)
  for (const room of rooms) {
    const trial = new Trial(room)
    let landed = -1
    for (const keys of inputs(routes[room.id])) {
      trial.step(keys)
      if (trial.events.some((e) => e.type === 'land')) landed = trial.time
      const frame = poseIndex(trial.p, trial.time, trial.time - landed)
      assert.ok(
        Number.isInteger(frame) && frame >= 0 && frame < SHEET.columns * SHEET.rows,
        room.id + ' ' + trial.p.pose,
      )
      assert.ok(Number.isFinite(poseAngle(trial.p)))
    }
  }
})

test('feet advance by distance, and a new jump or slide interrupts the landing pose', () => {
  const p = new Hunter({ x: 0, y: 0 }, 0)
  p.ground = 0
  p.vx = 248
  p.stride = 12
  assert.equal(poseIndex(p, 0, 1), 9)
  assert.equal(poseIndex(p, 3, 1), 9)
  p.stride += 144
  assert.equal(poseIndex(p, 3, 1), 9)
  assert.equal(poseIndex(p, 3, 0), 72)
  assert.equal(poseIndex(p, 3, 0.11, p.stride - 24), 10)
  p.tuck = 0.1
  assert.equal(poseIndex(p, 3.2, 0), 32)
  p.rolling = true
  assert.equal(poseIndex(p, 3.2, 0), 38)
  p.tuck = 0.26
  assert.equal(poseIndex(p, 3.2, 0), 36)
  p.detach()
  p.vy = -500
  assert.equal(poseIndex(p, 3, 0), 21)
  p.vy = 0
  assert.equal(poseIndex(p, 3, 0), 24)
  p.vy = 600
  assert.equal(poseIndex(p, 3, 0), 27)
})

test('air poses separate standing, running, wall and spring takeoffs', () => {
  const p = new Hunter({ x: 0, y: 0 }, 6)
  const frame = () => poseIndex(p, 0, 1)
  p.vy = -500
  assert.equal(frame(), 56)
  p.vx = 248
  assert.equal(frame(), 21)
  p.steeringLock = 0.18
  assert.equal(frame(), 64)
  p.steeringLock = 0
  p.springBoost = 0.2
  assert.equal(frame(), 68)
  p.springBoost = 0
  p.vy = 860
  assert.equal(frame(), 63)
  p.swing = { index: 0, theta: -1, radius: 144, speed: 500 }
  assert.equal(frame(), 48)
  p.swing.theta = 1
  assert.equal(frame(), 51)
  p.face = -1
  assert.equal(frame(), 48)
})

test('slope entry, downhill cycle and takeoff follow the contact event', () => {
  const p = new Hunter({ x: 0, y: 0 }, 0)
  p.ground = 0
  p.slideGrade = 0.58
  const slope = (age: number) => poseIndex(p, 1 + age, 1, 0, { type: 'slope', start: 1 })
  assert.deepEqual([0, 0.05, 0.1, 0.14, 0.54, 0.64].map(slope), [80, 81, 82, 83, 87, 83])
  p.detach()
  p.vx = 460
  p.vy = -440
  const jump = (age: number) => poseIndex(p, age, 1, 0, { type: 'slopeJump', start: 0 })
  assert.deepEqual([0, 0.04, 0.09, 0.13].map(jump), [107, 108, 109, 21])
  p.vy = -180
  assert.equal(jump(0.04), 23)
})

test('all eight dash directions have six wrist anchors and point along the pull', () => {
  const p = new Hunter({ x: 0, y: 0 }, 3)
  for (let i = 0; i < 8; i++) {
    const x = Math.round(Math.cos((i * Math.PI) / 4)),
      y = Math.round(Math.sin((i * Math.PI) / 4))
    p.face = x < 0 ? -1 : 1
    const frames = new Set<number>()
    for (let tick = 1; tick < 22; tick++) {
      p.dash = { x: x / Math.hypot(x, y), y: y / Math.hypot(x, y), elapsed: tick / 120 }
      const frame = poseIndex(p, 1, 1)
      frames.add(frame)
      assert.ok(SHEET.dashHands[frame]?.every(Number.isFinite))
      const a = poseAngle(p) - (y < 0 ? Math.PI / 2 : 0)
      assert.ok(Math.abs(Math.cos(a) * p.face - p.dash.x) < 1e-6)
      assert.ok(Math.abs(Math.sin(a) - p.dash.y) < 1e-6)
    }
    assert.deepEqual([...frames], y < 0 ? [98, 99, 100, 101, 102, 103] : [40, 96, 41, 42, 97, 43])
  }
})

test('the hang catches once, settles into a loop, then releases immediately', () => {
  const p = new Hunter({ x: 0, y: 0 }, 3)
  const hang = (age: number) => {
    p.hang = 2 - age
    return poseIndex(p, 999, 1)
  }
  assert.deepEqual([0, 0.06, 0.12, 0.2, 0.25, 0.75, 1.25].map(hang), [88, 89, 90, 91, 44, 92, 44])
  p.hang = 0
  p.vy = -440
  assert.equal(poseIndex(p, 0.02, 1, 0, { type: 'flip', start: 0 }), 110)
  assert.equal(poseIndex(p, 0.06, 1, 0, { type: 'flip', start: 0 }), 111)
  p.vy = 990
  assert.equal(poseIndex(p, 0.06, 1, 0, { type: 'flip', start: 0 }), 63)
})
