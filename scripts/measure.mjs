/** Measure feet-center flight envelopes using real inputs and an open pit. */
import { Trial } from '../src/core/trial.ts'
import { RATE } from '../src/character/tuning.ts'
import { inputs } from '../src/core/route.ts'
import { ground, point, slope } from '../src/levels/model.ts'

const floor = ground(0, 580, 320)
const setup = [
  ['tap', 'R108 RJ7 R88'],
  ['hold', 'R108 RJ85 R26'],
  ['slope run', 'R147 RJ95 R30', slope(0, 420, 320, 160)],
  ['slope slide', 'RD8 R69 RJ95 R30', slope(0, 420, 320, 160)],
  ['dash →', 'R108 RJ40 RX23 R146'],
  ['dash ↗', 'R108 RJ40 RUX23 R146'],
  ['dash ↑ + hang', 'R108 RJ40 UX44 RC3 R21 RJ140'],
  ['dash ↗ + →', 'R108 RJ40 RUX23 R36 RX22 R140'],
]
const heights = [0, 50, 100, 150, 200, 250, 300]
const fmt = (n) => String(n).padStart(5)
console.log('distance X at descending height (px), measured from takeoff')
console.log('motion'.padEnd(17), '| apex | peak s |', heights.map(fmt).join(' '))
for (const [name, seq, surface = floor] of setup) {
  const spawn = surface === floor ? point(84, 580) : point(20, 430)
  const room = {
    id: 'measure',
    rank: 6,
    title: name,
    spawn,
    exit: point(-100, -10),
    platforms: [surface],
    amber: [point(-50, 0), point(-75, 0), point(-95, 0)],
  }
  const trial = new Trial(room)
  let start,
    apex = 0,
    peak = 0
  const landing = heights.map(() => '-')
  for (const input of inputs(seq)) {
    const { p } = trial
    const oldY = p.y,
      oldX = p.x
    trial.step(input)
    if (trial.events.some((e) => e.type === 'jump')) start = { x: oldX, y: oldY, t: trial.ticks - 1 }
    if (!start) continue
    if (start.y - p.y > apex) {
      apex = start.y - p.y
      peak = trial.ticks - start.t
    }
    if (p.vy > 0 && p.airborne)
      heights.forEach((y, i) => {
        if (start.y - oldY >= y && start.y - p.y <= y) {
          const fraction = (start.y - y - oldY) / (p.y - oldY)
          landing[i] = Math.round(oldX - start.x + (p.x - oldX) * fraction)
        }
      })
    if (trial.outcome !== 'live') break
  }
  if (!start || !apex) throw new Error('Check input timing for ' + name)
  console.log(
    name.padEnd(17),
    '|',
    fmt(Math.round(apex)),
    '| ',
    (peak / RATE).toFixed(3),
    '|',
    landing.map(fmt).join(' '),
  )
}
