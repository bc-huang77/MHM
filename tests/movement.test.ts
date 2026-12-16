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
import { bark, ground, point, slope, ray, thorn, rock, orbit, at } from '../src/levels/model.ts'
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

test('a low ceiling keeps the hunter tucked until a flat exit', () => {
  const sim = trial({
    spawn: point(86, 376),
    platforms: [ground(0, 376, 1280), ground(183, -78, 187, 419)],
  })
  run(sim, 'R29 RD30 R22')
  assert.equal(sim.p.low, true)
  run(sim, 'RJ4')
  assert.ok(sim.p.low)
  assert.ok(fits(sim.room.platforms, sim.p.x, sim.p.y, sim.p.height))
  run(sim, 'R38')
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
  const sim = trial({ spawn: point(300, 590), platforms: [ground(0, 590, 325), bark(405, 95, 120)] })
  run(sim, 'RJ38 RX7 R18')
  assert.equal(sim.p.wall, 1)
  assert.equal(sim.p.bugs, 1)
  assert.ok(run(sim, 'LJ1').includes('kick'))
  run(sim, 'R116')
  assert.equal(sim.p.wall, 1)
  assert.equal(sim.p.bugs, 1)
  assert.equal(sim.p.vy, TUNE.wallSlide)
  assert.ok(!run(sim, 'J2').includes('kick'))
  run(sim, 'RX2 R4')
  assert.ok(sim.p.canKick)
})

test('locked abilities do not produce advanced actions', () => {
  const sim = trial({
    rank: 0,
    platforms: [ground(0, 540, 360), bark(360, 96, 100)],
    monsters: [ray(300, 475)],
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
  run(sim, 'RJ33 RXV28 RV215')
  assert.equal(sim.p.pose, 'hang')
  assert.equal(sim.p.bugs, 0)
  run(sim, 'RV27')
  assert.equal(sim.p.hang, 0)
  assert.equal(sim.p.bugs, 0)
  run(sim, 'RV80')
  assert.equal(sim.p.bugs, 1)
  assert.ok(sim.p.grounded)
})

test('a second pull may end in a second hold before touchdown', () => {
  const sim = trial()
  const cues = run(sim, 'RJ26 RXV3 R26 RJ12 R3 RXV4 R30')
  assert.deepEqual(cues, ['jump', 'dash', 'hang', 'flip', 'dash', 'hang'])
  assert.equal(sim.p.bugs, 0)
})

test('attachments require an unobstructed line, borrow one charge and return it exactly once', () => {
  const sim = trial({
    rings: [point(504, 360)],
    platforms: [ground(0, 540, 1280), ground(350, 351, 58, 145)],
  })
  run(sim, 'J18')
  assert.equal(sim.targetRing, -1)
  assert.ok(!run(sim, 'C1 _16').includes('swing'))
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

test('one silk tap keeps the rope attached; only a fresh press releases and it cannot re-grab', () => {
  const sim = new Trial(rooms.find((r) => r.id === '04-1')!)
  const entries = run(sim, 'R73 RJ22 RC1 R75')
  assert.equal(entries.filter((e) => e === 'swing').length, 1)
  assert.equal(sim.p.pose, 'swing')
  assert.equal(sim.p.bugs, 0)
  const speed = sim.p.vx
  assert.deepEqual(run(sim, 'RC1'), ['release'])
  assert.equal(sim.p.swing, null)
  assert.equal(sim.p.bugs, 1)
  assert.ok(Math.abs(sim.p.vx - speed) < 2)
  assert.equal(sim.targetRing, 0, 'the same ring is still within reach')
  assert.deepEqual(run(sim, 'RC20 R1'), [])
  assert.equal(sim.p.bugs, 1)
})

test('holding silk does not toggle repeatedly; jumping instead adds height and returns the charge', () => {
  const sim = new Trial(rooms.find((r) => r.id === '04-1')!)
  run(sim, 'R73 RJ22 RC76')
  assert.equal(sim.p.pose, 'swing')
  assert.ok(sim.p.vy > 0)
  assert.deepEqual(run(sim, 'RJC1'), ['release'])
  assert.ok(sim.p.vy < 0)
  assert.equal(sim.p.bugs, 1)
  assert.ok(!run(sim, 'RC25').includes('swing'))
})

test('a tap just before the ring is in range is buffered once; a stale hold cannot grab it', () => {
  const mine = rooms.find((r) => r.id === '04-1')!
  const early = new Trial(mine),
    stale = new Trial(mine)
  run(early, 'R73 RJC1 RJ12')
  assert.equal(early.p.swing?.index, 0)
  run(stale, 'R34 RC39 RJC16')
  assert.equal(stale.targetRing, 0)
  assert.equal(stale.p.swing, null)
})

test('roll after a dash suspends even when a ring is nearby and a second bug is free', () => {
  const sim = trial({ rings: [point(525, 252)] })
  run(sim, 'RJ30 RX24 RV1 R28')
  assert.equal(sim.p.pose, 'hang')
  assert.equal(sim.targetRing, -1)
  assert.equal(sim.p.bugs, 1)
  assert.deepEqual(run(sim, 'RJ1'), ['flip'])
  assert.equal(sim.targetRing, 0)
  assert.deepEqual(run(sim, 'RC1'), ['swing'])
  assert.equal(sim.p.bugs, 0)
})

test('silk grabs a nearby ring during the dash hang window and never triggers hang', () => {
  const withRing = trial({ rings: [point(525, 252)] })
  run(withRing, 'RJ30 RX24')
  assert.ok(withRing.p.hangWindow > 0)
  assert.equal(withRing.targetRing, 0)
  assert.deepEqual(run(withRing, 'RC1'), ['swing'])
  assert.equal(withRing.p.pose, 'swing')
  assert.equal(withRing.p.bugs, 0)

  const noRing = trial({ rank: 3 })
  const cues = run(noRing, 'RJ30 RX24 RC1 R28')
  assert.ok(!cues.includes('hang'))
  assert.equal(noRing.p.hang, 0)
})

test('roll triggers ground roll on ground, hang after dash, and no accidental roll when landing from dash', () => {
  const groundRoll = trial({ rank: 3 })
  assert.ok(run(groundRoll, 'V5').includes('roll'))
  assert.equal(groundRoll.p.pose, 'roll')

  const airHang = trial({ rank: 3 })
  const airCues = run(airHang, 'RJ30 RX6 RV1 R25')
  assert.ok(airCues.includes('hang'))
  assert.ok(!airCues.includes('roll'))

  const landFromDash = trial({ rank: 3 })
  const landCues = run(landFromDash, 'RJ12 RDX5 RDXV2 R30')
  assert.ok(landCues.includes('dash'))
  assert.ok(landCues.includes('land'))
  assert.ok(!landCues.includes('hang'))
  assert.ok(!landCues.includes('roll'))
  assert.equal(landFromDash.p.pendingHang, false)
  assert.ok(landFromDash.p.grounded)
})

test('one tap per action transfers to the next ring without refunding twice', () => {
  const sim = new Trial(rooms.find((r) => r.id === '04-3')!)
  run(sim, 'R50 RJC1 RJ39 R64')
  assert.equal(sim.p.swing?.index, 0)
  run(sim, 'RC1 R39')
  assert.equal(sim.p.swing, null)
  assert.equal(sim.p.bugs, 1)
  assert.equal(sim.targetRing, 1)
  run(sim, 'RC1 R66')
  assert.equal(sim.p.pose, 'swing')
  assert.equal(sim.p.bugs, 0)
  assert.deepEqual(run(sim, 'RCJ1'), ['release'])
  assert.equal(sim.p.bugs, 1)
})

test('stomp cools down only its own target', () => {
  const sim = trial({ monsters: [ray(282, 472), ray(297, 488)] })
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

test('downhill sprint stays upright, a tapped slide lasts the whole slope in either direction', () => {
  for (const dir of [1, -1]) {
    const floor = slope(80, dir > 0 ? 250 : 490, 640, dir * 240)
    const x = dir > 0 ? 100 : 700
    const setup = { spawn: point(x, top(floor, x)), platforms: [floor] }
    const runner = trial(setup),
      slider = trial(setup)
    const arrow = dir > 0 ? Key.right : Key.left
    for (let i = 0; i < 132; i++) {
      runner.step(arrow)
      slider.step(i === 0 ? Key.down : 0)
      assert.equal(slider.p.pose, 'slope')
      assert.equal(slider.p.y, top(floor, slider.p.x))
      assert.equal(slider.p.face, dir)
    }
    assert.equal(runner.p.pose, 'run')
    assert.equal(Math.abs(runner.p.vx), TUNE.run)
    assert.equal(Math.abs(slider.p.vx), TUNE.maxSlope)
    slider.step(arrow | Key.jump)
    assert.equal(slider.p.pose, 'leap')
    assert.ok(Math.abs(slider.p.vx) > TUNE.run)
    assert.equal(slider.p.slideGrade, 0)
    runner.step(arrow | Key.down)
    runner.step(dir > 0 ? Key.left : Key.right)
    assert.equal(runner.p.slideGrade, 0)
  }
})

test('a single tap before the roots carries the slide through the tunnel and all the way downhill', () => {
  const room = rooms.find((r) => r.id === '00-2')!
  for (const afterTap of [0, Key.right]) {
    const sim = new Trial(room)
    run(sim, 'R29 RD1')
    const poses = new Set<string>()
    for (let i = 0; i < 163; i++) {
      sim.step(afterTap)
      poses.add(sim.p.pose)
    }
    assert.deepEqual([...poses], ['slide', 'slope'])
    assert.equal(sim.p.pose, 'slope')
    assert.equal(sim.p.vx, TUNE.maxSlope)
    assert.ok(sim.p.x >= 665)
    run(sim, 'RJ82 R102')
    assert.equal(sim.outcome, 'win')
    assert.equal(sim.picked, 7)
  }
})

test('holding down from the tunnel through a slope jump does not cancel takeoff', () => {
  const sim = new Trial(rooms[1])
  const events = run(sim, 'R29 RD164 RDJ32 RJ45 R100')
  assert.equal(events.filter((e) => e === 'slope').length, 1)
  assert.equal(sim.outcome, 'win')
})

test('the slide ends on flat ground even if the steering stick is released', () => {
  const sim = trial({
    spawn: point(144, 322),
    platforms: [slope(100, 300, 320, 160), ground(420, 460, 600)],
  })
  run(sim, 'RD12 _105')
  assert.equal(sim.p.ground, 1)
  assert.equal(sim.p.slideGrade, 0)
  assert.equal(sim.p.pose, 'stand')
})

test('touching a wall cancels ascent, neutral continues sliding and an opposite kick gains height', () => {
  const sim = trial({ spawn: point(275, 530), platforms: [ground(0, 530, 350), bark(350, 50, 210)] })
  assert.ok(run(sim, 'R12 RJ26').includes('wall'))
  const p = sim.p
  assert.equal(p.vy, TUNE.wallSlide)
  const y = p.y
  for (let i = 0; i < 45; i++) {
    sim.step(i < 22 ? Key.right : 0)
    assert.equal(p.pose, 'wall')
    assert.ok(p.y > y)
    assert.equal(p.vy, TUNE.wallSlide)
  }
  assert.ok(run(sim, 'LJ32').includes('kick'))
  assert.ok(p.x < 300 && p.y < y)
})

test('quick taps during the pull or the follow-up window latch suspension without holding roll', () => {
  for (const tape of ['RJ30 RX6 RV1 R25', 'RJ30 RX25 RV1 R5']) {
    const sim = trial({ rank: 3 })
    assert.ok(run(sim, tape).includes('hang'))
    const { x, y } = sim.p
    run(sim, '_30 D18 L10')
    assert.equal(sim.p.hang > 0, true)
    assert.equal(sim.p.y, y)
    assert.equal(sim.p.x, x)
    const events = run(sim, 'DJ1')
    assert.deepEqual(events, ['drop'])
    assert.equal(sim.p.hang, 0)
    assert.equal(sim.p.vy, TUNE.fastFall)
    assert.equal(sim.p.x, x)
    assert.equal(sim.p.bugs, 0)
    assert.deepEqual(run(sim, '_28'), ['land'])
    assert.equal(sim.p.bugs, 1)
  }
})

test('a single tap expires after two seconds, and a normal jump flips before timeout', () => {
  for (const flip of [true, false]) {
    const sim = trial({ rank: 3 })
    run(sim, 'RJ30 RX23 RV1 _238')
    assert.equal(sim.p.pose, 'hang')
    assert.equal(sim.p.bugs, 0)
    if (flip) {
      assert.ok(run(sim, 'LJ1').includes('flip'))
      assert.ok(sim.p.vx < 0 && sim.p.vy < 0)
    } else {
      run(sim, '_4')
      assert.equal(sim.p.pose, 'fall')
      assert.equal(sim.p.bugs, 0)
    }
  }
})

test('a moving rock carries the hunter over many reversals and is never a stomp target', () => {
  const deck = rock(350, 440, 155, orbit(47, 64, 2.4))
  const sim = trial({ spawn: point(409, 440), platforms: [deck] })
  const other = new Trial(sim.room)
  for (let i = 0; i < 2400; i++) {
    sim.step(i === 0 ? Key.up : 0)
    const pos = at(deck, sim.time)
    assert.equal(sim.p.ground, 0)
    assert.equal(sim.p.y, pos.y)
    assert.ok(Math.abs(sim.p.x - pos.x - 59) < 1e-7)
    assert.equal(sim.events.length, 0)
  }
  assert.equal(other.surfaces[0].x, 350)
  assert.equal(other.surfaces[0].y, 440)
  assert.deepEqual(run(sim, 'J1'), ['jump'])
  assert.equal(sim.targetSpring, -1)
  assert.ok(!run(sim, '_1 J2').includes('spring'))
  assert.deepEqual(run(sim, '_120'), ['land'])
})

test('moving deck catches a landing from above and refills all charges', () => {
  const sim = trial({
    spawn: point(90, 510),
    platforms: [ground(0, 510, 145), rock(300, 485, 260, orbit(8, 18, 1.7))],
  })
  run(sim, 'RJ31 RX23')
  assert.equal(sim.p.bugs, 1)
  assert.ok(run(sim, 'R35 _70').includes('land'))
  assert.equal(sim.p.ground, 1)
  assert.equal(sim.p.bugs, 2)
  assert.equal(sim.p.pose, 'stand')
})
