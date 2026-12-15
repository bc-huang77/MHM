// Art source for the combat sprites. Coordinates are in game units, Y up, Z toward the viewer.
// Construct the animals in 3D so a turning spine, tucked wing or crossing paw occludes correctly.
export const { PI, cos, sin, max, min, abs, hypot } = Math
export const tau = PI * 2
export const mix = (a, b, t) => a + (b - a) * t
export const sat = (x) => min(1, max(0, x))
export const smooth = (x) => sat(x) ** 2 * (3 - 2 * sat(x))
export const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t))
export const add = ([x, y, z], [u, v, w]) => [x + u, y + v, z + w]
export const sub = ([x, y, z], [u, v, w]) => [x - u, y - v, z - w]
export const scale = ([x, y, z], r) => [x * r, y * r, z * r]
export const cross = ([x, y, z], [u, v, w]) => [y * w - z * v, z * u - x * w, x * v - y * u]
const unit = (p) => scale(p, 1 / (hypot(...p) || 1))
export const offset = (p, x, y, z = 0) => [p[0] + x, p[1] + y, p[2] + z]
export const rotate = ([x, y, z], a) => [cos(a) * x - sin(a) * y, sin(a) * x + cos(a) * y, z]
export const turn = ([x, y, z], a) => [cos(a) * x - sin(a) * z, y, sin(a) * x + cos(a) * z]
export const rgb = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255]
export function tint(a, b, t) {
  const [r, g, v] = blend(rgb(a), rgb(b), sat(t))
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(v)
}

export class Mesh {
  faces = []
  transform = (p) => p

  // A local bone space for the head, articulated fingers, etc.
  joint(pivot, angle, draw, yaw = 0) {
    const parent = this.transform
    this.transform = (p) => parent(add(pivot, turn(rotate(p, angle), yaw)))
    draw()
    this.transform = parent
  }
  grid(rows, cols, point, palette) {
    let prev
    for (let i = 0; i <= rows; i++) {
      const row = []
      for (let j = 0; j <= cols; j++) {
        const p = this.transform(point(i / rows, j / cols, i, j))
        row.push(p)
        if (!i || !j) continue
        const color =
          typeof palette === 'number'
            ? palette
            : palette((i - 0.5) / rows, (j - 0.5) / cols, i - 1, j - 1)
        this.faces.push([prev[j - 1], row[j - 1], p, color], [prev[j - 1], p, prev[j], color])
      }
      prev = row
    }
  }

  oval(c, [x, y, z], color, a = 0, sides = 10) {
    this.grid(
      Math.ceil(sides * 0.65),
      sides,
      (s, t) => {
        const u = PI * (s - 0.5),
          v = tau * t
        return add(c, rotate([x * sin(u), y * cos(u) * cos(v), z * cos(u) * sin(v)], a))
      },
      color,
    )
  }

  // Sweep elliptical cross sections perpendicular to the bone. Ring data is [x,y,z,r,depth?].
  tube(sections, color, sides = 10) {
    const rings = sections.map((p, i) => {
      const dir = unit(sub(sections[min(i + 1, sections.length - 1)], sections[max(0, i - 1)]))
      const u = unit(cross(abs(dir[2]) > 0.995 ? [0, 1, 0] : [0, 0, 1], dir))
      return [scale(u, p[3]), scale(cross(dir, u), p[4] ?? p[3])]
    })
    this.grid(
      sections.length - 1,
      sides,
      (_, t, i) => {
        const [a, b] = rings[i]
        return add(sections[i], add(scale(a, cos(t * tau)), scale(b, sin(t * tau))))
      },
      color,
    )
  }

  thorn(a, b, c, r, color, tip = color) {
    this.tube(
      [
        [...a, 0],
        [...blend(a, b, 0.12), r],
        [...b, r * 0.61],
        [...c, 0],
      ],
      (t) => (t > 0.63 ? tip : color),
      7,
    )
  }
}

// Fixed orthographic camera. Raking light, a cool rim, short occlusion lines between overlaps.
// Per-pixel depth is also used to keep the far limbs out of the key light.
export function raster(mesh, { w, h, x, y, ratio }, view = 0) {
  w *= 2
  h *= 2
  ratio *= 2
  const zbuf = new Float32Array(w * h).fill(-1e4)
  const pixels = new Uint8ClampedArray(w * h * 4)
  const cs = cos(view),
    sn = sin(view)
  const project = ([a, b, c]) => [
    (x + a * cs - c * sn) * ratio,
    (y - b + (c * cs + a * sn) * 0.052) * ratio,
    c * cs + a * sn,
  ]
  for (const [a, b, c, col] of mesh.faces) {
    const p = project(a),
      q = project(b),
      r = project(c)
    const u = sub(q, p),
      v = sub(r, p)
    const [nx, ny, nz] = cross(u, v)
    if (abs(nz) < 1e-5) continue
    const x0 = max(0, Math.ceil(min(p[0], q[0], r[0]))),
      x1 = min(w - 1, Math.floor(max(p[0], q[0], r[0])))
    const y0 = max(0, Math.ceil(min(p[1], q[1], r[1]))),
      y1 = min(h - 1, Math.floor(max(p[1], q[1], r[1])))
    const d = (nz > 0 ? 1 : -1) / hypot(nx, ny, nz / ratio)
    const lx = nx * d,
      ly = -ny * d,
      lz = (nz * d) / ratio
    const lit = 0.32 * lx + 0.82 * ly + 0.45 * lz
    const rim = sat((-0.36 * lx + ly - lz * 0.22 - 0.54) * 2.36)
    const spec = sat((0.2 * lx + 0.66 * ly + 0.72 * lz - 0.944) * 16)
    const [rr, gg, bb] = rgb(col)
    const light = 0.57 + Math.round(6 * max(-0.36, lit)) * 0.087
    for (let j = y0; j <= y1; j++) {
      for (let i = x0; i <= x1; i++) {
        const s = ((i - p[0]) * v[1] - (j - p[1]) * v[0]) / nz
        const t = (u[0] * (j - p[1]) - u[1] * (i - p[0])) / nz
        if (s < -0.0001 || t < -0.0001 || s + t > 1.0001) continue
        const k = i + j * w
        const z = p[2] + s * u[2] + t * v[2]
        if (z < zbuf[k]) continue
        zbuf[k] = z
        const brightness = light * (1 - 0.35 * sat(-z / 29))
        const glow = col > 0xffffff
        pixels[k * 4] = glow ? rr : rr * brightness + rim * 51 + spec * 34
        pixels[k * 4 + 1] = glow ? gg : gg * brightness + rim * 93 + spec * 39
        pixels[k * 4 + 2] = glow ? bb : bb * brightness + rim * 106 + spec * 38 + sat(1 - brightness) * 22
        pixels[k * 4 + 3] = 255
      }
    }
  }
  const edge = (k, r, g, b) => {
    pixels[k * 4] = r
    pixels[k * 4 + 1] = g
    pixels[k * 4 + 2] = b
    pixels[k * 4 + 3] = 255
  }
  for (let k = w; k < w * h - w; k++) {
    const z = zbuf[k]
    const top = zbuf[k - w],
      bot = zbuf[k + w],
      left = zbuf[k - 1],
      right = zbuf[k + 1]
    const front = max(top, bot, left, right)
    if (z < -9000) {
      if (front > -9000) edge(k, 10, 14, 37)
    } else {
      if (front - z > 10 && pixels[k * 4 + 1] < 191) {
        pixels[k * 4] *= 0.46
        pixels[k * 4 + 1] *= 0.5
        pixels[k * 4 + 2] *= 0.64
      }
      if (top < -9000 && pixels[k * 4 + 1] < 136 && pixels[k * 4] < 151) {
        pixels[k * 4] += 39
        pixels[k * 4 + 1] += 87
        pixels[k * 4 + 2] += 94
      }
    }
  }
  // Two samples on each axis smooth out gaps between one-pixel fins. Retain a hard alpha edge.
  const reduced = new Uint8ClampedArray(w * h)
  for (let j = 0; j < h; j += 2)
    for (let i = 0; i < w; i += 2) {
      const a = (i + j * w) * 4,
        b = a + 4 * w,
        k = (i + (j * w) / 2) * 2
      const count = (pixels[a + 3] + pixels[a + 7] + pixels[b + 3] + pixels[b + 7]) / 255
      if (count < 2) continue
      for (let c = 0; c < 3; c++)
        reduced[k + c] = (pixels[a + c] + pixels[a + c + 4] + pixels[b + c] + pixels[b + c + 4]) / count
      reduced[k + 3] = 255
    }
  return reduced
}
