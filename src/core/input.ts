// A bitset keeps the input recording independent of device, framerate and bindings.
export const Key = {
  left: 1,
  right: 2,
  up: 4,
  down: 8,
  jump: 16,
  dash: 32,
  silk: 64,
  roll: 128,
  slash: 256,
  bash: 512,
  guard: 1024,
  special: 2048,
} as const
export const combatKeys = Key.slash | Key.bash | Key.guard | Key.special
export type Action = keyof typeof Key
export const held = (mask: number, key: Action) => Boolean(mask & Key[key])
export const axis = (mask: number, a: Action, b: Action) => Number(held(mask, b)) - Number(held(mask, a))
