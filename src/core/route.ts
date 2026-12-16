import { Key } from './input.ts'

// Each block records held buttons and a duration measured in fixed ticks.
// An underscore is a deliberate wait. No positions or outcomes are recorded.
const buttons: Record<string, number> = {
  L: Key.left,
  R: Key.right,
  U: Key.up,
  D: Key.down,
  J: Key.jump,
  X: Key.dash,
  C: Key.silk,
  V: Key.roll,
  A: Key.slash,
  B: Key.bash,
  G: Key.guard,
  S: Key.special,
  _: 0,
}
export function* inputs(route: string) {
  for (const block of route.trim().split(/\s+/)) {
    const fields = /^([LRUDJXCVABGS_]+)([1-9]\d*)$/.exec(block)
    if (!fields || +fields[2] > 7200) throw new Error('Invalid input block: ' + block)
    let mask = 0
    for (const code of fields[1]) mask |= buttons[code]
    for (let i = 0; i < +fields[2]; i++) yield mask
  }
}
