// Shared by the game, the optional atlas exporter and the motion tests.
export const SHEET = {
  columns: 8,
  rows: 14,
  width: 160,
  height: 136,
  footX: 84,
  footY: 116,
  // Wrist positions in sprite pixels, relative to the foot anchor.
  // The exporter draws the free hand here. The silk follows the same point.
  dashHands: {
    40: [32, -52],
    96: [41, -46],
    41: [45, -36],
    42: [47, -30],
    97: [45, -32],
    43: [38, -40],
    98: [24, -70],
    99: [21, -79],
    100: [17, -86],
    101: [15, -90],
    102: [16, -86],
    103: [21, -78],
  } as Record<number, readonly [number, number]>,
  hangX: 17,
  hangY: 89,
  tetherX: 10,
  tetherY: 81,
} as const
