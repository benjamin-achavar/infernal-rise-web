import { SpriteAnimator } from '../assets/SpriteAnimator.js';
import { ARCHETYPE_DEFS, WEAPON_STYLES, WEAPON_ORDER, SUBWEAPON_DEFS, SUBWEAPON_ORDER, getActiveSynergies } from '../combat/RelicCatalog.js';

export const STYLE_TIERS = [
  { rank: 'INFERNAL', min: 260, color: '#fbbf24', soulBonus: 0.5, critBonus: 0.12 },
  { rank: 'S', min: 185, color: '#f43f5e', soulBonus: 0.35, critBonus: 0.09 },
  { rank: 'A', min: 120, color: '#a855f7', soulBonus: 0.25, critBonus: 0.06 },
  { rank: 'B', min: 70, color: '#38bdf8', soulBonus: 0.15, critBonus: 0.04 },
  { rank: 'C', min: 30, color: '#4ade80', soulBonus: 0.08, critBonus: 0.02 },
  { rank: 'D', min: 0, color: '#94a3b8', soulBonus: 0.0, critBonus: 0.0 }
];

export const PLAYER_STATES = {
  IDLE: 'IDLE',
  RUN: 'RUN',
  JUMP: 'JUMP',
  FALL: 'FALL',
  WALL_SLIDE: 'WALL_SLIDE',
  LEDGE_GRAB: 'LEDGE_GRAB',
  CLIMB: 'CLIMB',
  DASH: 'DASH',
  BACKDASH: 'BACKDASH',
  PLUNGE: 'PLUNGE',
  ATTACK1: 'ATTACK1',
  ATTACK2: 'ATTACK2',
  ATTACK3: 'ATTACK3',
  PARRY: 'PARRY',
  CAST: 'CAST',
  HURT: 'HURT',
  DEAD: 'DEAD'
};

/**
 * Controlador FSM de Kael: movimiento reactivo con coyote time, wall-jump,
 * combo de 3 golpes con hitframe exacto, Parry Dorado, Dash y Gancho.
 */
export class PlayerFSM {
  constructor(x, y, clipMap, saveData, bus, vfx) {
    this.w = 14;
    this.h = 30;
    this.x = x - this.w * 0.5;
    this.y = y - this.h;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.grounded = false;
    this.onWall = 0;
    this.dropThroughTimer = 0;

    this.state = PLAYER_STATES.IDLE;
    this.stateTimer = 0;
    this.attackElapsed = 0;

    // Estadísticas derivadas de los Talentos del Santuario
    const t = saveData?.talents || {};
    this.maxHp = 100 + (t.vigor || 0) * 18;
    this.hp = this.maxHp;
    this.maxMana = 60 + (t.arcana || 0) * 18;
    this.mana = this.maxMana;
    this.maxFlasks = 2 + (t.flasks || 0);
    this.flasks = this.maxFlasks;
    this.baseDamage = 24 * (1 + (t.edge || 0) * 0.14);
    this.damageMult = 1.0;
    this.arcaneMult = 1 + (t.arcana || 0) * 0.15;
    this.parryBonusDuration = (t.parryWindow || 0) * 0.03;
    this.parryBonusMult = (t.parryWindow || 0) * 0.25;
    this.critChance = 0.08;

    this.relics = [];
    this.passives = [];
    this.abilities = new Set();
    this.questItems = new Set();
    this.moveSpeedBonus = 0;
    this.attackSpeedBonus = 0;
    this.damageReduction = 0;
    this.postureBonusMult = 1.0;
    this.weaponArtCooldown = 0;
    this.bellHitCounter = 0;
    this.archetypeId = saveData?.archetypeId || 'penitent';
    this.weaponUpgrades = { ash_blade: 0, crimson_scythe: 0, quicksilver_daggers: 0, eclipse_greatsword: 0 };
    this.rerollDice = 2;
    this.killStreak = 0;
    this.killStreakTimer = 0;
    this.bestRunStreak = 0;
    this.dashCooldownMult = 1.0;
    this.activeVow = null;
    this.cameraPeekY = 0;
    this._peekHoldTimer = 0;
    this._stepTimer = 0;
    this.bus = bus || { emit() {}, on() {} };
    this.vfx = vfx || {
      spawnSparks() {},
      spawnDust() {},
      spawnAfterimage() {},
      spawnSlashArc() {},
      spawnDamage() {}
    };
    this.setWeaponStyle(saveData?.weaponStyle || 'ash_blade');
    this.setSubweapon(saveData?.subweapon || 'kunai');
    this.applyArchetypeBonuses(this.archetypeId);

    // Medidor de Estilo de Combate (C -> S -> INFERNAL) y estados de maestría
    this.styleScore = 0;
    this.styleTimer = 0;
    this.peakStyleRank = 'D';
    this.hitCountForLifesteal = 0;
    this.attackDir = 'forward';
    this.pogoUsedThisSwing = false;
    this.hyperchargeTimer = 0;
    this.fireBuffTimer = 0;
    this.staticCharge = 0;
    this.airComboCount = 0;
    this.ledgeGrabData = null;

    // Cooldowns & timers de respuesta táctil
    this.coyoteTimer = 0;
    this.wallJumpLockTimer = 0;
    this.ladderRegrabTimer = 0;
    this.ledgeRegrabTimer = 0;
    this.canAirDash = true;
    this.airJumpsLeft = 1;
    this.dashCooldown = 0;
    this.backdashCooldown = 0;
    this.parryCooldown = 0;
    this.invulnTimer = 0;
    this.comboChainBuffered = false;
    this.attackActive = false;
    this.hitSetThisSwing = new Set();
    this.afterimageTimer = 0;
    this.dashHitSet = new Set();
    this.plungeHitSet = new Set();
    this.nearGrapple = null;
    this.dead = false;

    this.animator = new SpriteAnimator(clipMap);
    this.animator.play('idle');
    this.bindAnimationEvents();
  }

  setWeaponStyle(styleId) {
    const style = WEAPON_STYLES[styleId] || WEAPON_STYLES.ash_blade;
    this.weaponStyle = style.id;
    this.weaponDef = style;
  }

  setSubweapon(subId) {
    const sub = SUBWEAPON_DEFS[subId] || SUBWEAPON_DEFS.kunai;
    this.subweapon = sub.id;
    this.subweaponDef = sub;
  }

  applyArchetypeBonuses(archetypeId = 'penitent') {
    const arch = ARCHETYPE_DEFS[archetypeId] || ARCHETYPE_DEFS.penitent;
    this.archetypeId = arch.id;
    this.archetypeDef = arch;
    if (arch.bonusHp) {
      this.maxHp += arch.bonusHp;
      this.hp = this.maxHp;
    }
    if (arch.bonusFlasks) {
      this.maxFlasks += arch.bonusFlasks;
      this.flasks = this.maxFlasks;
    }
    if (arch.parryBonusDuration) this.parryBonusDuration += arch.parryBonusDuration;
    if (arch.damageMultBonus) this.damageMult += arch.damageMultBonus;
    if (arch.postureBonusMultBonus) this.postureBonusMult += arch.postureBonusMultBonus;
    if (arch.moveSpeedBonus) this.moveSpeedBonus += arch.moveSpeedBonus;
    if (arch.critBonus) this.critChance += arch.critBonus;
    this.dashCooldownMult = arch.dashCooldownMult || 1.0;
    this.rerollDice = Number.isFinite(arch.rerollDice) ? arch.rerollDice : 2;
  }

  getWeaponForgeLevel(wId = this.weaponStyle) {
    return Math.max(0, Math.min(5, this.weaponUpgrades?.[wId] || 0));
  }

  upgradeWeapon(wId = this.weaponStyle) {
    if (!this.weaponUpgrades) this.weaponUpgrades = {};
    const cur = this.getWeaponForgeLevel(wId);
    if (cur >= 5) return cur;
    const next = cur + 1;
    this.weaponUpgrades[wId] = next;
    return next;
  }

  registerKill() {
    this.killStreak = (this.killStreak || 0) + 1;
    this.killStreakTimer = 7.5;
    if (this.killStreak > (this.bestRunStreak || 0)) {
      this.bestRunStreak = this.killStreak;
    }
    this.bus?.emit?.('player:killStreak', { streak: this.killStreak, best: this.bestRunStreak });
    return this.killStreak;
  }

  getStreakInfo() {
    const count = this.killStreak || 0;
    if (count >= 10) return { count, tier: 3, label: 'MASACRE', color: '#fbbf24', soulBonus: 0.35, speedBonus: 0.15, timer: this.killStreakTimer || 0 };
    if (count >= 6) return { count, tier: 2, label: 'FRENESÍ', color: '#f43f5e', soulBonus: 0.20, speedBonus: 0.10, timer: this.killStreakTimer || 0 };
    if (count >= 3) return { count, tier: 1, label: 'RACHA', color: '#fb923c', soulBonus: 0.10, speedBonus: 0.05, timer: this.killStreakTimer || 0 };
    return { count, tier: 0, label: '', color: '#94a3b8', soulBonus: 0, speedBonus: 0, timer: this.killStreakTimer || 0 };
  }

  cycleWeapon(performSwitchStrike = false) {
    const idx = WEAPON_ORDER.indexOf(this.weaponStyle);
    const nextId = WEAPON_ORDER[(idx + 1) % WEAPON_ORDER.length];
    this.setWeaponStyle(nextId);
    const col = this.weaponDef?.color || '#fbbf24';
    this.vfx.spawnSparks(this.x + this.w * 0.5, this.y + this.h * 0.5, 10, col, 120);
    this.bus.emit('player:weaponSwap', { weaponStyle: nextId });
    if (performSwitchStrike && !this.dead) {
      this.attackDir = 'forward';
      this.enterState(PLAYER_STATES.ATTACK1);
    }
    return nextId;
  }

  cycleSubweapon() {
    const idx = SUBWEAPON_ORDER.indexOf(this.subweapon);
    const nextId = SUBWEAPON_ORDER[(idx + 1) % SUBWEAPON_ORDER.length];
    this.setSubweapon(nextId);
    const col = this.subweaponDef?.color || '#38bdf8';
    this.vfx.spawnSparks(this.x + this.w * 0.5, this.y + 8, 8, col, 90);
    this.bus.emit('player:subweaponSwap', { subweapon: nextId });
    return nextId;
  }

  consumeHypercharge() {
    if (this.hyperchargeTimer <= 0) return false;
    this.hyperchargeTimer = 0;
    return true;
  }

  findExecutableEnemy(enemies) {
    const cx = this.x + this.w * 0.5;
    const cy = this.y + this.h * 0.5;
    let best = null;
    let bestDist = 42;
    for (const e of enemies || []) {
      if (!e.dead && e.state === 'STAGGER') {
        const ex = e.x + e.w * 0.5;
        const ey = e.y + e.h * 0.5;
        const d = Math.hypot(ex - cx, ey - cy);
        if (d < bestDist) {
          bestDist = d;
          best = e;
        }
      }
    }
    return best;
  }

  get canDoubleJump() {
    return this.airJumpsLeft > 0;
  }

  set canDoubleJump(val) {
    this.airJumpsLeft = val ? this.getMaxAirJumps() : 0;
  }

  getMaxAirJumps() {
    let jumps = 1;
    if (this.hasRelic('seraph_feather')) jumps += 1;
    if (this.hasAbility('ethereal_wings')) jumps += 1;
    return jumps;
  }

  hasAbility(id) {
    return this.abilities.has(id);
  }

  unlockAbility(id) {
    if (!id || this.abilities.has(id)) return false;
    this.abilities.add(id);
    if (id === 'ethereal_wings') {
      this.airJumpsLeft = Math.max(this.airJumpsLeft, this.getMaxAirJumps());
    }
    return true;
  }

  hasQuestItem(id) {
    return this.questItems.has(id);
  }

  addQuestItem(id) {
    if (!id) return false;
    const isNew = !this.questItems.has(id);
    this.questItems.add(id);
    return isNew;
  }

  hasRelic(id) {
    return this.relics.some((r) => r.id === id);
  }

  getActiveSynergies() {
    return getActiveSynergies(this.relics.map((r) => r.id));
  }

  hasSynergy(id) {
    return this.getActiveSynergies().some((s) => s.id === id);
  }

  addRelic(relic) {
    if (!relic || this.hasRelic(relic.id)) return false;
    this.relics.push(relic);
    if (typeof relic.onEquip === 'function') {
      relic.onEquip(this);
    }
    if (relic.id === 'seraph_feather') {
      this.airJumpsLeft = Math.max(this.airJumpsLeft, this.getMaxAirJumps());
    }
    return true;
  }

  addPassive(passiveDef) {
    if (!passiveDef) return false;
    if (typeof passiveDef.apply === 'function') {
      passiveDef.apply(this);
    }
    this.passives.push({
      id: passiveDef.id,
      name: passiveDef.name,
      tag: passiveDef.tag || 'PASIVA',
      color: passiveDef.color || '#fbbf24',
      desc: passiveDef.desc || ''
    });
    return true;
  }

  exportRunState() {
    return {
      relics: this.relics.map((r) => ({
        id: r.id,
        name: r.name,
        tag: r.tag,
        color: r.color,
        desc: r.desc
      })),
      passives: this.passives.map((p) => ({ ...p })),
      abilities: Array.from(this.abilities),
      questItems: Array.from(this.questItems),
      weaponStyle: this.weaponStyle,
      subweapon: this.subweapon,
      maxHp: this.maxHp,
      hp: this.hp,
      maxMana: this.maxMana,
      mana: this.mana,
      maxFlasks: this.maxFlasks,
      flasks: this.flasks,
      baseDamage: this.baseDamage,
      damageMult: this.damageMult,
      arcaneMult: this.arcaneMult,
      critChance: this.critChance,
      parryBonusDuration: this.parryBonusDuration,
      parryBonusMult: this.parryBonusMult,
      moveSpeedBonus: this.moveSpeedBonus,
      attackSpeedBonus: this.attackSpeedBonus,
      damageReduction: this.damageReduction,
      postureBonusMult: this.postureBonusMult,
      hitCountForLifesteal: this.hitCountForLifesteal,
      styleScore: this.styleScore,
      peakStyleRank: this.peakStyleRank,
      hyperchargeTimer: this.hyperchargeTimer,
      fireBuffTimer: this.fireBuffTimer,
      staticCharge: this.staticCharge,
      archetypeId: this.archetypeId,
      weaponUpgrades: { ...(this.weaponUpgrades || {}) },
      rerollDice: this.rerollDice || 0,
      killStreak: this.killStreak || 0,
      bestRunStreak: this.bestRunStreak || 0,
      dashCooldownMult: this.dashCooldownMult || 1.0,
      activeVow: this.activeVow ? { ...this.activeVow } : null
    };
  }

  applyRunState(state) {
    if (!state) return;
    const toIter = (v) => (v && typeof v[Symbol.iterator] === 'function' ? v : []);
    this.relics = Array.isArray(state.relics) ? state.relics.map((r) => ({ ...r })) : [];
    this.passives = Array.isArray(state.passives) ? state.passives.map((p) => ({ ...p })) : [];
    this.abilities = new Set(toIter(state.abilities));
    this.questItems = new Set(toIter(state.questItems));
    if (state.archetypeId) {
      this.archetypeId = state.archetypeId;
      this.archetypeDef = ARCHETYPE_DEFS[state.archetypeId] || ARCHETYPE_DEFS.penitent;
    }
    if (state.weaponStyle) this.setWeaponStyle(state.weaponStyle);
    if (state.subweapon) this.setSubweapon(state.subweapon);
    if (state.weaponUpgrades && typeof state.weaponUpgrades === 'object') {
      this.weaponUpgrades = {
        ash_blade: 0,
        crimson_scythe: 0,
        quicksilver_daggers: 0,
        eclipse_greatsword: 0,
        ...state.weaponUpgrades
      };
    }

    if (Number.isFinite(state.maxHp)) this.maxHp = state.maxHp;
    if (Number.isFinite(state.hp)) this.hp = Math.min(this.maxHp, Math.max(1, state.hp));
    if (Number.isFinite(state.maxMana)) this.maxMana = state.maxMana;
    if (Number.isFinite(state.mana)) this.mana = Math.min(this.maxMana, Math.max(0, state.mana));
    if (Number.isFinite(state.maxFlasks)) this.maxFlasks = state.maxFlasks;
    if (Number.isFinite(state.flasks)) this.flasks = Math.min(this.maxFlasks, Math.max(0, state.flasks));

    if (Number.isFinite(state.baseDamage)) this.baseDamage = state.baseDamage;
    if (Number.isFinite(state.damageMult)) this.damageMult = state.damageMult;
    if (Number.isFinite(state.arcaneMult)) this.arcaneMult = state.arcaneMult;
    if (Number.isFinite(state.critChance)) this.critChance = state.critChance;
    if (Number.isFinite(state.parryBonusDuration)) this.parryBonusDuration = state.parryBonusDuration;
    if (Number.isFinite(state.parryBonusMult)) this.parryBonusMult = state.parryBonusMult;
    if (Number.isFinite(state.moveSpeedBonus)) this.moveSpeedBonus = state.moveSpeedBonus;
    if (Number.isFinite(state.attackSpeedBonus)) this.attackSpeedBonus = state.attackSpeedBonus;
    if (Number.isFinite(state.damageReduction)) this.damageReduction = state.damageReduction;
    if (Number.isFinite(state.postureBonusMult)) this.postureBonusMult = state.postureBonusMult;
    if (Number.isFinite(state.rerollDice)) this.rerollDice = Math.max(0, state.rerollDice);
    if (Number.isFinite(state.dashCooldownMult)) this.dashCooldownMult = state.dashCooldownMult;

    this.killStreak = state.killStreak || 0;
    this.killStreakTimer = this.killStreak > 0 ? 7.5 : 0;
    this.bestRunStreak = state.bestRunStreak || 0;
    this.activeVow = state.activeVow ? { ...state.activeVow } : null;
    this.hitCountForLifesteal = state.hitCountForLifesteal || 0;
    this.styleScore = state.styleScore || 0;
    this.peakStyleRank = state.peakStyleRank || 'D';
    this.hyperchargeTimer = state.hyperchargeTimer || 0;
    this.fireBuffTimer = state.fireBuffTimer || 0;
    this.staticCharge = state.staticCharge || 0;
    this.airJumpsLeft = this.getMaxAirJumps();
  }

  addStylePoints(pts) {
    this.styleScore = Math.max(0, Math.min(340, this.styleScore + pts));
    this.styleTimer = 4.2;
    const info = this.getStyleInfo();
    const order = ['D', 'C', 'B', 'A', 'S', 'INFERNAL'];
    if (order.indexOf(info.rank) > order.indexOf(this.peakStyleRank)) {
      this.peakStyleRank = info.rank;
    }
    if (info.rank === 'INFERNAL') {
      this.bus.emit('style:infernal');
    }
  }

  getStyleInfo() {
    for (let i = 0; i < STYLE_TIERS.length; i++) {
      const tier = STYLE_TIERS[i];
      if (this.styleScore >= tier.min) {
        const nextTier = i > 0 ? STYLE_TIERS[i - 1] : null;
        const span = nextTier ? (nextTier.min - tier.min) : 80;
        const pct = Math.min(1, (this.styleScore - tier.min) / Math.max(1, span));
        return { ...tier, score: this.styleScore, pct };
      }
    }
    return { ...STYLE_TIERS[STYLE_TIERS.length - 1], score: 0, pct: 0 };
  }

  applyPogoBounce() {
    if (this.pogoUsedThisSwing) return;
    this.pogoUsedThisSwing = true;
    this.vy = -298;
    this.grounded = false;
    this.canAirDash = true;
    this.canDoubleJump = true;
    this.airComboCount = 0;
    this.coyoteTimer = 0.08;
    this.addStylePoints(22);
    this.vfx.spawnSparks(this.x + this.w * 0.5, this.y + this.h + 4, 8, this.weaponDef?.color || '#fbbf24', 110);
    this.bus.emit('player:jump');
  }

  bindAnimationEvents() {
    this.animator.onFrame('attack1', 1, () => { this.attackActive = true; });
    this.animator.onFrame('attack1', 3, () => { this.attackActive = false; });
    this.animator.onFrame('attack2', 1, () => { this.attackActive = true; });
    this.animator.onFrame('attack2', 4, () => { this.attackActive = false; });
    this.animator.onFrame('attack3', 2, () => { this.attackActive = true; });
    this.animator.onFrame('attack3', 6, () => { this.attackActive = false; });
  }

  getHurtbox() {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  }

  getAttackHitbox() {
    const combo = this.state === PLAYER_STATES.ATTACK3 ? 3 : this.state === PLAYER_STATES.ATTACK2 ? 2 : 1;
    const bonus = this.weaponDef?.reachBonus || 0;
    if (this.attackDir === 'down') {
      const reach = 28 + Math.max(0, bonus);
      return { x: this.x + this.w * 0.5 - reach * 0.5, y: this.y + 10, w: reach, h: this.h + 18, combo, dir: 'down' };
    }
    if (this.attackDir === 'up') {
      const reach = 30 + Math.max(0, bonus);
      return { x: this.x + this.w * 0.5 - reach * 0.5, y: this.y - 22, w: reach, h: 28, combo, dir: 'up' };
    }
    const reach = Math.max(20, (combo === 3 ? 36 : 28) + bonus);
    const boxY = this.y - 2;
    const boxH = this.h + 4;
    const boxX = this.facing > 0 ? this.x + this.w * 0.5 : this.x + this.w * 0.5 - reach;
    return { x: boxX, y: boxY, w: reach, h: boxH, combo, dir: 'forward' };
  }

  isParrying() {
    return this.state === PLAYER_STATES.PARRY && this.stateTimer > 0;
  }

  onParrySuccess() {
    this.parryCooldown = 0.08;
    this.invulnTimer = 0.35;
    this.mana = Math.min(this.maxMana, this.mana + 20);
    this.hyperchargeTimer = 5.0;
    this.vfx.spawnSparks(this.x + this.w * 0.5, this.y + 14, 12, '#f43f5e', 140);
  }

  healWithFlask() {
    if (this.dead || this.flasks <= 0 || this.hp >= this.maxHp) return false;
    this.flasks--;
    const amount = Math.round(this.maxHp * 0.45);
    this.hp = Math.min(this.maxHp, this.hp + amount);
    this.vfx.spawnDamage(this.x + this.w * 0.5, this.y - 8, amount, 'heal');
    this.vfx.spawnSparks(this.x + this.w * 0.5, this.y + this.h * 0.5, 10, '#4ade80', 80);
    this.bus.emit('player:heal', { amount });
    return true;
  }

  takeDamage(dmg, knockDir = 1) {
    if (this.dead || this.invulnTimer > 0) return;
    const heavyArmor = this.weaponStyle === 'eclipse_greatsword'
      && (this.state === PLAYER_STATES.ATTACK2 || this.state === PLAYER_STATES.ATTACK3);
    this.hp = Math.max(0, this.hp - dmg);
    this.invulnTimer = 0.85;
    if (!heavyArmor) this.attackActive = false;
    this.styleScore = Math.floor(this.styleScore * 0.45);
    this.killStreak = 0;
    this.killStreakTimer = 0;
    this.bus?.emit?.('player:hurt', { dmg });
    if (this.hp <= 0) {
      this.dead = true;
      this.attackActive = false;
      this.state = PLAYER_STATES.DEAD;
      this.vx = knockDir * 40;
      this.vy = -120;
      this.animator.play('death', true);
      this.bus.emit('player:death');
    } else if (heavyArmor) {
      this.vx = knockDir * 35;
    } else {
      this.state = PLAYER_STATES.HURT;
      this.stateTimer = 0.22;
      this.vx = knockDir * 140;
      this.vy = -135;
      this.animator.play('hurt', true);
    }
  }

  enterState(nextState) {
    this.state = nextState;
    this.attackElapsed = 0;
    this.comboChainBuffered = false;
    this.attackActive = false;
    this.pogoUsedThisSwing = false;
    this.hitSetThisSwing.clear();

    switch (nextState) {
      case PLAYER_STATES.IDLE:
        this.animator.play('idle');
        break;
      case PLAYER_STATES.RUN:
        this.animator.play('run');
        break;
      case PLAYER_STATES.JUMP:
        this.animator.play('jump', true);
        break;
      case PLAYER_STATES.FALL:
        this.animator.play('fall');
        break;
      case PLAYER_STATES.WALL_SLIDE:
        this.animator.play('wallSlide');
        break;
      case PLAYER_STATES.LEDGE_GRAB:
        this.stateTimer = 0.32;
        this.vx = 0;
        this.vy = 0;
        this.grounded = false;
        this.canAirDash = true;
        this.canDoubleJump = true;
        this.airComboCount = 0;
        this.coyoteTimer = 0;
        this.animator.play('wallSlide');
        this.vfx.spawnDust(this.x + (this.facing > 0 ? this.w : 0), this.y + 4, 4, '#cbd5e1');
        this.bus.emit('player:ledgeGrab');
        break;
      case PLAYER_STATES.CLIMB:
        this.animator.play('wallSlide');
        break;
      case PLAYER_STATES.DASH:
        this.stateTimer = 0.16;
        this.dashCooldown = (this.hasRelic('storm_dash') ? 0.28 : 0.36) * (this.dashCooldownMult || 1.0);
        this.invulnTimer = Math.max(this.invulnTimer, 0.18);
        this.vy = 0;
        this.vx = this.facing * 310;
        this.dashHitSet.clear();
        this.animator.play('dash', true);
        this.vfx.spawnDust(this.x + this.w * 0.5, this.y + this.h, 6, '#e2e8f0');
        this.bus.emit('player:dash');
        break;
      case PLAYER_STATES.BACKDASH:
        this.stateTimer = 0.17;
        this.backdashCooldown = 0.34;
        this.invulnTimer = Math.max(this.invulnTimer, 0.15);
        this.vy = Math.min(this.vy, 0);
        this.vx = -this.facing * 265;
        this.animator.play('dash', true);
        this.vfx.spawnDust(this.x + this.w * 0.5, this.y + this.h, 5, '#c084fc');
        this.bus.emit('player:backdash');
        break;
      case PLAYER_STATES.PLUNGE:
        this.vx *= 0.2;
        this.vy = 430;
        this.invulnTimer = Math.max(this.invulnTimer, 0.14);
        this.plungeHitSet.clear();
        this.animator.play('fall', true);
        this.vfx.spawnSparks(this.x + this.w * 0.5, this.y + 12, 8, this.weaponDef?.color || '#fb923c', 120);
        this.bus.emit('player:swing', { combo: 3 });
        break;
      case PLAYER_STATES.ATTACK1: {
        this.stateTimer = 0.20;
        if (this.grounded && this.attackDir === 'forward' && Math.abs(this.vx) < 40) this.vx = this.facing * 48;
        if (!this.grounded) {
          this.airComboCount++;
          if (this.airComboCount <= 2) this.vy = Math.min(this.vy, 18);
        }
        this.animator.play('attack1', true);
        const col1 = this.fireBuffTimer > 0 && this.weaponStyle === 'crimson_scythe' ? '#fb923c' : (this.weaponDef?.color || '#f8fafc');
        const sy1 = this.attackDir === 'down' ? this.y + this.h + 4 : (this.attackDir === 'up' ? this.y - 6 : this.y + 14);
        const sx1 = this.attackDir === 'forward' ? this.x + this.w * 0.5 + this.facing * 12 : this.x + this.w * 0.5;
        this.vfx.spawnSlashArc(sx1, sy1, this.facing, 22 + Math.max(0, this.weaponDef?.reachBonus || 0), col1, 1, this.weaponStyle, this.getWeaponForgeLevel());
        this.bus.emit('player:swing', { combo: 1 });
        break;
      }
      case PLAYER_STATES.ATTACK2: {
        this.stateTimer = 0.23;
        if (this.grounded && this.attackDir === 'forward' && Math.abs(this.vx) < 48) this.vx = this.facing * 58;
        if (!this.grounded) {
          this.airComboCount++;
          if (this.airComboCount <= 2) this.vy = Math.min(this.vy, 16);
        }
        this.animator.play('attack2', true);
        const col2 = this.fireBuffTimer > 0 && this.weaponStyle === 'crimson_scythe' ? '#fb923c' : (this.weaponDef?.color || '#e2e8f0');
        const sy2 = this.attackDir === 'down' ? this.y + this.h + 4 : (this.attackDir === 'up' ? this.y - 6 : this.y + 13);
        const sx2 = this.attackDir === 'forward' ? this.x + this.w * 0.5 + this.facing * 13 : this.x + this.w * 0.5;
        this.vfx.spawnSlashArc(sx2, sy2, this.facing, 24 + Math.max(0, this.weaponDef?.reachBonus || 0), col2, 2, this.weaponStyle, this.getWeaponForgeLevel());
        this.bus.emit('player:swing', { combo: 2 });
        break;
      }
      case PLAYER_STATES.ATTACK3: {
        this.stateTimer = 0.29;
        if (this.grounded && this.attackDir === 'forward' && Math.abs(this.vx) < 75) this.vx = this.facing * 85;
        if (!this.grounded) {
          this.airComboCount++;
          if (this.airComboCount <= 2) this.vy = Math.min(this.vy, 20);
        }
        this.animator.play('attack3', true);
        const col3 = this.fireBuffTimer > 0 && this.weaponStyle === 'crimson_scythe'
          ? '#fb923c'
          : (this.weaponDef?.id === 'ash_blade' ? '#fbbf24' : (this.weaponDef?.color || '#fbbf24'));
        const sy3 = this.attackDir === 'down' ? this.y + this.h + 4 : (this.attackDir === 'up' ? this.y - 6 : this.y + 14);
        const sx3 = this.attackDir === 'forward' ? this.x + this.w * 0.5 + this.facing * 16 : this.x + this.w * 0.5;
        this.vfx.spawnSlashArc(sx3, sy3, this.facing, 28 + Math.max(0, this.weaponDef?.reachBonus || 0), col3, 3, this.weaponStyle, this.getWeaponForgeLevel());
        this.bus.emit('player:swing', { combo: 3 });
        break;
      }
      case PLAYER_STATES.PARRY:
        this.stateTimer = 0.17 + this.parryBonusDuration;
        this.parryCooldown = 0.44;
        this.vx *= this.grounded ? 0.45 : 0.85;
        this.animator.play('attack2', true);
        this.vfx.spawnSparks(this.x + this.w * 0.5 + this.facing * 8, this.y + 14, 5, '#fde047', 65);
        this.bus.emit('player:parryStance');
        break;
      case PLAYER_STATES.CAST:
        this.stateTimer = 0.13;
        if (this.grounded && Math.abs(this.vx) < 35) this.vx *= 0.65;
        this.animator.play('attack1', true);
        break;
    }
  }

  /** Aceleración horizontal reactiva con frenado y giro ágiles en suelo y aire. */
  applyHorizontalControl(dt, axisX, moveMult, speedScale = 1.0, allowTurn = true) {
    if (this.wallJumpLockTimer > 0) return;
    const targetVx = axisX * 154 * moveMult * speedScale;
    const reversing = axisX !== 0 && Math.sign(axisX) !== Math.sign(this.vx) && Math.abs(this.vx) > 8;
    const accel = this.grounded
      ? (reversing || axisX === 0 ? 2600 : 1850)
      : (reversing ? 1650 : 1300);
    if (this.vx < targetVx) this.vx = Math.min(targetVx, this.vx + accel * dt);
    else if (this.vx > targetVx) this.vx = Math.max(targetVx, this.vx - accel * dt);
    if (allowTurn && axisX !== 0) this.facing = axisX;
  }

  /** Aplica inmediatamente una mejora de talento comprada durante una run activa. */
  applyTalentPurchase(talentId) {
    if (talentId === 'vigor') {
      this.maxHp += 18;
      this.hp = Math.min(this.maxHp, this.hp + 18);
    } else if (talentId === 'edge') {
      this.baseDamage += 24 * 0.14;
    } else if (talentId === 'flasks') {
      this.maxFlasks += 1;
      this.flasks = Math.min(this.maxFlasks, this.flasks + 1);
    } else if (talentId === 'parryWindow') {
      this.parryBonusDuration += 0.03;
      this.parryBonusMult += 0.25;
    } else if (talentId === 'arcana') {
      this.maxMana += 18;
      this.mana = Math.min(this.maxMana, this.mana + 18);
      this.arcaneMult += 0.15;
    }
  }

  /** Ejecuta caída one-way, salto normal/coyote, salto en pared o doble salto sin malgastar buffer. */
  tryJumpOrDrop(input, tilePhysics) {
    const jumpRequested = input.justPressed('jump') || ((input.actionBuffers?.get?.('jump') || 0) > 0);
    if (
      input.held('down') &&
      jumpRequested &&
      (this.grounded || (this.coyoteTimer > 0 && this.dropThroughTimer <= 0)) &&
      tilePhysics.isStandingOnOneWay(this)
    ) {
      input.consumeBuffer('jump');
      const nudgeX = tilePhysics.getDropThroughNudgeX?.(this);
      if (nudgeX !== null && nudgeX !== undefined) this.x = nudgeX;
      this.dropThroughTimer = 0.24;
      this.y += 3;
      this.vy = Math.max(this.vy, 95);
      this.grounded = false;
      this.coyoteTimer = 0;
      this.onWall = 0;
      this.enterState(PLAYER_STATES.FALL);
      return true;
    }
    const canCoyote = this.coyoteTimer > 0 && this.dropThroughTimer <= 0;
    const canJump = canCoyote || (this.onWall !== 0 && !this.grounded) || this.canDoubleJump;
    if (!canJump || !input.consumeBuffer('jump')) return false;

    if (this.coyoteTimer > 0) {
      this.vy = -296;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.vfx.spawnDust(this.x + this.w * 0.5, this.y + this.h, 5);
      this.enterState(PLAYER_STATES.JUMP);
      this.bus.emit('player:jump');
      return true;
    }
    if (this.onWall !== 0 && !this.grounded) {
      this.vx = -this.onWall * 165;
      this.vy = -282;
      this.facing = -this.onWall;
      this.wallJumpLockTimer = 0.11;
      this.airComboCount = 0;
      this.canAirDash = true;
      this.vfx.spawnDust(this.x + (this.onWall > 0 ? this.w : 0), this.y + this.h * 0.6, 5);
      this.enterState(PLAYER_STATES.JUMP);
      this.bus.emit('player:jump');
      return true;
    }
    this.airJumpsLeft = Math.max(0, this.airJumpsLeft - 1);
    this.airComboCount = 0;
    this.vy = this.hasRelic('seraph_feather') ? -286 : -268;
    if (this.hasSynergy('sky_seraph')) {
      this.mana = Math.min(this.maxMana, this.mana + 6);
    }
    this.vfx.spawnSparks(this.x + this.w * 0.5, this.y + this.h, 6, this.hasAbility('ethereal_wings') ? '#38bdf8' : '#e2e8f0', 70);
    this.enterState(PLAYER_STATES.JUMP);
    this.bus.emit('player:jump');
    return true;
  }

  update(dt, input, room, tilePhysics, combat, enemies, boss) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.backdashCooldown = Math.max(0, this.backdashCooldown - dt);
    this.parryCooldown = Math.max(0, this.parryCooldown - dt);
    this.weaponArtCooldown = Math.max(0, this.weaponArtCooldown - dt);
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.dropThroughTimer = Math.max(0, this.dropThroughTimer - dt);
    this.wallJumpLockTimer = Math.max(0, this.wallJumpLockTimer - dt);
    this.ladderRegrabTimer = Math.max(0, this.ladderRegrabTimer - dt);
    this.ledgeRegrabTimer = Math.max(0, this.ledgeRegrabTimer - dt);
    this.hyperchargeTimer = Math.max(0, this.hyperchargeTimer - dt);
    this.fireBuffTimer = Math.max(0, this.fireBuffTimer - dt);

    if (this.dead) {
      this.vy = Math.min(360, this.vy + 900 * dt);
      tilePhysics.moveAndCollide(this, dt);
      this.animator.update(dt);
      return;
    }

    if (this.grounded) {
      this.coyoteTimer = 0.11;
      this.canAirDash = true;
      this.canDoubleJump = true;
      this.airComboCount = 0;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (input.consumeBuffer('swapSubweapon')) {
      this.cycleSubweapon();
    }

    // Buscar punto de gancho cercano (ampliado con Anillo del Peregrino / Alas Etéreas)
    this.nearGrapple = null;
    if (room.grapplePoints) {
      let bestDist = 115 * (this.hasRelic('pilgrim_ring') ? 1.2 : 1.0) * (this.hasAbility('ethereal_wings') ? 1.15 : 1.0);
      const cx = this.x + this.w * 0.5;
      const cy = this.y + this.h * 0.4;
      for (const gp of room.grapplePoints) {
        gp.highlighted = false;
        const d = Math.hypot(gp.x - cx, gp.y - cy);
        if (d < bestDist && gp.y < cy + 12) {
          bestDist = d;
          this.nearGrapple = gp;
        }
      }
      if (this.nearGrapple) this.nearGrapple.highlighted = true;
    }

    if (this.hasRelic('abyss_compass') && !this.dead) {
      const regenRate = this.hasSynergy('arcane_pilgrim') ? 3.2 : 2.0;
      this.mana = Math.min(this.maxMana, this.mana + regenRate * dt);
    }

    // Curación rápida con Frasco de Sangre
    if (input.consumeBuffer('heal')) {
      this.healWithFlask();
    }

    // Gancho al techo con Interact cuando hay anillo destacado (y no hay altar/puerta/ejecución al lado)
    if (this.nearGrapple && input.justPressed('interact') && !this.hasNearbyWorldObject(room, enemies)) {
      input.consumeBuffer('interact');
      this.vy = -310;
      this.vx = Math.max(-220, Math.min(220, (this.nearGrapple.x - (this.x + this.w * 0.5)) * 4.2));
      this.canDoubleJump = true;
      this.canAirDash = true;
      this.enterState(PLAYER_STATES.JUMP);
      this.vfx.spawnSparks(this.nearGrapple.x, this.nearGrapple.y, 9, '#fbbf24', 110);
      this.bus.emit('player:grapple');
    }

    if (this.styleTimer > 0) {
      this.styleTimer -= dt;
    } else if (this.styleScore > 0) {
      this.styleScore = Math.max(0, this.styleScore - dt * 26);
    }

    if (this.killStreakTimer > 0) {
      this.killStreakTimer = Math.max(0, this.killStreakTimer - dt);
      if (this.killStreakTimer <= 0) this.killStreak = 0;
    }

    const streakBonus = this.getStreakInfo().speedBonus || 0;
    const moveMult = (this.hasRelic('quicksilver') ? 1.12 : 1.0) + (this.moveSpeedBonus || 0) + streakBonus;
    const atkSpeed = ((this.hasRelic('quicksilver') ? 1.18 : 1.0) + (this.attackSpeedBonus || 0)) * (this.weaponDef?.speedMult || 1.0);
    const axisX = input.getAxisX();

    // Mirada vertical cinematográfica (peek al sostener Arriba/Abajo quieto en el suelo)
    const peekHeld = this.grounded && Math.abs(this.vx) < 16 && (input.held('down') || input.held('up')) && this.state === PLAYER_STATES.IDLE;
    if (peekHeld) {
      this._peekHoldTimer += dt;
      if (this._peekHoldTimer >= 0.35) {
        this.cameraPeekY = input.held('down') ? 44 : -38;
      }
    } else {
      this._peekHoldTimer = 0;
      this.cameraPeekY = 0;
    }

    // ─── LÓGICA SEGÚN ESTADO ACTUAL ───
    if (this.state === PLAYER_STATES.HURT) {
      this.stateTimer -= dt;
      this.vy = Math.min(360, this.vy + 1000 * dt);
      tilePhysics.moveAndCollide(this, dt);
      this.animator.update(dt);
      if (this.stateTimer <= 0) this.enterState(this.grounded ? PLAYER_STATES.IDLE : PLAYER_STATES.FALL);
      return;
    }

    if (this.state === PLAYER_STATES.LEDGE_GRAB) {
      this.stateTimer -= dt;
      this.vx = 0;
      this.vy = 0;
      const grab = this.ledgeGrabData;
      if (input.held('down') || input.consumeBuffer('backdash')) {
        this.ledgeRegrabTimer = 0.28;
        this.enterState(PLAYER_STATES.FALL);
        return;
      }
      if (input.consumeBuffer('jump')) {
        this.ledgeRegrabTimer = 0.22;
        if (grab) this.y = Math.min(this.y, grab.ledgeTopY - this.h * 0.45);
        this.vy = -278;
        this.vx = this.facing * 128;
        this.enterState(PLAYER_STATES.JUMP);
        this.bus.emit('player:jump');
        return;
      }
      if (input.consumeBuffer('attack')) {
        this.ledgeRegrabTimer = 0.22;
        if (grab) {
          this.x = this.facing > 0 ? grab.col * 16 + 1 : (grab.col + 1) * 16 - this.w - 1;
          this.y = grab.ledgeTopY - this.h;
          this.grounded = true;
        }
        this.attackDir = 'forward';
        this.enterState(PLAYER_STATES.ATTACK1);
        return;
      }
      if (input.held('up') || axisX === this.facing || this.stateTimer <= 0.14) {
        this.ledgeRegrabTimer = 0.2;
        if (grab) {
          this.x = this.facing > 0 ? grab.col * 16 + 1 : (grab.col + 1) * 16 - this.w - 1;
          this.y = grab.ledgeTopY - this.h;
          this.grounded = true;
        }
        this.enterState(axisX !== 0 ? PLAYER_STATES.RUN : PLAYER_STATES.IDLE);
        return;
      }
      this.animator.update(dt);
      return;
    }

    if (this.state === PLAYER_STATES.BACKDASH) {
      this.stateTimer -= dt;
      this.afterimageTimer -= dt;
      if (this.afterimageTimer <= 0) {
        this.afterimageTimer = 0.032;
        const clip = this.animator.clipMap.dash;
        this.vfx.spawnAfterimage(
          clip?.frames[0],
          this.x + this.w * 0.5,
          this.y + this.h,
          this.facing,
          clip?.anchorX || 54,
          clip?.anchorY || 80,
          1,
          '#c084fc'
        );
      }
      if (!this.grounded) {
        this.vy = Math.min(360, this.vy + 900 * dt);
      } else {
        this.vx *= 0.94;
      }
      tilePhysics.moveAndCollide(this, dt);

      // Castlevania Backdash-Cancel hacia Ataque, Parry o Salto
      if (input.consumeBuffer('attack')) {
        this.attackDir = (!this.grounded && input.held('down')) ? 'down' : (input.held('up') ? 'up' : 'forward');
        this.enterState(PLAYER_STATES.ATTACK1);
        return;
      }
      if (this.parryCooldown <= 0 && input.consumeBuffer('parry')) {
        this.enterState(PLAYER_STATES.PARRY);
        return;
      }
      if (this.tryJumpOrDrop(input, tilePhysics)) {
        return;
      }

      this.animator.update(dt);
      if (this.stateTimer <= 0) {
        this.vx *= 0.28;
        this.enterState(this.grounded ? (axisX !== 0 ? PLAYER_STATES.RUN : PLAYER_STATES.IDLE) : PLAYER_STATES.FALL);
      }
      return;
    }

    if (this.state === PLAYER_STATES.PLUNGE) {
      this.afterimageTimer -= dt;
      if (this.afterimageTimer <= 0) {
        this.afterimageTimer = 0.026;
        const clip = this.animator.clipMap.fall;
        this.vfx.spawnAfterimage(
          clip?.frames[0],
          this.x + this.w * 0.5,
          this.y + this.h,
          this.facing,
          clip?.anchorX || 54,
          clip?.anchorY || 80,
          1,
          this.weaponDef?.color || '#fb923c'
        );
      }
      this.applyHorizontalControl(dt, axisX, moveMult, 0.38, false);
      this.vy = Math.min(480, this.vy + 1150 * dt);
      tilePhysics.moveAndCollide(this, dt);

      const plungeBox = { x: this.x - 4, y: this.y + 6, w: this.w + 8, h: this.h + 10 };
      if (combat.checkPlungeDropContact) {
        combat.checkPlungeDropContact(this, plungeBox, room, enemies, boss, tilePhysics);
      }
      if (this.state !== PLAYER_STATES.PLUNGE) return;

      this.animator.update(dt);
      if (this.grounded) {
        combat.triggerPlungeSlam(this, room, enemies, boss, tilePhysics);
        this.vfx.spawnDust(this.x + this.w * 0.5, this.y + this.h, 8);
        this.enterState(axisX !== 0 ? PLAYER_STATES.RUN : PLAYER_STATES.IDLE);
      }
      return;
    }

    if (this.state === PLAYER_STATES.DASH) {
      this.stateTimer -= dt;
      this.afterimageTimer -= dt;
      if (this.afterimageTimer <= 0) {
        this.afterimageTimer = 0.032;
        const clip = this.animator.clipMap.dash;
        this.vfx.spawnAfterimage(
          clip?.frames[0],
          this.x + this.w * 0.5,
          this.y + this.h,
          this.facing,
          clip?.anchorX || 54,
          clip?.anchorY || 80,
          1,
          this.hasRelic('storm_dash') ? '#38bdf8' : '#e2e8f0'
        );
      }
      tilePhysics.moveAndCollide(this, dt);

      if (this.hasRelic('storm_dash')) {
        const dashBox = this.getHurtbox();
        const targets = [...enemies, ...(boss && !boss.dead ? [boss] : [])];
        for (const t of targets) {
          if (!t.dead && !this.dashHitSet.has(t)) {
            const hb = t.getHurtbox();
            if (dashBox.x < hb.x + hb.w && dashBox.x + dashBox.w > hb.x && dashBox.y < hb.y + hb.h && dashBox.y + dashBox.h > hb.y) {
              this.dashHitSet.add(t);
              t.takeDamage(28, this.facing, 20);
              this.vfx.spawnDamage(hb.x + hb.w * 0.5, hb.y - 6, 28, 'arcane');
              this.vfx.spawnSparks(hb.x + hb.w * 0.5, hb.y + hb.h * 0.5, 8, '#38bdf8', 130);
            }
          }
        }
      }

      if (this.stateTimer <= 0.06 && this.parryCooldown <= 0 && input.consumeBuffer('parry')) {
        this.enterState(PLAYER_STATES.PARRY);
        return;
      }

      this.animator.update(dt);
      if (this.stateTimer <= 0) {
        if (axisX !== 0) {
          this.facing = axisX;
          this.vx = axisX * 154 * moveMult;
        } else {
          this.vx *= 0.35;
        }
        this.enterState(this.grounded ? (axisX !== 0 ? PLAYER_STATES.RUN : PLAYER_STATES.IDLE) : PLAYER_STATES.FALL);
      }
      return;
    }

    if (this.state === PLAYER_STATES.PARRY || this.state === PLAYER_STATES.CAST) {
      this.stateTimer -= dt;
      this.attackElapsed += dt;

      if (this.dashCooldown <= 0 && (this.grounded || this.canAirDash) && input.consumeBuffer('dash')) {
        if (axisX !== 0) this.facing = axisX;
        if (!this.grounded) this.canAirDash = false;
        this.enterState(PLAYER_STATES.DASH);
        return;
      }
      if (this.state === PLAYER_STATES.CAST && this.parryCooldown <= 0 && input.consumeBuffer('parry')) {
        if (axisX !== 0) this.facing = axisX;
        this.enterState(PLAYER_STATES.PARRY);
        return;
      }
      if ((this.state === PLAYER_STATES.CAST || this.attackElapsed >= 0.08) && this.tryJumpOrDrop(input, tilePhysics)) {
        if (axisX !== 0) this.facing = axisX;
        return;
      }
      if (input.justReleased('jump') && this.vy < -95) {
        this.vy *= 0.5;
      }

      const scale = this.state === PLAYER_STATES.CAST ? (this.grounded ? 0.88 : 1.0) : (this.grounded ? 0.55 : 0.85);
      this.applyHorizontalControl(dt, axisX, moveMult, scale, false);
      const grav = Math.abs(this.vy) < 42 ? 620 : (this.vy < 0 ? 900 : 1280);
      this.vy = Math.min(390, this.vy + grav * dt);
      tilePhysics.moveAndCollide(this, dt);
      this.animator.update(dt);
      if (this.stateTimer <= 0) {
        if (axisX !== 0) this.facing = axisX;
        this.enterState(this.grounded ? (axisX !== 0 ? PLAYER_STATES.RUN : PLAYER_STATES.IDLE) : PLAYER_STATES.FALL);
      }
      return;
    }

    const inAttack = this.state === PLAYER_STATES.ATTACK1 || this.state === PLAYER_STATES.ATTACK2 || this.state === PLAYER_STATES.ATTACK3;
    if (inAttack) {
      const stepDt = dt * atkSpeed;
      this.stateTimer -= stepDt;
      this.attackElapsed += stepDt;
      if (input.justPressed('attack')) this.comboChainBuffered = true;

      if (input.consumeBuffer('swapWeapon')) {
        if (axisX !== 0) this.facing = axisX;
        this.cycleWeapon(true);
        return;
      }

      // Picado vertical desde aire con Abajo + Dash
      if (!this.grounded && input.held('down') && this.dashCooldown <= 0 && input.consumeBuffer('dash')) {
        this.enterState(PLAYER_STATES.PLUNGE);
        return;
      }

      // Cancelar ataque hacia Dash, Backdash, Parry o Salto inmediato
      if (this.dashCooldown <= 0 && (this.grounded || this.canAirDash) && input.consumeBuffer('dash')) {
        if (axisX !== 0) this.facing = axisX;
        if (!this.grounded) this.canAirDash = false;
        this.enterState(PLAYER_STATES.DASH);
        return;
      }
      if (this.backdashCooldown <= 0 && input.consumeBuffer('backdash')) {
        if (this.hasRelic('mercury_mirror')) combat.spawnMirrorBurst?.(this, enemies, boss);
        this.enterState(PLAYER_STATES.BACKDASH);
        return;
      }
      if (this.parryCooldown <= 0 && input.consumeBuffer('parry')) {
        if (axisX !== 0) this.facing = axisX;
        this.enterState(PLAYER_STATES.PARRY);
        return;
      }
      const inAtkArtCost = Math.max(12, 26 - (this.hasSynergy('arcane_tempest') ? 4 : 0));
      if (this.weaponArtCooldown <= 0 && this.mana >= inAtkArtCost && input.consumeBuffer('weaponArt')) {
        this.mana -= inAtkArtCost;
        this.weaponArtCooldown = 3.2;
        if (axisX !== 0) this.facing = axisX;
        this.enterState(PLAYER_STATES.CAST);
        this.stateTimer = 0.24;
        combat.performWeaponArt?.(this, room, enemies, boss, tilePhysics);
        return;
      }
      if (this.tryJumpOrDrop(input, tilePhysics)) {
        if (axisX !== 0) this.facing = axisX;
        return;
      }
      if (input.justReleased('jump') && this.vy < -95) {
        this.vy *= 0.5;
      }

      // Control aéreo con ligera suspensión en primeros 2 golpes aéreos (estilo Ninja Gaiden / Blasphemous II)
      if (axisX === 0 && this.grounded) {
        this.vx *= 0.88;
      } else {
        this.applyHorizontalControl(dt, axisX, moveMult, this.grounded ? 0.82 : 1.0, false);
      }
      const airHang = (!this.grounded && this.airComboCount <= 2) ? 0.28 : 1.0;
      const grav = (Math.abs(this.vy) < 42 ? 620 : (this.vy < 0 ? 900 : 1280)) * airHang;
      this.vy = Math.min(390, this.vy + grav * dt);
      tilePhysics.moveAndCollide(this, dt);
      this.animator.update(dt, atkSpeed);

      if (this.attackActive) {
        const hb = this.getAttackHitbox();
        combat.resolvePlayerSwing(this, hb, room, enemies, boss, hb.combo, tilePhysics);
      }

      // Cancelar recuperación hacia correr/caer al instante tras terminar el tajo activo
      const minActiveWindow = this.state === PLAYER_STATES.ATTACK3 ? 0.2 : this.state === PLAYER_STATES.ATTACK2 ? 0.15 : 0.135;
      if (!this.comboChainBuffered && !this.attackActive && this.attackElapsed >= minActiveWindow && axisX !== 0) {
        this.facing = axisX;
        this.enterState(this.grounded ? PLAYER_STATES.RUN : (this.vy < 0 ? PLAYER_STATES.JUMP : PLAYER_STATES.FALL));
        return;
      }

      if (this.stateTimer <= 0) {
        if (this.comboChainBuffered && this.state === PLAYER_STATES.ATTACK1) {
          if (axisX !== 0) this.facing = axisX;
          this.enterState(PLAYER_STATES.ATTACK2);
        } else if (this.comboChainBuffered && this.state === PLAYER_STATES.ATTACK2) {
          if (axisX !== 0) this.facing = axisX;
          this.enterState(PLAYER_STATES.ATTACK3);
          if (this.hasRelic('shadow_echo')) {
            combat.spawnPlayerProjectile(
              this.x + this.w * 0.5 + this.facing * 10,
              this.y + 10,
              this.facing * 270,
              0,
              Math.round(this.baseDamage * 0.9),
              '#c084fc',
              true
            );
          }
        } else {
          if (axisX !== 0) this.facing = axisX;
          this.enterState(this.grounded ? (axisX !== 0 ? PLAYER_STATES.RUN : PLAYER_STATES.IDLE) : PLAYER_STATES.FALL);
        }
      }
      return;
    }

    // ─── INTERRUPCIONES INMEDIATAS DESDE MOVIMIENTO LIBRE ───
    if (input.consumeBuffer('swapWeapon')) {
      if (axisX !== 0) this.facing = axisX;
      this.cycleWeapon(true);
      return;
    }

    if (!this.grounded && input.held('down') && this.dashCooldown <= 0 && input.consumeBuffer('dash')) {
      this.enterState(PLAYER_STATES.PLUNGE);
      return;
    }

    if (this.dashCooldown <= 0 && (this.grounded || this.canAirDash) && input.consumeBuffer('dash')) {
      if (axisX !== 0) this.facing = axisX;
      if (!this.grounded) this.canAirDash = false;
      this.enterState(PLAYER_STATES.DASH);
      return;
    }

    if (this.backdashCooldown <= 0 && input.consumeBuffer('backdash')) {
      if (this.hasRelic('mercury_mirror')) combat.spawnMirrorBurst?.(this, enemies, boss);
      this.enterState(PLAYER_STATES.BACKDASH);
      return;
    }

    if (this.parryCooldown <= 0 && input.consumeBuffer('parry')) {
      if (axisX !== 0) this.facing = axisX;
      this.enterState(PLAYER_STATES.PARRY);
      return;
    }

    if (input.consumeBuffer('attack')) {
      if (axisX !== 0) this.facing = axisX;
      this.attackDir = (!this.grounded && input.held('down')) ? 'down' : (input.held('up') ? 'up' : 'forward');
      this.enterState(PLAYER_STATES.ATTACK1);
      return;
    }

    const artCost = Math.max(12, 26 - (this.hasSynergy('arcane_tempest') ? 4 : 0));
    if (this.weaponArtCooldown <= 0 && this.mana >= artCost && input.consumeBuffer('weaponArt')) {
      this.mana -= artCost;
      this.weaponArtCooldown = 3.2;
      if (axisX !== 0) this.facing = axisX;
      this.enterState(PLAYER_STATES.CAST);
      this.stateTimer = 0.24;
      combat.performWeaponArt?.(this, room, enemies, boss, tilePhysics);
      return;
    }

    const sub = this.subweaponDef || SUBWEAPON_DEFS.kunai;
    const subCost = Math.max(8, Math.round(sub.cost * (this.hasSynergy('arcane_tempest') ? 0.8 : 1.0)));
    if (this.mana >= subCost && input.consumeBuffer('arcane')) {
      this.mana -= subCost;
      if (axisX !== 0) this.facing = axisX;
      if (this.weaponStyle === 'crimson_scythe') {
        this.fireBuffTimer = 6.5;
        this.vfx.spawnSparks(this.x + this.w * 0.5, this.y + 12, 8, '#fb923c', 95);
      }
      const synMult = (this.hasSynergy('arcane_tempest') ? 1.25 : 1.0)
        * (this.hasRelic('abyss_compass') ? 1.20 : 1.0)
        * (this.hasSynergy('arcane_pilgrim') ? 1.20 : 1.0);
      const dmg = Math.round(sub.damage * this.arcaneMult * synMult * (this.hasRelic('arcane_twin') ? 1.22 : 1));
      const sx = this.x + this.w * 0.5 + (input.held('up') ? 0 : this.facing * 10);
      const sy = this.y + (input.held('up') ? 4 : 11);

      if (sub.id === 'chrono_watch') {
        combat.triggerChronoPulse?.(this, enemies, boss);
      } else if (sub.id === 'axe') {
        combat.spawnPlayerProjectile(sx, sy - 4, this.facing * (input.held('up') ? 115 : 168), -315, dmg, sub.color, true, { kind: 'axe', gravity: 780, life: 1.55 });
        if (this.hasRelic('arcane_twin')) {
          combat.spawnPlayerProjectile(sx, sy - 4, this.facing * 195, -285, Math.round(dmg * 0.72), sub.color, true, { kind: 'axe', gravity: 780, life: 1.45 });
        }
      } else if (sub.id === 'holy_fire') {
        combat.spawnPlayerProjectile(sx, sy, this.facing * (input.held('up') ? 130 : 185), -155, dmg, sub.color, false, { kind: 'holy_fire', gravity: 690, life: 1.3 });
        if (this.hasRelic('arcane_twin')) {
          combat.spawnPlayerProjectile(sx, sy, this.facing * 145, -185, Math.round(dmg * 0.75), '#fb923c', false, { kind: 'holy_fire', gravity: 690, life: 1.3 });
        }
      } else if (sub.id === 'cross') {
        combat.spawnPlayerProjectile(sx, sy, this.facing * 265, input.held('up') ? -55 : 0, dmg, sub.color, true, { kind: 'cross', boomerang: true, life: 1.75 });
        if (this.hasRelic('arcane_twin')) {
          combat.spawnPlayerProjectile(sx, sy - 6, this.facing * 240, -25, Math.round(dmg * 0.7), '#e0f2fe', true, { kind: 'cross', boomerang: true, life: 1.65 });
        }
      } else {
        // Kunai Veloz (+ abanico ascendente con Arriba)
        if (input.held('up')) {
          for (const vxOff of [-72, 0, 72]) {
            combat.spawnPlayerProjectile(sx, sy, vxOff + this.facing * 24, -305, Math.round(dmg * 0.78), sub.color, true, { kind: 'kunai', life: 0.95 });
          }
        } else {
          combat.spawnPlayerProjectile(sx, sy, this.facing * 355, 0, dmg, sub.color, true, { kind: 'kunai', life: 0.95 });
          if (this.hasRelic('arcane_twin')) {
            combat.spawnPlayerProjectile(sx, sy - 6, this.facing * 340, -26, Math.round(dmg * 0.72), '#e0f2fe', true, { kind: 'kunai', life: 0.95 });
          }
        }
      }
      this.enterState(PLAYER_STATES.CAST);
      this.bus.emit('player:arcane', { subweapon: sub.id });
      return;
    }

    // Escaleras de cadenas
    const ladder = this.ladderRegrabTimer <= 0 ? tilePhysics.isLadderAtRect(this.x, this.y, this.w, this.h) : null;
    const axisY = input.getAxisY();
    if (this.state === PLAYER_STATES.CLIMB) {
      this.vx = axisX * 80;
      this.vy = axisY * 115;
      tilePhysics.moveAndCollide(this, dt);
      if (input.consumeBuffer('jump')) {
        this.vy = -270;
        this.ladderRegrabTimer = 0.22;
        this.enterState(PLAYER_STATES.JUMP);
      } else if (this.grounded && axisY >= 0) {
        this.enterState(Math.abs(axisX) > 0 ? PLAYER_STATES.RUN : PLAYER_STATES.IDLE);
      } else if (!tilePhysics.isLadderAtRect(this.x, this.y, this.w, this.h)) {
        this.enterState(PLAYER_STATES.FALL);
      }
      this.animator.update(Math.abs(axisY) > 0 ? dt : 0);
      return;
    }
    if (ladder && Math.abs(axisY) > 0 && !this.grounded) {
      this.x = ladder.centerX - this.w * 0.5;
      this.enterState(PLAYER_STATES.CLIMB);
      return;
    }
    if (ladder && input.held('up')) {
      this.x = ladder.centerX - this.w * 0.5;
      this.enterState(PLAYER_STATES.CLIMB);
      return;
    }

    // Movimiento horizontal
    this.applyHorizontalControl(dt, axisX, moveMult, 1.0, true);

    // Salto (suelo, coyote, caída desde plataforma one-way, doble salto o wall-jump)
    this.tryJumpOrDrop(input, tilePhysics);

    // Altura variable al soltar Salto
    if (input.justReleased('jump') && this.vy < -95) {
      this.vy *= 0.5;
    }

    // Gravedad + agarre/deslizamiento ninja en pared
    const wallSliding = !this.grounded && this.onWall !== 0 && this.vy > 0 && (axisX === this.onWall || input.held('up'));
    if (wallSliding) {
      const slideCap = input.held('up') ? 38 : 74;
      this.vy = Math.min(slideCap, this.vy + 420 * dt);
    } else {
      const grav = Math.abs(this.vy) < 42 ? 620 : (this.vy < 0 ? 900 : 1280);
      this.vy = Math.min(390, this.vy + grav * dt);
    }

    const wasGrounded = this.grounded;
    tilePhysics.moveAndCollide(this, dt);

    // Ledge Mantle (agarre automático de saliente al saltar/caer junto a una esquina sólida)
    if (!this.grounded && this.ledgeRegrabTimer <= 0 && (axisX === this.facing || input.held('up'))) {
      const grab = tilePhysics.findLedgeGrab(this, this.facing);
      if (grab) {
        this.ledgeGrabData = grab;
        this.x = grab.snapX;
        this.y = grab.ledgeTopY - 2;
        this.enterState(PLAYER_STATES.LEDGE_GRAB);
        return;
      }
    }

    if (!wasGrounded && this.grounded) {
      this.vfx.spawnDust(this.x + this.w * 0.5, this.y + this.h, 6);
      this.bus.emit('player:land');
    }

    if (this.grounded && Math.abs(this.vx) > 45) {
      this._stepTimer -= dt;
      if (this._stepTimer <= 0) {
        this._stepTimer = 0.26;
        this.vfx.spawnDust(this.x + this.w * 0.5, this.y + this.h, 2);
        this.bus.emit('player:step');
      }
    } else {
      this._stepTimer = 0.08;
    }

    if (wallSliding && Math.random() < dt * 16) {
      this.vfx.spawnDust(this.x + (this.onWall > 0 ? this.w : 0), this.y + this.h * 0.65, 1, '#cbd5e1');
    }

    // Estado de animación resultante
    if (wallSliding) {
      if (this.state !== PLAYER_STATES.WALL_SLIDE) this.enterState(PLAYER_STATES.WALL_SLIDE);
    } else if (!this.grounded) {
      if (this.vy < 0 && this.state !== PLAYER_STATES.JUMP) this.enterState(PLAYER_STATES.JUMP);
      else if (this.vy >= 0 && this.state !== PLAYER_STATES.FALL) this.enterState(PLAYER_STATES.FALL);
    } else if (Math.abs(this.vx) > 12) {
      if (this.state !== PLAYER_STATES.RUN) this.enterState(PLAYER_STATES.RUN);
    } else if (this.state !== PLAYER_STATES.IDLE) {
      this.enterState(PLAYER_STATES.IDLE);
    }

    this.animator.update(dt);
  }

  hasNearbyWorldObject(room, enemies = null) {
    if (!room) return false;
    if (enemies && this.findExecutableEnemy?.(enemies)) return true;
    const cx = this.x + this.w * 0.5;
    const cy = this.y + this.h * 0.5;
    for (const a of room.altars || []) {
      const isConsumed = (a.kind === 'blood' || (a.kind === 'bonfire' && !a.isPrieDieu && !room.isSafe)) && a.used;
      if (!isConsumed && Math.hypot(a.x - cx, a.y - 10 - cy) < 28) return true;
    }
    for (const c of room.chests || []) {
      if (!c.opened && Math.hypot(c.x - cx, c.y - 10 - cy) < 28) return true;
    }
    for (const tr of room.trials || []) {
      if (!tr.completed && !tr.active && Math.hypot(tr.x - cx, tr.y - 14 - cy) < 30) return true;
    }
    for (const s of room.shrines || []) {
      if (!s.collected && Math.hypot(s.x - cx, s.y - 12 - cy) < 30) return true;
    }
    for (const g of room.gates || []) {
      if (!g.open) {
        const gx0 = (typeof g.col === 'number' ? g.col : g.colStart) * 16;
        const gx1 = ((typeof g.col === 'number' ? (g.colEnd ?? g.col) : g.colEnd) + 1) * 16;
        const gy0 = (typeof g.row === 'number' ? g.row : g.rowStart) * 16;
        const gy1 = ((typeof g.row === 'number' ? (g.rowEnd ?? g.row) : g.rowEnd) + 1) * 16;
        const nearX = Math.max(gx0, Math.min(cx, gx1));
        const nearY = Math.max(gy0, Math.min(cy, gy1));
        if (Math.hypot(nearX - cx, nearY - cy) <= 42) return true;
      }
    }
    if (room.door && Math.hypot(room.door.x - cx, room.door.y - 20 - cy) < 30) return true;
    if (room.secondaryDoor && Math.hypot(room.secondaryDoor.x - cx, room.secondaryDoor.y - 20 - cy) < 30) return true;
    if (room.npc && Math.hypot(room.npc.x - cx, room.npc.y - 16 - cy) < 32) return true;
    if (room.merchant && Math.hypot(room.merchant.x - cx, room.merchant.y - 16 - cy) < 32) return true;
    for (const p of room.props || []) {
      if (p.kind === 'anvil' && Math.hypot(p.x - cx, p.y - 12 - cy) < 30) return true;
    }
    return false;
  }

  draw(ctx, camX, camY, lightingPass = null) {
    const cx = this.x + this.w * 0.5 - camX;
    const fy = this.y + this.h - camY;

    // Sombra de contacto nítida sobre suelo
    if (this.grounded) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillRect(Math.round(cx - 7), Math.round(fy - 1), 14, 2);
    }

    // Aura dorada de Parry o carmesí de Hipercarga / Fuego del Crisol
    if (this.isParrying()) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(Math.round(cx + this.facing * 4), Math.round(fy - 16), 15, -Math.PI * 0.55, Math.PI * 0.55, this.facing < 0);
      ctx.stroke();
    } else if (this.hyperchargeTimer > 0) {
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(Math.round(cx), Math.round(fy - 15), 14, 0, Math.PI * 2);
      ctx.stroke();
    } else if (this.fireBuffTimer > 0 && this.weaponStyle === 'crimson_scythe') {
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.75)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(Math.round(cx - 9), Math.round(fy - 29), 18, 28);
    }

    const invulnAlpha = this.invulnTimer > 0
      ? (Math.floor(this.invulnTimer * 24) % 2 === 0 ? 0.48 : 0.92)
      : 1;
    ctx.save();
    ctx.globalAlpha *= invulnAlpha;
    this.animator.draw(ctx, cx, fy, this.facing);
    ctx.restore();

    if (lightingPass) {
      const lCol = this.isParrying() ? '#fde047' : this.hyperchargeTimer > 0 ? '#f43f5e' : (this.fireBuffTimer > 0 ? '#fb923c' : '#ffedd5');
      const lInt = this.isParrying() || this.hyperchargeTimer > 0 ? 0.92 : 0.65;
      lightingPass.addLight(cx, fy - 18, 88, lCol, lInt);
    }
  }
}
