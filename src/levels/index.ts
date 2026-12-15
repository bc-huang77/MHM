import { canopy } from './00-canopy.ts'
import { roots } from './01-roots.ts'
import { nest } from './02-nest.ts'
import { falls } from './03-falls.ts'
import { mine } from './04-mine.ts'
import { hollow } from './05-hollow.ts'
import { veil } from './06-veil.ts'

export { chapters } from './chapters.ts'
export const byChapter = [canopy, roots, nest, falls, mine, hollow, veil]
export const rooms = byChapter.flat()
