// Paths relative to index.html work both over HTTP and in the offline build.
const folders = {
  ui: ['title', 'crest'],
  hunter: ['poses', 'strikes', 'arcs', 'lsPoses', 'lsStrikes'],
  beasts: ['wroggi', 'remobra', 'jagras', 'toadversary', 'miasma'],
  objects: ['amber', 'flag', 'bug', 'ring', 'ray', 'thorn'],
  plants: ['fern', 'flower', 'rock', 'ivy', 'bloom', 'bell', 'fungus'],
  terrain: ['moss', 'wood', 'shale'],
  zones: ['canopy', 'roots', 'nest', 'falls', 'ravine', 'hollow', 'veil', 'molt', 'shower', 'cistern'],
} as const
const assetFiles: Partial<Record<Sprite, string>> = {
  lsPoses: 'ls-poses.png',
  lsStrikes: 'ls-strikes.webp',
}
export type Sprite = (typeof folders)[keyof typeof folders][number]
export type Art = Record<Sprite, HTMLImageElement>
export type Context = CanvasRenderingContext2D

export async function loadArt() {
  const art = {} as Art
  await Promise.all(
    Object.entries(folders).flatMap(([folder, names]) =>
      names.map(async (name) => {
        const img = new Image()
        const file =
          assetFiles[name] ?? `${name}.${name === 'poses' ? 'png' : name === 'crest' ? 'svg' : 'webp'}`
        img.src = `assets/${folder}/${file}`
        try {
          await img.decode()
        } catch {
          throw new Error(`无法读取 ${img.src}`)
        }
        art[name] = img
      }),
    ),
  )
  return art
}

export function sprite(
  ctx: Context,
  img: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  pivotX = 0.5,
  pivotY = 0.5,
) {
  const height = (width * img.height) / img.width
  ctx.drawImage(img, x - width * pivotX, y - height * pivotY, width, height)
}

export function halo(ctx: Context, x: number, y: number, radius: number, color: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius)
  g.addColorStop(0, color)
  // Keep the hue as the alpha fades. Fading toward black creates a dark rim.
  g.addColorStop(1, color.slice(0, 7) + '00')
  ctx.fillStyle = g
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
}

export function path(ctx: Context, points: number[][], close = false) {
  ctx.beginPath()
  for (const [x, y] of points) ctx.lineTo(x, y)
  if (close) ctx.closePath()
}
