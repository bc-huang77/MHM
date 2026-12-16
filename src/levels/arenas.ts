import { ground, point, type Arena } from './model.ts'

// These rooms are deliberately outside the chapter/record list. Each visit starts a fresh fight.
export const floor = 548
export const arenas: Arena[] = [
  {
    id: 'B-1',
    rank: 6,
    arena: 'shower',
    title: '雨帘林径',
    lesson: '击退两群小怪',
    tip: '贼龙压低身体后会扑咬。翼蛇龙悬空吐毒，跳斩可以把它击落。在毒弹命中前举盾，还能把它弹回去。',
    spawn: point(218, floor),
    platforms: [ground(0, floor, 1280)],
  },
  {
    id: 'B-2',
    rank: 6,
    arena: 'cistern',
    title: '夜花潭',
    lesson: '讨伐毒狗龙王',
    tip: '仰头鼓起毒袋后会向前喷雾。绕到身后跳斩头部，破坏毒袋能缩短毒雾的停留时间。跳过甩尾，侧撞时迎面举盾。',
    spawn: point(234, floor),
    platforms: [ground(0, floor, 1280)],
  },
  {
    id: 'B-0',
    rank: 6,
    arena: 'training',
    title: '修炼场',
    lesson: '机关河童蛙木桩测试',
    tip: '自由测试单手剑与太刀连段。可切换机关蛙模式：静止、低头（头部弱点）、近战砸地（练刚气刃GP/精防）与吐弹（练弹反）。',
    spawn: point(340, floor),
    platforms: [ground(0, floor, 1280)],
  },
]
