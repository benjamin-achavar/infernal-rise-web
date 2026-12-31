import { EventBus } from './core/EventBus.js';
import { GameLoop } from './core/GameLoop.js';
import { InputManager } from './core/InputManager.js';
import { PACT_DEFINITIONS, SaveManager } from './core/SaveManager.js';
import { AssetLoader } from './assets/AssetLoader.js';
import { SpriteAnimator } from './assets/SpriteAnimator.js';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, PixelRenderer } from './render/PixelRenderer.js';
import { LightingPass } from './render/LightingPass.js';
import { ParallaxBackdrop } from './render/ParallaxBackdrop.js';
import { TilemapRenderer } from './render/TilemapRenderer.js';
import { VFXPool } from './render/VFXPool.js';
import { Camera2D } from './world/Camera2D.js';
import { ROOM_TEMPLATES } from './world/RoomCatalog.js';
import { RunDirector } from './world/RunDirector.js';
import { QuestManager } from './world/QuestManager.js';
import { CombatEngine } from './combat/CombatEngine.js';
import { ACHIEVEMENT_DEFS, ARCHETYPE_DEFS, RUN_ABILITY_DEFS } from './combat/RelicCatalog.js';
import { PlayerFSM } from './entities/PlayerFSM.js';
import { ENEMY_DEFS, EnemyEntity } from './entities/EnemyAI.js';
import { BossActor } from './entities/BossDirector.js';
import { AudioEngine } from './audio/AudioEngine.js';
import { HudController } from './ui/HudCanvas.js';
import { SanctuaryUI } from './ui/SanctuaryUI.js';
import { MenuUI } from './ui/MenuUI.js';

export class InfernalRiseGame {
  constructor() {
    this.bus = new EventBus();
    this.save = new SaveManager();
    this.input = new InputManager(this.save.data.settings.bindings);
    this.canvas = document.getElementById('game-canvas');
    this.renderer = new PixelRenderer(this.canvas);
    this.renderer.shakeScale = this.save.data.settings.screenShake ?? 1.0;

    this.lighting = new LightingPass();
    this.parallax = new ParallaxBackdrop();
    this.tilemapRenderer = new TilemapRenderer();
    this.vfx = new VFXPool();
    this.camera = new Camera2D();
    this.assets = new AssetLoader();
    this.runDirector = new RunDirector();
    this.questManager = new QuestManager();
    this.audio = new AudioEngine(this.save.data.settings);
    this.hud = new HudController();

    this.state = 'LOADING'; // LOADING | MENU | PLAYING | PAUSED | MODAL
    this.player = null;
    this.enemies = [];
    this.boss = null;
    this.merchantAnimator = null;
    this.ngPlusActive = false;
    this.runStats = { parries: 0, elitesSlain: 0, tookBossDamage: false, achievementsUnlocked: [] };
    this.activeTrial = null;
    this.lastSafePos = { x: 48, y: 48 };
    this.ambientTimer = 0;
    this.bannerTimer = 0;
    this.bannerText = '';
    this.deathTimer = 0;
    this.summaryShown = false;
    this.fadeAlpha = 0;
    this.roomTransitionCooldown = 0;
    this.activePrompt = '';

    this.loop = new GameLoop(
      (dt) => this.update(dt),
      (_alpha, realDt) => this.render(realDt)
    );
    this.combat = new CombatEngine(this.bus, this.vfx, this.renderer, this.loop);

    this.sanctuaryUI = new SanctuaryUI(this.save, () => {
      this.syncPlayerRunState();
      if (this.state === 'MODAL') {
        this.state = 'PLAYING';
        this.audio.setPaused(false);
      }
    });

    this.menuUI = new MenuUI(this.save, this.input, this.audio, {
      onContinueRun: () => this.continueSavedRun(),
      onEnterSanctuary: () => this.enterSanctuary(),
      onStartRun: () => this.startRun(),
      onCycleArchetype: () => this.cycleArchetype(),
      onStartBossRush: () => this.startBossRush(),
      onToggleNgPlus: () => {
        this.ngPlusActive = !this.ngPlusActive;
      },
      isNgPlusEnabled: () => this.ngPlusActive,
      onResume: () => this.togglePause(false),
      onMap: () => this.openWorldMap(),
      onJournal: () => this.openQuestJournal(),
      onReturnSanctuary: () => (this.runDirector.mode === 'run' ? this.returnToSanctuaryPreserveRun() : this.enterSanctuary()),
      onMainMenu: () => this.returnToMenu(),
      onSettingsChanged: () => {
        this.renderer.shakeScale = this.save.data.settings.screenShake ?? 1.0;
      }
    });

    this.bindBusEvents();
  }

  syncPlayerRunState() {
    if (!this.player || this.runDirector.mode === 'sanctuary') return;
    if (typeof this.player.exportRunState === 'function') {
      this.runDirector.setRunState(this.player.exportRunState());
      this.autoSaveActiveRun();
    }
  }

  autoSaveActiveRun() {
    if (this.runDirector.mode !== 'run' || !this.player || this.player.dead) return;
    this.save.saveActiveRun({
      runDirectorSnapshot: this.runDirector.exportSnapshot(),
      questSnapshot: this.questManager.exportSnapshot(),
      runStats: { ...this.runStats },
      ngPlusActive: this.ngPlusActive
    });
  }

  cycleArchetype() {
    const order = ['penitent', 'executioner', 'shadow'];
    const cur = this.save.data.archetypeId || 'penitent';
    const nextId = order[(order.indexOf(cur) + 1) % order.length];
    const arch = ARCHETYPE_DEFS[nextId] || ARCHETYPE_DEFS.penitent;
    this.save.setArchetype(arch.id);
    this.save.setWeaponStyle(arch.weaponStyle);
    this.save.setSubweapon(arch.subweapon);
    if (this.state === 'MENU' && this.runDirector.currentRoom) {
      const sp = this.runDirector.currentRoom.spawn;
      this.player = new PlayerFSM(sp.x, sp.y, this.assets.player, this.save.data, this.bus, this.vfx);
    }
    this.audio.playPickup?.();
    return arch;
  }

  continueSavedRun() {
    if (!this.save.hasActiveRun()) {
      this.startRun();
      return false;
    }
    this.audio.resume();
    this._prepareScreenTransition();
    this.hud.setVisible(true);
    const snap = this.save.data.activeRun;
    this.ngPlusActive = Boolean(snap.ngPlusActive);
    this.runStats = {
      parries: snap.runStats?.parries || 0,
      elitesSlain: snap.runStats?.elitesSlain || 0,
      tookBossDamage: Boolean(snap.runStats?.tookBossDamage),
      achievementsUnlocked: Array.isArray(snap.runStats?.achievementsUnlocked) ? [...snap.runStats.achievementsUnlocked] : []
    };
    this.questManager.importSnapshot(snap.questSnapshot);
    this.player = null;
    const room = this.runDirector.importSnapshot(snap.runDirectorSnapshot);
    if (!room) {
      this.save.clearActiveRun();
      this.startRun();
      return false;
    }
    this.setupRoom(room, false, snap.runDirectorSnapshot.entryKey || 'default');
    this.state = 'PLAYING';
    this.audio.setPaused(false);
    this.hud.pushToast('ASCENSIÓN REANUDADA', room.title, '#fbbf24', 3.0);
    return true;
  }

  onTalentPurchasedInRun(talentId) {
    if (this.player && this.runDirector.mode !== 'sanctuary') {
      this.player.applyTalentPurchase?.(talentId);
      this.syncPlayerRunState();
    }
  }

  getFastTravelRoomIds() {
    const set = new Set(this.runDirector.discoveredBonfires || []);
    if (this.runDirector.mode === 'run') set.add('sanctuary');
    if (this.runDirector.currentRoom?.altars?.some((a) => a.kind === 'bonfire')) {
      set.add(this.runDirector.currentRoom.id);
    }
    return Array.from(set);
  }

  respawnCommonEnemiesWithUI() {
    this.runDirector.respawnCommonEnemies();
    const room = this.runDirector.currentRoom;
    if (room && this.runDirector.mode === 'run') {
      const spawns = (room.enemySpawns || []).filter((sp) => !room.deadEnemies?.has(sp.spawnIndex));
      this.enemies = this._spawnRoomEnemyList(spawns, room.id, true);
    }
    this.audio.playBell?.();
    this.bannerBaroque = true;
    this.bannerText = 'ENEMIGOS COMUNES RENOVADOS · JEFES DERROTADOS PERMANECEN CAÍDOS';
    this.bannerTimer = 3.0;
  }

  returnToSanctuaryPreserveRun() {
    if (this.runDirector.mode !== 'run') {
      this.enterSanctuary();
      return;
    }
    this.audio.resume();
    this._prepareScreenTransition();
    this.hud.setVisible(true);
    if (this.player) {
      this.player.dead = false;
      this.player.hp = this.player.maxHp;
      this.player.mana = this.player.maxMana;
      this.player.flasks = this.player.maxFlasks;
      this.player.vx = 0;
      this.player.vy = 0;
    }
    this.syncPlayerRunState();
    const room = this.runDirector.returnToSanctuaryDuringRun();
    this.setupRoom(room, false, 'default');
    const bAlt = (room.altars || []).find((a) => a.kind === 'bonfire');
    if (bAlt && this.player) {
      this.player.x = bAlt.x - this.player.w * 0.5;
      this.player.y = bAlt.y - this.player.h;
      this.camera.snapTo(this.player.x, this.player.y, room.width, room.height);
    }
    this.state = 'PLAYING';
    this.audio.setPaused(false);
    this.audio.setTrack('sanctuary');
    this.bannerBaroque = true;
    this.bannerText = 'SANTUARIO DEL DESPERTAR · PROGRESO DE RUN CONSERVADO';
    this.bannerTimer = 3.0;
  }

  respawnAfterDeathPreserveRun() {
    if (this.runDirector.mode !== 'run') {
      this.enterSanctuary();
      return;
    }
    this.audio.resume();
    this._prepareScreenTransition();
    this.hud.setVisible(true);
    if (this.player) {
      this.player.dead = false;
      this.player.hp = this.player.maxHp;
      this.player.mana = this.player.maxMana;
      this.player.flasks = this.player.maxFlasks;
      this.player.vx = 0;
      this.player.vy = 0;
    }
    this.syncPlayerRunState();
    const room = this.runDirector.respawnAtLastSanctuary();
    this.setupRoom(room, false, 'default');
    const bAlt = (room.altars || []).find((a) => a.kind === 'bonfire');
    if (bAlt && this.player) {
      this.player.x = bAlt.x - this.player.w * 0.5;
      this.player.y = bAlt.y - this.player.h;
      this.camera.snapTo(this.player.x, this.player.y, room.width, room.height);
    }
    this.state = 'PLAYING';
    this.audio.setPaused(false);
    this.audio.playHeal?.();
    this.vfx.spawnSparks(this.player.x + 8, this.player.y + 8, 20, '#fbbf24', 130);
    this.bannerBaroque = true;
    this.bannerText = 'DESPIERTAS EN EL RECLINATORIO · TU PENITENCIA CONTINÚA';
    this.bannerTimer = 3.2;
  }

  openQuestJournal() {
    if (!this.player || this.state === 'MENU' || this.state === 'LOADING') return;
    this.menuUI.showPause(false);
    this.input.resetAll();
    this.state = 'MODAL';
    this.audio.setPaused(true);
    this.sanctuaryUI.openQuestJournal(this.questManager, this.player, this);
  }

  openWorldMap() {
    if (!this.player || this.state === 'MENU' || this.state === 'LOADING') return;
    this.menuUI.showPause(false);
    this.input.resetAll();
    this.state = 'MODAL';
    this.audio.setPaused(true);
    this.sanctuaryUI.openWorldMapModal(this.runDirector, this.player, this);
  }

  _getEnemyStatMultipliers() {
    const pacts = this.save.data.pacts;
    const ngStatMult = this.runDirector.ngPlusLevel > 0 ? 1.5 : 1.0;
    const ngSpeedMult = this.runDirector.ngPlusLevel > 0 ? 1.15 : 1.0;
    return {
      ironMult: (1 + (pacts.ironFoes || 0) * 0.25) * ngStatMult,
      speedMult: (1 + (pacts.relentless || 0) * 0.15) * ngSpeedMult
    };
  }

  _spawnRoomEnemyList(spawns, roomId, allowElites = true) {
    const { ironMult, speedMult } = this._getEnemyStatMultipliers();
    const canElite = allowElites && this.runDirector.mode === 'run' && roomId !== 'abyss_entry' && !ROOM_TEMPLATES[roomId]?.isSafe;
    const eliteMod = this.runDirector.ngPlusLevel > 0 ? 3 : 6;
    const affixes = ['frenzy', 'bulwark', 'vampiric', 'storm'];
    return (spawns || []).map((sp, i) => {
      const clips = this.assets.enemies[sp.type] || this.assets.enemies.skeleton;
      const en = new EnemyEntity(sp.type, sp.x, sp.y, clips, ironMult, speedMult);
      en.spawnIndex = sp.spawnIndex ?? null;
      const sIdx = sp.spawnIndex ?? i;
      if (canElite && ((roomId.length * 7 + sIdx * 13) % eliteMod === 0)) {
        en.promoteToElite(affixes[(roomId.length + sIdx) % affixes.length]);
      }
      return en;
    });
  }

  _spawnTrialWave(trial, waveIdx, room) {
    const types = trial.waves?.[waveIdx] || [];
    const { ironMult, speedMult } = this._getEnemyStatMultipliers();
    const tp = this.runDirector.tilePhysics;
    const created = types.map((type, idx) => {
      const offset = (idx - (types.length - 1) * 0.5) * 44;
      const sx = Math.max(36, Math.min(room.width - 36, trial.x + offset));
      const clips = this.assets.enemies[type] || this.assets.enemies.skeleton;
      const en = new EnemyEntity(type, sx, trial.y, clips, ironMult, speedMult);
      en.spawnIndex = null;
      if (waveIdx === 1 && idx === 0) en.promoteToElite('frenzy');
      if (tp && tp.isSolidAtPixel(en.x + en.w * 0.5, en.y + en.h * 0.5)) {
        en.x = Math.max(36, Math.min(room.width - 36, trial.x - en.w * 0.5));
      }
      return en;
    });
    this.enemies.push(...created);
    this.vfx.spawnSparks(trial.x, trial.y - 16, 22, '#e11d48', 150);
  }

  claimQuestWithUI(questId) {
    const q = this.questManager?.claimQuest(questId, this.player, this, { skipRelicGrant: true });
    if (!q) return false;
    this.audio.playFanfare?.();
    this.hud?.pushToast?.('MISIÓN COMPLETADA', `${q.title} · ${q.rewardDesc}`, '#4ade80', 3.6);
    this.bannerBaroque = true;
    this.bannerText = `MISIÓN COMPLETADA · ${q.title.toUpperCase()}`;
    this.bannerTimer = 3.0;
    if (this.questManager.getAllEntries().every((e) => e.claimed || e.state?.status === 'completed')) {
      this.tryUnlockAchievement('quest_master');
    }
    let openedRelicModal = false;
    if (q.grantsRelic) {
      openedRelicModal = this.sanctuaryUI.openRelicChoice(
        this.player,
        () => {
          this.syncPlayerRunState();
          if (this.player.relics.length >= 5) {
            this.tryUnlockAchievement('relic_hoarder');
          }
        },
        this
      );
      if (!openedRelicModal) {
        this.grantSouls(90);
      } else {
        this.state = 'MODAL';
      }
    }
    this.syncPlayerRunState();
    return openedRelicModal;
  }

  tryUnlockAchievement(id) {
    const def = ACHIEVEMENT_DEFS.find((a) => a.id === id);
    if (!def) return false;
    if (this.save.unlockAchievement(def.id, def.rewardSouls)) {
      this.runStats.achievementsUnlocked.push(def);
      this.audio.playFanfare?.();
      this.hud?.pushToast?.(`LOGRO: ${def.name.toUpperCase()}`, `+${def.rewardSouls} Almas · ${def.desc}`, '#fde047', 4.0);
      this.bannerText = `LOGRO DESBLOQUEADO: ${def.name.toUpperCase()} (+${def.rewardSouls} ALMAS)`;
      this.bannerTimer = 3.2;
      return true;
    }
    return false;
  }

  bindBusEvents() {
    this.bus.on('player:swing', ({ combo }) => this.audio.playSwing(combo));
    this.bus.on('player:jump', () => this.audio.playJump());
    this.bus.on('player:step', () => this.audio.playStep?.());
    this.bus.on('player:land', () => this.audio.playLand?.());
    this.bus.on('player:dash', () => this.audio.playDash());
    this.bus.on('player:backdash', () => this.audio.playBackdash?.());
    this.bus.on('player:arcane', () => this.audio.playArcane());
    this.bus.on('player:weaponArt', () => this.audio.playWeaponArt?.());
    this.bus.on('player:chrono', () => this.audio.playChrono?.());
    this.bus.on('player:heal', () => this.audio.playHeal());
    this.bus.on('player:hurt', () => {
      if (this.player?.activeVow?.failOnDamage) {
        const lostName = this.player.activeVow.name;
        this.player.activeVow = null;
        this.hud?.pushToast?.('VOTO MALDITO ROTO', `${lostName}: recibiste daño antes de completarlo.`, '#ef4444', 3.4);
        this.syncPlayerRunState();
      }
    });
    this.bus.on('player:killStreak', ({ streak }) => {
      if (streak === 3 || streak === 6 || streak === 10) {
        const st = this.player?.getStreakInfo?.();
        if (st) {
          this.hud?.pushToast?.(`${st.label} x${streak}`, `+${Math.round(st.soulBonus * 100)}% Almas · +${Math.round(st.speedBonus * 100)}% Velocidad`, st.color, 2.5);
        }
      }
    });
    this.bus.on('player:weaponSwap', ({ weaponStyle }) => {
      this.save.setWeaponStyle(weaponStyle);
      this.syncPlayerRunState();
      this.audio.playSwing?.(2);
    });
    this.bus.on('player:subweaponSwap', ({ subweapon }) => {
      this.save.setSubweapon(subweapon);
      this.syncPlayerRunState();
      this.audio.playPickup?.();
    });
    this.bus.on('gate:opened', (gate) => {
      this.audio.playBell?.();
      this.renderer?.addShake?.(4, 0.2);
      this.bannerBaroque = true;
      this.bannerText = `SELLO QUEBRADO · ${(gate?.title || 'COMPUERTA').toUpperCase()}`;
      this.bannerTimer = 2.6;
      this.runDirector.snapshotCurrentRoom?.();
      this.tryUnlockAchievement('backtrack_seeker');
      this.syncPlayerRunState();
    });
    this.bus.on('player:damage', () => {
      this.audio.playHurt();
      if (this.boss && !this.boss.dead) {
        this.runStats.tookBossDamage = true;
      }
    });
    this.bus.on('combat:hit', ({ isCrit }) => this.audio.playHit(isCrit, this.player?.killStreak || 0));
    this.bus.on('combat:parry', () => {
      this.audio.playParry();
      this.runStats.parries++;
      if (this.runStats.parries >= 3) {
        this.tryUnlockAchievement('parry_master');
      }
    });
    this.bus.on('combat:urnBreak', () => this.audio.playHit(false));
    this.bus.on('combat:bellRing', () => this.audio.playBell?.());
    this.bus.on('combat:secretReveal', () => {
      this.audio.playBell?.();
      this.audio.playPickup?.();
      this.bannerBaroque = true;
      this.bannerText = 'PASADIZO SECRETO REVELADO';
      this.bannerTimer = 2.6;
    });
    this.bus.on('combat:execute', () => {
      this.audio.playExecute?.();
      this.bannerBaroque = true;
      this.bannerText = 'EJECUCIÓN PENITENTE · HIPERCARGA ACTIVA';
      this.bannerTimer = 2.2;
    });
    this.bus.on('combat:plungeLand', () => this.audio.playShockwave?.());

    this.bus.on('boss:phase2', () => {
      this.renderer.addShake(5.5, 0.25);
      this.renderer.addFlash('#f97316', 0.35);
      this.audio.playArcane();
      this.audio.setIntensity(1.0);
    });

    this.bus.on('boss:defeated', (boss) => {
      this.loop.setSlowMo(0.28, 0.45);
      this.renderer.addFlash('#fef08a', 0.45);
      this.renderer.addShake(6, 0.3);
      this.audio.playExecute?.();
      this.audio.playFanfare?.();
      const bossKey = boss.bossId || boss.type;
      this.save.markCodex(bossKey);
      this.save.recordBossSlain();

      if (this.player) {
        this.player.rerollDice = (this.player.rerollDice || 0) + 1;
        this.hud?.pushToast?.(`${boss.name.toUpperCase()} ABATIDO`, '+1 Dado de Ceniza · Almas multiplicadas', '#fbbf24', 3.6);
      }

      this.tryUnlockAchievement('first_boss');
      if (!this.runStats.tookBossDamage) {
        this.tryUnlockAchievement('flawless_boss');
      }
      if (bossKey === 'minotaur') {
        this.tryUnlockAchievement('minotaur_slayer');
      }
      if (bossKey === 'eclipse_archon') {
        this.tryUnlockAchievement('eclipse_slayer');
      }

      const room = this.runDirector.currentRoom;
      if (room) {
        room.locked = false;
        room.bossDefeated = true;
        if (this.runDirector.mode === 'run') {
          this.runDirector.discoveredBonfires.add(room.id);
        }
        const styleMul = 1 + (this.player?.getStyleInfo?.().soulBonus || 0);
        const ngMul = this.runDirector.ngPlusLevel > 0 ? 1.4 : 1.0;
        const totalSouls = Math.round(boss.souls * this.save.getSoulMultiplier() * styleMul * ngMul);
        this.grantSouls(totalSouls);
        this.vfx.spawnSparks(boss.x + boss.w * 0.5, boss.y + boss.h * 0.5, 28, '#fbbf24', 190);
        this.bannerBaroque = true;
        if (!room.isFinalBoss) {
          let chestX = Math.max(96, Math.min(room.width - 112, Math.round(boss.x + boss.w * 0.5)));
          const chestCol = Math.floor(chestX / 16);
          if (this.runDirector.tilePhysics && !this.runDirector.tilePhysics.isSolidTile(chestCol, room.rows - 1)) {
            chestX = Math.round(room.width * 0.5);
          }
          const chestY = (room.rows - 1) * 16;
          this.runDirector.addDynamicChest({ x: chestX, y: chestY, opened: false });
          this.bannerText = `PENITENCIA CUMPLIDA · ${boss.name.toUpperCase()} ABATIDO`;
        } else {
          this.bannerText = `REQUIEM AETERNAM · ${boss.name.toUpperCase()} CONQUISTADO`;
        }
        this.bannerTimer = 4.0;
        this.runDirector.snapshotCurrentRoom?.();
      }
      if (this.player && !this.player.dead) {
        const heal = Math.round(this.player.maxHp * 0.35);
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
      }
      this.syncPlayerRunState();
    });
  }

  grantSouls(amount) {
    this.save.data.souls += amount;
    this.runDirector.runSouls += amount;
    this.save.save();
  }

  grantRandomRelicOrSouls(fallbackSouls = 60) {
    if (!this.player) return;
    if (!this.sanctuaryUI.openRelicChoice(this.player, () => {
      this.syncPlayerRunState();
      if (this.player.relics.length >= 5) {
        this.tryUnlockAchievement('relic_hoarder');
      }
    }, this)) {
      this.grantSouls(fallbackSouls);
    } else {
      this.state = 'MODAL';
    }
  }

  async boot() {
    this.input.attach(window, this.canvas);
    window.addEventListener('resize', () => this.renderer.resize());
    window.addEventListener('blur', () => {
      if (this.state === 'PLAYING') this.togglePause(true);
    });
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && this.state === 'PLAYING') this.togglePause(true);
      });
    }
    window.addEventListener('pointerdown', () => this.audio.resume(), { once: true });
    window.addEventListener('keydown', () => this.audio.resume(), { once: true });

    const loadBar = document.getElementById('loading-fill');
    const loadLabel = document.getElementById('loading-label');
    await this.assets.loadAll((pct, text) => {
      if (loadBar) loadBar.style.width = `${pct}%`;
      if (loadLabel) loadLabel.textContent = text;
    });

    document.getElementById('loading-screen')?.classList.add('hidden');
    this.returnToMenu();
    this.loop.start();
  }

  returnToMenu() {
    if (this.runDirector?.mode === 'run' && this.player && !this.player.dead) {
      this.syncPlayerRunState();
    }
    this.state = 'MENU';
    this.menuUI.closeSubModals?.();
    this.sanctuaryUI.modal?.classList.add('hidden');
    this.input.cancelCapture?.();
    this.input.resetAll?.();
    this.bannerTimer = 0;
    this.bannerText = '';
    this.activePrompt = '';
    this.deathTimer = 0;
    this.summaryShown = false;
    this.fadeAlpha = 0;
    this.menuUI.showPause(false);
    this.menuUI.showMainMenu(true);
    this.hud.setVisible(false);
    this.audio.setPaused(false);
    this.audio.setTrack('menu');

    // Cargar el Santuario de fondo para vista panorámica viva del menú
    const room = this.runDirector.enterSanctuary();
    this.vfx.clearRoom();
    this.combat.clearRoom();
    this.enemies = [];
    this.boss = null;
    this.merchantAnimator = null;
    this.player = new PlayerFSM(room.spawn.x, room.spawn.y, this.assets.player, this.save.data, this.bus, this.vfx);
    this.camera.snapTo(room.width * 0.5, room.height * 0.55, room.width, room.height);
  }

  _prepareScreenTransition() {
    this.menuUI.closeSubModals?.();
    this.sanctuaryUI.modal?.classList.add('hidden');
    this.input.cancelCapture?.();
    this.input.resetAll?.();
    this.menuUI.showMainMenu(false);
    this.menuUI.showPause(false);
  }

  enterSanctuary() {
    this.audio.resume();
    this._prepareScreenTransition();
    this.hud.setVisible(true);
    this.save.clearActiveRun();
    this.questManager.resetRun();
    const room = this.runDirector.enterSanctuary();
    this.setupRoom(room, true);
    this.state = 'PLAYING';
    this.audio.setPaused(false);
    this.audio.setTrack('sanctuary');
  }

  startRun() {
    this.audio.resume();
    this._prepareScreenTransition();
    this.hud.setVisible(true);
    this.save.data.runs++;
    this.save.clearActiveRun();
    this.questManager.resetRun();
    this.runStats = { parries: 0, elitesSlain: 0, tookBossDamage: false, achievementsUnlocked: [] };
    const ngLvl = (this.ngPlusActive && (this.save.data.victories > 0 || this.save.data.ngPlusUnlocked)) ? 1 : 0;
    const room = this.runDirector.startNewRun(ngLvl);
    this.setupRoom(room, true);
    this.state = 'PLAYING';
    this.audio.setPaused(false);
  }

  startBossRush() {
    this.audio.resume();
    this._prepareScreenTransition();
    this.hud.setVisible(true);
    this.save.data.runs++;
    this.save.clearActiveRun();
    this.questManager.resetRun();
    this.runStats = { parries: 0, elitesSlain: 0, tookBossDamage: false, achievementsUnlocked: [] };
    const ngLvl = (this.ngPlusActive && (this.save.data.victories > 0 || this.save.data.ngPlusUnlocked)) ? 1 : 0;
    const room = this.runDirector.startBossRush(ngLvl);
    this.setupRoom(room, true);
    this.state = 'PLAYING';
    this.audio.setPaused(false);
  }

  setupRoom(room, resetPlayerStats = false, entryKey = null, preservedMotion = null) {
    this.vfx.clearRoom();
    this.combat.clearRoom();
    this.activeTrial = null;
    this.deathTimer = 0;
    this.summaryShown = false;
    this.fadeAlpha = 0.65;
    this.roomTransitionCooldown = 0.25;
    this.bannerBaroque = false;
    this.bannerText = room.title;
    this.bannerTimer = 2.6;

    const savedRunState = !resetPlayerStats
      ? (this.player?.exportRunState?.() || this.runDirector.getRunState())
      : null;

    const resolvedKey = entryKey || this.runDirector.entryKey || 'default';
    const entry = room.entries?.[resolvedKey] || room.entries?.default || room.spawn;

    this.player = new PlayerFSM(entry.x, entry.y, this.assets.player, this.save.data, this.bus, this.vfx);
    this.player.canCrossExits = true;
    if (entry.facing) this.player.facing = entry.facing;
    if (!resetPlayerStats) {
      if (savedRunState && typeof this.player.applyRunState === 'function') {
        this.player.applyRunState(savedRunState);
      }
      if (preservedMotion) {
        this.player.vx = preservedMotion.vx * 0.65;
        this.player.vy = preservedMotion.vy * 0.5;
      }
      this.player.invulnTimer = Math.max(this.player.invulnTimer || 0, 0.45);
    }
    this.syncPlayerRunState();

    if (this.runDirector.mode === 'run') {
      if (this.runDirector.visitedRooms.size >= 24) {
        this.tryUnlockAchievement('cartographer');
      }
      const readyFromRoom = this.questManager.onRoomEntered(room.id);
      if (readyFromRoom.length) {
        this.bannerBaroque = true;
        this.bannerText = `MISIÓN LISTA · ${readyFromRoom[0].title.toUpperCase()} [M]`;
        this.bannerTimer = 3.0;
      }
    }

    this.lastSafePos = { x: this.player.x, y: this.player.y };

    const { ironMult, speedMult } = this._getEnemyStatMultipliers();
    const spawns = (room.enemySpawns || []).filter((sp) => !room.deadEnemies?.has(sp.spawnIndex));
    this.enemies = this._spawnRoomEnemyList(spawns, room.id, true);

    if (room.merchant && this.assets.enemies.merchant) {
      this.merchantAnimator = new SpriteAnimator(this.assets.enemies.merchant);
      this.merchantAnimator.play('idle');
    } else {
      this.merchantAnimator = null;
    }

    if (room.bossSpawn && !room.bossDefeated) {
      this.runStats.tookBossDamage = false;
      const bClips = this.assets.bosses[room.bossSpawn.bossId] || this.assets.bosses.demon_slime;
      this.boss = new BossActor(room.bossSpawn.bossId, room.bossSpawn.x, room.bossSpawn.y, bClips, ironMult, speedMult, this.bus, this.vfx);
      this.audio.setTrack('boss');
    } else {
      this.boss = null;
      if (this.runDirector.mode === 'sanctuary') this.audio.setTrack('sanctuary');
      else if (room.isSafe) this.audio.setTrack('rest');
      else this.audio.setTrack(room.biome || 'combat');
    }
    this.audio.setIntensity(0);

    this.camera.snapTo(this.player.x, this.player.y, room.width, room.height);
    this.hud.update(0, this.player, this.runDirector, this.save.data.souls, this.boss, '', this.questManager.getTrackedQuestSummary());
  }

  /** Ejecuta una transición Metroidvania al cruzar el borde de una sala conectada. */
  handleEdgeExit(edgeExit) {
    if (!edgeExit || this.player?.dead) return;
    // Recoger automáticamente almas sueltas en la sala antes de salir
    const curPickups = this.runDirector.currentRoom?.pickups || [];
    for (let i = curPickups.length - 1; i >= 0; i--) {
      if (curPickups[i]?.kind === 'soul' && curPickups[i].value > 0) {
        this.grantSouls(curPickups[i].value);
        curPickups.splice(i, 1);
      }
    }
    const wasSanctuaryHub = this.runDirector.mode === 'sanctuary' && this.runDirector.currentRoom?.id === 'sanctuary';
    const prevMotion = {
      vx: Math.max(-140, Math.min(140, this.player?.vx || 0)),
      vy: Math.max(-220, Math.min(220, this.player?.vy || 0))
    };

    if (wasSanctuaryHub) {
      this.save.data.runs++;
      this.save.save();
      this.questManager.resetRun();
      this.runStats = { parries: 0, elitesSlain: 0, tookBossDamage: false, achievementsUnlocked: [] };
      const ngLvl = (this.ngPlusActive && (this.save.data.victories > 0 || this.save.data.ngPlusUnlocked)) ? 1 : 0;
      this.runDirector.ngPlusLevel = ngLvl;
    } else {
      this.syncPlayerRunState();
    }

    const res = this.runDirector.transitionByExit(edgeExit);
    if (!res) return;
    if (res.victory) {
      this.finishRun(true);
      return;
    }
    if (res.room) {
      this.audio.playDoor?.();
      this.setupRoom(res.room, false, res.entryKey, prevMotion);
    }
  }

  togglePause(forceState = null) {
    if (this.state === 'MENU' || this.state === 'LOADING' || this.state === 'MODAL') return;
    const nextPause = forceState !== null ? forceState : this.state !== 'PAUSED';
    this.state = nextPause ? 'PAUSED' : 'PLAYING';
    this.input.resetAll();
    this.menuUI.showPause(nextPause);
    this.audio.setPaused(nextPause);
  }

  finishRun(isVictory) {
    if (this.summaryShown) return;
    this.summaryShown = true;
    this.state = 'MODAL';
    this.audio.setPaused(true);

    const elapsedSec = Math.max(1, Math.round((Date.now() - this.runDirector.startTime) / 1000));
    if (isVictory) {
      this.save.data.victories++;
      this.save.data.ashes++;
      this.save.data.ngPlusUnlocked = true;
      const anyPact = Object.values(this.save.data.pacts || {}).some((v) => v > 0);
      if (anyPact) this.tryUnlockAchievement('pact_victor');
      this.save.recordVictoryTime(elapsedSec);
      this.save.clearActiveRun();
    } else {
      this.save.data.deaths++;
      if (this.runDirector.mode !== 'run') {
        this.save.clearActiveRun();
      }
    }
    this.save.save();
    const modeLabel = this.runDirector.mode === 'boss_rush'
      ? 'Boss Rush'
      : (this.runDirector.ngPlusLevel > 0 ? `Ascensión NG+${this.runDirector.ngPlusLevel}` : 'Ascensión');
    const stats = {
      stageName: this.runDirector.currentRoom?.title || 'Cumbre',
      modeLabel,
      weaponName: this.player?.weaponDef?.name || 'Hoja de Ceniza',
      kills: this.runDirector.enemiesSlain,
      parries: this.runStats.parries,
      peakStyle: this.player?.peakStyleRank || 'D',
      synergies: this.player?.getActiveSynergies?.() || [],
      achievements: this.runStats.achievementsUnlocked,
      souls: this.runDirector.runSouls,
      duration: elapsedSec
    };

    if (!isVictory && this.runDirector.mode === 'run') {
      const anchorId = this.runDirector.lastSanctuaryId || 'sanctuary';
      const sanctuaryTitle = ROOM_TEMPLATES[anchorId]?.title || 'Santuario del Despertar';
      this.sanctuaryUI.openPenitenceRespawnModal(
        stats,
        sanctuaryTitle,
        () => this.respawnAfterDeathPreserveRun(),
        () => this.enterSanctuary()
      );
      return;
    }

    this.sanctuaryUI.openRunSummary(
      isVictory,
      stats,
      () => this.enterSanctuary()
    );
  }

  update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.input.poll(dt);
    this.audio.update();
    this.renderer.updateEffects(dt);

    if (this.fadeAlpha > 0) this.fadeAlpha = Math.max(0, this.fadeAlpha - dt * 2.6);
    if (this.roomTransitionCooldown > 0) this.roomTransitionCooldown = Math.max(0, this.roomTransitionCooldown - dt);
    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);

    const room = this.runDirector.currentRoom;
    const tilePhysics = this.runDirector.tilePhysics;
    if (!room || !tilePhysics) return;

    if (this.input.justPressed('pause')) {
      if (this.menuUI.isSubModalOpen()) {
        this.menuUI.closeSubModals();
        this.input.resetAll();
      } else if (this.sanctuaryUI.isOpen()) {
        if (this.sanctuaryUI.allowEscapeClose) {
          this.sanctuaryUI.close();
          this.input.resetAll();
        }
      } else if (this.state === 'PLAYING' || this.state === 'PAUSED') {
        this.togglePause();
      }
      return;
    }

    if (this.input.justPressed('journal')) {
      if (this.sanctuaryUI.isOpen() && this.sanctuaryUI.titleEl?.textContent?.includes('DIARIO')) {
        this.sanctuaryUI.close();
        this.input.resetAll();
      } else if (this.state === 'PLAYING' || this.sanctuaryUI.isOpen()) {
        this.openQuestJournal();
      }
      return;
    }

    if (this.input.justPressed('map')) {
      if (this.sanctuaryUI.isOpen() && this.sanctuaryUI.titleEl?.textContent?.includes('MAPA')) {
        this.sanctuaryUI.close();
        this.input.resetAll();
      } else if (this.state === 'PLAYING' || this.sanctuaryUI.isOpen()) {
        this.openWorldMap();
      }
      return;
    }

    // En Menú Principal: solo partículas ambientales y animación de fondo
    if (this.state === 'MENU') {
      this.ambientTimer -= dt;
      if (this.ambientTimer <= 0) {
        this.ambientTimer = 0.11;
        this.vfx.spawnAmbientBiomeParticle(room.biome, this.camera.x, this.camera.y, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      }
      this.vfx.update(dt, tilePhysics);
      this.player?.animator.update(dt);
      return;
    }

    if (this.state !== 'PLAYING') return;

    tilePhysics.update(dt);

    // Partículas ambientales
    this.ambientTimer -= dt;
    if (this.ambientTimer <= 0) {
      this.ambientTimer = 0.09;
      this.vfx.spawnAmbientBiomeParticle(room.biome, this.camera.x, this.camera.y, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }

    // Jugador
    this.player.update(dt, this.input, room, tilePhysics, this.combat, this.enemies, this.boss);
    if (!this.player.dead && this.roomTransitionCooldown <= 0) {
      const edgeExit = tilePhysics.checkEdgeExit(this.player, room);
      if (edgeExit) {
        this.handleEdgeExit(edgeExit);
        return;
      }
    }
    this.merchantAnimator?.update(dt);
    if (this.player.grounded && !this.player.dead) {
      const haz = tilePhysics.checkHazardAt(this.player.x, this.player.y, this.player.w, this.player.h);
      if (!haz && tilePhysics.hasStableFootHold(this.player.x, this.player.y, this.player.w, this.player.h)) {
        this.lastSafePos = { x: this.player.x, y: this.player.y };
      }
    }

    // Logros y música reactiva al Estilo de Combate / Salud baja / Sinergias
    const styleInfo = this.player.getStyleInfo?.() || { rank: 'D', soulBonus: 0 };
    if (styleInfo.rank === 'INFERNAL') {
      this.tryUnlockAchievement('style_infernal');
    }
    if ((this.player.getActiveSynergies?.() || []).length > 0) {
      this.tryUnlockAchievement('synergy_weaver');
    }
    const styleBoost = (styleInfo.rank === 'S' || styleInfo.rank === 'INFERNAL') ? 0.65 : (styleInfo.rank === 'A' ? 0.35 : 0);
    const dangerBoost = (this.player.hp / Math.max(1, this.player.maxHp)) < 0.3 ? 0.5 : 0;
    this.audio.setIntensity(Math.min(1, styleBoost + dangerBoost));

    // Enemigos
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const en = this.enemies[i];
      en.update(dt, this.player, tilePhysics, this.combat, this.enemies, this.boss);
      if (en.dead && !en._rewarded) {
        en._rewarded = true;
        if (en.spawnIndex !== null && en.spawnIndex !== undefined) {
          this.runDirector.markEnemyDead(en.spawnIndex);
        }
        this.runDirector.enemiesSlain++;
        const streak = this.player.registerKill?.() || 0;
        this.save.recordKill?.(streak);
        if (en.isElite) {
          this.runStats.elitesSlain = (this.runStats.elitesSlain || 0) + 1;
          if (this.runStats.elitesSlain >= 5) this.tryUnlockAchievement('elite_hunter');
          room.pickups.push({
            x: en.x + en.w * 0.5,
            y: en.y + en.h * 0.5,
            vx: 0,
            vy: -120,
            kind: 'heal',
            value: 18
          });
        }
        this.save.markCodex(en.type);
        const readyAfterKill = this.questManager.onEnemyKilled(room.biome);
        if (readyAfterKill.length) {
          this.hud?.pushToast?.('MISIÓN LISTA', `${readyAfterKill[0].title} · Abre [M] o entrega en Reclinatorio`, '#fbbf24', 3.4);
          this.bannerBaroque = true;
          this.bannerText = `MISIÓN LISTA · ${readyAfterKill[0].title.toUpperCase()} [M]`;
          this.bannerTimer = 3.0;
        }
        if (this.player.activeVow) {
          const vow = this.player.activeVow;
          vow.kills = (vow.kills || 0) + 1;
          if (vow.kills >= vow.targetKills) {
            this.player.activeVow = null;
            this.grantSouls(vow.rewardSouls || 200);
            this.player.rerollDice = (this.player.rerollDice || 0) + (vow.rewardDice || 1);
            this.audio.playFanfare?.();
            this.hud?.pushToast?.(`VOTO CUMPLIDO: ${vow.name.toUpperCase()}`, `+${vow.rewardSouls} Almas · +${vow.rewardDice} Dado(s) de Ceniza`, '#fde047', 4.0);
            if (vow.grantsRelic) {
              this.grantRandomRelicOrSouls(90);
            }
            this.syncPlayerRunState();
          }
        }
        if (Object.keys(ENEMY_DEFS).filter((k) => (this.save.data.codexSeen || []).includes(k)).length >= 8) {
          this.tryUnlockAchievement('bestiary_hunter');
        }
        const streakSoulBonus = this.player.getStreakInfo?.().soulBonus || 0;
        const styleMul = 1 + (styleInfo.soulBonus || 0) + streakSoulBonus;
        const sVal = Math.round(en.souls * this.save.getSoulMultiplier() * styleMul);
        room.pickups.push({
          x: en.x + en.w * 0.5,
          y: en.y + en.h * 0.5,
          vx: (Math.random() - 0.5) * 45,
          vy: -110,
          kind: 'soul',
          value: sVal
        });
        if (this.player.hasRelic('blood_fang') && !this.player.dead) {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 5);
          this.player.mana = Math.min(this.player.maxMana, this.player.mana + 10);
          this.vfx.spawnDamage(this.player.x + 8, this.player.y - 6, 5, 'heal');
        }
      }
      if (en.removeFlag) this.enemies.splice(i, 1);
    }

    // Jefe
    if (this.boss) {
      this.boss.update(dt, this.player, tilePhysics, this.combat, this.enemies);
    }

    // Progresión de Obeliscos de Penitencia por oleadas
    if (this.activeTrial && this.enemies.every((e) => e.dead)) {
      const tr = this.activeTrial.trial;
      if (this.activeTrial.waveIndex + 1 < (tr.waves?.length || 1)) {
        this.activeTrial.waveIndex++;
        this._spawnTrialWave(tr, this.activeTrial.waveIndex, room);
        this.audio.playBell?.();
        this.bannerBaroque = true;
        this.bannerText = `OBELISCO · OLEADA ${this.activeTrial.waveIndex + 1}/${tr.waves.length}`;
        this.bannerTimer = 2.4;
      } else {
        tr.completed = true;
        tr.active = false;
        room.locked = false;
        this.activeTrial = null;
        this.grantSouls(150);
        this.player.rerollDice = (this.player.rerollDice || 0) + 1;
        this.runDirector.addDynamicChest({ x: tr.x, y: tr.y, opened: false });
        this.runDirector.snapshotCurrentRoom();
        this.tryUnlockAchievement('trial_conqueror');
        this.audio.playExecute?.();
        this.audio.playFanfare?.();
        this.hud?.pushToast?.(`${tr.title.toUpperCase()} SUPERADO`, '+150 Almas · +1 Dado de Ceniza · Relicario', '#fbbf24', 3.6);
        this.bannerBaroque = true;
        this.bannerText = `${tr.title.toUpperCase()} SUPERADO · RELICARIO CONSAGRADO`;
        this.bannerTimer = 3.4;
      }
    }

    // Proyectiles, Subarmas, Sierras y Fuegos Sagrados
    this.combat.sawClock = this.loop.elapsed;
    this.combat.update(dt, this.player, room, this.enemies, this.boss, tilePhysics);

    // Peligros de entorno (pinchos y lava)
    if (!this.player.dead && this.player.invulnTimer <= 0) {
      const hazard = tilePhysics.checkHazardAt(this.player.x, this.player.y, this.player.w, this.player.h);
      if (hazard) {
        const pactEmberMult = 1 + (this.save.data.pacts.emberTide || 0) * 0.25;
        this.combat.hurtPlayer(this.player, Math.round((hazard === 'lava' ? 24 : 16) * pactEmberMult), -this.player.facing);
        if (hazard === 'lava' && !this.player.dead) {
          this.player.x = this.lastSafePos.x;
          this.player.y = this.lastSafePos.y;
          this.player.vx = 0;
          this.player.vy = 0;
          this.player.enterState('IDLE');
        }
      }
    }

    // Recogida de Almas y Orbes de curación
    const px = this.player.x + this.player.w * 0.5;
    const py = this.player.y + this.player.h * 0.5;
    for (let i = room.pickups.length - 1; i >= 0; i--) {
      const o = room.pickups[i];
      o.vy += 420 * dt;
      o.x += (o.vx || 0) * dt;
      o.y += o.vy * dt;
      if (o.y > room.height + 16) {
        if (o.kind === 'soul') this.grantSouls(o.value);
        room.pickups.splice(i, 1);
        continue;
      }
      if (tilePhysics.isSolidAtPixel(o.x, o.y + 3)) {
        o.y = Math.floor((o.y + 3) / 16) * 16 - 3;
        o.vy = 0;
        o.vx *= 0.7;
      }
      const dist = Math.hypot(px - o.x, py - o.y);
      if (dist < 108) {
        o.x += (px - o.x) * Math.min(1, dt * 14);
        o.y += (py - o.y) * Math.min(1, dt * 14);
      }
      if (dist < 14) {
        if (o.kind === 'soul') {
          this.grantSouls(o.value);
          this.audio.playPickup();
        } else if (o.kind === 'mana') {
          this.player.mana = Math.min(this.player.maxMana, this.player.mana + o.value);
          this.vfx.spawnDamage(px, py - 8, o.value, 'arcane');
          this.audio.playPickup();
        } else if (o.kind === 'heal') {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + o.value);
          this.vfx.spawnDamage(px, py - 8, o.value, 'heal');
          this.audio.playHeal();
        }
        room.pickups.splice(i, 1);
      }
    }

    // Interacciones contextuales en sala
    this.handleRoomInteractions(room);

    // Derrota del jugador
    if (this.player.dead) {
      this.deathTimer += dt;
      if (this.deathTimer >= 1.15) {
        this.finishRun(false);
      }
    }

    this.vfx.update(dt, tilePhysics);
    this.camera.follow(px, py, this.player.facing, room.width, room.height, dt, this.player.cameraPeekY || 0, this.boss);
    this.hud.update(dt, this.player, this.runDirector, this.save.data.souls, this.boss, this.activePrompt, this.questManager.getTrackedQuestSummary(), { showTimer: this.save.data.settings.showTimer !== false });
  }

  teleportViaBonfire(targetRoomId) {
    this.syncPlayerRunState();
    const res = this.runDirector.teleportToBonfire(targetRoomId);
    if (!res?.room) return;
    this.audio.playBell?.();
    this.setupRoom(res.room, false, res.entryKey || 'default');
    const bAlt = (res.room.altars || []).find((a) => a.kind === 'bonfire');
    if (bAlt && this.player) {
      this.player.x = bAlt.x - this.player.w * 0.5;
      this.player.y = bAlt.y - this.player.h;
      this.camera.snapTo(this.player.x, this.player.y, res.room.width, res.room.height);
    }
  }

  handleRoomInteractions(room) {
    this.activePrompt = '';
    if (this.player.dead) return;

    const cx = this.player.x + this.player.w * 0.5;
    const cy = this.player.y + this.player.h * 0.6;
    const pressed = this.input.justPressed('interact');

    // Prioridad absoluta en combate: Ejecución Barroca sobre enemigos aturdidos (STAGGER)
    const execTarget = this.player.findExecutableEnemy?.(this.enemies);
    if (execTarget) {
      this.activePrompt = '[E] EJECUTAR (+10 Vida · +25 Maná · Hipercarga 2.1x)';
      if (pressed) {
        this.combat.performExecution(this.player, execTarget);
        return;
      }
    }

    let bestDist = Infinity;
    let bestPrompt = '';
    let onInteract = null;

    const consider = (dist, maxDist, prompt, action) => {
      if (dist < maxDist && dist < bestDist) {
        bestDist = dist;
        bestPrompt = prompt;
        onInteract = action;
      }
    };

    for (const a of room.altars || []) {
      const d = Math.hypot(a.x - cx, a.y - 12 - cy);
      if (a.kind === 'talent') {
        consider(d, 28, '[E] Altar de Cenizas (Talentos)', () => {
          this.state = 'MODAL';
          this.input.resetAll();
          this.audio.setPaused(true);
          this.sanctuaryUI.openTalents((id) => this.onTalentPurchasedInRun(id));
        });
      } else if (a.kind === 'pact') {
        consider(d, 28, '[E] Estela de Penitencia (Dificultad)', () => {
          this.state = 'MODAL';
          this.input.resetAll();
          this.audio.setPaused(true);
          this.sanctuaryUI.openPacts();
        });
      } else if (a.kind === 'blood' && !a.used) {
        consider(d, 28, '[E] Altar de Sangre Antigua', () => {
          this.state = 'MODAL';
          this.input.resetAll();
          this.audio.setPaused(true);
          this.sanctuaryUI.openBloodAltar(this.player, this, a);
        });
      } else if (a.kind === 'bonfire') {
        if (room.id === 'sanctuary' && this.runDirector.mode === 'sanctuary') {
          consider(d, 28, '[E] Crónica de la Torre', () => {
            this.state = 'MODAL';
            this.input.resetAll();
            this.sanctuaryUI.openNpcLore('Crónica del Despertar', [
              'Kael, alterna al instante entre Sable, Guadaña del Crisol y Dagas Centella con [Tab] o [R], y cambia de Subarma Castlevania con [T].',
              'Observa el destello (!) para ejecutar Parry Dorado ([L]/[C]), quiebra la postura rival y remata con [E] EJECUTAR para ganar Hipercarga 2.1x.',
              'Usa [Ctrl]/[V] para Backdash con invulnerabilidad, [Abajo]+[Dash] en aire para Picado Sísmico, y pulsa [M] para ver Misiones y Backtracking.'
            ], { questManager: this.questManager, game: this });
          });
        } else {
          const bfRooms = this.getFastTravelRoomIds();
          const label = a.isPrieDieu
            ? (a.consecrated ? '[E] Reclinatorio · Orar y Viaje Rápido' : '[E] Consagrar Reclinatorio · Orar y Viajar')
            : (a.used ? '[E] Hoguera · Viaje Rápido y Misiones' : '[E] Hoguera · Descansar y Viaje Rápido');
          consider(d, 30, label, () => {
            this.state = 'MODAL';
            this.input.resetAll();
            this.audio.setPaused(true);
            this.sanctuaryUI.openFastTravelModal(
              bfRooms,
              room.id,
              a,
              this.player,
              this.questManager,
              this,
              () => {
                if (!a.isPrieDieu) a.used = true;
                this.runDirector.consecrateSanctuary(room.id);
                this.player.hp = this.player.maxHp;
                this.player.flasks = this.player.maxFlasks;
                this.player.mana = this.player.maxMana;
                this.syncPlayerRunState();
                this.runDirector.snapshotCurrentRoom();
                this.vfx.spawnSparks(a.x, a.y - 16, 22, '#fbbf24', 140);
                this.audio.playHeal();
                this.bannerBaroque = true;
                this.bannerText = 'RECLINATORIO CONSAGRADO · SANGRE Y MANÁ RESTAURADOS';
                this.bannerTimer = 2.6;
              },
              (targetRoomId) => this.teleportViaBonfire(targetRoomId)
            );
          });
        }
      }
    }

    for (const sh of room.shrines || []) {
      if (sh.collected) continue;
      const d = Math.hypot(sh.x - cx, sh.y - 14 - cy);
      consider(d, 30, `[E] Recoger ${sh.title}`, () => {
        sh.collected = true;
        if (sh.kind === 'ability') this.player.unlockAbility(sh.itemId);
        else if (sh.kind === 'questItem') this.player.addQuestItem(sh.itemId);
        const readyAfter = this.questManager.onItemAcquired(sh.itemId);
        this.syncPlayerRunState();
        this.runDirector.snapshotCurrentRoom();
        this.audio.playPickup?.();
        this.vfx.spawnSparks(sh.x, sh.y - 16, 22, '#38bdf8', 150);
        this.bannerBaroque = true;
        this.bannerText = `${sh.title.toUpperCase()} OBTENIDO`;
        this.bannerTimer = 2.8;
        if (readyAfter.length) {
          this.bannerText = `MISIÓN LISTA · ${readyAfter[0].title.toUpperCase()} [M]`;
        }
      });
    }

    const nearGate = this.runDirector.tilePhysics?.getNearbyClosedGate?.(this.player, 42);
    if (nearGate) {
      const reqDef = RUN_ABILITY_DEFS[nearGate.requiredAbility];
      const hasKey = this.player.hasAbility(nearGate.requiredAbility);
      consider(12, 44,
        hasKey
          ? `[E] Abrir ${nearGate.title} (${reqDef?.name || nearGate.requiredAbility})`
          : `Cerrado · Requiere: ${reqDef?.name || nearGate.requiredAbility}`,
        () => {
          if (!hasKey) {
            this.audio.playHurt?.();
            return;
          }
          nearGate.open = true;
          this.bus.emit('gate:opened', nearGate);
        }
      );
    }

    for (const c of room.chests || []) {
      if (!c.opened) {
        const d = Math.hypot(c.x - cx, c.y - 10 - cy);
        consider(d, 28, '[E] Abrir Relicario del Averno', () => {
          this.audio.playPickup();
          this.input.resetAll();
          this.state = 'MODAL';
          const opened = this.sanctuaryUI.openRelicChoice(
            this.player,
            () => {
              c.opened = true;
              this.syncPlayerRunState();
              this.runDirector.snapshotCurrentRoom();
              if (this.player.relics.length >= 5) {
                this.tryUnlockAchievement('relic_hoarder');
              }
            },
            this
          );
          if (!opened) {
            c.opened = true;
            this.grantSouls(80);
            this.syncPlayerRunState();
            this.runDirector.snapshotCurrentRoom();
            this.state = 'PLAYING';
          }
        });
      }
    }

    for (const tr of room.trials || []) {
      if (!tr.completed && !tr.active) {
        const d = Math.hypot(tr.x - cx, tr.y - 14 - cy);
        consider(d, 30, `[E] Desafiar ${tr.title} (${tr.waves?.length || 2} Oleadas · Relicario)`, () => {
          tr.active = true;
          room.locked = true;
          this.activeTrial = { room, trial: tr, waveIndex: 0 };
          this._spawnTrialWave(tr, 0, room);
          this.audio.playBell?.();
          this.bannerBaroque = true;
          this.bannerText = `${tr.title.toUpperCase()} · OLEADA 1/${tr.waves?.length || 2}`;
          this.bannerTimer = 2.6;
        });
      }
    }

    for (const p of room.props || []) {
      if (p.kind === 'anvil') {
        const d = Math.hypot(p.x - cx, p.y - 12 - cy);
        consider(d, 30, '[E] Yunque de Forja (Armas y Subarmas)', () => {
          this.state = 'MODAL';
          this.input.resetAll();
          this.audio.setPaused(true);
          this.sanctuaryUI.openWeaponModal(
            (w) => this.player?.setWeaponStyle?.(w.id),
            (sw) => this.player?.setSubweapon?.(sw.id),
            this.player,
            this
          );
        });
      }
    }

    if (room.merchant) {
      const d = Math.hypot(room.merchant.x - cx, room.merchant.y - 16 - cy);
      consider(d, 32, `[E] Comerciar con ${room.merchant.name}`, () => {
        this.state = 'MODAL';
        this.input.resetAll();
        this.audio.setPaused(true);
        this.sanctuaryUI.openMerchantModal(this.player, this);
      });
    }

    if (room.npc) {
      const d = Math.hypot(room.npc.x - cx, room.npc.y - 16 - cy);
      consider(d, 32, `[E] Hablar con ${room.npc.name}`, () => {
        this.state = 'MODAL';
        this.input.resetAll();
        this.sanctuaryUI.openNpcLore(room.npc.name, [
          'Has despertado en las raíces del Inframundo. Cada bioma guarda sellos antiguos y pasadizos hacia tesoros ocultos.',
          'Forja tu arma en el Yunque, consulta tu Diario con [M] y conserva todas tus Reliquias y Pasivas al atravesar las cámaras.',
          'Derrota a los Guardianes (y regresa tras hallar el Sello Carmesí o el Impacto del Crisol) para desvelar cada secreto.'
        ], { questManager: this.questManager, game: this });
      });
    }

    if (room.secondaryDoor) {
      const d = Math.hypot(room.secondaryDoor.x - cx, room.secondaryDoor.y - 24 - cy);
      const secPrompt = room.locked
        ? 'Sello cerrado · Derrota al Guardián de la cámara'
        : (room.secondaryDoor.label || '[E] Entrar en Cámara Oculta');
      consider(d, 30, secPrompt, () => {
        if (room.locked) return;
        this.syncPlayerRunState();
        const next = this.runDirector.advanceStage(room.secondaryDoor.targetRoomId);
        if (next) this.setupRoom(next, false);
      });
    }

    if (room.door) {
      const d = Math.hypot(room.door.x - cx, room.door.y - 24 - cy);
      const prompt = room.locked
        ? 'Sello cerrado · Derrota al Guardián de la cámara'
        : room.id === 'sanctuary'
          ? (this.runDirector.mode === 'run'
            ? '[E] Continuar Ascensión (Regresar al Foso)'
            : '[E] Iniciar Ascensión (Foso de Basalto)')
          : room.isFinalBoss
            ? '[E] Cruzar hacia el Amanecer'
            : '[E] Avanzar a la siguiente cámara';
      consider(d, 30, prompt, () => {
        if (room.locked) return;
        if (room.id === 'sanctuary') {
          if (this.runDirector.mode === 'run') {
            const rightEx = (room.exits || []).find((ex) => ex.side === 'right');
            if (rightEx) this.handleEdgeExit(rightEx);
          } else {
            this.startRun();
          }
        } else {
          this.syncPlayerRunState();
          const next = this.runDirector.advanceStage();
          if (!next) {
            this.finishRun(true);
          } else {
            this.setupRoom(next, false);
          }
        }
      });
    }

    if (bestPrompt) {
      this.activePrompt = bestPrompt;
      if (pressed && onInteract) onInteract();
      return;
    }

    if (this.player.nearGrapple) {
      this.activePrompt = '[E] Impulso con Gancho';
      return;
    }

    const bottomHatch = (room.exits || []).find((ex) => ex.side === 'bottom');
    if (bottomHatch && !room.locked) {
      const x0 = bottomHatch.colStart * 16 - 4;
      const x1 = (bottomHatch.colEnd + 1) * 16 + 4;
      if (cx >= x0 && cx <= x1 && cy >= room.height - 48) {
        this.activePrompt = '[Abajo + Espacio] Descender por la trampilla';
      }
    }
  }

  render() {
    const room = this.runDirector.currentRoom;
    const tilePhysics = this.runDirector.tilePhysics;
    if (!room || !tilePhysics) return;

    const biomeCfg = this.assets.biomes[room.biome] || {};
    const ctx = this.renderer.beginScene(biomeCfg.fogColor || '#09060c');
    const shake = this.renderer.getShakeOffset();
    const camX = Math.round(this.camera.x) + shake.x;
    const camY = Math.round(this.camera.y) + shake.y;

    this.lighting.begin(biomeCfg.ambientLight || 'rgba(12, 8, 22, 0.56)');

    this.parallax.draw(ctx, this.assets, room.biome, camX, camY);
    this.tilemapRenderer.draw(ctx, room, tilePhysics, this.assets, camX, camY, this.lighting, this.loop.elapsed);
    this.vfx.drawDecals(ctx, camX, camY);

    // NPC Vaelen en Santuario usando clip idle estilizado
    if (room.npc && this.assets.enemies.necromancer) {
      const frames = this.assets.enemies.necromancer.idle?.frames || [];
      const f = frames[Math.floor(this.loop.elapsed * 7) % Math.max(1, frames.length)];
      if (f) {
        ctx.save();
        ctx.translate(Math.round(room.npc.x - camX), Math.round(room.npc.y - camY));
        ctx.drawImage(f, -82, -115);
        ctx.restore();
        this.lighting.addLight(room.npc.x - camX, room.npc.y - camY - 22, 54, '#a855f7', 0.45);
      }
    }

    // Mercader Errante Vespera en salas de descanso
    if (room.merchant && this.merchantAnimator) {
      const mx = Math.round(room.merchant.x - camX);
      const my = Math.round(room.merchant.y - camY);
      this.merchantAnimator.draw(ctx, mx, my, -1);
      this.lighting.addLight(mx, my - 22, 56, '#f59e0b', 0.52);
    }

    for (const en of this.enemies) {
      en.draw(ctx, camX, camY, this.lighting);
    }
    if (this.boss) {
      this.boss.draw(ctx, camX, camY, this.lighting);
    }

    if (this.player) {
      this.player.draw(ctx, camX, camY, this.lighting);
    }

    this.combat.drawProjectiles(ctx, camX, camY, this.assets, this.player, this.loop.elapsed);
    this.vfx.drawForeground(ctx, camX, camY, this.assets);

    // Banner sutil o ceremonial barroco (título de sala / ejecución / Penitencia Cumplida)
    if (this.state === 'PLAYING' && this.bannerTimer > 0 && this.bannerText) {
      const alpha = Math.min(1, this.bannerTimer * 1.4);
      const isBaroque = !!this.bannerBaroque;
      const bw = isBaroque ? 380 : 280;
      const bh = isBaroque ? 28 : 22;
      const by = isBaroque ? 54 : 42;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = isBaroque ? 'rgba(18, 4, 12, 0.88)' : 'rgba(9, 6, 12, 0.72)';
      ctx.fillRect(LOGICAL_WIDTH * 0.5 - bw * 0.5, by, bw, bh);
      ctx.strokeStyle = isBaroque ? '#e11d48' : '#d4af37';
      ctx.lineWidth = isBaroque ? 2 : 1;
      ctx.strokeRect(LOGICAL_WIDTH * 0.5 - bw * 0.5, by, bw, bh);
      if (isBaroque) {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1;
        ctx.strokeRect(LOGICAL_WIDTH * 0.5 - bw * 0.5 + 3, by + 3, bw - 6, bh - 6);
      }
      ctx.fillStyle = isBaroque ? '#fef08a' : '#f8fafc';
      ctx.font = isBaroque ? 'bold 13px "Pixelify Sans", monospace' : '12px "Pixelify Sans", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.bannerText.toUpperCase(), LOGICAL_WIDTH * 0.5, by + bh * 0.5);
      ctx.restore();
    }

    // Transición suave de entrada de cámara
    if (this.fadeAlpha > 0.01) {
      ctx.fillStyle = `rgba(4, 2, 7, ${Math.min(1, this.fadeAlpha)})`;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }

    const useLight = this.save.data.settings.lighting !== false;
    this.renderer.present(this.lighting, useLight);
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('DOMContentLoaded', () => {
    const game = new InfernalRiseGame();
    window.game = game;
    game.boot().catch((err) => console.error(err));
  });
}
