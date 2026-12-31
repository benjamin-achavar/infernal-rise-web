/**
 * Catálogo y gestor de Misiones del Averno durante la run.
 * Diseñado para fomentar exploración Metroidvania, caza y backtracking entre biomas.
 */
export const QUEST_DEFINITIONS = [
  {
    id: 'basalt_hunt',
    title: 'Purga del Basalto',
    giver: 'Vaelen, El Custodio',
    desc: 'Diezma las huestes del Foso de Basalto y reclama el tributo en una Hoguera, Vespera o Santuario.',
    targetKills: 8,
    targetBiome: 'abyss',
    turnInHint: 'Entrega con Vaelen, Vespera o en cualquier Hoguera',
    rewardDesc: '+140 Almas y +24 Salud Máxima permanente en la run',
    rewardSouls: 140,
    applyReward(player) {
      player.maxHp += 24;
      player.hp = Math.min(player.maxHp, player.hp + 24);
    }
  },
  {
    id: 'minotaur_debt',
    title: 'El Cuerno de Asterión',
    giver: 'Vespera, Mercader Errante',
    desc: 'Descubre el Crisol oculto en el Foso, abate a Asterión, toma el Cuerno del Crisol y vuelve con Vespera o una Hoguera.',
    requiredItem: 'minotaur_horn',
    turnInHint: 'Lleva el Cuerno del Crisol a Vespera (Sagrario) o una Hoguera',
    rewardDesc: '+1 Frasco de Sangre Máx., +160 Almas y Reliquia del Averno',
    rewardSouls: 160,
    grantsRelic: true,
    applyReward(player) {
      player.maxFlasks += 1;
      player.flasks = Math.min(player.maxFlasks, player.flasks + 1);
    }
  },
  {
    id: 'ossuary_echoes',
    title: 'Ecos del Osario',
    giver: 'Estela del Osario',
    desc: 'Consigue el Sello Carmesí en la Biblioteca (Acto III), regresa al Campanario de Catacumbas y recupera el Códice Óseo en el Relicario de los Caídos.',
    requiredItem: 'ossuary_tome',
    turnInHint: 'Entrega en la Capilla, Observatorio o con Vespera/Vaelen',
    rewardDesc: '+22% Daño de Hoja permanente, +220 Almas y Reliquia',
    rewardSouls: 220,
    grantsRelic: true,
    applyReward(player) {
      player.damageMult += 0.22;
    }
  },
  {
    id: 'citadel_purge',
    title: 'Sangre de la Ciudadela',
    giver: 'Capilla del Pacto Eterno',
    desc: 'Elimina 7 centinelas de la Ciudadela y descubre el atajo subterráneo de los Acueductos Carmesí.',
    targetKills: 7,
    targetBiome: 'citadel',
    requiredRoom: 'citadel_sewers',
    turnInHint: 'Entrega en cualquier Hoguera, Vespera o Diario [M]',
    rewardDesc: '+35 Energía Máx., +20% Potencia Arcana y +160 Almas',
    rewardSouls: 160,
    applyReward(player) {
      player.maxMana += 35;
      player.mana = Math.min(player.maxMana, player.mana + 35);
      player.arcaneMult += 0.20;
    }
  },
  {
    id: 'dawn_vigil',
    title: 'Vigilia del Alba',
    giver: 'Observatorio Astral',
    desc: 'Consigue el Emblema del Alba en la Torre del Alba y abre el Sagrario del Alba en las Agujas Glaciares antes de enfrentar el Juicio Final.',
    requiredRoom: 'summit_vault',
    requiredItem: 'dawn_crest',
    turnInHint: 'Entrega en el Observatorio o desde el Diario [M]',
    rewardDesc: '+14% Crítico, +16% Vel. Ataque, curación completa y +240 Almas',
    rewardSouls: 240,
    applyReward(player) {
      player.critChance += 0.14;
      player.attackSpeedBonus = (player.attackSpeedBonus || 0) + 0.16;
      player.hp = player.maxHp;
      player.mana = player.maxMana;
    }
  },
  {
    id: 'sunken_idol',
    title: 'El Ídolo Sumergido',
    giver: 'Cripta Sumergida',
    desc: 'Desciende bajo las catacumbas occidentales del Basalto, explora la Cripta Sumergida y recupera el Ídolo Sumergido.',
    requiredRoom: 'abyss_sunken_crypt',
    requiredItem: 'basalt_relic',
    turnInHint: 'Entrega en cualquier Reclinatorio, Vespera o Diario [M]',
    rewardDesc: '+28 Salud Máxima, +180 Almas y Reliquia extra',
    rewardSouls: 180,
    grantsRelic: true,
    applyReward(player) {
      player.maxHp += 28;
      player.hp = Math.min(player.maxHp, player.hp + 28);
    }
  },
  {
    id: 'clockwork_heart',
    title: 'Corazón Horológico',
    giver: 'Torre del Reloj Astral',
    desc: 'Escala sobre la Galería Alta de la Ciudadela hasta la Torre del Reloj Astral y obtén el Engranaje Astral.',
    requiredRoom: 'citadel_clockwork',
    requiredItem: 'astral_gear',
    turnInHint: 'Entrega en cualquier Reclinatorio o Diario [M]',
    rewardDesc: '+30 Energía Máx., +15% Potencia Arcana y +220 Almas',
    rewardSouls: 220,
    applyReward(player) {
      player.maxMana += 30;
      player.mana = Math.min(player.maxMana, player.mana + 30);
      player.arcaneMult += 0.15;
    }
  },
  {
    id: 'eclipse_requiem',
    title: 'Réquiem del Sol Negro',
    giver: 'Umbral Solar',
    desc: 'Cruza la Cumbre hacia el Sagrario del Eclipse, recoge la Esquirla de Sol Negro en el Claustro y prepárate para el Trono.',
    requiredRoom: 'eclipse_gate',
    requiredItem: 'eclipse_shard',
    turnInHint: 'Entrega en el Umbral Solar o Diario [M]',
    rewardDesc: '+20% Daño de Hoja, +1 Frasco Máx. y +320 Almas',
    rewardSouls: 320,
    applyReward(player) {
      player.damageMult += 0.20;
      player.maxFlasks += 1;
      player.flasks = Math.min(player.maxFlasks, player.flasks + 1);
    }
  }
];

export class QuestManager {
  constructor() {
    this.resetRun();
  }

  resetRun() {
    /** @type {Map<string, { id: string, status: 'locked'|'active'|'ready'|'completed', kills: number, items: Set<string>, rooms: Set<string> }>} */
    this.states = new Map();
    for (const def of QUEST_DEFINITIONS) {
      this.states.set(def.id, {
        id: def.id,
        status: def.id === 'basalt_hunt' ? 'active' : 'locked',
        kills: 0,
        items: new Set(),
        rooms: new Set()
      });
    }
    this.trackedQuestId = 'basalt_hunt';
    this.completedCount = 0;
  }

  getDefinition(id) {
    return QUEST_DEFINITIONS.find((q) => q.id === id) || null;
  }

  getState(id) {
    return this.states.get(id) || null;
  }

  unlockQuest(id, setTracked = false) {
    const st = this.states.get(id);
    if (!st || st.status !== 'locked') return false;
    st.status = 'active';
    this._evaluateState(st);
    if (setTracked || !this.trackedQuestId) {
      this.trackedQuestId = id;
    }
    return true;
  }

  setTrackedQuest(id) {
    const st = this.states.get(id);
    if (st && st.status !== 'locked') {
      this.trackedQuestId = id;
      return true;
    }
    return false;
  }

  _evaluateState(st) {
    if (!st || st.status === 'locked' || st.status === 'completed') return false;
    const def = this.getDefinition(st.id);
    if (!def) return false;

    const killOk = !def.targetKills || st.kills >= def.targetKills;
    const itemOk = !def.requiredItem || st.items.has(def.requiredItem);
    const roomOk = !def.requiredRoom || st.rooms.has(def.requiredRoom);

    if (killOk && itemOk && roomOk) {
      const becameReady = st.status !== 'ready';
      st.status = 'ready';
      return becameReady;
    }
    st.status = 'active';
    return false;
  }

  _reEvaluateAll() {
    const newlyReady = [];
    for (const st of this.states.values()) {
      if (this._evaluateState(st)) {
        newlyReady.push(this.getDefinition(st.id));
      }
    }
    return newlyReady;
  }

  onRoomEntered(roomId) {
    if (roomId === 'abyss_entry' || roomId === 'abyss_catacomb_west') {
      this.unlockQuest('basalt_hunt', true);
    }
    if (roomId === 'abyss_rest' || roomId === 'minotaur_vault' || roomId === 'minotaur_reliquary' || roomId === 'abyss_forge_wing') {
      this.unlockQuest('minotaur_debt');
    }
    if (roomId === 'abyss_sunken_crypt') {
      this.unlockQuest('sunken_idol');
    }
    if (roomId === 'necro_hall' || roomId === 'necro_bell_tower' || roomId === 'necro_sanctum' || roomId === 'necro_archives' || roomId === 'necro_ossuary_depths') {
      this.unlockQuest('ossuary_echoes');
    }
    if (roomId && roomId.startsWith('citadel_')) {
      this.unlockQuest('citadel_purge');
      if (roomId === 'citadel_clockwork') this.unlockQuest('clockwork_heart');
    }
    if (roomId && roomId.startsWith('summit_')) {
      this.unlockQuest('dawn_vigil');
    }
    if (roomId && roomId.startsWith('eclipse_')) {
      this.unlockQuest('eclipse_requiem');
    }

    for (const st of this.states.values()) {
      if (st.status !== 'completed') {
        st.rooms.add(roomId);
      }
    }
    return this._reEvaluateAll();
  }

  onEnemyKilled(biome) {
    for (const st of this.states.values()) {
      if (st.status !== 'active') continue;
      const def = this.getDefinition(st.id);
      if (def?.targetKills && (!def.targetBiome || def.targetBiome === biome)) {
        st.kills = Math.min(def.targetKills, st.kills + 1);
      }
    }
    return this._reEvaluateAll();
  }

  onItemAcquired(itemId) {
    if (!itemId) return [];
    if (itemId === 'minotaur_horn') this.unlockQuest('minotaur_debt');
    if (itemId === 'basalt_relic') this.unlockQuest('sunken_idol');
    if (itemId === 'crimson_seal' || itemId === 'ossuary_tome') this.unlockQuest('ossuary_echoes');
    if (itemId === 'astral_gear') this.unlockQuest('clockwork_heart');
    if (itemId === 'dawn_crest') this.unlockQuest('dawn_vigil');
    if (itemId === 'eclipse_shard') this.unlockQuest('eclipse_requiem');

    for (const st of this.states.values()) {
      if (st.status !== 'completed') {
        st.items.add(itemId);
      }
    }
    return this._reEvaluateAll();
  }

  getReadyQuests() {
    const out = [];
    for (const st of this.states.values()) {
      if (st.status === 'ready') {
        const def = this.getDefinition(st.id);
        out.push({
          def,
          state: st,
          id: def.id,
          title: def.title,
          desc: def.desc,
          rewardDesc: def.rewardDesc,
          turnInHint: def.turnInHint,
          status: st.status,
          ready: true,
          claimed: false,
          tracked: this.trackedQuestId === def.id
        });
      }
    }
    return out;
  }

  claimQuest(id, player, game = null, options = {}) {
    const st = this.states.get(id);
    const def = this.getDefinition(id);
    if (!st || !def || st.status !== 'ready') return null;

    st.status = 'completed';
    this.completedCount++;

    if (player && def.applyReward) {
      def.applyReward(player, game);
    }
    if (game) {
      if (def.rewardSouls) game.grantSouls?.(def.rewardSouls);
      game.syncPlayerRunState?.();
      if (this.completedCount >= 3) {
        game.tryUnlockAchievement?.('quest_master');
      }
      if (def.grantsRelic && !options?.skipRelicGrant) {
        game.grantRandomRelicOrSouls?.(90);
      }
    }

    // Reasignar seguimiento automático a otra misión activa o lista
    const next = this.getAllEntries().find((e) => e.state.status === 'ready' || e.state.status === 'active');
    if (next) this.trackedQuestId = next.def.id;
    return def;
  }

  claimAllReady(player, game = null) {
    const ready = this.getReadyQuests();
    const claimed = [];
    for (const item of ready) {
      const def = this.claimQuest(item.def.id, player, game);
      if (def) claimed.push(def);
    }
    return claimed;
  }

  getProgressText(id) {
    const st = this.states.get(id);
    const def = this.getDefinition(id);
    if (!st || !def) return '';
    if (st.status === 'completed') return 'COMPLETADA';
    if (st.status === 'ready') return `LISTA · ${def.turnInHint}`;

    const parts = [];
    if (def.targetKills) parts.push(`Enemigos ${st.kills}/${def.targetKills}`);
    if (def.requiredItem) {
      const labelMap = {
        minotaur_horn: 'Cuerno del Crisol',
        basalt_relic: 'Ídolo Sumergido',
        ossuary_tome: 'Códice Óseo (tras Sello Carmesí)',
        astral_gear: 'Engranaje Astral',
        dawn_crest: 'Emblema del Alba',
        eclipse_shard: 'Esquirla de Sol Negro'
      };
      const hasIt = st.items.has(def.requiredItem);
      parts.push(`${labelMap[def.requiredItem] || def.requiredItem}: ${hasIt ? '1/1' : '0/1'}`);
    }
    if (def.requiredRoom) {
      parts.push(`Explorar zona: ${st.rooms.has(def.requiredRoom) ? '✓' : 'Pendiente'}`);
    }
    return parts.join(' · ') || 'En curso';
  }

  getAllEntries() {
    return QUEST_DEFINITIONS.map((def) => {
      const state = this.states.get(def.id);
      const progressText = this.getProgressText(def.id);
      return {
        def,
        state,
        progressText,
        id: def.id,
        title: def.title,
        desc: def.desc,
        rewardDesc: def.rewardDesc,
        turnInHint: def.turnInHint,
        status: state?.status || 'locked',
        claimed: state?.status === 'completed',
        ready: state?.status === 'ready',
        active: state?.status === 'active',
        tracked: this.trackedQuestId === def.id
      };
    });
  }

  exportSnapshot() {
    const states = {};
    for (const [id, st] of this.states.entries()) {
      states[id] = {
        id: st.id,
        status: st.status,
        kills: st.kills || 0,
        items: Array.from(st.items || []),
        rooms: Array.from(st.rooms || [])
      };
    }
    return {
      trackedQuestId: this.trackedQuestId,
      completedCount: this.completedCount,
      states
    };
  }

  importSnapshot(snap) {
    this.resetRun();
    if (!snap || typeof snap !== 'object') return;
    if (snap.states && typeof snap.states === 'object') {
      for (const def of QUEST_DEFINITIONS) {
        const s = snap.states[def.id];
        if (!s) continue;
        this.states.set(def.id, {
          id: def.id,
          status: ['locked', 'active', 'ready', 'completed'].includes(s.status) ? s.status : 'locked',
          kills: Number.isFinite(s.kills) ? Math.max(0, Math.floor(s.kills)) : 0,
          items: new Set(Array.isArray(s.items) ? s.items : []),
          rooms: new Set(Array.isArray(s.rooms) ? s.rooms : [])
        });
      }
    }
    this.completedCount = [...this.states.values()].filter((s) => s.status === 'completed').length;
    if (snap.trackedQuestId && this.states.has(snap.trackedQuestId)) {
      this.trackedQuestId = snap.trackedQuestId;
    }
  }

  getTrackedQuestSummary() {
    let st = this.states.get(this.trackedQuestId);
    if (!st || st.status === 'locked' || st.status === 'completed') {
      const alt = this.getAllEntries().find((e) => e.state.status === 'ready' || e.state.status === 'active');
      if (!alt) {
        const doneCount = [...this.states.values()].filter((s) => s.status === 'completed').length;
        return doneCount > 0
          ? { id: null, title: 'Misiones del Averno', progressText: `${doneCount}/${QUEST_DEFINITIONS.length} completadas`, ready: false }
          : null;
      }
      this.trackedQuestId = alt.def.id;
      st = alt.state;
    }
    const def = this.getDefinition(st.id);
    return {
      id: def.id,
      title: def.title,
      progressText: this.getProgressText(def.id),
      ready: st.status === 'ready'
    };
  }
}
