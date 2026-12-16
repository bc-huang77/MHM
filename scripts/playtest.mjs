// Drive the built app through its menu and input adapters. No mutation of game
// state: only the animation clock is controlled so runs are reproducible on CI.
import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { rooms } from '../src/levels/index.ts'
import { routes } from '../src/levels/routes.ts'
import { combatCheck, combatPad, combatTouch } from './combat-check.mjs'
import { inputs } from '../src/core/route.ts'
import { Key } from '../src/core/input.ts'
import { RATE } from '../src/character/tuning.ts'

const url = process.env.MHM_URL || pathToFileURL(resolve('dist/index.html')).href
const dir = 'artifacts/playtest'
await mkdir(dir, { recursive: true })
const executablePath = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((path) => path && existsSync(path))
const browser = await chromium.launch({ executablePath })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
page.on('requestfailed', (r) => errors.push(r.url()))
if (url.startsWith('file:')) {
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push('Unexpected network request ' + r.url())
  })
}
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text())
})
const k = page.keyboard
const state = () => page.locator('#mhm-game').getAttribute('data-page')
const expect = async (name) => assert.equal(await state(), name)
const press = async (key) => k.press(key)
const snapshot = async (name) => {
  if (process.env.MHM_SHOTS || name === 'failed') {
    await page.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' })
  }
}
const pump = (ticks) => page.evaluate((n) => window.advanceTestClock(n), ticks)
const act = (action) =>
  page
    .locator('[data-act="' + action + '"]')
    .first()
    .click({ force: true })
const bindings = Object.entries({
  left: 'ArrowLeft',
  right: 'ArrowRight',
  up: 'ArrowUp',
  down: 'ArrowDown',
  jump: 'Space',
  dash: 'Shift',
  silk: 'KeyE',
  roll: 'KeyQ',
  slash: 'KeyJ',
  bash: 'KeyK',
  guard: 'KeyL',
  special: 'KeyI',
})
let mask = 0
async function hold(next) {
  for (const [action, key] of bindings) {
    if ((mask ^ next) & Key[action]) await k[next & Key[action] ? 'down' : 'up'](key)
  }
  mask = next
}

async function finish(room) {
  const samples = {
    '00-1': [110, 264],
    '00-2': [127, 154, 186],
    '01-2': [84, 214, 334],
    '02-3': [116],
    '03-2': [187],
    '04-1': [150, 203],
    '04-2': [211, 235],
    '04-3': [122, 172, 220, 270],
    '05-1': [146],
    '05-3': [160, 305, 518],
    '06-2': [122],
    '06-3': [120, 198, 290],
  }
  let ticks = 0
  for (const block of routes[room.id].split(' ')) {
    const frames = [...inputs(block)]
    await hold(frames[0])
    const end = ticks + frames.length
    if (process.env.MHM_SHOTS) {
      for (const target of samples[room.id] ?? []) {
        if (target <= ticks || target > end) continue
        await pump(target - ticks)
        await snapshot(room.id + '-tick-' + target)
        ticks = target
      }
    }
    await pump(end - ticks)
    ticks = end
  }
  await hold(0)
  await pump(94)
  await expect('result')
  assert.equal(await page.locator('.result .lit').count(), 3, room.id)
}

async function practiceSlope() {
  await act('tab-0')
  await act('stage-' + rooms.findIndex((room) => room.id === '00-2'))
  await act('go')
  await expect('play')
  // Send keydown AND keyup before a frame. No directional input until takeoff.
  await press('ArrowDown')
  await pump(145)
  assert.match(await page.locator('.instruction').textContent(), /已在滑坡/)
  await snapshot('slope-hands-free')
  await pump(34)
  await hold(Key.right | Key.jump)
  await pump(82)
  await hold(Key.right)
  await pump(78)
  await hold(0)
  await pump(85)
  await expect('result')
  assert.equal(await page.locator('.result .lit').count(), 3)
  await act('levels')
}

async function practiceHover() {
  await act('tab-3')
  await act('stage-' + rooms.findIndex((room) => room.id === '03-1'))
  await act('go')
  for (const block of ['R127', 'RJ40', 'UX38', 'V2', '_25', 'D18']) {
    const frames = [...inputs(block)]
    await hold(frames[0])
    await pump(frames.length)
  }
  const tip = page.locator('.instruction')
  assert.match(await tip.textContent(), /立即下落/, 'holding down alone must not end the hover')
  await snapshot('hover-after-tap')
  await hold(Key.down | Key.jump)
  await pump(4)
  await hold(0)
  await pump(15)
  assert.doesNotMatch(await tip.textContent(), /立即下落/)
  await snapshot('drop')
  await pump(27)
  assert.equal(await page.locator('.available').count(), 1, 'fast drop must land and replenish')
  await press('Escape')
  await act('levels')
}

async function practiceSwing() {
  const tip = page.locator('.instruction')
  for (const detach of ['KeyE', 'Space']) {
    await hold(Key.right)
    await pump(73)
    await hold(Key.right | Key.jump)
    await pump(22)
    await hold(Key.right)
    // Press and release between frames to also check very short keyboard taps.
    await press('KeyE')
    await pump(76)
    assert.match(await tip.textContent(), /再按离环/)
    assert.equal(await page.locator('.spent').count(), 1)
    await press(detach)
    await pump(8)
    assert.doesNotMatch(await tip.textContent(), /再按离环/)
    assert.equal(await page.locator('.available').count(), 1)
    await hold(0)
    await press('KeyR')
  }
}

async function gamepadCheck() {
  // Simulate a standard gamepad, including d-pad navigation and an analog stick.
  await page.evaluate(() => {
    window.mockPad = {
      connected: true,
      buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
      axes: [0, 0],
    }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [window.mockPad] })
  })
  async function pad(buttons, ticks, axes = [0, 0]) {
    await page.evaluate(
      ({ buttons, ticks, axes }) => {
        window.mockPad.axes = axes
        window.mockPad.buttons.forEach((b, i) => (b.pressed = buttons.includes(i)))
        window.advanceTestClock(ticks)
      },
      { buttons, ticks, axes },
    )
  }
  await pad([14], 2)
  await pad([], 2)
  await pad([15], 2)
  await pad([], 2)
  // Switching chapters selects the first room. Move up to wrap to the finale.
  await pad([12], 2)
  await pad([], 2)
  await pad([0], 2)
  await expect('play')
  assert.equal(await page.locator('.room h2').textContent(), rooms.at(-1).title)
  assert.equal(await page.locator('#mhm-game').getAttribute('data-device'), 'pad')
  await pad([], 30, [0.82, 0])
  await pad([0], 30, [0.82, 0])
  await pad([5], 23, [0.82, -0.81])
  assert.equal(await page.locator('.spent').count(), 1)
  await pad([1], 6)
  await pad([], 18)
  assert.match(await page.locator('.instruction').textContent(), /立即下落/)
  await pad([13], 6)
  assert.match(await page.locator('.instruction').textContent(), /立即下落/)
  await pad([13, 0], 2)
  assert.doesNotMatch(await page.locator('.instruction').textContent(), /立即下落/)
  await pad([9], 2)
  await expect('pause')
  await pad([], 2)
  await pad([1], 2)
  await expect('play')
  await pad([8], 2)
  await pad([], 3)
  assert.equal(await page.locator('.timer span').textContent(), '00:00.00')
  // The finale starts with a ring and two available bugs.
  await pad([], 50, [1, 0])
  await pad([0, 4], 5, [1, 0])
  await pad([], 70, [1, 0])
  assert.match(await page.locator('.instruction').textContent(), /再按离环/)
  assert.equal(await page.locator('.spent').count(), 1)
  await pad([4], 3, [1, 0])
  assert.doesNotMatch(await page.locator('.instruction').textContent(), /再按离环/)
  assert.equal(await page.locator('.available').count(), 2)
  await combatPad({ page, pad, act, expect, snapshot })
}

async function touchCheck() {
  const t = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 844, height: 390 },
  })
  t.on('pageerror', (e) => errors.push(e.message))
  await t.goto(url)
  await t.locator('[data-act="start"]').tap()
  await t.locator('[data-page="play"]').waitFor({ timeout: 3000 })
  const finger = async (sel, id, fx = 0.5) => {
    const rect = await t.locator(sel).boundingBox()
    return { x: rect.x + rect.width * fx, y: rect.y + rect.height / 2, id }
  }
  const tcdp = await t.context().newCDPSession(t)
  const move = await finger('#stick', 1, 0.85)
  const jump = await finger('[data-hold="jump"]', 2)
  await tcdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [move, jump] })
  await t.waitForFunction(() => document.querySelector('.timer span').textContent > '00:00.10', null, {
    timeout: 3000,
  })
  assert.equal(await t.locator('[data-hold="jump"].held').count(), 1)
  await tcdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await t.locator('[data-act="retry"]').tap()
  if (process.env.MHM_SHOTS) await t.screenshot({ path: dir + '/touch.png' })
  await t.setViewportSize({ width: 390, height: 844 })
  await t.waitForTimeout(140)
  if (process.env.MHM_SHOTS) await t.screenshot({ path: dir + '/portrait.png' })
  await t.locator('[data-act="pause"]').tap()
  assert.equal(await t.locator('#mhm-game').getAttribute('data-page'), 'pause')
  await combatTouch(t, dir, tcdp, finger)
  await t.close()
}

try {
  await page.addInitScript((rate) => {
    let queue = [],
      ticks = 0
    window.requestAnimationFrame = (cb) => queue.push(cb)
    window.advanceTestClock = (n) => {
      while (n > 0) {
        const dt = Math.min(n, 8)
        n -= dt
        ticks += dt
        const pending = queue
        queue = []
        for (const fn of pending) fn(((ticks + 0.0001) * 1000) / rate)
      }
    }
  }, RATE)
  await page.goto(url)
  await page.locator('[data-page="title"]').waitFor({ state: 'attached' })
  await page.evaluate(() => document.fonts.ready)
  await snapshot('title')
  await combatCheck({ page, act, hold, press, pump, expect, snapshot })
  await act('help')
  await expect('help')
  await snapshot('manual')
  await press('Escape')
  await press('KeyM')
  assert.match(await page.locator('[data-act="mute"]').getAttribute('title'), /开启/)
  await press('KeyM')
  await press('Enter')
  await expect('play')
  await hold(Key.right)
  await pump(231)
  await hold(0)
  await pump(5)
  assert.equal(await page.locator('.timer span').textContent(), '00:00.00', 'death must respawn')
  await press('Escape')
  await expect('pause')
  await act('levels')
  await expect('levels')
  assert.match(await page.locator('#record').textContent(), /坠落 1/)
  await practiceSlope()
  await practiceHover()
  await act('tab-4')
  await act('stage-' + rooms.findIndex((room) => room.id === '04-1'))
  await expect('intro')
  await snapshot('trial')
  await act('go')
  await expect('play')
  assert.match(await page.locator('.room').textContent(), /自由试跳/)
  await press('KeyH')
  await expect('demo')
  await pump(180)
  await snapshot('swing')
  await pump(800)
  await expect('play')
  assert.equal(await page.locator('.timer span').textContent(), '00:00.00', 'demo must be isolated')
  await practiceSwing()
  await finish(rooms.find((room) => room.id === '04-1'))
  assert.match(await page.locator('.result h2').textContent(), /试跳/)
  await act('home')
  await press('Enter')
  await expect('play')

  for (let i = 0; i < rooms.length; i++) {
    const room = rooms[i]
    if (i > 0 && room.rank !== rooms[i - 1].rank) {
      await expect('intro')
      await snapshot('unlock-' + room.rank)
      await press('Enter')
    }
    await expect('play')
    assert.match(await page.locator('.room h2').textContent(), new RegExp(room.title))
    await snapshot(room.id)
    await finish(room)
    if (i === 0) await snapshot('victory')
    console.log(room.id, room.title, await page.locator('.result .time').textContent())
    await press('Enter')
  }
  await expect('complete')
  assert.match(await page.locator('.finish .totals').textContent(), /60 \/ 60/)
  await snapshot('summary')
  await act('home')
  await page.reload()
  await page.locator('[data-page="title"]').waitFor({ state: 'attached' })
  await act('levels')
  await expect('levels')
  assert.match(await page.locator('.totals').textContent(), /20 \/ 20.*60 \/ 60/, 'persistent progress')
  await snapshot('journal')
  const [download] = await Promise.all([page.waitForEvent('download'), act('download')])
  const report = JSON.parse(await readFile(await download.path(), 'utf8'))
  assert.equal(report.rooms.length, rooms.length)
  assert.ok(report.rooms.every((r) => r.wins === 1 && r.amber === 7 && r.best > 0))
  assert.equal(report.rooms[0].falls, 1)
  await gamepadCheck()
  await touchCheck()
  assert.deepEqual(errors, [])
  console.log(
    'PASS: menus, death, practice, demo, all rooms, completion, persistence, export, simulated pad & touch',
  )
} catch (error) {
  console.error('Page:', await state(), errors)
  await snapshot('failed')
  throw error
} finally {
  await browser.close()
}
