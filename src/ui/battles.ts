import { arenas } from '../levels/arenas.ts'
import { held, Key } from '../core/input.ts'
import { maxLife, type Fight } from '../combat/fight.ts'
import { AURA_NAMES, type Weapon } from '../combat/actions.ts'
import { sheets, type Species } from '../combat/atlas.ts'
import { species, attacks, type TrainingMode } from '../combat/enemies.ts'
import { clock } from '../platform/progress.ts'
import type { Device } from '../platform/controls.ts'
import { button, img, link, ornament, prompt, selectHelp, tool } from './pieces.ts'
import { icon } from './icons.ts'

function specimen(kind: Species, width: number) {
  const { w, h, columns } = sheets[kind]
  return `<i class="specimen ${kind}" style="width:${width}rem;height:${(width * h) / w}rem;background-image:url(./assets/beasts/${kind}.webp);background-size:${columns * 100}% auto" aria-hidden="true"></i>`
}

export function weaponLabel(weapon: Weapon) {
  return weapon === 'longsword' ? '太刀' : '单手剑'
}

function weaponSwitcher(weapon: Weapon, cls = '') {
  return `<div class="weapon-bar${cls ? ' ' + cls : ''}" role="group" aria-label="选择武器">
    <button type="button" class="weapon-tab${weapon === 'sns' ? ' active' : ''}" data-act="weapon-sns" aria-pressed="${weapon === 'sns'}">单手剑</button>
    <button type="button" class="weapon-tab${weapon === 'longsword' ? ' active' : ''}" data-act="weapon-longsword" aria-pressed="${weapon === 'longsword'}">太刀</button>
  </div>`
}

function bindings(device: Device, weapon: Weapon = 'sns') {
  return prompt(
    weapon === 'longsword'
      ? '[slash] 纵斩连段　[bash] 袈裟/强反击　[special] 刚气刃(GP)　[roll] 翻滚　[jump] 跳跃　[dash] 疾翔'
      : '[slash] 长按连斩　[bash] 盾击　[guard] 举盾　[roll] 翻滚　[jump] 跳跃　[dash] 疾翔',
    device,
  )
}

const trainingModes: { id: TrainingMode; key: string; label: string }[] = [
  { id: 'idle', key: '1', label: '静止' },
  { id: 'bow', key: '2', label: '低头' },
  { id: 'stomp', key: '3', label: '近战(GP)' },
  { id: 'spout', key: '4', label: '吐弹' },
]

function trainingControls(active: TrainingMode, showKeys: boolean) {
  const buttons = trainingModes
    .map(
      ({ id, key, label }) =>
        `<button type="button" class="train-btn${active === id ? ' active' : ''}" data-act="train-${id}" data-mode="${id}" aria-pressed="${active === id}">${showKeys ? `<kbd>${key}</kbd>` : ''}${label}</button>`,
    )
    .join('')
  return `${buttons}<button type="button" class="train-btn reset" data-act="train-reset">${showKeys ? '<kbd>0</kbd>' : ''}重置</button>`
}

export function select(device: Device, weapon: Weapon = 'sns') {
  const touchHint =
    weapon === 'longsword'
      ? '左手移动，右手攻击。长按纵斩打完三段，迎击按刚气刃触发 GP 升刃，弹反后按袈裟派强反击。'
      : '左手移动，右手攻击。长按连斩或盾击可打完三段，松开后再起手。'
  const footerHelp =
    device === 'touch'
      ? '轻触上方切换单手剑或太刀，可直接挑战首领或进入修炼场，不影响试炼进度。'
      : prompt('[chapter] 切换武器　', device) +
        selectHelp(device) +
        '　可直接挑战首领或进入修炼场，不影响试炼进度。'
  return `<div class="shade hunt-select"><article class="panel journal">
    <header><h2>${icon('hunt')}战斗测试</h2>${weaponSwitcher(weapon)}${tool('back', 'close', '返回')}</header>
    <div class="expeditions">
    ${arenas
      .map(({ title, arena }, i) => {
        const isTraining = arena === 'training'
        const bg = isTraining ? 'canopy' : arena
        const tag = isTraining ? '训练　/　木桩测试' : `0${i + 1}　/　${i ? '首领战' : '遭遇战'}`
        const quarry = isTraining ? '机关河童蛙' : i ? '毒狗龙王' : '贼龙　·　翼蛇龙'
        const artHtml = isTraining
          ? specimen('toadversary', 168)
          : i
            ? specimen('wroggi', 376)
            : specimen('remobra', 168) + specimen('jagras', 214)
        return `<button class="expedition" data-act="battle-${i}" data-nav style="background-image:url(./assets/zones/${bg}.webp)">
      <span class="hunt-tag">${tag}</span>
      <strong>${title}</strong>
      <span class="quarry">${quarry}</span>
      ${artHtml}
      ${icon('next')}
    </button>`
      })
      .join('')}
    </div>
    <p>${device === 'touch' ? touchHint : bindings(device, weapon)}</p>
    <footer><span>${footerHelp}</span>${link('back', 'back', '返回标题', false)}</footer>
  </article></div>`
}

export function paused(f: Fight, device: Device) {
  const isLs = f.weapon === 'longsword'
  const kind = f.isTraining ? '修炼场' : f.isBoss ? '首领战' : '遭遇战'
  const guide = isLs
    ? '长按纵斩打完三段（纵斩→突刺→上挑）。重攻使出袈裟斩（默认后撤，前推前移）。迎击按刚气刃触发 GP 并近身升刃（白→黄→红），弹反后 0.35 秒内按重攻派强化反击斩，亦可连按刚气刃连续弹反。毒雾无法 GP。'
    : '长按连斩或盾击打完三段，松开后再出招。两键同按使出旋风刈。跳起后按连斩或盾击可空中攻击。迎击时举盾可反击，毒雾无法防御。'
  return `<div class="shade"><article class="panel modal hunt-pause">
    <h4>战斗暂停　/　${kind}　·　${weaponLabel(f.weapon)}</h4>
    <h2>${f.arena.title}</h2>${ornament()}
    <p>${f.arena.tip}</p>
    <div class="fight-inputs">${device === 'touch' ? '摇杆移动，点按右侧动作键。' : bindings(device, f.weapon)}</div>
    <div class="pause-weapon-row"><span>切换武器（重开本场）</span>${weaponSwitcher(f.weapon, 'compact')}</div>
    ${f.isTraining ? `<div class="pause-training-row"><span>机关蛙模式</span><div class="training-modes compact">${trainingControls(f.trainingMode, false)}</div></div>` : ''}
    <p>${guide}</p>
    <div class="menu-list">
      ${button('resume', 'play', '继续战斗')}${button('retry', 'retry', f.isTraining ? '重置场地' : '重新挑战')}
    </div>
    <div class="links">${f.isTraining ? '' : link('demo', 'demo', '战斗演示')}${link('battles', 'map', '选择战斗')}${link('home', 'home', '返回标题')}</div>
  </article></div>`
}

export function result(f: Fight, ticks: number) {
  const win = f.result === 'win',
    next = win && !f.isBoss,
    isLs = f.weapon === 'longsword'
  const headline = win ? (next ? '林径肃清' : '讨伐成功') : '力尽倒下'
  const sub = win
    ? next
      ? '通往夜花潭的路已打开。进入后恢复全部体力。'
      : '毒狗龙王倒下了，花潭恢复了平静。'
    : f.poison && f.isBoss
      ? isLs
        ? '毒雾无法用刚气刃 GP。看见毒袋鼓起，疾翔绕到身后或袈裟斩拉开距离。'
        : '毒雾无法用盾挡住。看见毒袋鼓起，疾翔绕到身后。'
      : f.isBoss
        ? isLs
          ? '侧撞与甩尾将至时按刚气刃 GP 开刃，弹反后立刻接强化反击斩破毒袋。'
          : '侧撞将至时举盾，看到它转身蓄力就起跳。'
        : isLs
          ? '迎击贼龙扑咬按刚气刃 GP 升刃，跳起用跳跃纵斩一击击落翼蛇龙。'
          : '先用盾击打断贼龙的扑咬，再跳斩翼蛇龙。迎着毒弹举盾可以格挡。'
  return `<div class="shade"><article class="panel modal hunt-result">
    <h4>${f.arena.title}　/　${f.isBoss ? '首领战' : '遭遇战'}　·　${weaponLabel(f.weapon)}</h4>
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
  private opponent?: HTMLElement
  private tell?: HTMLElement
  private chain: HTMLElement
  private objective?: HTMLElement
  private bugs: HTMLImageElement[]
  private elapsed: HTMLElement
  private auraBox?: HTMLElement
  private auraTier?: HTMLElement
  private auraBar?: HTMLElement
  private trLast?: HTMLElement
  private trWeak?: HTMLElement
  private trCombo?: HTMLElement
  private trDps?: HTMLElement
  private trParry?: HTMLElement
  private trTell?: HTMLElement
  private trButtons: HTMLButtonElement[] = []
  private trMode?: TrainingMode
  private tape?: HTMLElement
  private hints: { key: number; tag: HTMLElement }[] = []
  private device: Device
  private weapon: Weapon
  private mask = -1

  constructor(root: HTMLElement, f: Fight, device: Device, demo: boolean) {
    this.device = device
    this.weapon = f.weapon
    const isLs = f.weapon === 'longsword'
    const hintText = demo
      ? '战斗演示　× 0.70　<span></span>'
      : device === 'touch'
        ? isLs
          ? '长按纵斩可三段　·　迎击按刚气刃 GP 升刃，弹反后按袈裟派强反击'
          : '长按攻击可连段　·　迎击时举盾可反击'
        : bindings(device, f.weapon)
    const targetHtml = f.isTraining
      ? `<div class="training-hud" role="region" aria-label="修炼场木桩面板">
        <div class="training-stats">
          <span class="tr-head">${icon('claw')}<b>${species.toadversary.name}</b><em class="tr-tell"></em></span>
          <span class="tr-stat"><small>单次</small><strong class="tr-last">0</strong><em class="tr-weak">弱点</em></span>
          <span class="tr-stat"><small>连段</small><strong class="tr-combo">0</strong></span>
          <span class="tr-stat"><small>DPS</small><strong class="tr-dps">0</strong></span>
          <span class="tr-stat"><small>弹反</small><strong class="tr-parry">0</strong></span>
        </div>
        <div class="training-modes" role="group" aria-label="机关蛙模式">${trainingControls(f.trainingMode, device === 'keys')}</div>
      </div>`
      : `<div class="target${f.isBoss ? ' major' : ''}">
        <div class="target-name">${icon('claw')}<b></b></div>
        ${meter('首领体力')}<div class="tell"></div>
      </div>`
    root.innerHTML = `<div class="hunt-hud${isLs ? ' ls-mode' : ''}${f.isTraining ? ' training-mode' : ''}">
      <div class="hunter-info">
        <div class="portrait"></div>
        <div class="life"><div><b>猎人</b><span></span></div>${meter('猎人体力')}</div>
        <div class="stocks">${img('bug') + img('bug')}<b class="ailment"></b></div>
      </div>
      ${
        isLs
          ? `<div class="aura-gauge aura-0" role="meter" aria-label="气刃等级" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
        <span class="aura-tier">无刃</span>
        <div class="aura-bar"><i></i></div>
        <span class="aura-gp">强反击</span>
      </div>`
          : ''
      }
      ${targetHtml}
      <div class="chain"></div>
      <div class="area"><span>${f.arena.title}</span>${icon('time')}<time></time></div>
      <div class="move-hints">${hintText}</div>
    </div>`
    const el = (selector: string) => root.querySelector<HTMLElement>(selector)!
    this.panel = el('.hunt-hud')
    this.player = el('.life .vital')
    this.health = el('.life span')
    this.status = el('.ailment')
    this.bugs = Array.from(root.querySelectorAll('.stocks img'))
    this.chain = el('.chain')
    this.elapsed = el('time')
    if (f.isTraining) {
      this.trLast = el('.tr-last')
      this.trWeak = el('.tr-weak')
      this.trCombo = el('.tr-combo')
      this.trDps = el('.tr-dps')
      this.trParry = el('.tr-parry')
      this.trTell = el('.tr-tell')
      this.trButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('.training-modes [data-mode]'))
      this.trMode = f.trainingMode
    } else {
      this.opponent = el('.target .vital')
      this.objective = el('.target-name b')
      this.tell = el('.tell')
    }
    if (isLs) {
      this.auraBox = el('.aura-gauge')
      this.auraTier = el('.aura-tier')
      this.auraBar = el('.aura-bar')
    }
    if (demo) this.tape = el('.move-hints span')
    else if (device !== 'touch') {
      const names = isLs
        ? [Key.slash, Key.bash, Key.special, Key.roll, Key.jump, Key.dash]
        : [Key.slash, Key.bash, Key.guard, Key.roll, Key.jump, Key.dash]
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
    const isLs = this.weapon === 'longsword'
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
        ['dash', '[dash] 疾翔'],
        ['silk', '[silk] 钩锁'],
        ['roll', '[roll] 翻滚 / 悬停'],
        ['slash', isLs ? '[slash] 纵斩' : '[slash] 连斩'],
        ['bash', isLs ? '[bash] 袈裟斩' : '[bash] 盾击'],
        ['guard', '[guard] 举盾'],
        ['special', isLs ? '[special] 刚气刃' : '[special] 特技'],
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
    const status = f.poison
      ? `中毒　${(f.poison / 120).toFixed(1)} 秒`
      : isLs
        ? f.gpActive
          ? '刚气刃 GP'
          : f.gpFollowUp > 0
            ? '强反击就绪'
            : ''
        : f.guarding
          ? '防御中'
          : ''
    if (this.status.textContent !== status) this.status.textContent = status
    if (this.auraBox && this.auraTier && this.auraBar) {
      const level = f.auraLevel
      const ratio = f.auraMax > 0 ? f.auraTimer / f.auraMax : 0
      const expiring = level > 0 && f.auraTimer <= 600
      const gpReady = f.gpFollowUp > 0
      const cls = `aura-gauge aura-${level}${expiring ? ' expiring' : ''}${gpReady ? ' gp-ready' : ''}`
      if (this.auraBox.className !== cls) this.auraBox.className = cls
      const pct = String(Math.ceil(ratio * 100))
      if (this.auraBox.getAttribute('aria-valuenow') !== pct) {
        this.auraBox.setAttribute('aria-valuenow', pct)
        this.auraBar.style.setProperty('--value', ratio + '')
      }
      const label = level > 0 ? `${AURA_NAMES[level]} ${Math.ceil(f.auraTimer / 120)}s` : AURA_NAMES[0]
      if (this.auraTier.textContent !== label) this.auraTier.textContent = label
    }
    this.bugs.forEach((el, i) => {
      const name = i < bugs ? 'available' : 'spent'
      if (el.className !== name) el.className = name
    })
    const chain = f.chain >= 2 ? `${f.chain} 连击` : ''
    if (this.chain.textContent !== chain) this.chain.textContent = chain
    if (f.isTraining) {
      const last = String(f.lastHit)
      if (this.trLast && this.trLast.textContent !== last) this.trLast.textContent = last
      if (this.trWeak) this.trWeak.classList.toggle('show', f.lastWeak && f.lastHit > 0)
      const combo = f.comboHits > 1 ? `${f.comboDamage} (${f.comboHits})` : String(f.comboDamage)
      if (this.trCombo && this.trCombo.textContent !== combo) this.trCombo.textContent = combo
      const dps = String(f.dps)
      if (this.trDps && this.trDps.textContent !== dps) this.trDps.textContent = dps
      const parry = String(f.parries)
      if (this.trParry && this.trParry.textContent !== parry) this.trParry.textContent = parry
      const d = f.dummy
      const tell = !d
        ? ''
        : d.phase === 'wind'
          ? attacks[d.attack].name
          : d.phase === 'break'
            ? '失衡'
            : d.phase === 'refresh'
              ? '复位'
              : ''
      if (this.trTell && this.trTell.textContent !== tell) this.trTell.textContent = tell
      if (this.trMode !== f.trainingMode) {
        this.trMode = f.trainingMode
        for (const btn of this.trButtons) {
          const on = btn.dataset.mode === f.trainingMode
          btn.classList.toggle('active', on)
          btn.setAttribute('aria-pressed', String(on))
        }
      }
      return
    }
    const b = f.boss
    if (b && this.opponent && this.objective && this.tell) {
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
    } else if (this.objective) {
      const progress = f.betweenWaves ? '第二波将至' : `第 ${f.wave} / 2 波　·　击退 ${f.kills} / 5`
      if (this.objective.textContent !== progress) this.objective.textContent = progress
    }
  }
}
