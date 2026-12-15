import { rooms } from '../src/levels/index.ts'
import { routes } from '../src/levels/routes.ts'
import { inputs } from '../src/core/route.ts'
import { Trial } from '../src/core/trial.ts'
import { at } from '../src/levels/model.ts'

const [id, tape = routes[id], interval = '0'] = process.argv.slice(2)
const room = rooms.find((s) => s.id === id)
if (!room || !tape) throw new Error('Usage: node scripts/route.mjs 00-1 "R65 RJ78 R80" 12')
const sim = new Trial(room)
const pos = (p) => [p.x, p.y].map(Math.round).join(',')
const output = (event) => {
  const p = sim.p
  const dynamic = [
    ...room.platforms.filter((s) => s.path),
    ...(room.monsters ?? []),
    ...(room.hazards ?? []),
  ].map((h) => pos(at(h, sim.time)))
  console.log(sim.ticks, event, pos(p), pos({ x: p.vx, y: p.vy }), p.pose, p.bugs, sim.picked, ...dynamic)
}
for (const block of tape.split(/\s+/)) {
  for (const mask of inputs(block)) {
    sim.step(mask)
    if (sim.events.length || sim.ticks % +interval === 0)
      output(sim.events.map((e) => e.type).join('+') || '.')
    if (sim.outcome !== 'live') break
  }
  if (sim.outcome !== 'live') break
  output(block)
}
console.log(sim.outcome, sim.time.toFixed(3))
