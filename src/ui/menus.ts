import { byChapter, chapters, rooms } from '../levels/index.ts'
import { clock } from '../platform/progress.ts'
import type { Progress } from '../platform/progress.ts'
import type { Trial } from '../core/trial.ts'
import type { Device } from '../platform/controls.ts'
import { button, gems, img, link, ornament, prompt, selectHelp, tool } from './pieces.ts'
import { icon } from './icons.ts'

export function title(progress: Progress, device: Device) {
  const complete = progress.cleared === rooms.length
  const primary = complete ? '重温试炼' : progress.cleared ? '继续试炼' : '开始试炼'
  return `<div class="title-group">
      <h1><img class="emblem" src="./assets/ui/crest.svg" alt="MHM"><span>翔虫试炼</span></h1>
      <div class="brandline"><i></i>MONSTER HUNTER METROID<i></i></div>
      <div class="menu-list">
        ${button('start', 'play', primary)}
        ${button('battles', 'hunt', '战斗测试')}
        ${button('levels', 'map', '选择关卡')}
        ${button('help', 'book', '操作指南')}
      </div>
    </div>
    <div class="title-hints">${selectHelp(device)}</div>
    <div class="version">Ver. 0.2.4</div>`
}
export function levels(progress: Progress, index: number, device: Device) {
  const chapter = chapters[index]
  const cards = byChapter[index]
    .map((r) => {
      const n = rooms.indexOf(r),
        row = progress.get(r.id)
      const locked = n > progress.current
      const label = locked ? '自由试跳' : row.wins ? clock(row.best) : '待挑战'
      return `<button data-act="stage-${n}" data-nav class="stage${locked ? ' locked' : ''}">
      <b>${r.id}</b><span>${r.title}</span>${gems(row.amber)}
      <small>${locked ? icon('lock') : row.wins ? icon('time') : icon('flag')}${label}</small>${icon('next')}
    </button>`
    })
    .join('')
  const tabs = chapters
    .map((ch, i) => {
      const count = byChapter[i].filter((r) => progress.get(r.id).wins).length
      const done = count === byChapter[i].length
      return `<button data-act="tab-${i}" class="tab ${index === i ? 'chosen' : ''}">
      <em>0${i}</em><span>${ch.ability}</span><small>${done ? icon('ok') : count + ' / ' + byChapter[i].length}</small></button>`
    })
    .join('')
  return `<div class="shade"><article class="panel journal">
    <header><h2>${icon('map')}选择关卡</h2><div class="totals">${icon('flag')}${progress.cleared} / ${rooms.length}${img('amber')}${progress.amber} / ${rooms.length * 3}</div>${tool('back', 'close', '返回')}</header>
    <div class="journal-body">
      <div class="tabs">${tabs}</div>
      <section class="stages">
        <div class="zone" style="background-image:linear-gradient(0deg,#0b2138db,transparent 78%),url('./assets/zones/${chapter.art}.webp')">
          <strong>${chapter.zone}</strong><span>${chapter.blurb}</span>
        </div>${cards}
        <div class="record" id="record"></div>
      </section>
    </div>
    <footer><span>${selectHelp(device, true)}</span>${link('download', 'download', '导出记录', false)}${link('back', 'back', '返回', false)}</footer>
  </article></div>`
}
export function stageRecord(progress: Progress, index: number) {
  const row = progress.get(rooms[index].id)
  if (index > progress.current) return '尚未解锁。可提前试跳，不写入闯关进度和记录。'
  return `通关 ${row.wins}　·　坠落 ${row.falls}　·　碰刺 ${row.hits}　·　重试 ${row.restarts}`
}

export function guide(fromPlay: boolean, device: Device) {
  const pad = device === 'pad'
  const controls = [
    ['奔跑与瞄准', 'WASD / 方向键', '左摇杆 / 十字键'],
    ['跳跃与踏跃', '空格 / Z', 'A'],
    ['翻滚与悬停', 'Q / V', 'B'],
    ['滑铲与滑坡', 'S / ↓', '↓'],
    ['八向疾翔', 'Shift / X', 'RB'],
    ['钩锁摆荡', 'E / C', 'LB'],
    ['轻攻 / 连斩', 'J', 'X'],
    ['重攻 / 盾击', 'K', 'Y'],
    ['举盾防御', 'L', 'LT'],
    ['武器特技', 'I', 'RT'],
    ['重试当前关', 'R', 'View'],
    ['路线演示', 'H', 'R3'],
    ['暂停与继续', 'Esc / P', 'Menu'],
  ]
  const moves = [
    '长按跳得更高。点按下方向滑铲，遇到下坡会自动滑到底。空中按下方向可快落。',
    '跳向金纹墙后沿墙缓慢下滑。按跳跃蹬向对面，左右交替上爬。',
    '按方向加疾翔。落地补满翔虫，等待和蹬墙都不恢复。松开方向可以收住惯性。',
    '疾翔时或之后点按翻滚键，最多悬停两秒。按跳跃翻身跃出，↓ + 跳跃立即下落。',
    '藤环亮起时点按钩锁开始摆荡。再按钩锁顺势离环，或按跳跃借力高抛。',
    '只对怪物生效。靠近飞鳐背部再按跳跃，恢复一只翔虫。喷泉托起的岩石可以一直站立。',
    '第二只翔虫允许空中再次疾翔。松开后重按，每段都能接悬停。',
  ]
  const order = pad ? [0, 2, 1] : [0, 1, 2]
  const rows = [['动作', '键盘', '手柄'], ...controls]
    .map((row) => `<div>${order.map((i) => `<span>${row[i]}</span>`).join('')}</div>`)
    .join('')
  return `<div class="shade"><article class="panel journal manual">
    <header><h2>${icon('book')}操作指南</h2>${tool('back', 'close', '返回')}</header>
    <div class="journal-body">
      <section class="controls">${rows}</section>
      <section class="abilities">${moves.map((text, i) => `<div><b>${chapters[i].ability}</b><p>${text}</p></div>`).join('')}</section>
    </div>
    <footer><span>${device === 'touch' ? '左侧摇杆控制方向，右侧按钮施展动作。' : '到达红旗即可过关，沿路的琥珀可以选收。'}</span>
    ${link('back', 'back', fromPlay ? '返回暂停' : '返回标题')}</footer>
  </article></div>`
}

export function intro(sim: Trial, device: Device, practice: boolean) {
  const ch = chapters[sim.room.rank]
  return `<div class="shade"><article class="panel modal unlock">
    <div class="scene" style="background-image:linear-gradient(0deg,#09132b 0%,#0215370f 87%),url('./assets/zones/${ch.art}.webp')">
      ${img(sim.room.rank === 4 ? 'ring' : sim.room.rank === 5 ? 'ray' : 'bug')}
      <h4>${practice ? '自由试跳' : '能力解锁'}　·　${ch.zone}</h4><h2>${ch.ability}</h2>
    </div>
    <div class="explain">${ch.blurb}</div>
    <div class="bindings">${ch.controls.map((s) => `<span>${prompt(s, device)}</span>`).join('')}</div>
    <p>${ch.rule}</p>
    ${button('go', 'play', '开始练习')}
    ${link('demo', 'demo', '先看演示')}
  </article></div>`
}

export function paused(sim: Trial, practice: boolean, device: Device) {
  return `<div class="shade"><article class="panel modal pause">
    <h4>${practice ? '自由试跳' : '试炼暂停'}　/　${sim.room.id}</h4>
    <h2>${sim.room.title}</h2>${ornament()}
    <p>${sim.room.tip}</p>
    <div class="menu-list">
      ${button('resume', 'play', '继续试炼')}${button('retry', 'retry', '重新挑战')}
      ${button('demo', 'demo', '路线演示')}${button('levels', 'map', '选择关卡')}
    </div>
    <div class="links">${link('help', 'book', '操作指南')}${link('home', 'home', '返回标题')}</div>
    <small>${device === 'touch' ? '点击继续试炼' : prompt('[back] 继续', device)}</small>
  </article></div>`
}

export function result(sim: Trial, progress: Progress, practice: boolean, best: boolean) {
  if (sim.room.arena) throw new Error('Expected a traversal result')
  const idx = rooms.indexOf(sim.room)
  const last = idx === rooms.length - 1
  const nextAbility = rooms[idx + 1]?.rank !== sim.room.rank
  const record = progress.get(sim.room.id)
  return `<div class="shade"><article class="panel modal result">
    <h4>${sim.room.id}　·　${sim.room.title}</h4>
    <h2>${practice ? '试跳完成' : '试炼完成'}</h2>${ornament()}
    ${gems(sim.picked)}
    <div class="time">${icon('time')}${clock(sim.ticks)}</div>
    <p>${practice ? '本次为自由试跳，不影响闯关进度。' : best ? '个人最佳' : '最佳　' + clock(record.best)}</p>
    <div class="menu-list">
      ${practice ? button('levels', 'map', '回到选关') : button('next', 'next', last ? '查看战绩' : nextAbility ? '解锁新能力' : '下一关')}
      ${button('retry', 'retry', '再试一次')}
    </div>
    <div class="links">${!practice ? link('levels', 'map', '选择关卡') : ''}${link('home', 'home', '返回标题')}</div>
    ${!progress.saved ? '<small>浏览器存储不可用，进度仅在本次有效</small>' : ''}
  </article></div>`
}

export function complete(progress: Progress) {
  const time = rooms.reduce((sum, r) => sum + progress.get(r.id).best, 0)
  return `<div class="shade"><article class="panel modal result finish">
    ${img('bug')}
    <h4>全章节通关</h4><h2>寻迹猎人</h2>${ornament()}
    <p>你已掌握六项能力，循着鳞粉抵达蜕变巢穴。</p>
    <div class="totals">${icon('flag')}${progress.cleared} / ${rooms.length}${img('amber')}${progress.amber} / ${rooms.length * 3}</div>
    <p>各关最佳用时合计　${clock(time)}</p>
    <div class="menu-list">${button('levels', 'map', '重温试炼')}${button('home', 'home', '返回标题')}</div>
    ${link('download', 'download', '导出记录')}
  </article></div>`
}
