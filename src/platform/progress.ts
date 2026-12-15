import type { Trial } from '../core/trial.ts'
import { rooms } from '../levels/index.ts'
import { RATE } from '../character/tuning.ts'

const KEY = 'mhm.trials.v1'
const init = () => ({ best: 0, amber: 0, wins: 0, falls: 0, hits: 0, restarts: 0, ticks: 0 })
export type RecordRow = ReturnType<typeof init>
export const totalGems = (mask: number) => (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1)
export function clock(ticks: number) {
  const ms = Math.floor((ticks * 100) / RATE)
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0')
  return two(ms / 6000) + ':' + two((ms / 100) % 60) + '.' + two(ms % 100)
}

export class Progress {
  private log: Record<string, RecordRow> = {}
  muted = false
  saved = true
  constructor() {
    // Data is keyed by stable IDs, never by the current chapter or menu offset.
    try {
      const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}')
      this.muted = stored?.muted === true
      for (const { id } of rooms) {
        const row = init()
        for (const field of Object.keys(row) as (keyof RecordRow)[]) {
          const value = stored?.log?.[id]?.[field]
          if (Number.isSafeInteger(value) && value >= 0) row[field] = value
        }
        row.amber &= 7
        this.log[id] = row
      }
    } catch {
      this.saved = false
    }
  }
  get(id: string) {
    return (this.log[id] ??= init())
  }
  get cleared() {
    const next = rooms.findIndex((r) => !this.get(r.id).wins)
    return next < 0 ? rooms.length : next
  }
  get current() {
    return Math.min(this.cleared, rooms.length - 1)
  }
  get amber() {
    return rooms.reduce((n, r) => n + totalGems(this.get(r.id).amber), 0)
  }

  record(sim: Trial) {
    if (sim.room.arena) return false
    const row = this.get(sim.room.id)
    row.ticks += sim.ticks
    const best = sim.outcome === 'win' && (!row.best || row.best > sim.ticks)
    if (sim.outcome === 'win') {
      row.wins++
      if (best) row.best = sim.ticks
      row.amber |= sim.picked
    } else if (sim.outcome === 'hit') row.hits++
    else if (sim.outcome === 'fall') row.falls++
    else if (sim.ticks > 0) row.restarts++
    this.save()
    return best
  }
  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ log: this.log, muted: this.muted }))
      this.saved = true
    } catch {
      this.saved = false
    }
  }
  download() {
    const report = {
      game: 'MHM',
      version: 1,
      tickRate: RATE,
      cleared: this.cleared,
      rooms: rooms.map((r) => ({ id: r.id, title: r.title, ...this.get(r.id) })),
    }
    const a = document.createElement('a')
    a.download = 'MHM-trials.json'
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
    )
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
}
