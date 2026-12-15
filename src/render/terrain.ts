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
  layer.width = VIEW.w
  layer.height = VIEW.h
  const c = layer.getContext('2d')!
  c.imageSmoothingEnabled = false
  const rng = seeded(1403 * (room.rank + 1) + Number(room.id.at(-1)))
  const style = chapters[room.rank].terrain
  const foliage: Sprite[] =
    style === 'shale' ? ['rock'] : room.rank === 2 ? ['fungus', 'fern'] : ['fern', 'flower', 'rock']
  const vines: Sprite[] = room.rank === 2 ? ['bell', 'ivy'] : ['ivy', 'bloom', 'ivy']
  const choose = (items: Sprite[]) => art[items[Math.floor(rng() * items.length)]]
  const depthColors = { moss: '#082837', wood: '#0e2525', shale: '#0a1224' }

  // Put the far side of isolated ledges in the mist, behind the playable plane.
  for (const s of room.platforms) {
    if (s.path || s.y <= 0 || s.y + s.h >= VIEW.h || s.x <= 0 || s.x + s.w >= VIEW.w) continue
    const hanging = s.bark
    const length = hanging ? s.y : VIEW.h - s.y - s.h
    const width = s.w
    c.save()
    c.translate(s.x, hanging ? s.y + 8 : s.y + s.h - 10)
    if (hanging) c.scale(1, -1)
    const depth = length + 12
    const face = art[s.skin ?? style]
    path(
      c,
      [
        [4, 0],
        [width - 7, 0],
        [width * 0.74, 32],
        [width * 0.81, depth * 0.52],
        [width, depth * 0.83],
        [width * 1.2, depth],
        [-width * 0.25, depth],
        [width * 0.15, depth * 0.57],
        [width * 0.12, depth * 0.37],
        [width * 0.24, 26],
      ],
      true,
    )
    c.clip()
    c.globalAlpha = 0.66
    c.drawImage(face, 160, 75, width * 2, depth * 2, -width * 0.25, 0, width * 1.5, depth)
    const mist = c.createLinearGradient(0, 0, 0, depth)
    mist.addColorStop(0, '#030f1b')
    mist.addColorStop(0.32, '#21475f99')
    mist.addColorStop(1, '#53798ba6')
    c.fillStyle = mist
    c.fillRect(-width * 0.25, 0, width * 1.5, depth)
    c.restore()
  }

  for (const s of room.platforms) {
    const { x, y, w } = s
    const rise = s.rise ?? 0
    if (s.path || s.rise || s.y < 100) continue
    for (let rx = 5; rx < w - 25; rx += 78 + 120 * rng()) {
      const width = Math.min(w - rx + 14, 32 + rng() * 68)
      const tx = x + rx + width / 2
      if (
        Math.abs(tx - room.exit.x) < 73 + width / 2 ||
        Math.abs(tx - room.spawn.x) < 42 + width / 2 ||
        room.platforms.some((p) => p !== s && p.x < tx && p.x + p.w > tx && p.y < y)
      )
        continue
      const plant = choose(foliage)
      sprite(c, plant, tx, y + rise + 4, width, 0.5, 1)
    }
  }
  for (const [index, s] of room.platforms.entries()) {
    if (s.path) continue
    const { x, y, w, h } = s
    const incline = (s.rise ?? 0) / w
    const material = s.skin ?? style
    const sheet = art[material]
    const scale = Math.max(0.67, (w + 16) / sheet.width, (Math.min(h, VIEW.h - y) + 56) / sheet.height)
    const offset = Math.floor((sheet.width - (w + 14) / scale) * rng())
    const lip = material === 'shale' ? 1 : 11 * scale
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
      if (!s.bark && !seam) {
        for (let py = top(s, edge) + 27; py < bottom - 18; py += 17 + rng() * 22)
          wall.push([edge + side * (rng() * 9 - 5), py])
      }
      wall.push([edge + (seam ? side : 0), bottom - 2])
      if (side === 1) {
        shape.push(...wall)
        for (let i = w - 20; i > 0; i -= 13 + rng() * 22) {
          const chipped = bottom < VIEW.h && y > 0 && !s.bark
          shape.push([x + i, bottom - (chipped ? 13 : 3) * rng()])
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
    shade.addColorStop(1, depthColors[material] + 'b0')
    c.fillStyle = shade
    c.fillRect(-7, 7, w + 14, h)
    if (!neighbor(1)) {
      const side = c.createLinearGradient(w - 20, 0, w, 0)
      side.addColorStop(0, '#0000')
      side.addColorStop(1, '#0007')
      c.fillStyle = side
      c.fillRect(w - 20, 10, 20, h)
    }
    // Wet upper edge aligned to the collision plane, including the slope.
    c.fillStyle = material === 'shale' ? '#a1bacd' : '#b4f6e3'
    c.fillRect(0, -1, w, 2)
    for (let u = 0; u < w; u += 7 + rng() * 42) {
      c.fillStyle = '#fffdde'
      c.fillRect(u, -2, Math.min(w - u, 4 + rng() * 18), 2)
    }
    c.restore()
    if (s.y < 0) {
      sprite(c, art.ivy, x + 14, bottom - 67, 76, 0.5, 0)
      sprite(c, art.bloom, x + w - 18, bottom - 74, 74, 0.5, 0)
    } else if (s.bark) {
      if (x > 0) wallMark(c, s, 1, neighbor(-1))
      if (x + w < VIEW.w) wallMark(c, s, -1, neighbor(1))
    } else if (!s.rise && material !== 'shale') {
      const edge = x + (index % 2 ? w - 18 : 18)
      sprite(c, choose(vines), edge, y + 6, Math.min(w * 0.65, 40 + rng() * 40), 0.5, 0)
      if (w > 248) sprite(c, choose(vines), x + w * 0.55, y + 13, 60 + rng() * 36, 0.5, 0)
    }
  }
  for (const { x, y } of room.rings ?? []) {
    tendril(c, x, y, rng)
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

// A curling vine ends at the same anchor used for silk targeting.
function tendril(c: Context, x: number, y: number, rng: () => number) {
  const stalk = (h: number) => x + Math.round(9 * Math.sin((y - 17 - h) / 38))
  for (let h = 0; h < y - 14; h += 2) {
    const left = stalk(h) - 4
    c.fillStyle = '#0a1a1b'
    c.fillRect(left - 2, h, 12, 3)
    c.fillStyle = '#6f7132'
    c.fillRect(left, h, 7, 2)
    c.fillStyle = '#d0bc57'
    c.fillRect(left + 1 + Math.round(2 * Math.cos(h / 5)), h, 3, 2)
  }
  for (let h = 9; h < y - 40; h += 22 + rng() * 24) {
    const direction = rng() > 0.5 ? -1 : 1
    c.save()
    c.translate(stalk(h), h)
    c.scale(direction, 1)
    path(
      c,
      [
        [0, 0],
        [14, -6],
        [23, -3],
        [34, 12],
        [19, 9],
        [12, 11],
      ],
      true,
    )
    c.fillStyle = '#133735'
    c.fill()
    path(
      c,
      [
        [0, 0],
        [14, -6],
        [23, -3],
        [34, 12],
        [19, 1],
      ],
      true,
    )
    c.fillStyle = '#75a85b'
    c.fill()
    c.restore()
  }
}
