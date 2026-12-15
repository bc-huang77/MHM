import { VIEW } from '../character/tuning.ts'
import { top } from '../character/geometry.ts'
import { seeded, TAU } from '../core/math.ts'
import { chapters } from '../levels/chapters.ts'
import type { Room, Surface } from '../levels/model.ts'
import { path, sprite } from './assets.ts'
import type { Art, Context, Sprite } from './assets.ts'

/** Prepaint the cliffs and their vegetation once. Solid boundaries stay in room data. */
export function paintTerrain(room: Room, art: Art) {
  const layer = document.createElement('canvas')
  layer.width = VIEW.w * 1.5
  layer.height = VIEW.h * 1.5
  const c = layer.getContext('2d')!
  c.scale(1.5, 1.5)
  c.imageSmoothingQuality = 'high'
  const rng = seeded(1403 * (room.rank + 1) + Number(room.id.at(-1)))
  const style = chapters[room.rank].terrain
  const forest = style === 'moss' || style === 'wood'
  const foliage: Sprite[] = forest
    ? ['fern', 'flower', 'rock']
    : style === 'beam'
      ? ['crate', 'rock', 'lamp']
      : room.rank === 2
        ? ['fungus', 'quartz']
        : ['violet', 'quartz']
  const vines: Sprite[] = forest ? ['ivy', 'bloom', 'ivy'] : ['bell']
  const choose = (items: Sprite[]) => art[items[Math.floor(rng() * items.length)]]
  const depthColors = { moss: '#082837', wood: '#281c2a', crystal: '#161336', beam: '#211626' }

  for (const s of room.platforms) {
    const { x, y, w } = s
    const rise = s.rise ?? 0
    if (s.path || s.rise || s.y < 100) continue
    for (let rx = 5; rx < w - 25; rx += 78 + 120 * rng()) {
      const width = Math.min(w - rx + 14, 39 + rng() * 88)
      const tx = x + rx + width / 2
      if (
        Math.abs(tx - room.exit.x) < 73 + width / 2 ||
        Math.abs(tx - room.spawn.x) < 42 + width / 2 ||
        room.platforms.some((p) => p !== s && p.x < tx && p.x + p.w > tx && p.y < y)
      )
        continue
      const plant = choose(foliage)
      sprite(c, plant, tx, y + rise + 4, plant === art.lamp ? 38 : width, 0.5, 1)
    }
  }
  for (const prop of room.scenery ?? []) {
    sprite(c, art[prop.image], prop.x, prop.y, prop.width, 0.5, 1)
  }

  for (const [index, s] of room.platforms.entries()) {
    if (s.path) continue
    const { x, y, w, h } = s
    const incline = (s.rise ?? 0) / w
    const material = s.skin ?? style
    const sheet = art[material]
    const beam = material === 'beam'
    const scale = Math.max(0.67, (w + 16) / sheet.width, (Math.min(h, VIEW.h - y) + 56) / sheet.height)
    const offset = Math.floor((sheet.width - (w + 14) / scale) * rng())
    const lip = (beam ? 1 : material === 'crystal' ? 47 : 11) * scale
    const bottom = y + h
    const neighbor = (side: number) =>
      room.platforms.find((o) => {
        if (o === s) return false
        const edge = side === 1 ? o.x : o.x + o.w
        const px = side === 1 ? x + w : x
        return edge === px && top(o, px) < bottom && o.y + o.h >= bottom - 1
      })
    const shape: number[][] = [
      [x, y - lip - 3],
      [x + w, y + (s.rise ?? 0) - lip - 3],
    ]
    for (const side of [1, -1]) {
      const edge = side > 0 ? x + w : x
      const seam = neighbor(side)
      const wall = [[edge + (seam ? side : 0), top(s, edge) + 8]]
      if (!beam && !s.bark && !seam) {
        for (let py = top(s, edge) + 27; py < bottom - 18; py += 17 + rng() * 22)
          wall.push([edge + side * (rng() * 9 - 5), py])
      }
      wall.push([edge + (seam ? side : 0), bottom - 2])
      if (side === 1) {
        shape.push(...wall)
        for (let i = w - 20; i > 0; i -= 13 + rng() * 22) {
          shape.push([x + i, bottom - (beam ? 1 : 3 * rng())])
        }
      } else shape.push(...wall.reverse())
    }

    c.save()
    path(c, shape, true)
    c.clip()
    // The top texture is slanted along the same line as the collision surface.
    c.translate(x, y)
    c.transform(1, incline, 0, 1, 0, 0)
    c.drawImage(sheet, offset, 0, (w + 14) / scale, sheet.height, -7, -lip, w + 14, sheet.height * scale)
    const shade = c.createLinearGradient(0, 0, 0, Math.min(485, h * 1.7))
    shade.addColorStop(0, 'rgba(5,16,24,0)')
    shade.addColorStop(0.4, 'rgba(5,16,24,.21)')
    shade.addColorStop(1, depthColors[material] + 'bd')
    c.fillStyle = shade
    c.fillRect(-7, 7, w + 14, h)
    if (!neighbor(1)) {
      const side = c.createLinearGradient(w - 20, 0, w, 0)
      side.addColorStop(0, '#0000')
      side.addColorStop(1, '#0007')
      c.fillStyle = side
      c.fillRect(w - 20, 10, 20, h)
    }
    c.restore()
    if (s.y < 0) {
      sprite(c, art.ivy, x + 14, bottom - 77, 121, 0.5, 0)
      sprite(c, art.bloom, x + w - 18, bottom - 91, 108, 0.5, 0)
    } else if (s.bark) {
      if (x > 0) wallMark(c, s, 1, neighbor(-1))
      if (x + w < VIEW.w) wallMark(c, s, -1, neighbor(1))
    } else if (!s.rise && !beam) {
      const edge = x + (index % 2 ? w - 18 : 18)
      sprite(c, choose(vines), edge, y + 6, Math.min(w * 0.65, 54 + rng() * 64), 0.5, 0)
      if (w > 248) sprite(c, choose(vines), x + w * 0.55, y + 13, 66 + rng() * 92, 0.5, 0)
    }
  }
  return layer
}

function wallMark(c: Context, s: Surface, side: number, adjacent?: Surface) {
  const end = Math.min(VIEW.h, s.y + s.h, adjacent?.y ?? Infinity) - s.y
  if (end < 15) return
  c.save()
  c.translate(side > 0 ? s.x : s.x + s.w, s.y)
  c.scale(side, 1)
  c.fillStyle = '#331e19b8'
  c.fillRect(0, 7, 23, end - 7)
  c.fillStyle = '#ffd168'
  c.fillRect(0, 5, 3, end - 5)
  c.fillRect(20, 10, 1, end - 10)
  for (let y = 18; y < end - 15; y += 38) {
    path(
      c,
      [
        [5, y],
        [11, y + 7],
        [18, y],
        [18, y + 6],
        [11, y + 13],
        [5, y + 6],
      ],
      true,
    )
    c.fillStyle = '#ffe792'
    c.fill()
    c.beginPath()
    c.arc(11, y + 20, 2, 0, TAU)
    c.fill()
  }
  c.restore()
}
