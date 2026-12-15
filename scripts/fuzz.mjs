// Invariant stress test. Keep the seed and failing input blocks for reproduction.
import { Trial } from '../src/core/trial.ts'
import { rooms } from '../src/levels/index.ts'
import { fits } from '../src/character/geometry.ts'
import { seeded } from '../src/core/math.ts'
import { Key } from '../src/core/input.ts'

const seed = Number(process.env.MHM_SEED ?? 12)
const attempts = Number(process.env.MHM_ATTEMPTS ?? 1300)
const random = seeded(seed)
let checked = 0
for (const room of rooms) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const sim = new Trial(room)
    const tape = []
    for (let tick = 0; tick < 600; tick++) {
      if (!tick || random() < 0.06) tape.push([Math.floor(random() * 256), 0])
      const block = tape.at(-1)
      block[1]++
      sim.step(block[0])
      checked++
      const p = sim.p
      if (
        p.bugs < 0 ||
        p.bugs > p.capacity ||
        !Number.isFinite(p.x + p.y + p.vx + p.vy) ||
        !fits(room.platforms, p.x, p.y, p.height)
      ) {
        const codes = 'LRUDJXCV'
        const route = tape.map(
          ([mask, n]) => [...codes].filter((_, j) => mask & Object.values(Key)[j]).join('') + n,
        )
        console.error({
          seed,
          id: room.id,
          attempt,
          tick,
          p,
          route: route.map((s) => (/^\d/.test(s) ? '_' + s : s)).join(' '),
        })
        throw new Error('Invalid physical state')
      }
      if (sim.outcome !== 'live') break
    }
  }
}
console.log('PASS', checked, 'steps across', rooms.length * attempts, 'runs • seed', seed)
