import { ground as g, point as p, slope } from './model.ts'
import type { Room } from './model.ts'

export const canopy: Room[] = [
  {
    id: '00-1',
    rank: 0,
    title: '林间初跃',
    lesson: '[move] 移动　[jump] 按住跳得更高　·　到达红旗',
    tip: '先助跑，到草地边缘附近再按住跳跃。落地后松开跳跃键，准备下一跳。',
    spawn: p(106, 544),
    exit: p(1178, 451),
    platforms: [g(0, 544, 266), g(370, 488, 181), g(673, 432, 180), g(972, 472, 108), g(1080, 451, 200)],
    amber: [p(318, 432), p(607, 378), p(917, 323)],
    scenery: [
      { image: 'tent', x: 15, y: 546, width: 114 },
      { image: 'sign', x: 207, y: 545, width: 57 },
    ],
  },
  {
    id: '00-2',
    rank: 0,
    title: '顺风滑坡',
    lesson: '树根前点按一次 [down]　·　自动滑到坡底，向右 [jump] 起跳',
    tip: '开局点按一次 ↓ 就可以松手。滑过树根后会自动沿坡加速，到坡底时按住右方向和跳跃，越过峡谷。',
    spawn: p(86, 376),
    exit: p(1170, 522),
    platforms: [
      g(0, 376, 370),
      { ...g(183, -78, 187, 419), skin: 'wood' },
      slope(370, 376, 300, 174),
      g(936, 522, 344),
    ],
    amber: [p(250, 355), p(553, 450), p(805, 435)],
  },
]
