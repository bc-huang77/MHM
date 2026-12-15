import { Key } from '../core/input.ts'
import type { Action } from '../core/input.ts'

export type Device = 'keys' | 'pad' | 'touch'
export type Command =
  'prev' | 'next' | 'left' | 'right' | 'confirm' | 'back' | 'retry' | 'demo' | 'pause' | 'mute' | 'full'
const bindings: Record<string, Action> = {
  KeyA: 'left',
  KeyD: 'right',
  KeyW: 'up',
  KeyS: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  KeyZ: 'jump',
  Space: 'jump',
  KeyX: 'dash',
  ShiftLeft: 'dash',
  ShiftRight: 'dash',
  KeyC: 'silk',
  KeyE: 'silk',
  KeyV: 'roll',
  KeyQ: 'roll',
  KeyJ: 'slash',
  KeyK: 'bash',
  KeyL: 'guard',
}
const commands: Record<string, Command> = {
  Escape: 'back',
  KeyP: 'pause',
  KeyR: 'retry',
  KeyH: 'demo',
  KeyM: 'mute',
  KeyF: 'full',
  Enter: 'confirm',
  Space: 'confirm',
  KeyZ: 'confirm',
  KeyX: 'back',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'prev',
  KeyW: 'prev',
  ArrowDown: 'next',
  KeyS: 'next',
}
export class Controls {
  device: Device = 'keys'
  private keys = new Set<string>()
  private taps = 0
  private pad = 0
  private priorPad = 0
  private pressed = new Map<number, number>()
  private blocked = 0
  private send: (name: Command) => void
  private change: (device: Device) => void

  constructor(
    command: (name: Command) => void,
    changed: (device: Device) => void,
    unlock: () => void,
    live: () => boolean,
  ) {
    this.send = command
    this.change = changed
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (!bindings[e.code] && !commands[e.code])) return
      e.preventDefault()
      if (e.repeat) return
      unlock()
      this.choose('keys')
      this.keys.add(e.code)
      const action = bindings[e.code]
      if (action) this.taps |= Key[action]
      const cmd = commands[e.code]
      if (cmd && !(live() && e.code === 'KeyX')) this.send(cmd)
    })
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code)
      this.blocked &= this.bits()
    })
    window.addEventListener(
      'pointerdown',
      (e) => {
        unlock()
        this.choose(e.pointerType === 'touch' ? 'touch' : 'keys')
      },
      true,
    )
    if (matchMedia('(pointer:coarse)').matches) this.device = 'touch'
    this.bindTouch()
  }

  private choose(device: Device) {
    if (device === this.device) return
    this.device = device
    this.change(device)
  }
  private bits() {
    let value = this.pad
    for (const code of this.keys) {
      const action = bindings[code]
      if (action) value |= Key[action]
    }
    for (const mask of this.pressed.values()) value |= mask
    return value
  }
  sample() {
    const current = this.bits()
    this.blocked &= current
    const mask = current | this.taps
    this.taps = 0
    return mask & ~this.blocked
  }
  consume() {
    this.taps = 0
    this.blocked = this.bits()
  }
  reset() {
    this.keys.clear()
    this.pressed.clear()
    this.pad = this.priorPad = this.taps = this.blocked = 0
    for (const button of document.querySelectorAll('#touch .held')) button.classList.remove('held')
    document.querySelector('#stick i')?.removeAttribute('style')
  }

  pollPad(live: boolean, unlock: () => void, fighting = false) {
    const pad = navigator.getGamepads?.().find((p) => p?.connected)
    if (!pad) {
      this.pad = this.priorPad = 0
      return
    }
    const b = (n: number) => !!pad.buttons[n]?.pressed
    const ax = pad.axes[0] || 0,
      ay = pad.axes[1] || 0
    let mask =
      (b(14) || ax < -0.42 ? Key.left : 0) |
      (b(15) || ax > 0.42 ? Key.right : 0) |
      (b(12) || ay < -0.42 ? Key.up : 0) |
      (b(13) || ay > 0.42 ? Key.down : 0) |
      (b(0) ? Key.jump : 0) |
      (b(5) || (!fighting && b(1)) ? Key.dash : 0) |
      (b(7) || (!fighting && b(3)) ? Key.silk : 0) |
      (b(fighting ? 1 : 2) ? Key.roll : 0) |
      (fighting && b(2) ? Key.slash : 0) |
      (fighting && b(3) ? Key.bash : 0) |
      (fighting && b(6) ? Key.guard : 0)
    this.pad = mask
    if (b(9)) mask |= 2048
    if (b(8)) mask |= 4096
    if (b(4)) mask |= 8192
    const fresh = mask & ~this.priorPad
    this.priorPad = mask
    this.blocked &= this.bits()
    if (!fresh) return
    this.taps |= fresh & this.pad
    unlock()
    this.choose('pad')
    if (fresh & 2048) this.send('pause')
    else if (fresh & 4096) this.send('retry')
    else if (fresh & 8192) this.send('demo')
    else if (!live) {
      if (fresh & Key.up) this.send('prev')
      if (fresh & Key.down) this.send('next')
      if (fresh & Key.left) this.send('left')
      if (fresh & Key.right) this.send('right')
      if (fresh & Key.jump) this.send('confirm')
      if (fresh & Key.dash) this.send('back')
    }
  }

  private bindTouch() {
    const stick = document.querySelector<HTMLElement>('#stick')!
    const puck = stick.querySelector('i')!
    const aim = (e: PointerEvent) => {
      if (!stick.hasPointerCapture(e.pointerId)) return
      const rect = stick.getBoundingClientRect()
      const x = ((e.clientX - rect.left) / rect.width) * 2 - 1,
        y = ((e.clientY - rect.top) / rect.height) * 2 - 1
      const mag = Math.hypot(x, y)
      const scale = Math.min(1, 1 / (mag || 1))
      puck.style.transform = `translate(${x * scale * 68}%,${y * scale * 68}%)`
      let mask = 0
      if (mag > 0.15) {
        if (Math.abs(x) > mag * 0.38) mask |= x < 0 ? Key.left : Key.right
        if (Math.abs(y) > mag * 0.38) mask |= y < 0 ? Key.up : Key.down
      }
      this.pressed.set(e.pointerId, mask)
    }
    stick.onpointerdown = (e) => {
      stick.setPointerCapture(e.pointerId)
      aim(e)
    }
    stick.onpointermove = aim
    stick.onlostpointercapture = (e) => {
      this.pressed.delete(e.pointerId)
      puck.style.transform = ''
    }
    for (const button of document.querySelectorAll<HTMLElement>('[data-hold]')) {
      button.onpointerdown = (e) => {
        e.preventDefault()
        button.setPointerCapture(e.pointerId)
        const mask = Key[button.dataset.hold as Action]
        this.pressed.set(e.pointerId, mask)
        this.taps |= mask
        button.classList.add('held')
      }
      button.onlostpointercapture = (e) => {
        this.pressed.delete(e.pointerId)
        button.classList.remove('held')
      }
    }
  }
}
