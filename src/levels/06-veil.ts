import { ground as g, bark, point as p, orbit, ray, thorn } from './model.ts'
import type { Room } from './model.ts'

export const veil: Room[] = [
  {
    id: '06-1',
    rank: 6,
    title: '第二只翔虫',
    lesson: '右上 [dash] 后松开　·　再次向右 [dash] 完成二段疾翔',
    tip: '起跳后先斜上疾翔，借惯性向前飞一段，快落下时再次向右疾翔。两只翔虫落地一起恢复。',
    spawn: p(90, 544),
    exit: p(1174, 389),
    platforms: [g(0, 544, 230), g(765, 389, 515)],
    hazards: [thorn(548, 490, 70)],
    amber: [p(370, 362), p(551, 310), p(725, 341)],
  },
  {
    id: '06-2',
    rank: 6,
    title: '鳞粉迷踪',
    lesson: '疾翔、悬停、再疾翔　·　贴墙后左右蹬跳登顶',
    tip: '先水平疾翔穿过两颗刺球之间，点按翻滚键悬停。翻身跃出后再斜上疾翔，蹬向左边的金纹墙后跳回右侧。',
    spawn: p(93, 590),
    exit: p(1172, 227),
    platforms: [g(0, 590, 246), bark(533, 99, 98, 160), bark(812, 227, 468)],
    hazards: [thorn(455, 314, 95), thorn(505, 627, 60), thorn(720, 532, 59)],
    amber: [p(402, 476), p(591, 391), p(652, 185)],
  },
  {
    id: '06-3',
    rank: 6,
    title: '蜕变巢穴',
    backdrop: 'molt',
    lesson: '藤环摆荡 → 踏跃飞鳐 → 双翔虫深入巢穴',
    tip: '起跳后点按钩锁挂环，摆过最低点再按一次离环。贴近飞鳐时按跳跃，接两次疾翔飞抵巢穴深处。',
    spawn: p(72, 444),
    exit: p(1193, 211),
    platforms: [g(0, 444, 176), g(1107, 211, 173)],
    rings: [p(415, 226)],
    monsters: [ray(748, 433, orbit(33, 26, 3.4, 0.13))],
    hazards: [thorn(397, 330, 49), thorn(665, 182, 64), thorn(944, 477, 67, orbit(0, 50, 3.4))],
    amber: [p(421, 483), p(733, 363), p(995, 147)],
  },
]
