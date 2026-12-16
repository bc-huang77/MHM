import { ground as g, point as p, thorn, orbit } from './model.ts'
import type { Room } from './model.ts'

export const falls: Room[] = [
  {
    id: '03-1',
    rank: 3,
    title: '悬丝再跃',
    lesson: '向上 [dash] 后点按 [roll] 悬停　·　再按 [jump] 跃出',
    tip: '在右端起跳，最高处只按上疾翔。再飘升一点，点按翻滚键悬停，最后向右跳上高台。',
    spawn: p(114, 585),
    exit: p(1168, 306),
    platforms: [g(0, 585, 459), g(559, 261, 206, 90), g(911, 306, 369)],
    amber: [p(442, 464), p(447, 283), p(837, 148)],
  },
  {
    id: '03-2',
    rank: 3,
    title: '穿过水幕',
    lesson: '水平疾翔后点按 [roll] 悬停　·　等刺球移开再 [jump] 起跳',
    tip: '第一道峡谷上有来回移动的刺球。先悬停在它左边，观察节奏，刺球远离后翻身跃出。',
    spawn: p(97, 520),
    exit: p(1172, 393),
    platforms: [g(0, 520, 266), g(637, 416, 145, 94), g(1088, 393, 192)],
    hazards: [thorn(576, 358, 41, orbit(0, 166, 2.65, 0.04)), thorn(932, 493, 45)],
    amber: [p(447, 403), p(586, 332), p(921, 305)],
  },
  {
    id: '03-3',
    rank: 3,
    title: '折返水帘',
    lesson: '右上疾翔 → 点按 [roll] 悬停 → 向左 [jump] 折返',
    tip: '红旗就在正上方。从平台最右端跃出，斜上牵引，等惯性把你送上去，再悬停向左翻回。',
    spawn: p(212, 593),
    exit: p(100, 324),
    platforms: [g(0, 593, 401), g(0, 324, 468, 65), g(827, 490, 159, 85), g(1110, 343, 170)],
    hazards: [thorn(757, 325, 58, orbit(16, 53, 3.2))],
    amber: [p(438, 493), p(585, 351), p(466, 262)],
  },
]
