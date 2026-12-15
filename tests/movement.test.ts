import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Trial } from '../src/core/trial.ts'
import { inputs } from '../src/core/route.ts'
import { Key } from '../src/core/input.ts'
import { Hunter } from '../src/character/hunter.ts'
import { TUNE, DT } from '../src/character/tuning.ts'
import { fits, top } from '../src/character/geometry.ts'
import { move } from '../src/character/collision.ts'
import {
  grab,
  release,
  startDash,
  dashMotion,
  finishDash,
  springOff,
} from '../src/character/abilities.ts'
import { rooms } from '../src/levels/index.ts'
import { bark, ground, point, slope, spring, thorn } from '../src/levels/model.ts'
import type { Room } from '../src/levels/model.ts'

function trial(fields: Partial<Room> = {}) {
  return new Trial({
    ...rooms[0],
    rank: 6,
    spawn: point(250, 540),
    exit: point(1180, 540),
    platforms: [ground(0, 540, 1280)],
    ...fields,
    amber: [point(-200, 0), point(-240, 0), point(-280, 0)],
  })
}
function run(sim: Trial, tape: string) {
  const cues: string[] = []
  for (const mask of inputs(tape)) {
    sim.step(mask)
    for (const signal of sim.events) cues.push(signal.type)
  }
  return cues
}

test('idle and horizontal inputs do not start a jump, holding gives a higher arc', () => {
  const small = trial(),
    full = trial()
  run(small, '_99')
  assert.equal(small.ticks, 0)
  run(small, 'J5 _36')
  run(full, 'J41')
  assert.ok(full.p.y + 35 < small.p.y)
  assert.ok(Math.abs(540 - full.p.y - 85) < 1)
  run(small, 'R80')
  assert.ok(small.p.grounded)
})

test('jump buffering survives a short press just before landing, never auto-repeats', () => {
  const sim = trial()
  const events = run(sim, 'J73 _3 J1 _122')
  assert.deepEqual(events, ['jump', 'land', 'jump', 'land'])
  assert.deepEqual(run(sim, 'J185'), ['jump', 'land'])
})

test('coyote grace accepts recent departures and rejects late jumps', () => {
  for (const [wait, works] of [
    [7, true],
    [16, false],
  ] as const) {
    const sim = trial({ platforms: [ground(0, 540, 302)] })
    run(sim, 'R39')
    assert.ok(sim.p.airborne)
    const events = run(sim, 'R' + wait + ' RJ6')
    assert.equal(events.includes('jump'), works)
  }
})

test('rolling, sliding, vaulting and fast fall have independent uses', () => {
  const sim = trial()
  assert.ok(run(sim, 'V5').includes('roll'))
  assert.equal(sim.p.height, TUNE.crouch)
  assert.ok(sim.p.vx > TUNE.run)
  run(sim, 'R65')
  assert.ok(run(sim, 'RD2').includes('slide'))
  assert.equal(sim.p.pose, 'slide')
  const step = trial({ platforms: [ground(0, 540, 316), ground(316, 520, 400)] })
  assert.ok(run(step, 'R42').includes('vault'))
  const fast = trial({ platforms: [ground(0, 540, 290)] })
  run(fast, 'R36 RJ26 RD25')
  assert.ok(fast.p.vy > TUNE.fall)
})

test('a low ceiling keeps the hunter tucked until the exit', () => {
  const sim = new Trial(rooms[1])
  run(sim, 'R29 RD30 R22')
  assert.equal(sim.p.low, true)
  run(sim, 'RJ4')
  assert.ok(sim.p.low)
  assert.ok(fits(sim.room.platforms, sim.p.x, sim.p.y, sim.p.height))
  run(sim, 'R25')
  assert.equal(sim.p.low, false)
})

test('a small jump moving uphill lands against a rising surface without clipping', () => {
  const s = slope(370, 376, 300, 174)
  const p = new Hunter(point(527.513, 467.175), 0)
  p.vy = -106
  move(p, [s], -305.8 * DT, p.vy * DT, -1, () => {})
  assert.equal(p.ground, 0)
  assert.equal(p.y, top(s, p.x))
  assert.equal(p.vy, 0)
})

test('wall contact cannot refill a single spent kick or a spent bug', () => {
  const sim = trial({ spawn: point(300, 590), platforms: [ground(0, 590, 405), bark(405, 95, 120)] })
  run(sim, 'RJ38 RX7 R18')
  assert.equal(sim.p.wall, 1)
  assert.equal(sim.p.bugs, 1)
  assert.ok(run(sim, 'LJ1').includes('kick'))
  run(sim, 'R96')
  assert.equal(sim.p.wall, 1)
  assert.equal(sim.p.bugs, 1)
  assert.equal(sim.p.climbLeft, 0)
  assert.ok(!run(sim, 'J2').includes('kick'))
  run(sim, 'RX2 R4')
  assert.ok(sim.p.canKick)
})

test('locked abilities do not produce advanced actions', () => {
  const sim = trial({
    rank: 0,
    platforms: [ground(0, 540, 360), bark(360, 96, 100)],
    springs: [spring('ray', 300, 475)],
    rings: [point(305, 310)],
  })
  const cues = run(sim, 'R10 RJX24 RC12 RJC30 R124')
  assert.deepEqual(cues, ['jump', 'land'])
  assert.equal(sim.p.bugs, 0)
})

test('eight-way dash travels the same distance after casting, with directional carry', () => {
  for (const x of [-1, 0, 1])
    for (const y of [-1, 0, 1]) {
      if (!x && !y) continue
      const p = new Hunter(point(600, 400), 2)
      startDash(p, x, y)
      const first = dashMotion(p)
      assert.equal(Math.hypot(first.x, first.y), 0)
      let length = 0
      for (let i = 0; i < 40 && p.dash; i++) {
        const delta = dashMotion(p)
        length += Math.hypot(delta.x, delta.y)
        finishDash(p, 2)
      }
      assert.equal(p.dash, null)
      assert.ok(Math.abs(length - TUNE.distance) < 0.0001)
      assert.equal(Math.sign(p.vx), x)
      assert.equal(Math.sign(p.vy), y)
      assert.equal(p.bugs, 0)
    }
})

test('late buffered dash remembers aim even after the direction is released', () => {
  const sim = trial()
  run(sim, 'RJ20 RX15 R1 UX2 _5')
  assert.equal(sim.p.bugs, 0)
  assert.equal(sim.p.dash?.y, -1)
})

test('hanging has a time limit and no passive regeneration, landing refreshes', () => {
  const sim = trial({ rank: 3 })
  run(sim, 'RJ33 RXC28 RC215')
  assert.equal(sim.p.pose, 'hang')
  assert.equal(sim.p.bugs, 0)
  run(sim, 'RC27')
  assert.equal(sim.p.hang, 0)
  assert.equal(sim.p.bugs, 0)
  run(sim, 'RC80')
  assert.equal(sim.p.bugs, 1)
  assert.ok(sim.p.grounded)
})

test('a second pull may end in a second hold before touchdown', () => {
  const sim = trial()
  const cues = run(sim, 'RJ26 RXC29 RJC12 RC3 RXC34')
  assert.deepEqual(cues, ['jump', 'dash', 'hang', 'flip', 'dash', 'hang'])
  assert.equal(sim.p.bugs, 0)
})

test('attachments require an unobstructed line, borrow one charge and return it exactly once', () => {
  const sim = trial({
    rings: [point(504, 360)],
    platforms: [ground(0, 540, 1280), ground(350, 351, 58, 145)],
  })
  assert.equal(sim.targetRing, -1)
  const p = new Hunter(point(260, 480), 6)
  grab(p, 0, point(460, 320))
  assert.equal(p.bugs, 1)
  release(p, false)
  assert.equal(p.bugs, 2)
  p.bugs = 0
  springOff(p, 1, 100)
  assert.equal(p.bugs, 1)
  assert.ok(p.vx > TUNE.springSide)
})

test('stomp cools down only its own target', () => {
  const sim = trial({ springs: [spring('mushroom', 282, 472), spring('ray', 297, 488)] })
  run(sim, 'RJ14 R2')
  assert.equal(sim.targetSpring, 0)
  assert.ok(run(sim, 'RJ1').includes('spring'))
  assert.equal(sim.targetSpring, 1)
})

test('spikes take priority over a simultaneous goal, collectibles are optional', () => {
  const sim = trial({ exit: point(260, 540), hazards: [thorn(260, 514, 22)] })
  sim.step(Key.right)
  assert.equal(sim.outcome, 'hit')
  const safe = trial({ exit: point(260, 540) })
  safe.step(Key.right)
  assert.equal(safe.outcome, 'win')
  assert.equal(safe.picked, 0)
})
