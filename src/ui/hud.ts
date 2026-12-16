import { Key } from '../core/input.ts'
import type { Action } from '../core/input.ts'
import { chapters } from '../levels/index.ts'
import { clock } from '../platform/progress.ts'
import type { Trial } from '../core/trial.ts'
import type { Device } from '../platform/controls.ts'
import { icon } from './icons.ts'
import { BattleHud } from './battles.ts'
import { gems, img, prompt } from './pieces.ts'

const heldLabels: Record<Action, string> = {
  left: '←',
  right: '→',
  up: '↑',
  down: '↓',
  jump: '跳跃',
  dash: '疾翔',
  silk: '钩锁',
  roll: '翻滚',
  slash: '连斩',
  bash: '盾击',
  guard: '举盾',
  special: '特技',
}
export class Hud {
  private battle?: BattleHud
  private root: HTMLElement
  private picked = -1
  private charges = -1
  private keys = -1
  private demo = false
  private device: Device = 'keys'
  private clockElement!: HTMLElement
  private instruction = ''
  constructor(root: HTMLElement) {
    this.root = root
  }

  open(sim: Trial, device: Device, practice: boolean, demo: boolean) {
    if (sim.fight) {
      this.battle = new BattleHud(this.root, sim.fight, device, demo)
      this.root.hidden = false
      this.update(sim)
      return
    }
    this.battle = undefined
    this.demo = demo
    this.instruction = sim.room.lesson
    this.device = device
    this.keys = this.picked = this.charges = -1
    const { room, p } = sim,
      chapter = chapters[room.rank]
    this.root.innerHTML = `<div class="room">
      <div class="chapter"><strong>${room.id}</strong></div>
      <div><small>${practice ? '自由试跳　·　' : ''}${chapter.zone}</small><h2>${room.title}</h2></div>
      <div class="rewards"></div>
    </div>
    <div class="timer">${icon('time')}<span></span></div>
    ${p.capacity ? '<div class="charges"></div>' : ''}
    ${demo ? '<div class="demo-title">路线演示　× 0.70</div><div class="held-keys"></div>' : ''}
    <div class="instruction">${prompt(room.lesson, device)}</div>`
    this.clockElement = this.root.querySelector<HTMLElement>('.timer span')!
    this.root.hidden = false
    this.update(sim)
  }
  hide() {
    this.root.hidden = true
  }

  update(sim: Trial) {
    const { p } = sim
    if (sim.fight) return this.battle!.update(sim.fight, sim.ticks, p.bugs, sim.previous)
    this.clockElement.textContent = clock(sim.ticks)
    const instruction = p.swing
      ? '[silk] 再按离环　·　[jump] 借力高抛'
      : p.hang > 0
        ? '[jump] 翻身跃出　·　[down] + [jump] 立即下落'
        : p.slideGrade
          ? '已在滑坡，可以松手　·　坡底向前 [jump] 起跳'
          : sim.room.lesson
    if (this.instruction !== instruction) {
      this.instruction = instruction
      this.root.querySelector('.instruction')!.innerHTML = prompt(instruction, this.device)
    }
    if (sim.picked !== this.picked) {
      this.picked = sim.picked
      this.root.querySelector<HTMLElement>('.rewards')!.innerHTML = gems(sim.picked)
    }
    if (p.capacity && this.charges !== p.bugs) {
      this.charges = p.bugs
      this.root.querySelector<HTMLElement>('.charges')!.innerHTML = Array.from(
        { length: p.capacity },
        (_, i) => img('bug', i < p.bugs ? 'available' : 'spent'),
      ).join('')
    }
    if (this.demo && this.keys !== sim.previous) {
      this.keys = sim.previous
      const names = Object.keys(Key) as Action[]
      this.root.querySelector('.held-keys')!.innerHTML = names
        .filter((k) => Key[k] & this.keys)
        .map((k) => {
          const name =
            k === 'roll' && (p.airborne || p.dash || p.hang > 0 || p.pendingHang) ? '悬停' : heldLabels[k]
          return name.length > 1 ? prompt('[' + k + '] ', this.device) + name : '<kbd>' + name + '</kbd>'
        })
        .join(' ')
    }
  }
}
