import { ground as g, point as p, bark, thorn, orbit } from './model.ts'
import type { Room } from './model.ts'

export const roots: Room[] = [
  {
    id: '01-1',
    rank: 1,
    title: '树壁疾行',
    lesson: '[jump] 跳向金纹树壁　·　持续按向墙面自动上攀',
    tip: '从离墙约半个平台的位置起跳。尽量在跳跃最高处贴墙，始终按着前进方向。',
    spawn: p(91, 589),
    exit: p(1150, 246),
    platforms: [g(0, 589, 307), bark(307, 410, 290), bark(705, 246, 575)],
    amber: [p(285, 442), p(649, 293), p(930, 214)],
  },
  {
    id: '01-2',
    rank: 1,
    title: '回声竖井',
    lesson: '贴墙上跑后按 [jump] 蹬出　·　左右交替攀上竖井',
    tip: '先跳向右壁，跑到尽头时向左蹬跳。按住左贴住对面，第二次蹬墙回到右上方。',
    spawn: p(448, 600),
    exit: p(1170, 230),
    platforms: [bark(0, 137, 374), g(374, 600, 212), bark(586, 272, 243), g(955, 230, 325)],
    amber: [p(565, 413), p(398, 264), p(883, 160)],
  },
  {
    id: '01-3',
    rank: 1,
    title: '逆行古道',
    lesson: '向左出发　·　贴住悬空树根，避开移动的刺球',
    tip: '先踩上左边的悬空树根。观察刺球的上下摆动，等它离开落点，再向左越过平台。',
    spawn: p(1177, 562),
    exit: p(98, 211),
    platforms: [g(1044, 562, 236), bark(778, 367, 151, 251), g(470, 395, 170, 93), bark(0, 211, 355)],
    hazards: [thorn(701, 345, 31, orbit(0, 136, 2.8, 0.18))],
    amber: [p(947, 409), p(708, 255), p(370, 250)],
  },
]
