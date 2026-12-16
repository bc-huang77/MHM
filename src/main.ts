import { DT } from './character/tuning.ts'
import { Trial } from './core/trial.ts'
import type { Weapon } from './combat/actions.ts'
import { inputs } from './core/route.ts'
import { seeded } from './core/math.ts'
import { chapters, rooms } from './levels/index.ts'
import { arenas } from './levels/arenas.ts'
import { battles as combatDemos } from './combat/demos.ts'
import { routes } from './levels/routes.ts'
import { Soundtrack } from './platform/audio.ts'
import { Controls } from './platform/controls.ts'
import type { Command } from './platform/controls.ts'
import { Progress } from './platform/progress.ts'
import { loadArt } from './render/assets.ts'
import type { Art } from './render/assets.ts'
import { World } from './render/world.ts'
import { Hud } from './ui/hud.ts'
import { tool, prompt } from './ui/pieces.ts'
import * as menus from './ui/menus.ts'
import * as battles from './ui/battles.ts'

type Page =
  'title' | 'levels' | 'help' | 'intro' | 'play' | 'pause' | 'result' | 'complete' | 'demo' | 'battles'
const element = (id: string) => document.getElementById(id)!
const root = element('mhm-game')
const screen = element('screen')
const tools = element('tools')

class Game {
  private progress = new Progress()
  private page: Page = 'title'
  private origin: Page = 'title'
  private sim = new Trial(rooms[0])
  private practice = false
  private weapon: Weapon = 'sns'
  private chapter = 0
  private best = false
  private selection = 0
  private buttons: HTMLButtonElement[] = []
  private audio = new Soundtrack()
  private controls: Controls
  private hud = new Hud(element('hud'))
  private world: World
  private bank = 0
  private previousTime = 0
  private cooldown = 0
  private demo?: { sim: Trial; tape: Generator<number>; origin: Page; wait: number }
  private toastTimer?: number

  constructor(art: Art) {
    this.world = new World(element('world') as HTMLCanvasElement, art)
    this.controls = new Controls(
      (cmd) => this.command(cmd),
      () => this.deviceChanged(),
      this.enableAudio,
      () => this.page === 'play',
    )
    root.addEventListener('click', (e) => {
      const btn = (e.target as Element).closest<HTMLElement>('[data-act]')
      if (!btn) return
      this.action(btn.dataset.act!)
      if (btn.dataset.act?.startsWith('train-')) btn.blur()
    })
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      if (this.page !== 'play' || !this.sim.fight?.isTraining) return
      const map: Record<string, string> = {
        Digit1: 'train-idle',
        Digit2: 'train-bow',
        Digit3: 'train-stomp',
        Digit4: 'train-spout',
        Digit0: 'train-reset',
      }
      const act = map[e.code]
      if (!act) return
      e.preventDefault()
      this.action(act)
    })
    // A new overlay appearing under a stationary pointer must not override
    // its keyboard/gamepad default (e.g. "Next" after a win).
    root.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return
      const btn = (e.target as Element).closest<HTMLButtonElement>('[data-nav]')
      if (btn && this.buttons.includes(btn)) this.highlight(this.buttons.indexOf(btn))
    })
    root.addEventListener('focusin', (e) => {
      const i = this.buttons.indexOf(e.target as HTMLButtonElement)
      if (i >= 0) this.highlight(i)
    })
    window.addEventListener('blur', () => this.suspend())
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.suspend()
      this.audio.visible(!document.hidden)
    })
    window.addEventListener('resize', () => {
      this.world.resize()
      this.world.draw(this.demo?.sim ?? this.sim, 0)
    })
    document.addEventListener('fullscreenchange', () => this.toolbar())
    root.addEventListener('contextmenu', (e) => e.preventDefault())
    const rand = seeded(534)
    element('dust').innerHTML =
      '<b></b>' +
      Array.from({ length: 53 }, () => {
        const s = rand() * 3 + 0.8
        return `<i style="left:${rand() * 97}%;top:${rand() * 100}%;width:${s}rem;height:${s}rem;animation-duration:${rand() * 6 + 5}s;animation-delay:-${rand() * 11}s"></i>`
      }).join('')
    this.show('title')
    if (!this.progress.saved) this.toast('本地存储不可用，本次游戏仍可正常游玩。')
    requestAnimationFrame(this.frame)
  }
  private enableAudio = () => this.audio.activate(this.progress.muted)
  private suspend() {
    this.controls.reset()
    if (this.page === 'play' && this.sim.outcome === 'live') this.show('pause')
  }
  private toast(message: string) {
    const notice = element('notice')
    notice.textContent = message
    notice.classList.add('show')
    clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => notice.classList.remove('show'), 2200)
  }
  private toolbar() {
    const full = !!document.fullscreenElement
    const muted = this.progress.muted
    const device = this.controls.device
    const system =
      tool('mute', muted ? 'muted' : 'sound', muted ? '开启声音 M' : '关闭声音 M') +
      (document.fullscreenEnabled
        ? tool('full', full ? 'shrink' : 'expand', full ? '退出全屏 F' : '全屏 F')
        : '')
    if (this.page === 'play') {
      const training = !!this.sim.fight?.isTraining
      tools.innerHTML =
        (training
          ? ''
          : tool(
              'demo',
              'demo',
              this.sim.fight ? '战斗演示 H' : '路线演示 H',
              '<span>演示</span>' + (device === 'touch' ? '' : prompt('[demo]', device)),
            )) +
        tool('retry', 'retry', training ? '重置场地 R' : '重新挑战 R') +
        tool('pause', 'pause', '暂停 Esc')
    } else if (this.page === 'demo') {
      tools.innerHTML = tool('demo', 'close', '结束演示', '<span>结束演示</span>')
    } else
      tools.innerHTML = ['title', 'pause', 'result', 'intro', 'complete'].includes(this.page)
        ? system
        : ''
  }
  private deviceChanged() {
    root.dataset.device = this.controls.device
    if (this.page === 'play' || this.page === 'demo') {
      this.hud.open(this.demo?.sim ?? this.sim, this.controls.device, this.practice, this.page === 'demo')
      this.toolbar()
    } else if (this.controls.device === 'pad') this.show(this.page, this.selection)
  }
  private show(page: Page, focus = 0) {
    const { progress, sim, practice } = this
    const device = this.controls.device
    this.controls.consume()
    this.page = page
    this.bank = 0
    root.dataset.page = page
    root.dataset.rank = String(sim.room.rank)
    root.dataset.battle = sim.room.arena ?? ''
    root.dataset.weapon = sim.fight ? sim.fight.weapon : ''
    root.dataset.device = device
    const isLs = sim.fight?.weapon === 'longsword'
    const touchSlash = root.querySelector<HTMLElement>('#touch [data-hold="slash"]')
    const touchBash = root.querySelector<HTMLElement>('#touch [data-hold="bash"]')
    if (touchSlash) touchSlash.textContent = isLs ? '纵斩' : '连斩'
    if (touchBash) touchBash.textContent = isLs ? '袈裟' : '盾击'
    element('notice').classList.remove('show')
    const titleBackdrop =
      page === 'title' ||
      page === 'battles' ||
      (this.origin === 'title' && (page === 'levels' || page === 'help'))
    element('vista').hidden = !titleBackdrop
    element('dust').hidden = page !== 'title'
    this.hud.hide()
    this.toolbar()
    let html = ''
    switch (page) {
      case 'title':
        html = menus.title(progress, device)
        break
      case 'battles':
        html = battles.select(device, this.weapon)
        break
      case 'levels':
        html = menus.levels(progress, this.chapter, device)
        break
      case 'help':
        html = menus.guide(this.origin === 'pause', device)
        break
      case 'pause':
        html = sim.fight ? battles.paused(sim.fight, device) : menus.paused(sim, practice, device)
        break
      case 'intro':
        html = menus.intro(sim, device, practice)
        break
      case 'result':
        html = sim.fight
          ? battles.result(sim.fight, sim.ticks)
          : menus.result(sim, progress, practice, this.best)
        break
      case 'complete':
        html = menus.complete(progress)
        break
      case 'demo':
      case 'play': {
        const current = this.demo?.sim ?? sim
        this.hud.open(current, device, practice, page === 'demo')
        this.world.draw(current, 0)
        break
      }
    }
    screen.innerHTML = html
    this.buttons = Array.from(screen.querySelectorAll<HTMLButtonElement>('[data-nav]'))
    this.highlight(focus, true)
  }
  private highlight(index: number, quiet = false) {
    const size = this.buttons.length
    if (!size) return
    const n = (index + size) % size
    this.buttons[this.selection]?.classList.remove('selected')
    if (n !== this.selection && !quiet) this.audio.cue('select')
    this.selection = n
    this.buttons[n].classList.add('selected')
    if (this.page === 'levels') {
      const idx = Number(this.buttons[n].dataset.act?.slice(6))
      element('record').textContent = menus.stageRecord(this.progress, idx)
    }
  }
  private load(index: number, intro = false, battle = false) {
    this.demo = undefined
    this.sim = new Trial(battle ? arenas[index] : rooms[index], battle ? this.weapon : 'sns')
    this.practice = !battle && index > this.progress.current
    this.world.reset()
    this.cooldown = 0
    if (intro) this.world.draw(this.sim, 0)
    this.show(intro ? 'intro' : 'play')
    if (intro) this.audio.cue('unlock')
  }
  private setWeapon(next: Weapon) {
    if (this.weapon === next) return
    this.weapon = next
    if (this.page === 'battles') this.show('battles', this.selection)
    else if (this.page === 'pause' && this.sim.fight) {
      this.load(arenas.indexOf(this.sim.fight.arena), false, true)
    }
  }
  private changeChapter(delta: number) {
    this.chapter = (this.chapter + delta + chapters.length) % chapters.length
    this.show('levels')
  }
  private command(cmd: Command) {
    if (cmd === 'full' || cmd === 'mute') return this.action(cmd)
    if (this.page === 'demo') {
      if (['back', 'confirm', 'pause', 'demo', 'retry'].includes(cmd)) this.endDemo()
      return
    }
    if (this.page === 'play') {
      if (cmd === 'retry') this.action('retry')
      else if (cmd === 'back' || cmd === 'pause') this.action('pause')
      else if (cmd === 'demo') this.action('demo')
      return
    }
    if (cmd === 'pause' && this.page === 'title') return this.action('start')
    if (cmd === 'back' || cmd === 'pause') this.action('back')
    if (cmd === 'prev' || cmd === 'next') this.highlight(this.selection + (cmd === 'next' ? 1 : -1))
    if (cmd === 'left' || cmd === 'right') {
      if (this.page === 'levels') this.changeChapter(cmd === 'right' ? 1 : -1)
      else if (this.page === 'battles') {
        this.audio.cue('select')
        this.setWeapon(this.weapon === 'sns' ? 'longsword' : 'sns')
      } else this.highlight(this.selection + (cmd === 'right' ? 1 : -1))
    }
    if (cmd === 'confirm' && this.buttons.length) this.action(this.buttons[this.selection].dataset.act!)
    if (cmd === 'retry' && (this.page === 'pause' || this.page === 'result')) this.action('retry')
    if (cmd === 'demo' && (this.page === 'pause' || this.page === 'intro')) this.action('demo')
  }
  private action(name: string) {
    const { room, fight } = this.sim
    const index = room.arena ? arenas.indexOf(room) : rooms.indexOf(room)
    if (name === 'mute') {
      this.progress.muted = !this.progress.muted
      this.progress.save()
      this.enableAudio()
      this.toolbar()
      this.audio.cue('open')
      return
    }
    if (name === 'full') {
      const request = document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen()
      void request.catch(() => this.toast('浏览器未能进入全屏，请使用系统全屏快捷键。'))
      return
    }
    if (this.page === 'play' && this.sim.outcome !== 'live') return
    if (name !== 'retry') this.audio.cue('open')
    if (name.startsWith('battle-')) return this.load(Number(name.slice(7)), false, true)
    if (name === 'weapon-sns') return this.setWeapon('sns')
    if (name === 'weapon-longsword') return this.setWeapon('longsword')
    if (name.startsWith('train-') && fight?.isTraining) {
      const sub = name.slice(6)
      if (sub === 'reset') fight.resetTrainingStats()
      else if (sub === 'idle' || sub === 'bow' || sub === 'stomp' || sub === 'spout') {
        fight.setTrainingMode(sub)
      }
      if (this.page === 'pause') this.show('pause', this.selection)
      else this.hud.update(this.sim)
      return
    }
    if (name.startsWith('tab-')) {
      this.chapter = Number(name.slice(4))
      return this.show('levels')
    }
    if (name.startsWith('stage-')) {
      const stage = Number(name.slice(6))
      return this.load(
        stage,
        stage > this.progress.current ||
          (stage === this.progress.current && rooms[stage].id.endsWith('-1') && stage > 0),
      )
    }
    switch (name) {
      case 'battles':
        return this.show('battles', this.page === 'title' ? 0 : index)
      case 'start': {
        const start = this.progress.cleared === rooms.length ? 0 : this.progress.current
        return this.load(start, start > 0 && rooms[start].id.endsWith('-1'))
      }
      case 'go':
      case 'resume':
        return this.show('play')
      case 'home':
        return this.show('title')
      case 'pause':
        return this.show('pause')
      case 'levels': {
        this.origin = this.page
        const stage = this.page === 'title' ? this.progress.current : index
        this.chapter = rooms[stage].rank
        return this.show('levels', Number(rooms[stage].id.at(-1)) - 1)
      }
      case 'help':
        this.origin = this.page
        return this.show('help')
      case 'back':
        if (this.page === 'battles') return this.show('title', 1)
        if (this.page === 'pause' || this.page === 'intro') return this.show('play')
        if (this.page === 'help' || this.page === 'levels') return this.show(this.origin)
        if (this.page === 'result' || this.page === 'complete') return this.show('title')
        return
      case 'retry':
        if (fight) return this.load(index, false, true)
        if (!this.practice && this.sim.outcome === 'live') this.progress.record(this.sim)
        return this.load(index)
      case 'next':
        if (index === rooms.length - 1) return this.show('complete')
        return this.load(index + 1, rooms[index + 1].rank !== this.sim.room.rank)
      case 'download':
        this.progress.download()
        return
      case 'demo':
        if (this.demo) return this.endDemo()
        if (fight?.isTraining) return
        this.demo = {
          sim: new Trial(this.sim.room),
          tape: inputs((fight ? combatDemos : routes)[this.sim.room.id]),
          origin: this.page,
          wait: 0,
        }
        this.world.reset()
        return this.show('demo')
    }
  }

  private endDemo() {
    const page = this.demo!.origin
    this.demo = undefined
    this.world.reset()
    this.world.draw(this.sim, 0)
    this.show(page)
  }
  private attempt(dt: number) {
    const { sim, practice } = this
    if (sim.outcome !== 'live') {
      this.cooldown -= dt
      if (this.cooldown <= 0) {
        if (sim.outcome === 'win' || sim.room.arena) this.show('result')
        else {
          const row = this.progress.get(sim.room.id)
          this.load(rooms.indexOf(sim.room))
          if (!practice && (row.falls + row.hits) % 3 === 0)
            this.toast('遇到困难？点右上角的演示看看路线。')
        }
        return
      }
    } else {
      this.bank += dt
      while (this.bank + 1e-9 >= DT) {
        this.bank -= DT
        sim.step(this.controls.sample())
        this.dispatch(sim.events)
        if (sim.outcome !== 'live') {
          this.cooldown = sim.fight ? 0.55 : sim.outcome === 'win' ? 0.56 : 0.32
          this.best = !sim.fight && !practice && this.progress.record(sim)
          break
        }
      }
    }
    this.world.draw(sim, dt)
    this.hud.update(sim)
  }
  private demonstration(dt: number) {
    const demo = this.demo!
    this.bank += dt * 0.7
    if (demo.sim.outcome !== 'live') {
      demo.wait += dt
      if (demo.wait > 0.95) return this.endDemo()
    } else {
      while (this.bank + 1e-9 >= DT) {
        this.bank -= DT
        const step = demo.tape.next()
        if (step.done) return this.endDemo()
        demo.sim.step(step.value)
        this.dispatch(demo.sim.events)
        if (demo.sim.outcome !== 'live') break
      }
    }
    this.hud.update(demo.sim)
    this.world.draw(demo.sim, dt)
  }
  private dispatch(events: Trial['events']) {
    for (const event of events) {
      this.world.signal(event)
      this.audio.cue(event.type, event.amount)
    }
  }
  private frame = (time: number) => {
    const dt = Math.min(0.075, (time - this.previousTime) / 1000)
    this.previousTime = time
    this.controls.pollPad(
      this.page === 'play',
      this.enableAudio,
      this.page === 'play' && !!this.sim.fight,
    )
    this.audio.update(
      this.page === 'title' ? 0 : this.sim.room.rank,
      this.page === 'play' && !!this.sim.fight,
    )
    if (this.page === 'play') this.attempt(dt)
    else if (this.page === 'demo') this.demonstration(dt)
    requestAnimationFrame(this.frame)
  }
}

loadArt()
  .then((art) => {
    new Game(art)
  })
  .catch((error) => {
    screen.querySelector('.loading')!.textContent = '加载失败　' + String(error)
    console.error(error)
  })
