import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Trial, type Cue } from '../src/core/trial.ts'
import { Key, combatKeys } from '../src/core/input.ts'
import { inputs } from '../src/core/route.ts'
import { seeded } from '../src/core/math.ts'
import { arenas, floor } from '../src/levels/arenas.ts'
import { rooms } from '../src/levels/index.ts'
import { battles } from '../src/combat/demos.ts'
import { drift, linger, plume } from '../src/combat/venom.ts'
import { remobraPoints } from '../src/combat/remobra-points.ts'
import { jagrasPoints } from '../src/combat/jagras-points.ts'
import { maxLife } from '../src/combat/fight.ts'
import { moves, type Move } from '../src/combat/actions.ts'
import { sheets, frameOf, type Species, type Clip } from '../src/combat/atlas.ts'
import { wroggiPoints } from '../src/combat/wroggi-points.ts'
import { ArenaCamera } from '../src/render/arena.ts'

function play(index: number, route: string) {
  const sim = new Trial(arenas[index])
  const fight = sim.fight!
  const cues: Cue[] = []
  const actions = new Set<Move>()
  const attacks = new Set<string>()
  let maxMist = 0
  for (const mask of inputs(route)) {
    sim.step(mask)
    for (const e of sim.events) cues.push(e.type)
    if (fight.action) actions.add(fight.action.key)
    for (const e of fight.enemies) if (e.phase === 'strike') attacks.add(e.attack)
    for (const e of fight.enemies) {
      if (e.flying)
        assert.ok(
          e.y + remobraPoints[e.frame][6] <= floor + 0.01,
          'a low stroke or trailing tail crossed the floor',
        )
    }
    maxMist = Math.max(fight.mist.length, maxMist)
    if (sim.outcome !== 'live') break
  }
  return { sim, fight, cues, actions, attacks, maxMist }
}

test('the two battle rooms have independent clocks and never enter the chapter list', () => {
  assert.equal(rooms.length, 20)
  const trial = new Trial(rooms[0])
  trial.step(combatKeys)
  assert.equal(trial.ticks, 0)
  assert.equal(trial.fight, undefined)
  const active = play(1, 'R150 A36').sim
  const standby = play(1, '_420').sim
  assert.notEqual(active.fight!.boss, standby.fight!.boss)
  assert.equal(standby.ticks, 0)
  assert.equal(standby.fight!.boss!.clock, 0)
  assert.equal(standby.fight!.life, maxLife)
  assert.equal(standby.fight!.mist.length, 0)
  assert.equal(standby.p.bugs, 2)
  assert.deepEqual(
    standby.fight!.enemies.map((e) => e.kind),
    ['wroggi'],
  )
})

for (const [i, room] of arenas.entries()) {
  test(room.title + ' · replay using only real input, including the last knockdown', () => {
    const { sim, fight, actions, attacks, cues, maxMist } = play(i, battles[room.id])
    assert.equal(sim.outcome, 'win')
    assert.equal(sim.picked, 0)
    assert.equal(fight.life, maxLife)
    assert.ok(fight.enemies.every((e) => !e.hp && e.phase === 'down'))
    assert.equal(cues.filter((e) => e === 'win').length, 1)
    assert.ok(cues.includes('parry'))
    assert.ok(cues.includes('break'))
    if (!i) {
      assert.equal(fight.kills, 5)
      assert.equal(fight.wave, 2)
      assert.ok(cues.includes('wave'))
      assert.ok(actions.has('skycut'))
      assert.ok(actions.has('hard'))
      assert.ok(attacks.has('dart') && attacks.has('bite'))
      assert.ok(actions.has('plunge'))
    } else {
      assert.equal(fight.kills, 1)
      assert.equal(cues.filter((e) => e === 'roar').length, 1)
      assert.ok(cues.includes('dash') && cues.includes('weak'))
      assert.deepEqual([...attacks], ['spit', 'spin', 'tackle', 'pounce'])
      assert.ok(actions.has('counter'))
      assert.ok(cues.includes('hang') && cues.includes('rupture'))
      assert.equal(maxMist, 1)
      assert.equal(fight.mist.length, 0)
    }
    const before = sim.ticks
    sim.step(Key.slash)
    assert.equal(sim.ticks, before)
    assert.equal(sim.events.length, 0)
  })
  test(room.title + ' · taking no action after starting is fatal, retry is fresh', () => {
    const { sim, fight } = play(i, 'R1 _4800')
    assert.equal(sim.outcome, 'hit')
    assert.equal(fight.life, 0)
    const fresh = new Trial(room)
    assert.equal(fresh.fight!.life, maxLife)
    assert.equal(fresh.fight!.wave, 1)
    assert.equal(fresh.fight!.guard, 0)
    assert.equal(fresh.fight!.poison, 0)
    assert.equal(fresh.fight!.freeze, 0)
    assert.equal(fresh.fight!.chain, 0)
    assert.equal(fresh.fight!.hits, 0)
    assert.ok(fresh.fight!.enemies.every((e) => e.hp === e.maxHp))
    assert.equal(fresh.fight!.mist.length, 0)
  })
}

test('spatial reach, recovery, per-beat hit sets and hold-to-chain', () => {
  assert.equal(play(0, 'A32').fight.hits, 0)
  const close = play(0, 'R105 A35')
  assert.equal(close.fight.enemies[0].hp, 33)
  assert.equal(close.fight.hits, 1)
  assert.equal(play(0, 'R105 AB41').fight.action?.key, 'reap')
  const held = play(0, 'R105 B210')
  assert.equal(held.fight.kills, 1)
  assert.deepEqual([...held.actions], ['shield', 'backhand', 'hard'])
  assert.equal(held.fight.action, undefined)
  const sword = play(1, 'R201 A168')
  assert.equal(sword.fight.hits, 4)
  assert.deepEqual([...sword.actions], ['chop', 'side', 'pair'])
  assert.equal(sword.fight.boss!.hp, sword.fight.boss!.maxHp - 71)
  assert.equal(play(0, 'J30 JB9').fight.action?.key, 'plunge')
})

test('the same bite can be rolled, parried or blocked, a backward guard fails', () => {
  const action = (keys: string) => play(0, 'R105 ' + keys)
  const naked = action('_120')
  assert.equal(naked.fight.life, 87)
  const block = action('G120')
  assert.equal(block.fight.life, 97)
  assert.equal(block.fight.parries, 0)
  const parry = action('_50 G70')
  assert.equal(parry.fight.life, 100)
  assert.equal(parry.fight.parries, 1)
  assert.ok(parry.actions.has('counter'))
  assert.equal(action('_50 LG70').fight.life, 87)
  assert.equal(action('_50 V70').fight.life, 100)
})

test('a hit hold pauses motion for both sides and keeps a short input', () => {
  const { sim, fight } = play(0, 'R105')
  for (let i = 0; i < 40 && !fight.freeze; i++) sim.step(Key.slash)
  assert.ok(fight.freeze > 0)
  const [x, time, age] = [sim.p.x, fight.clock, fight.enemies[0].age]
  sim.step(Key.bash)
  while (fight.freeze) sim.step(0)
  assert.deepEqual([sim.p.x, fight.clock, fight.enemies[0].age], [x, time, age])
  for (let i = 0; i < 26 && fight.action?.key !== 'shield'; i++) sim.step(0)
  assert.equal(fight.action?.key, 'shield')
})

test('a broken monster cannot build up a second stun while helpless', () => {
  const { fight } = play(1, 'R1')
  const e = fight.boss!
  e.hurt(7, 120, [])
  assert.equal(e.phase, 'break')
  e.hurt(7, 120, [])
  assert.equal(e.stagger, 0)
})

test('breath starts at the lowered muzzle, creeps forward below the hunter and ignores guard', () => {
  const { sim, fight } = play(1, 'R140 G151')
  const [fog] = fight.mist
  assert.equal(fog.x, fight.boss!.target)
  assert.ok(fog.origin.y > floor - 30)
  assert.ok(Math.abs(fog.origin.x - fight.boss!.mouth.x) < 2)
  assert.deepEqual(plume({ ...fog, age: 0 }), { ...fog.origin, r: 96 * 0.16, h: 37 * 0.16 })
  assert.equal(plume({ ...fog, age: drift }).x, fog.x)
  assert.equal(fog.duration, linger + drift)
  assert.ok(fight.poison > 0 && fight.life <= 87)
  for (let i = 0; i < drift + linger + 60; i++) sim.step(Key.right)
  assert.ok(!fight.mist.includes(fog))
})

test('only the poison sac inflates as the neck extends, and breaking it shortens later clouds', () => {
  const sim = new Trial(arenas[1])
  const f = sim.fight!
  const b = f.boss!
  const clouds = new Set<number>()
  let maxPressure = 0
  for (const mask of inputs(battles['B-2'])) {
    sim.step(mask)
    if (b.attack !== 'spit') assert.equal(b.pressure, 0)
    maxPressure = Math.max(maxPressure, b.pressure)
    assert.ok(b.pressure >= 0 && b.pressure <= 1)
    for (const m of f.mist) clouds.add(m.duration)
  }
  const [first, next] = [...clouds]
  assert.equal(maxPressure, 1)
  assert.equal(b.pressure, 0)
  assert.equal(b.weakened, true)
  assert.ok(next < first * 0.6)
})

test('Remobra holds position and fires once at the locked location, the dart can be deflected', () => {
  const route = 'R105 B145 '
  const { sim, fight } = play(0, route + '_78')
  const flyer = fight.enemies[1]
  assert.equal(flyer.kind, 'remobra')
  const x = flyer.x
  assert.equal(fight.darts.length, 1)
  assert.equal(flyer.danger, undefined)
  for (let i = 0; i < 20; i++) sim.step(Key.right)
  assert.equal(flyer.x, x)
  assert.ok(flyer.y < floor - 117)
  const shot = play(0, route + '_155')
  assert.equal(shot.fight.life, 90)
  assert.ok(shot.fight.poison > 0)
  assert.equal(play(0, route + 'G155').fight.life, 100)
  const counter = play(0, route + '_126 G30 _50')
  assert.equal(counter.fight.parries, 1)
  assert.equal(counter.fight.enemies[1].phase, 'break')
  assert.equal(counter.fight.life, 100)
})

test('the airborne tail hangs below the mouth and curls forward during every hover frame', () => {
  for (let i = 0; i < sheets.remobra.clips.idle; i++) {
    const [hx, hy, mx, my, tx, ty] = remobraPoints[i]
    assert.ok(hx > 45 && mx > hx && hy < 0)
    assert.ok(tx < 0 && ty < my - 24, 'the tail must hang below the head')
  }
})

test('losing sight of the target does not reverse a bite or retarget a shot', () => {
  const { sim, fight } = play(0, 'R104')
  const jaw = fight.enemies[0]
  const lock = jaw.target
  const dir = jaw.face
  assert.equal(jaw.phase, 'wind')
  for (const mask of inputs('RX24 R45')) {
    sim.step(mask)
    assert.equal(jaw.target, lock)
    assert.equal(jaw.face, dir)
  }
  assert.ok(sim.p.x > jaw.x)
})

function webp(name: string) {
  const data = readFileSync(new URL('../public/assets/' + name + '.webp', import.meta.url))
  assert.equal(data.subarray(12, 16).toString(), 'VP8L')
  const fields = data.readUInt32LE(21)
  return [(fields & 16383) + 1, ((fields >>> 14) & 16383) + 1]
}
test('combat sheet sizes, strike intervals and boss collision points agree with generated art', () => {
  for (const name of ['strikes', 'arcs']) assert.deepEqual(webp('hunter/' + name), [12 * 192, 15 * 152])
  for (const move of Object.values(moves)) {
    assert.ok(move.frames.every((i) => i >= 0 && i < 180))
    for (const s of move.strikes) assert.ok(move.frames.includes(s.first) && move.frames.includes(s.last))
  }
  for (const kind of Object.keys(sheets) as Species[]) {
    const { w, h, columns, clips } = sheets[kind]
    let total = 0
    for (const [clip, count] of Object.entries(clips)) {
      assert.equal(frameOf(kind, clip as Clip, 0), total)
      total += count
      assert.equal(frameOf(kind, clip as Clip, 1), total - 1)
    }
    assert.deepEqual(webp('beasts/' + kind), [w * columns, Math.ceil(total / columns) * h])
    assert.equal(
      total,
      { wroggi: wroggiPoints, jagras: jagrasPoints, remobra: remobraPoints }[kind].length,
    )
  }
})

test('camera and collision bounds hold across randomized high-speed input and double vertical launches', () => {
  const rng = seeded(1729)
  for (const room of arenas)
    for (let attempt = 0; attempt < 12; attempt++) {
      const sim = new Trial(room)
      const cam = new ArenaCamera()
      let steps = 0
      const check = (keys: number) => {
        sim.step(keys)
        const { p, fight } = sim
        cam.track(fight!, p, 1 / 120)
        const x = 640 + (p.x - cam.center) * cam.zoom
        const y = cam.ground - (floor - p.y) * cam.zoom
        assert.ok(x >= 50 && x <= 1230 && y > 90 && y <= 684, [p.x, p.y, x, y].join(','))
        assert.ok(p.y <= floor && p.bugs >= 0 && p.bugs <= 2)
        assert.ok(fight!.life >= 0 && fight!.life <= 100)
        for (const e of fight!.enemies) {
          assert.ok(e.x > 0 && e.x < 1280 && e.y <= floor)
          assert.ok(e.hp >= 0 && e.hp <= e.maxHp)
        }
      }
      for (const mask of inputs('RJ47 UX24 U6 UX26 C12 _66 J21')) check(mask)
      while (sim.outcome === 'live' && steps++ < 1750) check(Math.floor(rng() * 2048))
    }
})
