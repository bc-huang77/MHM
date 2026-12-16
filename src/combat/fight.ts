import { axis, combatKeys, Key } from '../core/input.ts'
import { clamp, type Box } from '../core/math.ts'
import type { Hunter } from '../character/hunter.ts'
import type { Outcome, Signal } from '../core/trial.ts'
import { TUNE, VIEW } from '../character/tuning.ts'
import type { Arena } from '../levels/model.ts'
import { floor } from '../levels/arenas.ts'
import { attacks, Beast, dartTick, exhaleTick, spoutTick, type TrainingMode } from './enemies.ts'
import { Dart, drift, linger, plume, type Mist } from './venom.ts'
import {
  AURA_DURATIONS,
  AURA_MULTIPLIERS,
  followUp,
  GP_FOLLOW_UP,
  GP_LOCK,
  GP_WINDOW,
  lsFollowUp,
  lsSwingKeys,
  Swing,
  swingKeys,
  type AuraLevel,
  type Move,
  type Weapon,
} from './actions.ts'

export const maxLife = 100
export const poisonLength = 288
function overlaps(p: Hunter, b: Box) {
  const height = p.low ? TUNE.crouch : 69
  return p.x + TUNE.half > b.x && p.x - TUNE.half < b.x + b.w && p.y > b.y && p.y - height < b.y + b.h
}

/** Combat shares Trial's clock, movement and action bitset. The renderer only reads this state. */
export class Fight {
  readonly arena: Arena
  readonly weapon: Weapon
  readonly enemies: Beast[]
  readonly mist: Mist[] = []
  readonly darts: Dart[] = []
  private p: Hunter
  private events: Signal[]
  private tapped = 0
  private buffered = 0
  private bufferTime = 0
  private knockback = 0
  private guardLock = 0
  private _gpLock = 0
  private _gpFollowUp = 0
  private _auraLevel: AuraLevel = 0
  private _auraTimer = 0
  private nextWave = 0
  private lastMove?: Move
  private linkTime = 0
  private damageLog: { tick: number; damage: number }[] = []
  private regenWait = 0
  clock = 0
  freeze = 0
  life = maxLife
  invincible = 0
  poison = 0
  hurt = 0
  guard = 0
  perfect = 0
  action?: Swing
  wave = 1
  kills = 0
  hits = 0
  parries = 0
  taken = 0
  chain = 0
  chainTime = 0
  trainingMode: TrainingMode = 'idle'
  lastHit = 0
  lastWeak = false
  comboDamage = 0
  comboHits = 0
  comboTimer = 0
  result: Outcome = 'live'

  constructor(arena: Arena, p: Hunter, events: Signal[], weapon: Weapon = 'sns') {
    this.p = p
    this.arena = arena
    this.weapon = weapon
    this.events = events
    this.enemies = this.isTraining
      ? [new Beast('toadversary', 840, 20)]
      : this.isBoss
        ? [new Beast('wroggi', 894, 114)]
        : [new Beast('jagras', 655, 89), new Beast('remobra', 964, 203)]
  }

  get isBoss() {
    return this.arena.arena === 'cistern'
  }
  get isTraining() {
    return this.arena.arena === 'training'
  }
  get boss() {
    return this.isBoss ? this.enemies[0] : undefined
  }
  get dummy() {
    return this.isTraining ? this.enemies[0] : undefined
  }
  get dps(): number {
    if (!this.damageLog.length) return 0
    const cutoff = this.clock - 600
    let sum = 0
    let first = this.clock
    for (const entry of this.damageLog) {
      if (entry.tick > cutoff) {
        sum += entry.damage
        if (entry.tick < first) first = entry.tick
      }
    }
    if (!sum) return 0
    const spanSec = Math.max(1, Math.min(5, (this.clock - first + 1) / 120))
    return Math.round(sum / spanSec)
  }
  setTrainingMode(mode: TrainingMode) {
    if (!this.isTraining) return
    this.trainingMode = mode
    this.darts.length = 0
    this.dummy?.setTrainingMode(mode)
  }
  resetTrainingStats() {
    this.lastHit = 0
    this.lastWeak = false
    this.comboDamage = 0
    this.comboHits = 0
    this.comboTimer = 0
    this.damageLog.length = 0
    this.hits = 0
    this.parries = 0
    this.chain = 0
    this.chainTime = 0
  }
  private recordTrainingHit(damage: number, weak: boolean) {
    if (!this.isTraining) return
    this.lastHit = damage
    this.lastWeak = weak
    this.comboDamage += damage
    this.comboHits++
    this.comboTimer = 264
    this.damageLog.push({ tick: this.clock, damage })
  }
  get dodging() {
    return this.p.rolling && this.p.tuck > 0.045
  }
  get betweenWaves() {
    return this.nextWave > 0
  }
  get guarding() {
    return this.guard > 0
  }
  get auraLevel(): AuraLevel {
    return this._auraLevel
  }
  get auraTimer() {
    return this._auraTimer
  }
  get auraMax() {
    return AURA_DURATIONS[this._auraLevel]
  }
  get gpActive() {
    return this.weapon === 'longsword' && this.action?.key === 'spiritGP' && this.action.age <= GP_WINDOW
  }
  get gpFollowUp() {
    return this._gpFollowUp
  }
  get gpFollowUpMax() {
    return GP_FOLLOW_UP
  }
  get gpLock() {
    return this._gpLock
  }

  private nearestFace() {
    const { p } = this
    let closest = 240,
      face = p.face
    for (const e of this.enemies) {
      const dx = e.x - p.x
      if (e.hp > 0 && Math.abs(dx) < closest) {
        closest = Math.abs(dx)
        face = Math.sign(dx) || face
      }
    }
    return face
  }

  private strike(key: Move, steer: number) {
    const { p } = this
    const face = this.nearestFace()
    if (key === 'fade') {
      p.face = face
      this.action = new Swing('fade', p.face, steer === p.face ? 36 : -72)
    } else {
      p.face = steer || face
      this.action = new Swing(key, p.face)
    }
    if (key === 'gpCounter') this._gpFollowUp = 0
    this.bufferTime = this.buffered = this.guard = this.linkTime = p.buffer = p.queuedDash = 0
    if (p.grounded) p.vx = 0
    if (key === 'plunge') {
      p.vy = 430
      p.canCut = false
    } else if (key === 'airPlunge') {
      p.vy = 520
      p.canCut = false
    } else if (key === 'airSlash') {
      p.vy = Math.min(p.vy, 110)
    }
  }

  private triggerSpiritParry(attackerX: number, freezeTicks: number, invTicks: number) {
    const { p } = this
    const face = Math.sign(attackerX - p.x) || p.face
    p.face = face
    this.parries++
    this.freeze = freezeTicks
    this.invincible = invTicks
    this._gpLock = 0
    this._gpFollowUp = GP_FOLLOW_UP
    this.action = new Swing('spiritParry', face)
    this.bufferTime = this.buffered = this.guard = this.linkTime = p.buffer = p.queuedDash = 0
    if (p.grounded) p.vx = 0
    this.events.push({ type: 'spiritParry', x: p.x + p.face * 42, y: p.y - 54 })
  }

  // During short impact holds, remember taps (even press/release between paints). Never step
  // only one of the two combatants during a hold.
  prepare(mask: number, pressed: number) {
    if (this.freeze > 0) {
      this.freeze--
      this.tapped |= pressed
      return
    }
    pressed |= this.tapped
    mask |= this.tapped
    this.tapped = 0
    this.clock++
    const { p } = this
    const isLs = this.weapon === 'longsword'
    if (this.invincible > 0) this.invincible--
    if (this.perfect > 0) this.perfect--
    if (this.guardLock > 0) this.guardLock--
    if (this._gpLock > 0) this._gpLock--
    if (this._gpFollowUp > 0) this._gpFollowUp--
    if (this._auraLevel > 0 && --this._auraTimer === 0) {
      this._auraLevel = (this._auraLevel - 1) as AuraLevel
      this._auraTimer = AURA_DURATIONS[this._auraLevel]
      this.events.push({ type: 'auraDown', ...p.center, amount: this._auraLevel })
    }
    if (this.chainTime > 0 && --this.chainTime === 0) this.chain = 0
    if (this.comboTimer > 0 && --this.comboTimer === 0) {
      this.comboDamage = 0
      this.comboHits = 0
    }
    while (this.damageLog.length && this.damageLog[0].tick <= this.clock - 600) {
      this.damageLog.shift()
    }
    if (this.isTraining && this.life < maxLife) {
      if (this.regenWait > 0) this.regenWait--
      else this.life = Math.min(maxLife, this.life + 1)
    }
    if (this.linkTime > 0 && --this.linkTime === 0) this.lastMove = undefined
    if (this.bufferTime > 0) this.bufferTime--
    const bufferKeys = isLs ? lsSwingKeys : swingKeys
    if (pressed & bufferKeys) {
      this.buffered = isLs ? pressed & bufferKeys : mask & swingKeys
      this.bufferTime = 26
    }
    if (this.hurt > 0 || this.life === 0) {
      if (this.hurt) this.hurt--
      return { mask: 0, pressed: 0 }
    }
    if (this.action) {
      const a = this.action
      a.age++
      if (!isLs) {
        if (
          a.age >= a.motion.frames.length ||
          (a.canEvade && pressed & (Key.roll | Key.jump | Key.dash | Key.guard))
        ) {
          this.action = undefined
          this.lastMove = a.key
          this.linkTime = 26
        }
      } else {
        if (a.key === 'airPlunge' && !p.grounded && a.age >= a.motion.frames.length) {
          a.age = 10
        }
        if (a.key === 'spiritGP') {
          if (a.age === 4) this.events.push({ type: 'spiritGlint', ...p.center })
          if (a.age === GP_WINDOW + 1) this._gpLock = GP_LOCK
        }
        const evadePressed = !!(pressed & (Key.roll | Key.jump | Key.dash))
        const specialReq =
          p.grounded &&
          !this._gpLock &&
          !!((pressed | (this.bufferTime ? this.buffered : 0)) & Key.special)
        const followSlash = a.key === 'overhead' || a.key === 'thrust' ? Key.slash : 0
        const bufferedAtk = this.bufferTime ? this.buffered & swingKeys : 0
        const canAttack =
          a.canAttack &&
          p.grounded &&
          (a.key === 'fade'
            ? !!(bufferedAtk & Key.slash)
            : a.key === 'spiritParry'
              ? !!(bufferedAtk & Key.bash)
              : !!(bufferedAtk || mask & followSlash))
        const landCancel = a.key === 'airSlash' && p.grounded && a.age >= a.motion.activeEnd
        if (
          a.age >= a.motion.frames.length ||
          landCancel ||
          (a.canEvade && evadePressed) ||
          (a.canSpecial && specialReq) ||
          canAttack
        ) {
          this.action = undefined
          this.lastMove = a.key
          this.linkTime = 26
        }
      }
    }
    const steer = axis(mask, 'left', 'right')
    if (!this.action && !p.low && !p.dash && !p.hang && !(pressed & (Key.jump | Key.dash | Key.roll))) {
      if (!isLs) {
        if (p.grounded && mask & Key.guard) {
          if (steer) p.face = steer
          if (!this.guard && !this.guardLock && pressed & Key.guard) {
            this.perfect = 21
            this.guardLock = 49
          }
          this.guard++
          p.buffer = p.queuedDash = p.vx = 0
          return { mask: 0, pressed: 0 }
        }
        // Holding completes a three-beat string. Starting another requires a new press.
        const follow =
          this.lastMove === 'chop' || this.lastMove === 'side'
            ? Key.slash
            : this.lastMove === 'shield' || this.lastMove === 'backhand'
              ? Key.bash
              : 0
        const request = this.bufferTime ? this.buffered : mask & follow
        if (request) this.strike(followUp(request, this.lastMove, p.airborne), steer)
      } else {
        const follow = this.lastMove === 'overhead' || this.lastMove === 'thrust' ? Key.slash : 0
        let request = this.bufferTime ? this.buffered : mask & follow
        if (request & Key.special && (p.airborne || this._gpLock > 0)) request &= ~Key.special
        if (request) {
          const next = lsFollowUp(request, this.lastMove, p.airborne, this._gpFollowUp > 0)
          if (next) this.strike(next, steer)
        }
      }
    }
    this.guard = this.perfect = 0
    if (this.action) {
      const a = this.action
      if (a.key === 'airSlash' && !p.grounded && a.age <= 10) p.vy = Math.min(p.vy, 110)
      if (a.key === 'airPlunge' && !p.grounded) p.vy = Math.max(p.vy, 520)
      if (a.frame === a.motion.strikes[0].first && a.age === a.motion.frames.indexOf(a.frame)) {
        this.events.push({
          type: !isLs && a.motion.strikes[0].stagger > 14 ? 'swingShield' : 'swingBlade',
          ...p.center,
        })
      }
      // A ground attack has authored travel, a jumping attack keeps its momentum.
      if (!a.airborne || p.grounded) return { mask: 0, pressed: 0 }
      return { mask: mask & (Key.jump | Key.left | Key.right), pressed: 0 }
    }
    return { mask: mask & ~combatKeys, pressed: pressed & ~combatKeys }
  }

  private attack(a: Swing) {
    const { p } = this
    p.face = a.facing
    const step = a.travel
    // Don't advance forward through a target during a string. Backward fade and rolls still move freely.
    const blockedForward =
      step * a.facing > 0 &&
      this.enemies.some(
        (e) =>
          e.hp && (e.x - p.x) * a.facing >= 0 && Math.abs(e.x - p.x) < (e.boss ? 122 : e.dummy ? 96 : 51),
      )
    if (step && !blockedForward) p.x += step
    const auraMult = this.weapon === 'longsword' ? AURA_MULTIPLIERS[this._auraLevel] : 1
    for (const e of this.enemies) {
      if (!e.hp || !a.active) continue
      const strike = a.contact(p, e, e.volumes)
      if (!strike) continue
      const weak = (e.boss || e.dummy) && strike.part === 0
      const damage = Math.round(strike.beat.power * auraMult * (weak ? 1.4 : 1))
      const wasWeakened = e.weakened
      const wasBroken = e.phase === 'break'
      e.hurt(damage, strike.beat.stagger, this.events, weak)
      this.recordTrainingHit(damage, weak)
      this.events.push({ type: weak ? 'weak' : 'cut', ...strike.pos, amount: damage })
      if (a.key === 'spiritParry' && !a.leveledAura) {
        a.leveledAura = true
        this._auraLevel = Math.min(3, this._auraLevel + 1) as AuraLevel
        this._auraTimer = AURA_DURATIONS[this._auraLevel]
        this.events.push({ type: 'auraUp', ...p.center, amount: this._auraLevel })
      }
      let hold = damage >= 25 ? 7 : 4
      if (a.key === 'gpCounter') hold = Math.max(hold, weak || !e.hp ? 12 : 10)
      if (weak) hold = Math.max(hold, 6)
      if (!wasWeakened && e.weakened && e.hp) hold = Math.max(hold, 12)
      if (!wasBroken && e.phase === 'break' && (e.boss || e.dummy)) hold = Math.max(hold, 10)
      if (!e.hp && (e.boss || (this.wave > 1 && this.enemies.every((other) => !other.hp))))
        hold = Math.max(hold, 14)
      this.freeze = Math.max(this.freeze, hold)
      this.chain++
      this.hits++
      this.chainTime = 128
      if (!e.hp) this.kills++
    }
  }

  private damage(power: number, from: number, enemy?: Beast) {
    const { p } = this
    if (!this.life) return
    if (enemy && this.gpActive) {
      const front = (from - p.x) * p.face >= -10 || (enemy.x - p.x) * p.face >= -10
      const close = Math.abs(from - p.x) <= 40 || Math.abs(enemy.x - p.x) <= 40
      if (front || close) {
        this.triggerSpiritParry(enemy.x, 10, 36)
        return
      }
    }
    if (this.invincible || this.dodging) return
    const front = (from - p.x) * p.face >= -10
    const block = enemy && this.guarding && front
    if (block && this.perfect) {
      this.events.push({ type: 'parry', x: p.x + p.face * 36, y: p.y - 45 })
      this.parries++
      this.invincible = 57
      this.freeze = 10
      this.strike('counter', p.face)
      this.perfect = 0
      return
    }
    const lost = block ? Math.ceil(power / 5) : power
    this.life = Math.max(this.isTraining ? 1 : 0, this.life - lost)
    if (this.isTraining) this.regenWait = 240
    this.taken += lost
    this.invincible = block ? 33 : 86
    this.knockback = (block ? 28 : 61) * (Math.sign(p.x - from) || -p.face)
    this.freeze = block ? 4 : 7
    if (!block) {
      this.guard =
        this.perfect =
        this._gpFollowUp =
        this.linkTime =
        this.bufferTime =
        this.buffered =
        this.chain =
        this.chainTime =
          0
      this.lastMove = this.action = undefined
      p.dash = null
      p.tuck = p.hang = p.hangWindow = p.buffer = p.queuedDash = 0
      p.pendingHang = p.rolling = false
      p.vx = 0
      p.vy = Math.max(p.vy, -85)
      this.hurt = 30
    }
    if (!enemy && !this.isTraining) this.poison = poisonLength
    this.events.push({
      type: block ? 'guard' : enemy || this.isTraining ? 'wound' : 'venom',
      ...p.center,
      amount: lost,
    })
  }

  private venom() {
    const { p } = this
    if (this.poison > 0 && --this.poison % 72 === 0) {
      this.life = Math.max(0, this.life - 3)
      this.taken += 3
      this.events.push({ type: 'venom', ...p.center, amount: 3 })
    }
    for (let i = this.mist.length - 1; i >= 0; i--) {
      const fog = this.mist[i]
      if (++fog.age >= fog.duration) {
        this.mist.splice(i, 1)
        continue
      }
      const g = plume(fog)
      if (fog.age === drift) this.events.push({ type: 'burst', x: fog.x, y: g.y })
      if (overlaps(p, { x: g.x - g.r, y: g.y - g.h, w: g.r * 2, h: g.h * 2 })) {
        this.damage(fog.age < drift ? attacks.spit.power : 8, g.x)
      }
    }
    for (let i = this.darts.length - 1; i >= 0; i--) {
      const shot = this.darts[i]
      const e = shot.owner
      shot.advance()
      if (shot.age > 330 || shot.x < 0 || shot.x > VIEW.w || shot.y > floor || shot.y < 0) {
        this.darts.splice(i, 1)
      } else if (shot.returned) {
        const hitX = e.dummy ? e.torso.x : e.x
        const hitY = e.dummy ? e.torso.y : e.y
        const hitR = e.dummy ? 78 : 44
        if (e.hp && Math.hypot(shot.x - hitX, shot.y - hitY) < hitR) {
          e.hurt(22, 40, this.events)
          this.recordTrainingHit(22, false)
          this.events.push({ type: 'cut', amount: 22, x: shot.x, y: shot.y })
          this.hits++
          if (!e.hp) this.kills++
          this.darts.splice(i, 1)
        }
      } else if (overlaps(p, { x: shot.x - 11, y: shot.y - 11, w: 22, h: 22 })) {
        if (this.gpActive && (shot.vx * p.face < 0 || Math.abs(shot.x - p.x) <= 40)) {
          shot.deflect()
          this.triggerSpiritParry(e.x, 6, 24)
        } else if (this.perfect && this.guarding && shot.vx * p.face < 0) {
          shot.deflect()
          this.parries++
          this.perfect = 0
          this.freeze = 6
          this.events.push({ type: 'parry', x: shot.x, y: shot.y })
        } else {
          const blocked = this.guarding && shot.vx * p.face < 0
          if (blocked) this.events.push({ type: 'guard', ...p.center })
          else if (!this.invincible && !this.dodging) {
            this.damage(e.dummy ? attacks.spout.power : attacks.dart.power, shot.x)
            if (!e.dummy) this.poison = 144
          }
          this.darts.splice(i, 1)
        }
      }
    }
  }

  advance(): Outcome {
    const { p, enemies, events } = this
    if (this.action?.key === 'airPlunge' && p.grounded) {
      const prev = this.action
      p.vx = 0
      this.action = new Swing('airPlungeLand', prev.facing, undefined, prev.hitTargets())
      events.push({ type: 'swingBlade', ...p.center })
    }
    if (this.action) this.attack(this.action)
    p.x = clamp(p.x + this.knockback * 0.12, 42, VIEW.w - 42)
    this.knockback *= 0.88
    for (const e of enemies) {
      e.update(p, events)
      if (e.phase === 'strike' && e.attack === 'spit' && e.age === exhaleTick) {
        this.mist.push({
          origin: e.mouth,
          x: e.target,
          age: 0,
          duration: drift + (e.weakened ? Math.round(linger * 0.42) : linger),
        })
        events.push({ type: 'screech', ...e.mouth })
      }
      if (
        e.phase === 'strike' &&
        ((e.attack === 'dart' && e.age === dartTick) || (e.attack === 'spout' && e.age === spoutTick))
      ) {
        this.darts.push(new Dart(e))
        events.push({ type: 'screech', ...e.mouth })
      }
      const b = e.danger
      if (b && overlaps(p, b)) {
        e.connected = true
        this.damage(attacks[e.attack].power, e.origin.x, e)
      }
    }
    this.venom()
    if (!this.isTraining) {
      if (!this.life) {
        this.result = 'hit'
        events.push({ type: 'hit', ...p.center })
      } else if (enemies.every((e) => !e.hp)) {
        if (!this.isBoss && this.wave === 1) {
          if (!this.nextWave) this.nextWave = 112
          else if (--this.nextWave === 0) {
            this.wave++
            const d = p.x > 640 ? 1 : -1
            const far = d > 0 ? 120 : 1160
            enemies.splice(
              0,
              enemies.length,
              new Beast('jagras', far, 70, d),
              new Beast('jagras', 1280 - far, 185, -d),
              new Beast('remobra', far + 146 * d, 270, d),
            )
            events.push({ type: 'wave', x: 640, y: floor - 248 })
          }
        } else if (enemies.every((e) => e.age >= e.duration)) {
          this.result = 'win'
          events.push({ type: 'win', x: p.x, y: p.y })
        } else {
          this.poison = 0
          this.mist.length = this.darts.length = 0
        }
      }
    }
    return this.result
  }
}
