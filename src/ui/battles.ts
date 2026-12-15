import { arenas } from '../levels/arenas.ts'
import { held, Key } from '../core/input.ts'
import { maxLife, type Fight } from '../combat/fight.ts'
import { sheets, type Species } from '../combat/atlas.ts'
import { species, attacks } from '../combat/enemies.ts'
import { clock } from '../platform/progress.ts'
import type { Device } from '../platform/controls.ts'
import { button, img, link, ornament, prompt, selectHelp, tool } from './pieces.ts'
import { icon } from './icons.ts'

function specimen(kind: Species, width: number) {
  const { w, h, columns } = sheets[kind]
  return `<i class="specimen ${kind}" style="width:${width}rem;height:${(width * h) / w}rem;background-image:url(./assets/beasts/${kind}.webp);background-size:${columns * 100}% auto" aria-hidden="true"></i>`
}

function bindings(device: Device) {
  return prompt(
    '[slash] 长按连斩　[bash] 盾击　[guard] 举盾　[evade] 翻滚　[jump] 跳跃　[wire] 疾翔',
    device,
  )
}

export function select(device: Device) {
  return `<div class="shade hunt-select"><article class="panel journal">
    <header><h2>${icon('hunt')}战斗测试</h2><span>单手剑与小盾</span>${tool('back', 'close', '返回')}</header>
    <div class="expeditions">
    ${arenas
      .map(
        (
          { title, arena },
          i,
        ) => `<button class="expedition" data-act="battle-${i}" data-nav style="background-image:url(./assets/zones/${arena}.webp)">
      <span class="hunt-tag">0${i + 1}　/　${i ? '首领战' : '遭遇战'}</span>
      <strong>${title}</strong>
      <span class="quarry">${i ? '毒狗龙王' : '贼龙　·　翼蛇龙'}</span>
      ${i ? specimen('wroggi', 474) : specimen('remobra', 205) + specimen('jagras', 259)}
      ${icon('next')}
    </button>`,
      )
      .join('')}
    </div>
    <p>${device === 'touch' ? '左手移动，右手攻击。长按连斩或盾击可打完三段，松开后再起手。' : bindings(device)}</p>
    <footer><span>${selectHelp(device)}　可直接挑战首领，不影响试炼进度。</span>${link('back', 'back', '返回标题', false)}</footer>
  </article></div>`
}

export function paused(f: Fight, device: Device) {
  return `<div class="shade"><article class="panel modal hunt-pause">
    <h4>战斗暂停　/　${f.isBoss ? '首领战' : '遭遇战'}</h4>
    <h2>${f.arena.title}</h2>${ornament()}
    <p>${f.arena.tip}</p>
    <div class="fight-inputs">${device === 'touch' ? '摇杆移动，点按右侧动作键。' : bindings(device)}</div>
    <p>长按连斩或盾击打完三段，松开后再出招。两键同按使出旋风刈。跳起后按连斩或盾击可空中攻击。迎击时举盾可反击，毒雾无法防御。</p>
    <div class="menu-list">
      ${button('resume', 'play', '继续战斗')}${button('retry', 'retry', '重新挑战')}
    </div>
    <div class="links">${link('demo', 'demo', '战斗演示')}${link('battles', 'map', '选择战斗')}${link('home', 'home', '返回标题')}</div>
  </article></div>`
}

export function result(f: Fight, ticks: number) {
  const win = f.result === 'win',
    next = win && !f.isBoss
  const headline = win ? (next ? '林径肃清' : '讨伐成功') : '力尽倒下'
  const sub = win
    ? next
      ? '通往夜花潭的路已打开。进入后恢复全部体力。'
      : '毒狗龙王倒下了，花潭恢复了平静。'
    : f.poison && f.isBoss
      ? '毒雾无法用盾挡住。看见毒袋鼓起，疾翔绕到身后。'
      : f.isBoss
        ? '侧撞将至时举盾，看到它转身蓄力就起跳。'
        : '先用盾击打断贼龙的扑咬，再跳斩翼蛇龙。迎着毒弹举盾可以格挡。'
  return `<div class="shade"><article class="panel modal hunt-result">
    <h4>${f.arena.title}　/　${f.isBoss ? '首领战' : '遭遇战'}</h4>
    <h2>${headline}</h2>${ornament()}
    <div class="results">
      <span>用时<strong>${clock(ticks)}</strong></span>
      <span>${f.isBoss ? '首领剩余体力' : '击退'}<strong>${f.boss ? Math.ceil((f.boss.hp / f.boss.maxHp) * 100) + '%' : f.kills + ' / 5'}</strong></span>
      <span>命中<strong>${f.hits}</strong></span>
      <span>反击<strong>${f.parries}</strong></span>
    </div>
    <p>${sub}</p>
    <div class="menu-list">
      ${next ? button('battle-1', 'next', '进入夜花潭') : ''}
      ${button('retry', 'retry', win ? '再次挑战' : '重新挑战')}
    </div>
    <div class="links">${link('battles', 'map', '选择战斗')}${link('home', 'home', '返回标题')}</div>
  </article></div>`
}

function meter(label: string) {
  return `<div class="vital" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="100"><i></i></div>`
}

export class BattleHud {
  private panel: HTMLElement
  private player: HTMLElement
  private status: HTMLElement
  private health: HTMLElement
  private opponent: HTMLElement
  private tell: HTMLElement
  private chain: HTMLElement
  private objective: HTMLElement
  private bugs: HTMLImageElement[]
  private elapsed: HTMLElement
  private tape?: HTMLElement
  private hints: { key: number; tag: HTMLElement }[] = []
  private device: Device
  private mask = -1

  constructor(root: HTMLElement, f: Fight, device: Device, demo: boolean) {
    this.device = device
    root.innerHTML = `<div class="hunt-hud">
      <div class="hunter-info">
        <div class="portrait"></div>
        <div class="life"><div><b>猎人</b><span></span></div>${meter('猎人体力')}</div>
        <div class="stocks">${img('bug') + img('bug')}<b class="ailment"></b></div>
      </div>
      <div class="target${f.isBoss ? ' major' : ''}">
        <div class="target-name">${icon('claw')}<b></b></div>
        ${meter('首领体力')}<div class="tell"></div>
      </div>
      <div class="chain"></div>
      <div class="area"><span>${f.arena.title}</span>${icon('time')}<time></time></div>
      <div class="move-hints">${demo ? '战斗演示　× 0.70　<span></span>' : device === 'touch' ? '长按攻击可连段　·　迎击时举盾可反击' : bindings(device)}</div>
    </div>`
    const el = (selector: string) => root.querySelector<HTMLElement>(selector)!
    this.panel = el('.hunt-hud')
    this.player = el('.life .vital')
    this.health = el('.life span')
    this.status = el('.ailment')
    this.bugs = Array.from(root.querySelectorAll('.stocks img'))
    this.opponent = el('.target .vital')
    this.objective = el('.target-name b')
    this.tell = el('.tell')
    this.chain = el('.chain')
    this.elapsed = el('time')
    if (demo) this.tape = el('.move-hints span')
    else if (device !== 'touch') {
      const names = [Key.slash, Key.bash, Key.guard, Key.roll, Key.jump, Key.dash]
      this.hints = Array.from(root.querySelectorAll<HTMLElement>('.move-hints kbd'), (tag, i) => ({
        tag,
        key: names[i],
      }))
    }
  }

  private bar(el: HTMLElement, hp: number, full: number) {
    const value = String(Math.ceil((hp / full) * 100))
    if (el.getAttribute('aria-valuenow') === value) return
    el.setAttribute('aria-valuenow', value)
    el.style.setProperty('--value', hp / full + '')
  }

  update(f: Fight, ticks: number, bugs: number, mask: number) {
    if (!this.tape && this.mask !== mask) {
      this.mask = mask
      for (const { tag, key } of this.hints) tag.classList.toggle('held', !!(key & mask))
    }
    if (this.tape && this.mask !== mask) {
      this.mask = mask
      const actions = [
        ['left', '[←]'],
        ['right', '[→]'],
        ['up', '[↑]'],
        ['down', '[↓]'],
        ['jump', '[jump] 跳跃'],
        ['dash', '[wire] 疾翔'],
        ['silk', '[silk] 悬停'],
        ['roll', '[evade] 翻滚'],
        ['slash', '[slash] 连斩'],
        ['bash', '[bash] 盾击'],
        ['guard', '[guard] 举盾'],
      ] as const
      this.tape.innerHTML = prompt(
        actions
          .filter(([key]) => held(mask, key))
          .map(([, text]) => text)
          .join('　') || '等待',
        this.device,
      )
    }
    this.elapsed.textContent = clock(ticks)
    this.bar(this.player, f.life, maxLife)
    const hp = `${f.life} / ${maxLife}`
    if (this.health.textContent !== hp) this.health.textContent = hp
    this.panel.classList.toggle('low-life', f.life <= 25)
    this.panel.classList.toggle('poisoned', f.poison > 0)
    const status = f.poison ? `中毒　${(f.poison / 120).toFixed(1)} 秒` : f.guarding ? '防御中' : ''
    if (this.status.textContent !== status) this.status.textContent = status
    this.bugs.forEach((el, i) => {
      const name = i < bugs ? 'available' : 'spent'
      if (el.className !== name) el.className = name
    })
    const chain = f.chain >= 2 ? `${f.chain} 连击` : ''
    if (this.chain.textContent !== chain) this.chain.textContent = chain
    const b = f.boss
    if (b) {
      this.bar(this.opponent, b.hp, b.maxHp)
      const name = species.wroggi.name + (b.enraged ? '　·　激怒' : '')
      if (this.objective.textContent !== name) this.objective.textContent = name
      const tell =
        b.phase === 'wind'
          ? attacks[b.attack].name
          : b.phase === 'break'
            ? '失衡'
            : b.phase === 'roar'
              ? '怒吼'
              : b.weakened && b.hp
                ? '毒袋受损'
                : ''
      if (this.tell.textContent !== tell) this.tell.textContent = tell
      this.panel.classList.toggle('enraged', b.enraged)
    } else {
      const progress = f.betweenWaves ? '第二波将至' : `第 ${f.wave} / 2 波　·　击退 ${f.kills} / 5`
      if (this.objective.textContent !== progress) this.objective.textContent = progress
    }
  }
}
