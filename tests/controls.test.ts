import { test } from 'node:test'
import assert from 'node:assert/strict'
import { combatKeys, Key } from '../src/core/input.ts'
import { inputs } from '../src/core/route.ts'
import { Trial } from '../src/core/trial.ts'
import { rooms } from '../src/levels/index.ts'
import { Controls, type Command, type Device } from '../src/platform/controls.ts'

function withMockBrowser(
  fn: (ctx: {
    controls: Controls
    commands: Command[]
    devices: Device[]
    pressKey: (code: string) => void
    releaseKey: (code: string) => void
    setPad: (buttons: number[], axes?: [number, number]) => void
  }) => void,
) {
  const listeners = new Map<string, ((e: unknown) => void)[]>()
  const pad = {
    connected: true,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
    axes: [0, 0] as [number, number],
  }
  const origWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const origDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const origMatchMedia = Object.getOwnPropertyDescriptor(globalThis, 'matchMedia')
  const origNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')

  const stick = {
    querySelector: () => ({ style: {}, removeAttribute() {} }),
    hasPointerCapture: () => false,
    setPointerCapture() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    onpointerdown: null,
    onpointermove: null,
    onlostpointercapture: null,
  }
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      addEventListener(type: string, cb: (e: unknown) => void) {
        const list = listeners.get(type) ?? []
        list.push(cb)
        listeners.set(type, list)
      },
    },
  })
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      querySelector: () => stick,
      querySelectorAll: () => [],
    },
  })
  Object.defineProperty(globalThis, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: false }),
  })
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { getGamepads: () => [pad] },
  })

  try {
    const commands: Command[] = []
    const devices: Device[] = []
    const controls = new Controls(
      (cmd) => commands.push(cmd),
      (dev) => devices.push(dev),
      () => {},
      () => true,
    )
    const fire = (type: string, code: string) => {
      for (const cb of listeners.get(type) ?? []) {
        cb({ code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault() {} })
      }
    }
    const setPad = (buttons: number[], axes: [number, number] = [0, 0]) => {
      pad.axes = axes
      pad.buttons.forEach((b, i) => {
        b.pressed = buttons.includes(i)
      })
    }
    fn({
      controls,
      commands,
      devices,
      pressKey: (code) => fire('keydown', code),
      releaseKey: (code) => fire('keyup', code),
      setPad,
    })
  } finally {
    const restore = (name: string, desc: PropertyDescriptor | undefined) => {
      if (desc) Object.defineProperty(globalThis, name, desc)
      else delete (globalThis as Record<string, unknown>)[name]
    }
    restore('window', origWindow)
    restore('document', origDocument)
    restore('matchMedia', origMatchMedia)
    restore('navigator', origNavigator)
  }
}

test('Key.special is 2048, included in combatKeys, masked out in traversal, and parsed as S in routes', () => {
  assert.equal(Key.special, 2048)
  assert.equal(combatKeys & Key.special, Key.special)
  assert.deepEqual([...inputs('S3')], [Key.special, Key.special, Key.special])
  const sim = new Trial(rooms[0])
  sim.step(Key.special)
  assert.equal(sim.ticks, 0)
})

test('Controls.pollPad uses identical unified Xbox bindings for fighting=false and fighting=true', () => {
  const buttonToKey: [number, number][] = [
    [0, Key.jump], // A
    [1, Key.roll], // B
    [2, Key.slash], // X
    [3, Key.bash], // Y
    [4, Key.silk], // LB
    [5, Key.dash], // RB
    [6, Key.guard], // LT
    [7, Key.special], // RT
  ]
  for (const fighting of [false, true]) {
    withMockBrowser(({ controls, commands, setPad }) => {
      for (const [btn, expected] of buttonToKey) {
        setPad([btn])
        controls.pollPad(true, () => {}, fighting)
        assert.equal(controls.sample(), expected, `button ${btn} fighting=${fighting}`)
        assert.deepEqual(commands, [], `button ${btn} should not send menu/system commands while live`)
        setPad([])
        controls.pollPad(true, () => {}, fighting)
        assert.equal(controls.sample(), 0)
      }

      // System commands: Menu (b9) = pause, View (b8) = retry, R3 (b11) = demo; no collision with RT (Key.special = 2048).
      const sysButtons: [number, Command][] = [
        [9, 'pause'],
        [8, 'retry'],
        [11, 'demo'],
      ]
      for (const [btn, expectedCmd] of sysButtons) {
        commands.length = 0
        setPad([7, btn])
        controls.pollPad(true, () => {}, fighting)
        assert.equal(controls.sample(), Key.special, `RT must stay Key.special alongside button ${btn}`)
        assert.deepEqual(commands, [expectedCmd], `button ${btn} must trigger ${expectedCmd}`)
        setPad([])
        controls.pollPad(true, () => {}, fighting)
      }
    })
  }
})

test('Controls.pollPad maps B to menu back and A to menu confirm when not live', () => {
  withMockBrowser(({ controls, commands, setPad }) => {
    setPad([0])
    controls.pollPad(false, () => {}, false)
    assert.deepEqual(commands, ['confirm'])

    commands.length = 0
    setPad([1])
    controls.pollPad(false, () => {}, false)
    assert.deepEqual(commands, ['back'])

    // Holding B on the next poll must not re-fire back.
    commands.length = 0
    controls.pollPad(false, () => {}, false)
    assert.deepEqual(commands, [])

    // RB (dash) must NOT send back in menus anymore.
    setPad([5])
    controls.pollPad(false, () => {}, false)
    assert.deepEqual(commands, [])
  })
})

test('keyboard bindings include KeyI for special alongside unified Q/V roll-hang and E/C silk', () => {
  withMockBrowser(({ controls, pressKey, releaseKey }) => {
    const checks: [string, number][] = [
      ['KeyI', Key.special],
      ['KeyQ', Key.roll],
      ['KeyV', Key.roll],
      ['KeyE', Key.silk],
      ['KeyC', Key.silk],
      ['ShiftLeft', Key.dash],
      ['KeyX', Key.dash],
      ['KeyJ', Key.slash],
      ['KeyK', Key.bash],
      ['KeyL', Key.guard],
    ]
    for (const [code, bit] of checks) {
      pressKey(code)
      assert.equal(controls.sample(), bit, code)
      releaseKey(code)
      assert.equal(controls.sample(), 0)
    }
  })
})
