import { toadversarySheet } from './toadversary-points.ts'

// Each row sequence is packed without gaps. The offline mesh renderer also reads this file.
// x and y are the joint origin in logical units. w and h are actual atlas pixels.
export const sheets = {
  wroggi: {
    w: 496,
    h: 212,
    x: 326,
    y: 251,
    ratio: 0.76,
    columns: 8,
    clips: {
      idle: 12,
      run: 12,
      crouch: 6,
      pounce: 7,
      settle: 6,
      inhale: 12,
      spit: 12,
      coil: 6,
      spin: 14,
      roar: 9,
      stagger: 7,
      down: 9,
      brace: 6,
      tackle: 10,
      pivot: 8,
    },
  },
  jagras: {
    w: 300,
    h: 142,
    x: 154,
    y: 126,
    ratio: 1,
    columns: 8,
    clips: { idle: 10, run: 12, crouch: 7, pounce: 8, settle: 6, stagger: 6, down: 8 },
  },
  remobra: {
    w: 416,
    h: 448,
    x: 204,
    y: 248,
    ratio: 1,
    columns: 8,
    clips: { idle: 16, crouch: 10, spit: 7, settle: 10, stagger: 7, down: 8 },
  },
  toadversary: toadversarySheet,
} as const
export type Species = keyof typeof sheets
export type Clip = { [K in Species]: keyof (typeof sheets)[K]['clips'] }[Species]

function ranges(sheet: { clips: Record<string, number> }) {
  const result = new Map<string, { start: number; length: number }>()
  let start = 0
  for (const [clip, length] of Object.entries(sheet.clips)) {
    result.set(clip, { start, length })
    start += length
  }
  return result
}
const offsets: Record<Species, Map<string, { start: number; length: number }>> = {
  jagras: ranges(sheets.jagras),
  remobra: ranges(sheets.remobra),
  wroggi: ranges(sheets.wroggi),
  toadversary: ranges(sheets.toadversary),
}
export function frameOf(kind: Species, clip: Clip, u: number) {
  const range = offsets[kind].get(clip)
  if (!range) throw new Error('Missing clip ' + kind + '/' + clip)
  return range.start + Math.max(0, Math.min(range.length - 1, Math.floor(u * range.length)))
}
