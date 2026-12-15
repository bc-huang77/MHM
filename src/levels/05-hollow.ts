import { ground as g, point as p, thorn, orbit, spring } from './model.ts'
import type { Room } from './model.ts'

export const hollow: Room[] = [
  {
    id: '05-1',
    rank: 5,
    title: '菇伞弹跳',
    lesson: '接近蘑菇时再按 [jump] 踏跃　·　方向键控制跃出方向',
    tip: '跳到蘑菇上方，金圈变亮时朝右再按跳跃。保持方向，第二朵蘑菇也能借力。',
    spawn: p(83, 491),
    exit: p(1160, 315),
    platforms: [g(0, 491, 227), g(857, 315, 423)],
    springs: [spring('mushroom', 396, 481), spring('mushroom', 664, 389)],
    amber: [p(309, 382), p(525, 320), p(790, 215)],
  },
  {
    id: '05-2',
    rank: 5,
    title: '飞鳐接力',
    lesson: '向飞鳐 [dash] 疾翔　·　踏跃恢复一只翔虫，再次疾翔',
    tip: '先向右疾翔，在飞鳐背上方踏跃。看清第二只的位置，借恢复的翔虫接近它，再踏跃。',
    spawn: p(86, 548),
    exit: p(1174, 252),
    platforms: [g(0, 548, 196), g(1110, 252, 170)],
    springs: [
      spring('ray', 491, 470, orbit(43, 25, 3.8)),
      spring('ray', 897, 346, orbit(42, -30, 3.5, 0.4)),
    ],
    hazards: [thorn(680, 529, 40)],
    amber: [p(369, 433), p(657, 277), p(994, 181)],
  },
  {
    id: '05-3',
    rank: 5,
    title: '逆瀑落石',
    lesson: '观察落石节奏　·　连续踏跃，借下坠的岩石反向攀升',
    tip: '落石从顶端循环落下。开局直接跑跳踩上第一颗，斜上疾翔，等到第二颗靠近脚下再踏跃。',
    spawn: p(108, 602),
    exit: p(1177, 190),
    platforms: [g(0, 602, 233), g(1005, 190, 275)],
    springs: [
      spring('stone', 396, 403, { ...orbit(0, 360, 4.6, 0.47), loop: true }),
      spring('stone', 698, 409, { ...orbit(0, 360, 5.0, 0.135), loop: true }),
    ],
    hazards: [thorn(627, 544, 39), thorn(923, 427, 54, orbit(0, 54, 4.6, 0.5))],
    amber: [p(318, 493), p(551, 335), p(870, 173)],
  },
]
