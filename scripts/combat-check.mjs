import assert from 'node:assert/strict'
import { battles } from '../src/combat/demos.ts'
import { inputs } from '../src/core/route.ts'
import { Key } from '../src/core/input.ts'

export async function combatCheck({ page, act, hold, press, pump, expect, snapshot }) {
  async function finish(id) {
    const shots =
      id === 'B-1'
        ? [117, 197, 272, 357, 393, 451, 668, 961, 973, 1014]
        : [89, 252, 305, 330, 553, 607, 809, 972, 1001, 1252, 1533, 1702, 1740, 2242]
    let elapsed = 0
    for (const block of battles[id].split(' ')) {
      const frames = [...inputs(block)]
      await hold(frames[0])
      const next = elapsed + frames.length
      if (process.env.MHM_SHOTS)
        for (const at of shots) {
          if (at <= elapsed || at > next) continue
          await pump(at - elapsed)
          await snapshot(id + '-tick-' + at)
          elapsed = at
        }
      await pump(next - elapsed)
      elapsed = next
    }
    await hold(0)
    await pump(94)
    await expect('result')
    assert.equal(
      await page.locator('.hunt-result h2').textContent(),
      id === 'B-1' ? '林径肃清' : '讨伐成功',
    )
    await snapshot(id + '-won')
  }
  const records = () => page.evaluate(() => localStorage.getItem('mhm.trials.v1'))
  const original = await records()
  const hp = () => page.locator('.life .vital').getAttribute('aria-valuenow')
  const time = () => page.locator('.area time').textContent()
  await press('ArrowDown')
  await press('Enter')
  await expect('battles')
  await snapshot('battle-menu')
  await press('Enter')
  await expect('play')
  await snapshot('B-1')
  await hold(Key.right)
  await pump(105)
  await hold(Key.bash)
  await pump(52)
  await hold(0)
  const before = await time()
  assert.match(await page.locator('.chain').textContent(), /连击/)
  await press('Escape')
  await expect('pause')
  await snapshot('battle-paused')
  await pump(132)
  await press('KeyH')
  await expect('demo')
  await pump(225)
  assert.match(await page.locator('.move-hints').textContent(), /战斗演示.*盾击/)
  await snapshot('battle-demo')
  await press('KeyH')
  await expect('pause')
  await press('Escape')
  assert.equal(await time(), before)
  await press('KeyR')
  assert.equal(await time(), '00:00.00')
  await finish('B-1')
  await press('Enter')
  await expect('play')
  assert.equal(await hp(), '100')
  assert.match(await page.locator('.target-name').textContent(), /毒狗龙王/)
  await snapshot('B-2')
  await hold(Key.right)
  await pump(140)
  await hold(Key.guard)
  await pump(178)
  await hold(0)
  assert.match(await page.locator('.ailment').textContent(), /中毒/)
  assert.ok(+(await hp()) < 100)
  await snapshot('battle-venom')
  await pump(2800)
  await expect('result')
  assert.equal(await page.locator('.hunt-result h2').textContent(), '力尽倒下')
  await snapshot('battle-failed')
  await press('Enter')
  await expect('play')
  assert.equal(await hp(), '100')
  assert.equal(await time(), '00:00.00')
  assert.equal(await page.locator('.ailment').textContent(), '')
  await finish('B-2')
  await act('battles')
  await press('Enter')
  assert.match(await page.locator('.target-name').textContent(), /毒狗龙王/)
  await act('demo')
  await expect('demo')
  await pump(3600)
  await expect('play')
  assert.equal(await hp(), '100')
  assert.equal(await time(), '00:00.00')
  await press('Escape')
  await act('home')
  await expect('title')
  assert.equal(await records(), original, 'no traversal progress changes during fights')
  console.log(
    'PASS: arena select, pause, demo, all waves, mist, faint, retry, boss win and isolated save',
  )
}

export async function combatPad({ page, pad, act, expect, snapshot }) {
  await pad([9], 2)
  await act('home')
  await pad([], 2)
  await pad([13], 2)
  await pad([], 2)
  await pad([0], 2)
  await expect('battles')
  await pad([], 2)
  await pad([0], 2)
  await pad([], 105, [1, 0])
  await pad([3], 53)
  assert.match(await page.locator('.chain').textContent(), /连击/)
  await pad([8], 2)
  await pad([], 2)
  await pad([6], 11)
  assert.equal(await page.locator('.ailment').textContent(), '防御中')
  await pad([], 4)
  await pad([1], 16)
  await expect('play')
  await pad([], 25)
  await pad([2], 27)
  await snapshot('combat-pad')
}

export async function combatTouch(t, dir, tcdp, finger) {
  await t.locator('[data-act="home"]').tap()
  await t.locator('[data-act="battles"]').tap()
  await t.locator('[data-act="battle-0"]').tap()
  const guard = await finger('[data-hold="guard"]', 3)
  await tcdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [guard] })
  await t.getByText('防御中').waitFor({ timeout: 3000 })
  if (process.env.MHM_SHOTS) await t.screenshot({ path: dir + '/combat-portrait.png' })
  await tcdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await t.setViewportSize({ width: 844, height: 390 })
  await t.locator('[data-act="retry"]').tap()
  const forward = await finger('#stick', 1, 0.89)
  const bash = await finger('[data-hold="bash"]', 2)
  await tcdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [forward] })
  await t.waitForFunction(() => document.querySelector('.area time').textContent >= '00:00.83', null, {
    timeout: 3500,
  })
  await tcdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [forward, bash] })
  await t.locator('.chain').getByText(/连击/).waitFor({ timeout: 3500 })
  if (process.env.MHM_SHOTS) await t.screenshot({ path: dir + '/combat-touch.png' })
  await tcdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}
