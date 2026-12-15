import { ground as g, point as p, thorn, orbit, ray, rock } from './model.ts'
import type { Room } from './model.ts'

export const hollow: Room[] = [
  {
    id: '05-1',
    rank: 5,
    title: '踏鳐初试',
    lesson: '跳到飞鳐背上方　·　金圈亮起时再按 [jump] 踏跃',
    tip: '飞鳐是可以借力的怪物。起跳后松开跳跃键，接近它的背部时再按一次。连续踏过两只飞鳐。',
    spawn: p(83, 491),
    exit: p(1160, 315),
    platforms: [g(0, 491, 227), g(857, 315, 423)],
    monsters: [ray(396, 481, orbit(0, 7, 3)), ray(664, 389, orbit(0, 6, 3, 0.5))],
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
    monsters: [ray(491, 470, orbit(43, 25, 3.8)), ray(897, 346, orbit(42, -30, 3.5, 0.4))],
    hazards: [thorn(680, 529, 40)],
    amber: [p(369, 433), p(657, 277), p(994, 181)],
  },
  {
    id: '05-3',
    rank: 5,
    title: '涌泉渡口',
    lesson: '站稳涌泉岩随它升降　·　踏跃飞鳐到另一块涌泉岩',
    tip: '两块涌泉岩都可以一直站着。等第一块被泉水托起，跑到右端起跳，踏过飞鳐。落到第二块涌泉岩后斜上疾翔。',
    spawn: p(108, 602),
    exit: p(1188, 195),
    platforms: [
      g(0, 602, 233),
      rock(346, 505, 140, orbit(25, 74, 4.8)),
      rock(795, 318, 143, orbit(32, -39, 4)),
      g(1100, 195, 180),
    ],
    monsters: [ray(615, 402, orbit(13, 11, 3.7))],
    hazards: [thorn(611, 562, 40)],
    amber: [p(306, 493), p(737, 235), p(989, 158)],
  },
]
