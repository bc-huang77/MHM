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
import { toadversaryPoints } from '../src/combat/toadversary-points.ts'
import { maxLife } from '../src/combat/fight.ts'
import {
  AURA_DURATIONS,
  GP_FOLLOW_UP,
  GP_LOCK,
  GP_WINDOW,
  lsMoves,
  lsStateFrames,
  moves,
  snsMoves,
  type Move,
  type Weapon,
} from '../src/combat/actions.ts'
import { Beast } from '../src/combat/enemies.ts'
import { sheets, frameOf, type Species, type Clip } from '../src/combat/atlas.ts'
import { wroggiPoints } from '../src/combat/wroggi-points.ts'
import { ArenaCamera } from '../src/render/arena.ts'

function play(index: number, route: string, weapon: Weapon = 'sns') {
  const sim = new Trial(arenas[index], weapon)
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
  if (room.arena === 'training') continue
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
      {
        wroggi: wroggiPoints,
        jagras: jagrasPoints,
        remobra: remobraPoints,
        toadversary: toadversaryPoints,
      }[kind].length,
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
      for (const mask of inputs('RJ47 UX24 U6 UX26 V12 _66 J21')) check(mask)
      while (sim.outcome === 'live' && steps++ < 1750) check(Math.floor(rng() * 4096))
    }
})

test('Long Sword atlas indices, frame counts and state frame constants match the 64-frame spec', () => {
  for (const move of Object.values(snsMoves)) {
    assert.ok(move.frames.every((i) => i >= 0 && i < 180))
  }
  const expectedLengths: Record<keyof typeof lsMoves, number> = {
    overhead: 42,
    thrust: 30,
    rising: 40,
    fade: 44,
    spiritGP: 60,
    spiritParry: 28,
    gpCounter: 46,
    airSlash: 34,
    airPlunge: 22,
    airPlungeLand: 26,
  }
  for (const [name, move] of Object.entries(lsMoves)) {
    assert.equal(move.frames.length, expectedLengths[name as keyof typeof lsMoves], name)
    assert.ok(
      move.frames.every((i) => i >= 0 && i < 57),
      name,
    )
    for (const s of move.strikes) {
      assert.ok(move.frames.includes(s.first) && move.frames.includes(s.last), name)
    }
  }
  assert.ok(!lsMoves.spiritGP.frames.includes(30), 'whiff skips parry clang frame 30')
  assert.equal(lsMoves.spiritParry.frames[0], 30)
  assert.deepEqual(lsStateFrames, { hurt: [57, 58], down: [59, 60, 61], ready: [62, 63] })
})

test('Long Sword X 3-hit combo chains while held, kills Jagras cleanly, and cancels early into RT or roll', () => {
  const held = play(0, 'R105 A120', 'longsword')
  assert.deepEqual([...held.actions], ['overhead', 'thrust', 'rising'])
  assert.equal(held.fight.kills, 1)
  assert.equal(held.fight.action, undefined, 'holding X stops after rising without auto-looping')

  // Early cancel from overhead at tick 26 into RT (spiritGP) and into roll (B)
  const cancelRt = new Trial(arenas[0], 'longsword')
  cancelRt.step(Key.slash)
  for (let i = 0; i < 25; i++) cancelRt.step(0)
  assert.equal(cancelRt.fight!.action?.key, 'overhead')
  cancelRt.step(Key.special)
  assert.equal(cancelRt.fight!.action?.key, 'spiritGP')

  const cancelRoll = new Trial(arenas[0], 'longsword')
  cancelRoll.step(Key.slash)
  for (let i = 0; i < 25; i++) cancelRoll.step(0)
  cancelRoll.step(Key.roll)
  assert.equal(cancelRoll.fight!.action, undefined)
  assert.equal(cancelRoll.p.rolling, true)

  // Releasing & pressing X cancels rising at tick 23 into a fresh overhead
  const reloop = new Trial(arenas[1], 'longsword')
  for (let i = 0; i <= 26 + 18; i++) reloop.step(Key.slash)
  assert.equal(reloop.fight!.action?.key, 'rising')
  for (let i = 0; i < 22; i++) reloop.step(0)
  assert.equal(reloop.fight!.action?.key, 'rising')
  reloop.step(Key.slash)
  assert.equal(reloop.fight!.action?.key, 'overhead')
})

test('Long Sword fade slash retreats -72px neutrally keeping facing, advances +36px forward, and cancels at 26t/30t', () => {
  // Neutral Y close to Jagras: retreats -72px without being blocked by Jagras, keeps facing right
  const back = new Trial(arenas[0], 'longsword')
  for (let i = 0; i < 105; i++) back.step(Key.right)
  const startX = back.p.x
  assert.equal(back.p.face, 1)
  back.step(Key.bash)
  assert.equal(back.fight!.action?.key, 'fade')
  for (let i = 0; i < 44; i++) {
    back.step(0)
    if (back.fight!.freeze) {
      while (back.fight!.freeze) back.step(0)
    }
  }
  assert.equal(back.p.face, 1)
  assert.ok(Math.abs(back.p.x - (startX - 72)) < 0.5, `expected -72px retreat, got ${back.p.x - startX}`)

  // Forward + Y in open space: advances +36px keeping facing right
  const fwd = new Trial(arenas[0], 'longsword')
  fwd.step(Key.right)
  const fx0 = fwd.p.x
  fwd.step(Key.right | Key.bash)
  assert.equal(fwd.fight!.action?.key, 'fade')
  for (let i = 0; i < 44; i++) fwd.step(0)
  assert.equal(fwd.p.face, 1)
  assert.ok(Math.abs(fwd.p.x - (fx0 + 36)) < 0.5, `expected +36px advance, got ${fwd.p.x - fx0}`)

  // Cancel timing: X2 (thrust) and RT at 26t; roll blocked at 26t and allowed at 30t
  const fadeToX2 = new Trial(arenas[0], 'longsword')
  fadeToX2.step(Key.bash)
  for (let i = 0; i < 25; i++) fadeToX2.step(0)
  fadeToX2.step(Key.slash)
  assert.equal(fadeToX2.fight!.action?.key, 'thrust')

  const fadeToRoll = new Trial(arenas[0], 'longsword')
  fadeToRoll.step(Key.bash)
  for (let i = 0; i < 25; i++) fadeToRoll.step(0)
  fadeToRoll.step(Key.roll)
  assert.equal(fadeToRoll.fight!.action?.key, 'fade', 'roll cannot cancel fade at 26t')
  for (let i = 0; i < 3; i++) fadeToRoll.step(0)
  fadeToRoll.step(Key.roll)
  assert.equal(fadeToRoll.fight!.action, undefined)
  assert.equal(fadeToRoll.p.rolling, true)
})

test('Long Sword RT spiritGP emits glint on tick 4 and whiff sets gpLock blocking spam', () => {
  const sim = new Trial(arenas[0], 'longsword')
  const f = sim.fight!
  let glintTick = -1
  sim.step(Key.special)
  assert.equal(f.action?.key, 'spiritGP')
  assert.equal(f.gpActive, true)
  for (let t = 1; t <= GP_WINDOW; t++) {
    sim.step(0)
    assert.equal(f.gpActive, true, `tick ${t} should stay inside GP window`)
    if (sim.events.some((e) => e.type === 'spiritGlint')) glintTick = t
  }
  assert.equal(glintTick, 4)
  sim.step(0)
  assert.equal(f.gpActive, false)
  assert.equal(f.gpLock, GP_LOCK)
  // Finish whiff recovery (60t total)
  for (let t = GP_WINDOW + 2; t <= 60; t++) sim.step(0)
  assert.equal(f.action, undefined)
  assert.ok(f.gpLock > 0)
  // Immediate RT mash is blocked by gpLock
  sim.step(Key.special)
  assert.equal(f.action, undefined)
  // Wait out remaining gpLock
  while (f.gpLock > 0) sim.step(0)
  sim.step(Key.special)
  assert.equal(sim.fight!.action?.key, 'spiritGP')
})

test('Long Sword GP parries Jagras bite with zero damage, levels aura, enables Y gpCounter, and chains RT->RT', () => {
  const { fight, actions, cues } = play(0, 'R105 _50 S70', 'longsword')
  assert.equal(fight.life, maxLife)
  assert.equal(fight.parries, 1)
  assert.equal(fight.gpLock, 0)
  assert.ok(actions.has('spiritParry'))
  assert.ok(cues.includes('spiritParry'))
  assert.ok(cues.includes('auraUp'))
  assert.equal(fight.auraLevel, 1)
  assert.ok(fight.auraTimer > 3500 && fight.auraTimer <= AURA_DURATIONS[1])

  // Single parry cleaving 2 adjacent Jagras levels aura ONLY ONCE
  const cleave = new Trial(arenas[0], 'longsword')
  const clf = cleave.fight!
  for (let i = 0; i < 105; i++) cleave.step(Key.right)
  const c1 = clf.enemies[0]
  const c2 = new Beast('jagras', c1.x + 12, 0, -1)
  c1.hp = 200
  c2.hp = 200
  clf.enemies.splice(1, 1, c2)
  for (let i = 0; i < 50; i++) cleave.step(0)
  cleave.step(Key.special)
  for (let i = 0; i < 45; i++) cleave.step(0)
  assert.equal(clf.parries, 1)
  assert.equal(clf.hits, 2, 'single spiritParry cleaves both adjacent Jagras')
  assert.equal(clf.auraLevel, 1, 'cleaving two enemies in one parry levels aura at most once')

  // Consecutive RT -> RT GP chain against two staggered Jagras bites (second approaches from behind)
  const chain = new Trial(arenas[0], 'longsword')
  const cf = chain.fight!
  for (let i = 0; i < 105; i++) chain.step(Key.right)
  const j1 = cf.enemies[0]
  const j2 = new Beast('jagras', chain.p.x - 190, 0, 1)
  j1.hp = 200
  j2.hp = 200
  cf.enemies.splice(1, 1, j2)
  for (let i = 0; i < 50; i++) chain.step(0)
  // j2 winds up a bite from the left to arrive right after we chain RT at tick 6 of spiritParry
  j2.x = chain.p.x - 190
  j2.face = 1
  j2.phase = 'wind'
  j2.attack = 'bite'
  j2.age = 55
  j2.duration = 67
  j2.connected = false
  j2.target = chain.p.x + 10
  j2.origin = { x: j2.x, y: j2.y }
  chain.step(Key.special)
  let parriedFirst = false
  let chainedSecond = false
  for (let i = 0; i < 90; i++) {
    const pressRt =
      parriedFirst && !chainedSecond && cf.action?.key === 'spiritParry' && cf.action.age >= 6
    chain.step(pressRt ? Key.left | Key.special : 0)
    if (pressRt) chainedSecond = true
    if (cf.parries === 1 && !parriedFirst) parriedFirst = true
  }
  assert.equal(cf.life, maxLife)
  assert.equal(cf.parries, 2, 'second incoming bite must trigger chained RT -> RT GP')
  assert.equal(cf.gpLock, 0)
  assert.equal(cf.auraLevel, 2, 'two chained melee GP parries level aura to yellow')
})

test('Long Sword aura tiers 0->1->2->3, Red refresh, Red gpCounter damage, and 3->2->1->0 decay', () => {
  const sim = new Trial(arenas[1], 'longsword')
  const f = sim.fight!
  const boss = f.boss!
  for (let i = 0; i < 160; i++) sim.step(Key.right)
  // Helper: trigger a deterministic Wroggi tackle GP and let spiritParry connect
  const triggerBossGp = () => {
    boss.phase = 'wind'
    boss.attack = 'tackle'
    boss.age = 54
    boss.duration = 62
    boss.connected = false
    boss.target = sim.p.x - 10
    boss.origin = { x: boss.x, y: boss.y }
    sim.step(Key.special)
    for (let i = 0; i < 45; i++) sim.step(0)
  }

  triggerBossGp()
  assert.equal(f.auraLevel, 1)
  assert.equal(f.life, maxLife)

  triggerBossGp()
  assert.equal(f.auraLevel, 2)

  triggerBossGp()
  assert.equal(f.auraLevel, 3)

  // Let Red tick down 100 ticks then GP again to verify Red timer refreshes to 3000
  for (let i = 0; i < 100; i++) sim.step(0)
  const beforeRefresh = f.auraTimer
  assert.ok(beforeRefresh < AURA_DURATIONS[3] - 80)

  boss.phase = 'wind'
  boss.attack = 'tackle'
  boss.age = 54
  boss.duration = 62
  boss.connected = false
  boss.target = sim.p.x - 10
  boss.origin = { x: boss.x, y: boss.y }
  sim.step(Key.special)
  // Wait for spiritParry to trigger and hit (refreshing Red), then cancel at tick 14 into Y gpCounter!
  let gpCounterUsed = false
  let counterDamage = 0
  let refreshed = false
  for (let i = 0; i < 90; i++) {
    const canY =
      f.action?.key === 'spiritParry' && f.action.age >= 14 && f.gpFollowUp > 0 && !gpCounterUsed
    sim.step(canY ? Key.bash : 0)
    if (sim.events.some((e) => e.type === 'auraUp' && e.amount === 3)) refreshed = true
    if (canY) {
      assert.equal(f.action?.key, 'gpCounter')
      assert.equal(f.gpFollowUp, 0)
      gpCounterUsed = true
    }
    if (gpCounterUsed) {
      for (const ev of sim.events) {
        if ((ev.type === 'cut' || ev.type === 'weak') && ev.amount) counterDamage = ev.amount
      }
    }
  }
  assert.ok(refreshed, 'Red aura GP refreshes Red timer')
  assert.ok(gpCounterUsed, 'Y during gpFollowUp triggers gpCounter')
  assert.ok(
    counterDamage === 65 || counterDamage === 91,
    `expected Red gpCounter 65 (body) or 91 (weakspot), got ${counterDamage}`,
  )
  assert.equal(GP_FOLLOW_UP, 42)

  // Test full aura decay 3 -> 2 -> 1 -> 0 (keep boss passive so hunter doesn't die during 83s)
  const downs: number[] = []
  boss.hp = boss.maxHp
  const stepDecay = (ticks: number) => {
    for (let i = 0; i < ticks; i++) {
      boss.phase = 'rest'
      boss.age = 0
      boss.duration = 200
      sim.step(0)
      for (const ev of sim.events) if (ev.type === 'auraDown') downs.push(ev.amount!)
    }
  }
  stepDecay(f.auraTimer)
  assert.equal(f.auraLevel, 2)
  assert.equal(f.auraTimer, AURA_DURATIONS[2])
  stepDecay(AURA_DURATIONS[2])
  assert.equal(f.auraLevel, 1)
  assert.equal(f.auraTimer, AURA_DURATIONS[1])
  stepDecay(AURA_DURATIONS[1])
  assert.equal(f.auraLevel, 0)
  assert.equal(f.auraTimer, 0)
  assert.deepEqual(downs, [2, 1, 0])
})

test('Long Sword GP deflects Remobra dart without leveling aura, and Wroggi poison mist ignores GP', () => {
  // Kill Jagras with X combo, wait for Remobra dart, GP it
  const sim = new Trial(arenas[0], 'longsword')
  const f = sim.fight!
  for (const mask of inputs('R105 A120')) sim.step(mask)
  assert.equal(f.kills, 1)
  const flyer = f.enemies[1]
  // Wait until dart is close to hunter
  let deflected = false
  let brokeFlyer = false
  for (let i = 0; i < 420; i++) {
    const dartNear = f.darts.some((d) => !d.returned && Math.abs(d.x - sim.p.x) < 48)
    sim.step(dartNear && !f.action ? Key.special : 0)
    if (f.darts.some((d) => d.returned)) deflected = true
    if (flyer.phase === 'break') brokeFlyer = true
  }
  assert.ok(deflected, 'GP must deflect incoming Remobra dart')
  assert.equal(f.parries, 1)
  assert.equal(f.life, maxLife)
  assert.equal(f.poison, 0)
  assert.equal(f.auraLevel, 0, 'dart deflection alone must not level up blade aura')
  assert.ok(brokeFlyer, 'returned dart breaks Remobra')

  // Wroggi poison mist ignores Long Sword GP (even when gpActive is true on contact!)
  const mist = new Trial(arenas[1], 'longsword')
  const mf = mist.fight!
  for (let i = 0; i < 140; i++) mist.step(Key.right)
  let pressedDuringMist = false
  let gpWasActiveOnPoison = false
  for (let i = 0; i < 220; i++) {
    const startGp = !pressedDuringMist && mf.mist.length > 0 && mf.mist[0].age >= 18
    if (startGp) pressedDuringMist = true
    const wasGp = mf.gpActive || startGp
    mist.step(startGp ? Key.special : 0)
    if (wasGp && mf.poison > 0) gpWasActiveOnPoison = true
  }
  assert.ok(pressedDuringMist && gpWasActiveOnPoison, 'GP must be active when poison mist hits')
  assert.ok(mf.poison > 0 && mf.life < maxLife, 'poison mist must bypass GP')
  assert.equal(mf.parries, 0)
})

test('Long Sword airSlash hangs briefly, 1-hits Remobra knockdown, and airPlunge fast-falls into landing cleave', () => {
  // Air X (airSlash): brief air hang + 1-hit knocks down hovering Remobra
  const sim = new Trial(arenas[0], 'longsword')
  const f = sim.fight!
  const flyer = f.enemies[1]
  // Move under Remobra, jump and airSlash
  sim.p.x = flyer.x - 60
  sim.p.face = 1
  for (let i = 0; i < 20; i++) sim.step(Key.jump)
  sim.step(Key.slash)
  assert.equal(f.action?.key, 'airSlash')
  assert.ok(sim.p.vy <= 125, 'airSlash caps fall speed during brief air hang')
  let knocked = false
  for (let i = 0; i < 40; i++) {
    sim.step(0)
    if (flyer.phase === 'break') knocked = true
  }
  assert.ok(knocked, 'airSlash 13 stagger must knock down flying Remobra in 1 hit')

  // Air Y (airPlunge): fast fall (vy >= 520) -> landing transitions into airPlungeLand ground cleave
  const plunge = new Trial(arenas[0], 'longsword')
  const pf = plunge.fight!
  const jagras = pf.enemies[0]
  for (let i = 0; i < 95; i++) plunge.step(Key.right)
  for (let i = 0; i < 24; i++) plunge.step(Key.jump)
  plunge.step(Key.bash)
  assert.equal(pf.action?.key, 'airPlunge')
  assert.ok(plunge.p.vy >= 520)
  let sawLandCleave = false
  const startHp = jagras.hp
  for (let i = 0; i < 60; i++) {
    plunge.step(0)
    if (plunge.fight!.action?.key === 'airPlungeLand') sawLandCleave = true
  }
  assert.ok(sawLandCleave, 'touchdown must transition airPlunge into airPlungeLand')
  assert.equal(jagras.hp, startHp - 34, 'airPlunge + airPlungeLand must hit once for 34 base damage')
})

test('Long Sword holds camera and collision bounds under randomized high-speed input', () => {
  const rng = seeded(2026)
  for (const room of arenas)
    for (let attempt = 0; attempt < 8; attempt++) {
      const sim = new Trial(room, 'longsword')
      const cam = new ArenaCamera()
      let steps = 0
      while (sim.outcome === 'live' && steps++ < 1500) {
        sim.step(Math.floor(rng() * 4096))
        const { p, fight } = sim
        cam.track(fight!, p, 1 / 120)
        assert.ok(p.x >= 42 && p.x <= 1238 && p.y <= floor)
        assert.ok(fight!.life >= 0 && fight!.life <= 100)
        assert.ok(fight!.auraLevel >= 0 && fight!.auraLevel <= 3)
      }
    }
})

test('Toadversary training ground: immortal dummy & hunter regen, head weakspot, stagger -> refresh cycle', () => {
  const sim = new Trial(arenas[2], 'longsword')
  const f = sim.fight!
  assert.equal(f.isTraining, true)
  assert.equal(f.enemies.length, 1)
  const dummy = f.dummy!
  assert.equal(dummy.kind, 'toadversary')
  assert.equal(dummy.dummy, true)
  assert.equal(dummy.x, 840)

  // Move to melee range and compare torso (1.0x in idle) vs lowered head weakspot (1.4x in bow)
  for (let i = 0; i < 120; i++) sim.step(Key.right)
  // SnS shield bash (high 72, power 13) hits torso in idle mode (1.0x), and lowered head in bow mode (1.4x)
  const snsSim = new Trial(arenas[2], 'sns')
  const snsF = snsSim.fight!
  for (let i = 0; i < 170; i++) snsSim.step(Key.right)
  snsSim.step(Key.bash)
  for (let i = 0; i < 65; i++) snsSim.step(0)
  assert.equal(snsF.lastWeak, false, 'ground shield bash in idle mode hits torso (1.0x)')
  assert.equal(snsF.lastHit, 13)
  snsF.setTrainingMode('bow')
  snsSim.step(Key.bash)
  for (let i = 0; i < 65; i++) snsSim.step(0)
  assert.equal(snsF.lastWeak, true, 'ground shield bash in bow mode hits lowered head weakspot (1.4x)')
  assert.equal(snsF.lastHit, Math.round(13 * 1.4))

  f.setTrainingMode('bow')
  sim.step(Key.slash)
  for (let i = 0; i < 45; i++) sim.step(0)
  assert.ok(f.lastHit > 0, 'slash must hit Toadversary')
  assert.equal(f.lastWeak, true, 'Long Sword overhead in bow mode hits lowered head weakspot')
  assert.equal(dummy.hp, dummy.maxHp, 'Toadversary must never lose HP')
  assert.ok(f.comboDamage >= f.lastHit && f.dps > 0)

  // Direct stagger verification: 120 stagger triggers break (160t) -> refresh (72t) -> chase
  dummy.hurt(50000, 120, [])
  assert.equal(dummy.hp, dummy.maxHp, 'massive damage must not kill Toadversary')
  assert.equal(dummy.phase, 'break')
  for (let i = 0; i < 160; i++) sim.step(0)
  assert.equal(dummy.phase, 'refresh')
  for (let i = 0; i < 72; i++) sim.step(0)
  assert.equal(dummy.phase, 'chase')

  // Hunter immortality & 2s regen in training mode under repeated stomp hits
  f.setTrainingMode('stomp')
  let minLife = maxLife
  for (let i = 0; i < 900; i++) {
    sim.step(0)
    minLife = Math.min(minLife, f.life)
    assert.ok(f.life >= 1, 'hunter life must never drop to 0 in training')
    assert.equal(sim.outcome, 'live', 'training must never end in hit/win')
  }
  assert.ok(minLife < maxLife, 'stomp must hit standing hunter at melee range')
  // Switch back to idle and wait for 2s regenWait + full recovery
  f.setTrainingMode('idle')
  for (let i = 0; i < 360; i++) sim.step(0)
  assert.equal(f.life, maxLife, 'hunter must regenerate back to full HP after 2s idle')

  // Reset stats clears all training readouts
  f.resetTrainingStats()
  assert.equal(f.lastHit, 0)
  assert.equal(f.lastWeak, false)
  assert.equal(f.comboDamage, 0)
  assert.equal(f.comboHits, 0)
  assert.equal(f.dps, 0)
  assert.equal(f.parries, 0)
  assert.equal(f.hits, 0)
})

test('Toadversary stomp mode: Long Sword RT GP parries melee slam, levels aura to White, and updates stats', () => {
  const sim = new Trial(arenas[2], 'longsword')
  const f = sim.fight!
  const dummy = f.dummy!
  for (let i = 0; i < 110; i++) sim.step(Key.right)
  f.setTrainingMode('stomp')
  let gpPressed = false
  for (let i = 0; i < 220; i++) {
    const pressGp = !gpPressed && dummy.phase === 'strike' && dummy.fraction >= 0.14
    if (pressGp) gpPressed = true
    sim.step(pressGp ? Key.special : 0)
  }
  assert.ok(gpPressed, 'dummy must enter stomp strike')
  assert.equal(f.parries, 1, 'Long Sword RT GP must parry Toadversary stomp')
  assert.equal(f.auraLevel, 1, 'parrying Toadversary stomp at melee range must level aura to White')
  assert.equal(f.life, maxLife)
  assert.ok(f.lastHit > 0 && f.comboDamage > 0 && f.dps > 0)
})

test('Toadversary spout mode: Long Sword GP and SnS Perfect Guard deflect projectile back into dummy', () => {
  // 1. Long Sword RT GP deflection
  const ls = new Trial(arenas[2], 'longsword')
  const lsf = ls.fight!
  lsf.setTrainingMode('spout')
  let lsDeflected = false
  for (let i = 0; i < 340; i++) {
    const near = lsf.darts.some((d) => !d.returned && Math.abs(d.x - ls.p.x) < 42)
    ls.step(near && !lsf.action ? Key.special : 0)
    if (lsf.darts.some((d) => d.returned)) lsDeflected = true
  }
  assert.ok(lsDeflected, 'Long Sword GP must deflect Toadversary spout dart')
  assert.equal(lsf.parries, 1)
  assert.equal(lsf.life, maxLife)
  assert.equal(lsf.poison, 0)
  assert.equal(lsf.lastHit, 22, 'deflected dart hitting Toadversary must register 22 damage')
  assert.ok(lsf.comboDamage >= 22 && lsf.dps > 0)

  // 2. SnS LT Perfect Guard deflection
  const sns = new Trial(arenas[2], 'sns')
  const snsf = sns.fight!
  snsf.setTrainingMode('spout')
  let snsDeflected = false
  for (let i = 0; i < 340; i++) {
    const near = snsf.darts.some((d) => !d.returned && Math.abs(d.x - sns.p.x) < 48)
    sns.step(near ? Key.guard : 0)
    if (snsf.darts.some((d) => d.returned)) snsDeflected = true
  }
  assert.ok(snsDeflected, 'SnS Perfect Guard must deflect Toadversary spout dart')
  assert.equal(snsf.parries, 1)
  assert.equal(snsf.life, maxLife)
  assert.equal(snsf.lastHit, 22)
})
