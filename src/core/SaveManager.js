import { DEFAULT_BINDINGS } from './InputManager.js';

export const TALENT_DEFINITIONS = [
  { id: 'vigor', name: 'Sangre Ancestral', max: 5, baseCost: 30, scale: 1.55, desc: '+18 Salud Máxima por rango' },
  { id: 'edge', name: 'Temple de Obsidiana', max: 5, baseCost: 35, scale: 1.6, desc: '+14% Daño de hoja por rango' },
  { id: 'flasks', name: 'Relicario Carmesí', max: 3, baseCost: 75, scale: 1.9, desc: '+1 Carga de Frasco de Sangre por rango' },
  { id: 'parryWindow', name: 'Reflejo Áureo', max: 3, baseCost: 45, scale: 1.65, desc: '+30ms ventana de Parry y +25% daño de contraataque' },
  { id: 'arcana', name: 'Reserva del Abismo', max: 4, baseCost: 40, scale: 1.6, desc: '+18 Energía máxima y +15% potencia arcana' },
  { id: 'greed', name: 'Siega de Cenizas', max: 4, baseCost: 35, scale: 1.5, desc: '+18% Almas obtenidas de enemigos y urnas' }
];

export const PACT_DEFINITIONS = [
  { id: 'emberTide', name: 'Marea Abrasadora', max: 2, bonusPct: 25, desc: 'La brasa ascendente y trampas infligen +25% presión por nivel.' },
  { id: 'ironFoes', name: 'Carne de Basalto', max: 2, bonusPct: 25, desc: 'Los enemigos resisten +25% más de castigo por nivel.' },
  { id: 'relentless', name: 'Furia del Umbral', max: 2, bonusPct: 30, desc: 'Jefes y campeones ejecutan secuencias un +15% más veloces.' }
];

function createDefaultSave() {
  return {
    version: 1,
    souls: 60,
    ashes: 0,
    runs: 0,
    deaths: 0,
    victories: 0,
    bestBiome: 0,
    talents: {
      vigor: 0,
      edge: 0,
      flasks: 0,
      parryWindow: 0,
      arcana: 0,
      greed: 0
    },
    pacts: {
      emberTide: 0,
      ironFoes: 0,
      relentless: 0
    },
    codexSeen: [],
    archetypeId: 'penitent',
    weaponStyle: 'ash_blade',
    subweapon: 'kunai',
    achievements: {},
    ngPlusUnlocked: false,
    introSeen: false,
    records: {
      bestTimeSec: null,
      bestKillStreak: 0,
      totalKills: 0,
      totalBossesSlain: 0
    },
    activeRun: null,
    settings: {
      masterVol: 0.75,
      musicVol: 0.45,
      sfxVol: 0.7,
      screenShake: 1.0,
      lighting: true,
      showTimer: true,
      bindings: structuredCloneSafe(DEFAULT_BINDINGS)
    }
  };
}

function structuredCloneSafe(obj) {
  return JSON.parse(JSON.stringify(obj));
}

/**
 * Persistencia limpia con migración segura y respaldo en memoria para entornos sin DOM.
 */
export class SaveManager {
  constructor(storageKey = 'infernal_rise_reborn_v1') {
    this.storageKey = storageKey;
    this.data = this.load();
  }

  getStorage() {
    try {
      return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
    } catch {
      return null;
    }
  }

  load() {
    const defaults = createDefaultSave();
    const store = this.getStorage();
    if (!store) return defaults;
    try {
      const raw = store.getItem(this.storageKey);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return defaults;

      const safeInt = (v, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) => {
        const n = Number(v);
        if (!Number.isFinite(n)) return fallback;
        return Math.max(min, Math.min(max, Math.floor(n)));
      };
      const safeFloat = (v, fallback, min = 0, max = 1) => {
        const n = Number(v);
        if (!Number.isFinite(n)) return fallback;
        return Math.max(min, Math.min(max, n));
      };

      const talents = { ...defaults.talents };
      for (const def of TALENT_DEFINITIONS) {
        talents[def.id] = safeInt(parsed.talents?.[def.id], defaults.talents[def.id], 0, def.max);
      }
      const pacts = { ...defaults.pacts };
      for (const def of PACT_DEFINITIONS) {
        pacts[def.id] = safeInt(parsed.pacts?.[def.id], defaults.pacts[def.id], 0, def.max);
      }
      const bindings = { ...defaults.settings.bindings };
      if (parsed.settings?.bindings && typeof parsed.settings.bindings === 'object') {
        for (const action of Object.keys(defaults.settings.bindings)) {
          const val = parsed.settings.bindings[action];
          if (Array.isArray(val)) {
            const validCodes = val.filter((c) => typeof c === 'string' && c.length > 0);
            if (validCodes.length > 0) bindings[action] = validCodes;
          }
        }
      }

      const validWeapons = ['ash_blade', 'crimson_scythe', 'quicksilver_daggers', 'eclipse_greatsword'];
      const validSubweapons = ['kunai', 'axe', 'holy_fire', 'cross', 'chrono_watch'];
      const validArchetypes = ['penitent', 'executioner', 'shadow'];

      const rawBest = Number(parsed.records?.bestTimeSec);
      const activeRun = parsed.activeRun && typeof parsed.activeRun === 'object' && parsed.activeRun.runDirectorSnapshot
        ? parsed.activeRun
        : null;

      return {
        ...defaults,
        souls: safeInt(parsed.souls, defaults.souls, 0),
        ashes: safeInt(parsed.ashes, defaults.ashes, 0),
        runs: safeInt(parsed.runs, defaults.runs, 0),
        deaths: safeInt(parsed.deaths, defaults.deaths, 0),
        victories: safeInt(parsed.victories, defaults.victories, 0),
        bestBiome: safeInt(parsed.bestBiome, defaults.bestBiome, 0),
        talents,
        pacts,
        codexSeen: Array.isArray(parsed.codexSeen) ? parsed.codexSeen.filter((s) => typeof s === 'string' && s.length > 0) : [],
        archetypeId: validArchetypes.includes(parsed.archetypeId) ? parsed.archetypeId : 'penitent',
        weaponStyle: validWeapons.includes(parsed.weaponStyle) ? parsed.weaponStyle : 'ash_blade',
        subweapon: validSubweapons.includes(parsed.subweapon) ? parsed.subweapon : 'kunai',
        achievements: parsed.achievements && typeof parsed.achievements === 'object' ? { ...parsed.achievements } : {},
        ngPlusUnlocked: Boolean(parsed.ngPlusUnlocked),
        records: {
          bestTimeSec: Number.isFinite(rawBest) && rawBest > 0 ? Math.round(rawBest) : null,
          bestKillStreak: safeInt(parsed.records?.bestKillStreak, 0, 0),
          totalKills: safeInt(parsed.records?.totalKills, 0, 0),
          totalBossesSlain: safeInt(parsed.records?.totalBossesSlain, 0, 0)
        },
        activeRun,
        settings: {
          ...defaults.settings,
          masterVol: safeFloat(parsed.settings?.masterVol, defaults.settings.masterVol, 0, 1),
          musicVol: safeFloat(parsed.settings?.musicVol, defaults.settings.musicVol, 0, 1),
          sfxVol: safeFloat(parsed.settings?.sfxVol, defaults.settings.sfxVol, 0, 1),
          screenShake: safeFloat(parsed.settings?.screenShake, defaults.settings.screenShake, 0, 1.5),
          lighting: parsed.settings?.lighting !== undefined ? Boolean(parsed.settings.lighting) : defaults.settings.lighting,
          showTimer: parsed.settings?.showTimer !== undefined ? Boolean(parsed.settings.showTimer) : defaults.settings.showTimer,
          bindings
        }
      };
    } catch {
      return defaults;
    }
  }

  save() {
    const store = this.getStorage();
    if (!store) return;
    try {
      store.setItem(this.storageKey, JSON.stringify(this.data));
    } catch {
      // Ignorar cuota llena en modo privado
    }
  }

  reset() {
    const settingsCopy = structuredCloneSafe(this.data.settings);
    this.data = createDefaultSave();
    this.data.settings = settingsCopy;
    this.save();
  }

  getTalentCost(talentId) {
    const def = TALENT_DEFINITIONS.find((t) => t.id === talentId);
    if (!def) return Infinity;
    const rank = this.data.talents[talentId] || 0;
    if (rank >= def.max) return Infinity;
    return Math.round(def.baseCost * Math.pow(def.scale, rank));
  }

  buyTalent(talentId) {
    const def = TALENT_DEFINITIONS.find((t) => t.id === talentId);
    if (!def) return false;
    const rank = this.data.talents[talentId] || 0;
    const cost = this.getTalentCost(talentId);
    if (rank >= def.max || this.data.souls < cost) return false;
    this.data.souls -= cost;
    this.data.talents[talentId] = rank + 1;
    this.save();
    return true;
  }

  togglePact(pactId) {
    const def = PACT_DEFINITIONS.find((p) => p.id === pactId);
    if (!def) return 0;
    const next = ((this.data.pacts[pactId] || 0) + 1) % (def.max + 1);
    this.data.pacts[pactId] = next;
    this.save();
    return next;
  }

  getSoulMultiplier() {
    let pct = (this.data.talents.greed || 0) * 18 + (this.data.ashes || 0) * 15;
    for (const def of PACT_DEFINITIONS) {
      pct += (this.data.pacts[def.id] || 0) * def.bonusPct;
    }
    return 1 + pct / 100;
  }

  markCodex(id) {
    if (!id || this.data.codexSeen.includes(id)) return;
    this.data.codexSeen.push(id);
    this.save();
  }

  setWeaponStyle(styleId) {
    if (!styleId) return;
    this.data.weaponStyle = styleId;
    this.save();
  }

  setSubweapon(subId) {
    if (!subId) return;
    this.data.subweapon = subId;
    this.save();
  }

  unlockAchievement(id, rewardSouls = 0) {
    if (!id || this.data.achievements[id]) return false;
    this.data.achievements[id] = true;
    if (rewardSouls > 0) this.data.souls += rewardSouls;
    this.save();
    return true;
  }

  setArchetype(archetypeId) {
    if (!['penitent', 'executioner', 'shadow'].includes(archetypeId)) return;
    this.data.archetypeId = archetypeId;
    this.save();
  }

  hasActiveRun() {
    return Boolean(
      this.data.activeRun &&
      typeof this.data.activeRun === 'object' &&
      this.data.activeRun.runDirectorSnapshot?.currentRoomId
    );
  }

  saveActiveRun(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return;
    this.data.activeRun = structuredCloneSafe({ ...snapshot, savedAt: Date.now() });
    this.save();
  }

  clearActiveRun() {
    this.data.activeRun = null;
    this.save();
  }

  recordKill(streak = 0) {
    this.data.records.totalKills = (this.data.records.totalKills || 0) + 1;
    if (streak > (this.data.records.bestKillStreak || 0)) {
      this.data.records.bestKillStreak = streak;
    }
  }

  recordBossSlain() {
    this.data.records.totalBossesSlain = (this.data.records.totalBossesSlain || 0) + 1;
    this.save();
  }

  recordVictoryTime(elapsedSec) {
    if (!Number.isFinite(elapsedSec) || elapsedSec <= 0) return;
    const prev = this.data.records.bestTimeSec;
    if (!prev || elapsedSec < prev) {
      this.data.records.bestTimeSec = Math.round(elapsedSec);
    }
    this.save();
  }
}
