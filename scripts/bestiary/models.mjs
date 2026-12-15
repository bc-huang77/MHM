// Optional static study meshes. Gameplay reads sprites. Each .glb contains a neutral
// pose, per-face color, and no external textures, add-ons or animation dependencies.
import { mkdirSync, writeFileSync } from 'node:fs'
import { cross, sub, rgb } from './mesh.mjs'
import { wroggi } from './wroggi.mjs'
import { jagras } from './jagras.mjs'
import { remobra } from './remobra.mjs'

const out = 'artifacts/combat/models'
mkdirSync(out, { recursive: true })

function uint(x) {
  const b = Buffer.alloc(4)
  b.writeUInt32LE(x)
  return b
}
function linear(channel) {
  const x = channel / 255
  return Math.round(255 * (x < 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
}

function glb(name, mesh) {
  const points = [],
    colors = []
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity]
  for (const [a, b, c, hex] of mesh.faces) {
    if (Math.hypot(...cross(sub(b, a), sub(c, a))) < 1e-6) continue
    const color = rgb(hex).map(linear)
    for (const v of [a, b, c]) {
      for (let i = 0; i < 3; i++) {
        const k = Math.fround(v[i] / 50)
        if (!Number.isFinite(k)) throw Error('Invalid vertex')
        min[i] = Math.min(min[i], k)
        max[i] = Math.max(max[i], k)
        points.push(k)
      }
      colors.push(...color, 255)
    }
  }
  const count = points.length / 3
  const positions = Buffer.from(Float32Array.from(points).buffer)
  const bin = Buffer.concat([positions, Buffer.from(colors)])
  const json = {
    asset: { version: '2.0', generator: 'MHM / orthographic study' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 }, material: 0, mode: 4 }] }],
    materials: [
      {
        name: 'Scales',
        doubleSided: true,
        pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.86 },
      },
    ],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.length, target: 34962 },
      { buffer: 0, byteOffset: positions.length, byteLength: colors.length, target: 34962 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5121, count, type: 'VEC4', normalized: true },
    ],
  }
  const payload = Buffer.from(JSON.stringify(json))
  const text = Buffer.concat([payload, Buffer.alloc((4 - (payload.length % 4)) % 4, 32)])
  const result = Buffer.concat([
    Buffer.from('glTF'),
    uint(2),
    uint(28 + text.length + bin.length),
    uint(text.length),
    Buffer.from('JSON'),
    text,
    uint(bin.length),
    Buffer.from('BIN\0'),
    bin,
  ])
  writeFileSync(out + '/' + name + '.glb', result)
  console.log(name, count / 3, 'triangles', result.length, 'bytes')
}
glb('Great-Wroggi', wroggi('idle', 0).mesh)
glb('Remobra', remobra('idle', 0).mesh)
glb('Jagras', jagras('idle', 0).mesh)
