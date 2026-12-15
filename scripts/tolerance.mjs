/** Replay the same route while jittering absolute button transitions.
 * This is a local robustness probe, not a prediction of human win rates.
 */
import { inputs } from '../src/core/route.ts'
import { seeded } from '../src/core/math.ts'
import { Trial } from '../src/core/trial.ts'
import { rooms } from '../src/levels/index.ts'
import { arenas } from '../src/levels/arenas.ts'
import { battles } from '../src/combat/demos.ts'
import { routes } from '../src/levels/routes.ts'
import { RATE } from '../src/character/tuning.ts'

const runs = Number(process.env.MHM_SAMPLES ?? 200)
const verbose = process.argv.includes('--detail')
const id = process.argv.slice(2).find((v) => !v.startsWith('-'))
const bins = [0, 3, 6, 12]
function play(room, actions, times) {
  const sim = new Trial(room)
  let i = 0
  for (let t = 0; t < times.at(-1) + 64; t++) {
    while (i < times.length && t >= times[i]) i++
    sim.step(actions[i] ?? 0)
    if (sim.outcome !== 'live') break
  }
  return sim.outcome === 'win'
}
console.log(
  'Δ input (ms) | ' + bins.map((n) => String((n * 1000) / RATE).padStart(5)).join(' | ') + ' | title',
)
for (const [i, room] of (id ? [...rooms, ...arenas] : rooms).entries()) {
  if (id && id !== room.id) continue
  const parts = (routes[room.id] ?? battles[room.id]).split(' ')
  const frames = parts.map((s) => [...inputs(s)])
  let n = 0
  const times = frames.map((a) => (n += a.length)),
    actions = frames.map((a) => a[0])
  const results = bins.map((d) => {
    const count = d ? runs : 1
    const rng = seeded(834 + i)
    let wins = 0
    for (let k = 0; k < count; k++) {
      let prev = 0
      const adjusted = times.map(
        (t) => (prev = Math.max(prev + 1, t + Math.floor(rng() * (d * 2 + 1)) - d)),
      )
      wins += Number(play(room, actions, adjusted))
    }
    return String(Math.round((100 * wins) / count)).padStart(4) + '%'
  })
  console.log(room.id.padEnd(12), '|', results.join(' | '), '|', room.title)
  if (verbose) {
    console.log('              -100ms       0       +100ms')
    for (let j = 0; j < times.length - 1; j++) {
      let flags = ''
      for (let d = -12; d <= 12; d++) {
        const trial = times.slice()
        trial[j] += d
        if (trial[j] <= (trial[j - 1] ?? 0) || trial[j] >= trial[j + 1]) flags += ' '
        else flags += play(room, actions, trial) ? (d === 0 ? '|' : '·') : 'x'
      }
      if (flags.includes('x')) console.log(parts[j].padEnd(12), flags, parts[j + 1])
    }
  }
}
