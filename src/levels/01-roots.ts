import { ground as g, point as p, bark, thorn, orbit } from './model.ts'
import type { Room } from './model.ts'

export const roots: Room[] = [
  {
    id: '01-1',
    rank: 1,
    title: '贴壁反蹬',
    lesson: '先向左 [jump] 跳上金纹墙　·　下滑时向右 [jump] 蹬出',
    tip: '跳向左墙，贴墙后松开跳跃键。趁还在高处，按右和跳跃蹬向右边的平台。',
    spawn: p(310, 556),
    exit: p(1150, 320),
    platforms: [
      bark(0, 190, 208),
      g(208, 556, 187),
      g(395, 410, 264),
      g(766, 370, 150),
      g(1026, 320, 254),
    ],
    amber: [p(228, 452), p(379, 340), p(829, 332)],
  },
  {
    id: '01-2',
    rank: 1,
    title: '回声竖井',
    lesson: '向右起跳　·　每次贴墙后换方向，再按 [jump] 蹬出',
    tip: '从右壁向左蹬跳。每次飞向对面时松开跳跃键，碰到另一面墙再按。贴墙越久，下滑越多。',
    spawn: p(448, 600),
    exit: p(1170, 230),
    platforms: [bark(0, 115, 374), g(374, 600, 212), bark(586, 248, 243), g(955, 230, 325)],
    amber: [p(565, 490), p(398, 393), p(883, 142)],
  },
  {
    id: '01-3',
    rank: 1,
    title: '逆行古道',
    lesson: '先向左贴墙，左右反蹬出井　·　避开刺球向左跳',
    tip: '向左起跳，蹬向右墙，再反蹬到左上方。观察刺球，等它远离琥珀再起跳。',
    spawn: p(1065, 564),
    exit: p(98, 232),
    platforms: [
      g(0, 232, 372),
      g(483, 270, 158, 96),
      bark(765, 321, 195),
      g(960, 564, 192),
      bark(1152, 151, 128),
    ],
    hazards: [thorn(701, 260, 31, orbit(0, 130, 2.8, 0.18))],
    amber: [p(1128, 353), p(705, 211), p(431, 161)],
  },
]
