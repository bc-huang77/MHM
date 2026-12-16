import type { Device } from '../platform/controls.ts'
import { icon } from './icons.ts'
import type { Icon } from './icons.ts'

const keys = {
  keys: {
    move: '← →',
    aim: '方向键',
    jump: '空格',
    dash: 'Shift',
    silk: 'E',
    down: '↓',
    roll: 'Q',
    hang: 'Q',
    slash: 'J',
    bash: 'K',
    guard: 'L',
    special: 'I',
    confirm: '确认',
    select: '↑ ↓',
    back: 'Esc',
    demo: 'H',
    retry: 'R',
    chapter: '← →',
  },
  pad: {
    move: '左摇杆',
    aim: '左摇杆',
    jump: 'A',
    dash: 'RB',
    silk: 'LB',
    down: '↓',
    roll: 'B',
    hang: 'B',
    slash: 'X',
    bash: 'Y',
    guard: 'LT',
    special: 'RT',
    confirm: '确认',
    select: '十字键',
    back: 'B',
    demo: 'R3',
    retry: 'View',
    chapter: '← →',
  },
  touch: {
    move: '摇杆',
    aim: '摇杆',
    jump: '跳跃',
    dash: '疾翔',
    silk: '钩锁',
    down: '下推',
    roll: '翻滚',
    hang: '翻滚',
    slash: '连斩',
    bash: '盾击',
    guard: '举盾',
    special: '特技',
    confirm: '确认',
    select: '轻触',
    back: '返回',
    demo: '演示',
    retry: '重来',
    chapter: '点按',
  },
}
export function prompt(text: string, device: Device) {
  const map: Record<string, string> = {
    evade: keys[device].roll,
    wire: keys[device].dash,
    ...keys[device],
  }
  return text.replace(/\[([\w←→↑↓]+)\]/g, (_, key) => `<kbd>${map[key] ?? key}</kbd>`)
}
export function selectHelp(device: Device, chapter = false) {
  if (device === 'touch') return ''
  return prompt(
    (chapter ? '[chapter] 切换章节　' : '') +
      '[select] 选择　' +
      (device === 'pad' ? '[jump]' : '[Enter]') +
      ' 确认',
    device,
  )
}

export function img(name: string, cls = '') {
  return `<img src="./assets/objects/${name}.webp" class="${cls}" alt="">`
}
export function gems(picked: number) {
  return `<div class="gems" aria-label="琥珀收集">${[1, 2, 4].map((bit) => img('amber', bit & picked ? 'lit' : 'empty')).join('')}</div>`
}
export function tool(action: string, shape: Icon, title: string, label = '') {
  return `<button type="button" class="tool${label ? ' long' : ''}" data-act="${action}" title="${title}" aria-label="${title}">${icon(shape)}${label}</button>`
}
export function link(action: string, shape: Icon, text: string, nav = true) {
  return `<button class="link" data-act="${action}" ${nav ? 'data-nav' : ''}>${icon(shape)}${text}</button>`
}

export function button(act: string, motif: Icon, title: string) {
  return `<button data-nav data-act="${act}" class="banner">
    <span>${icon(motif)}<strong>${title}</strong></span></button>`
}

export function ornament() {
  return '<div class="ornament" aria-hidden="true"><i></i></div>'
}
