import { ground as g, point as p, bark, thorn } from './model.ts'
import type { Room } from './model.ts'

export const nest: Room[] = [
  {
    id: '02-1',
    rank: 2,
    title: '第一缕虫丝',
    lesson: '[jump] 跳离断崖　·　空中按 [dash] 疾翔，落地补满',
    tip: '助跑起跳，在快到最高处时向右疾翔。保持右方向飞得更远，反向可以收住惯性。',
    spawn: p(82, 511),
    exit: p(1168, 469),
    platforms: [g(0, 511, 223), g(552, 511, 187), g(1057, 469, 223)],
    amber: [p(367, 398), p(645, 468), p(881, 402)],
  },
  {
    id: '02-2',
    rank: 2,
    title: '斜掠萤谷',
    lesson: '在跳跃高处同时按住右上和 [dash]　·　斜向牵引',
    tip: '这两道断崖都需要高度。按住跳跃，在接近顶点时向右上疾翔，牵引结束后继续向右。',
    spawn: p(96, 590),
    exit: p(1162, 225),
    platforms: [g(0, 590, 256), g(495, 407, 169, 84), g(916, 225, 364)],
    hazards: [thorn(380, 555, 35), thorn(804, 407, 39)],
    amber: [p(392, 393), p(589, 368), p(825, 195)],
  },
  {
    id: '02-3',
    rank: 2,
    title: '越壁引线',
    lesson: '斜上疾翔接飞檐走壁　·　落地后再越过长沟',
    tip: '靠近崖沿起跳，向右上疾翔衔接树壁。到顶后先站稳，等翔虫亮起再继续前进。',
    spawn: p(92, 593),
    exit: p(1177, 334),
    platforms: [g(0, 593, 238), bark(493, 282, 180), g(1045, 334, 235)],
    hazards: [thorn(376, 523, 41), thorn(887, 395, 49)],
    amber: [p(361, 404), p(470, 271), p(860, 174)],
  },
]
