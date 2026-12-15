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
    dash: 'B',
    silk: 'RT',
    down: '↓',
    roll: 'X',
    confirm: '确认',
    select: '十字键',
    back: 'B',
    demo: 'LB',
    retry: 'View',
    chapter: '← →',
  },
  touch: {
    move: '摇杆',
    aim: '摇杆',
    jump: '跳跃',
    dash: '疾翔',
    silk: '虫丝',
    down: '下推',
    roll: '翻滚',
    confirm: '确认',
    select: '轻触',
    back: '返回',
    demo: '演示',
    retry: '重来',
    chapter: '点按',
  },
}
export function prompt(text: string, device: Device) {
  const map: Record<string, string> = keys[device]
  return text.replace(/\[(\w+)\]/g, (_, key) => `<kbd>${map[key] ?? key}</kbd>`)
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

// A cut-metal rim, a pair of inset pins and gold arrowheads are shared by title
// and parchment overlays. Keep text live for device input and accessibility.
export function button(act: string, motif: Icon, title: string) {
  return `<button data-nav data-act="${act}" class="banner">
    <svg class="rim" viewBox="0 0 350 64" preserveAspectRatio="none" aria-hidden="true">
      <path class="face" d="M2 32 17 18 22 6 67 6 74 3H276L283 6H328L333 18 348 32 333 46 328 58H283L276 61H74L67 58H22L17 46Z"/>
      <path class="trim" d="M11 32 23 20 26 11H68L75 8H275L282 11H324L327 20 339 32 327 44 324 53H282L275 56H75L68 53H26L23 44Z"/>
      <path class="etch" d="M17 32 28 22 39 32 28 42ZM311 32 322 22 333 32 322 42Z"/>
      <path class="inlay" d="M25 32 28 27 31 32 28 37ZM319 32 322 27 325 32 322 37Z"/>
      <path class="etch" d="M36 24 44 32 36 40M314 24 306 32 314 40M57 13H133M217 13H293"/>
    </svg>
    <span>${icon(motif)}<strong>${title}</strong></span></button>`
}

export function ornament() {
  return '<div class="ornament" aria-hidden="true"><i></i></div>'
}
