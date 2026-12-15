import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byChapter, chapters, rooms } from '../src/levels/index.ts'
import { inputs } from '../src/core/route.ts'
import { Trial } from '../src/core/trial.ts'
import type { Cue } from '../src/core/trial.ts'
import { routes } from '../src/levels/routes.ts'
import { fits } from '../src/character/geometry.ts'
import { TUNE } from '../src/character/tuning.ts'

test('sequential, unique chapters and playable reference for every room', () => {
  assert.equal(byChapter.length, chapters.length)
  byChapter.forEach((stages, rank) => {
    assert.ok(stages.length >= 2 && stages.length <= 3)
    stages.forEach((r) => assert.equal(r.rank, rank))
  })
  assert.deepEqual(Object.keys(routes).sort(), rooms.map((r) => r.id).sort())
})

const target: Cue[] = ['jump', 'wall', 'dash', 'hang', 'swing', 'spring', 'dash']
const combos: Record<string, Cue[]> = {
  '00-2': ['slide', 'jump'],
  '01-2': ['kick', 'kick'],
  '02-3': ['dash', 'wall'],
  '03-3': ['hang', 'flip'],
  '04-3': ['swing', 'release', 'swing'],
  '05-2': ['dash', 'spring', 'dash', 'spring'],
  '05-3': ['spring', 'dash', 'spring', 'dash'],
  '06-2': ['dash', 'hang', 'flip', 'dash', 'wall'],
  '06-3': ['swing', 'release', 'spring', 'dash', 'dash'],
}
for (const room of rooms) {
  test(room.id + ' ' + room.title + ' · live physics, all amber, correct ability', () => {
    const sim = new Trial(room)
    const sequence = (combos[room.id] ?? [target[room.rank]]).slice()
    const p = sim.p
    let dashes = 0
    for (const mask of inputs(routes[room.id])) {
      sim.step(mask)
      for (const { type } of sim.events) {
        if (type === sequence[0]) sequence.shift()
        if (type === 'dash') dashes++
      }
      assert.ok(p.bugs >= 0 && p.bugs <= p.capacity)
      assert.ok(fits(room.platforms, p.x, p.y, p.height), 'inside rock at tick ' + sim.ticks)
      if (sim.outcome !== 'live') break
    }
    assert.equal(sim.outcome, 'win', 'last position ' + p.x + ', ' + p.y)
    assert.equal(sim.picked, 0b111, 'missing amber')
    assert.deepEqual(sequence, [])
    if (room.rank === 6) assert.ok(dashes >= 2)
    assert.ok(p.grounded && p.height <= TUNE.height)
  })
}
