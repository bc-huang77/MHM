import { ground as g, point as p, thorn } from './model.ts'
import type { Room } from './model.ts'

export const ravine: Room[] = [
  {
    id: '04-1',
    rank: 4,
    title: '藤环初荡',
    lesson: '起跳后点按 [silk] 挂环　·　向右摆至上升段再按一次',
    tip: '向右跳离边缘，藤环亮起时点按钩锁。松开按键后继续向右摆。过了最低点，开始升高时再按一次钩锁离环。',
    spawn: p(97, 419),
    exit: p(1172, 437),
    platforms: [g(0, 419, 245), g(873, 437, 407)],
    rings: [p(519, 211)],
    amber: [p(330, 348), p(514, 473), p(774, 355)],
  },
  {
    id: '04-2',
    rank: 4,
    title: '垂藤之下',
    lesson: '沿弧线绕过刺球　·　摆荡中按 [jump] 借势高抛',
    tip: '在右边缘起跳，过了最高点再点按钩锁挂环，垂得更低才能绕开刺球。右摆上升时按跳跃离环，再斜上疾翔。',
    spawn: p(80, 396),
    exit: p(1165, 263),
    platforms: [g(0, 396, 247), g(994, 263, 286)],
    rings: [p(560, 245)],
    hazards: [thorn(552, 108, 66), thorn(560, 335, 68), thorn(831, 565, 50)],
    amber: [p(338, 295), p(567, 490), p(900, 250)],
  },
  {
    id: '04-3',
    rank: 4,
    title: '双环飞渡',
    lesson: '点按 [silk] 挂环，再按离环　·　下个藤环亮起时再点按',
    tip: '第一段摆到上升时再按钩锁离环。等第二个藤环亮起，重新点按挂环。第二次离环后还能使用疾翔。',
    spawn: p(70, 451),
    exit: p(1194, 370),
    platforms: [g(0, 451, 180), g(1098, 370, 182)],
    rings: [p(385, 211), p(831, 188)],
    hazards: [thorn(609, 191, 54), thorn(616, 600, 54)],
    amber: [p(376, 458), p(629, 368), p(935, 397)],
  },
]
