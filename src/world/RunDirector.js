import { ROOM_TEMPLATES, buildRoomFromTemplate } from './RoomCatalog.js';
import { TILE_TYPES, TilePhysics } from './TilePhysics.js';

function structuredCloneSafe(obj) {
  return obj == null ? null : JSON.parse(JSON.stringify(obj));
}

export const CAMPAIGN_SEQUENCE = [
  'abyss_entry',
  'abyss_shaft',
  'abyss_rest',
  'abyss_boss',
  'necro_hall',
  'necro_ascent',
  'citadel_rest',
  'necro_boss',
  'citadel_bridge',
  'citadel_reliquary',
  'citadel_boss',
  'summit_climb',
  'summit_observatory',
  'summit_gauntlet',
  'summit_boss',
  'eclipse_gate',
  'eclipse_sanctum',
  'eclipse_throne'
];

export const BOSS_RUSH_SEQUENCE = [
  'abyss_boss',
  'minotaur_vault',
  'necro_boss',
  'citadel_boss',
  'summit_boss',
  'eclipse_throne'
];

/**
 * Controla el mundo Metroidvania conectado, la persistencia por sala (`roomCache`),
 * las transiciones bidireccionales por borde, rutas secretas, Boss Rush y ciclos NG+.
 */
export class RunDirector {
  constructor() {
    this.mode = 'sanctuary'; // 'sanctuary' | 'run' | 'boss_rush'
    this.sequence = CAMPAIGN_SEQUENCE;
    this.ngPlusLevel = 0;
    this.stageIndex = -1;
    this.currentRoom = null;
    this.tilePhysics = null;
    this.entryKey = 'default';
    this.roomCache = new Map();
    this.visitedRooms = new Set();
    this.discoveredBonfires = new Set(['sanctuary']);
    this.consecratedSanctuaries = new Set(['sanctuary']);
    this.lastSanctuaryId = 'sanctuary';
    this.runState = null;
    this.runSouls = 0;
    this.enemiesSlain = 0;
    this.startTime = Date.now();
  }

  setRunState(runState) {
    this.runState = runState ? structuredCloneSafe(runState) : null;
  }

  getRunState() {
    return this.runState ? structuredCloneSafe(this.runState) : null;
  }

  enterSanctuary() {
    this.mode = 'sanctuary';
    this.sequence = CAMPAIGN_SEQUENCE;
    this.stageIndex = -1;
    this.roomCache.clear();
    this.visitedRooms.clear();
    this.discoveredBonfires = new Set(['sanctuary']);
    this.consecratedSanctuaries = new Set(['sanctuary']);
    this.lastSanctuaryId = 'sanctuary';
    this.runState = null;
    return this._activateRoom('sanctuary', 'default');
  }

  /** Regresa al Santuario del Despertar manteniendo íntegro todo el progreso de la run activa. */
  returnToSanctuaryDuringRun() {
    if (this.mode !== 'run') return this.enterSanctuary();
    this.snapshotCurrentRoom();
    this.stageIndex = -1;
    this.discoveredBonfires.add('sanctuary');
    this.consecratedSanctuaries.add('sanctuary');
    return this._activateRoom('sanctuary', 'default');
  }

  /** Consagra un Reclinatorio (Prie-Dieu) como punto de reaparición y viaje rápido. */
  consecrateSanctuary(roomId = this.currentRoom?.id) {
    if (!roomId || !ROOM_TEMPLATES[roomId]) return false;
    this.discoveredBonfires.add(roomId);
    this.consecratedSanctuaries.add(roomId);
    this.lastSanctuaryId = roomId;
    if (this.currentRoom?.id === roomId) {
      for (const a of this.currentRoom.altars || []) {
        if (a.isPrieDieu) {
          a.consecrated = true;
          a.isActiveAnchor = true;
        }
      }
      this.snapshotCurrentRoom();
    }
    return true;
  }

  /** Reaparece tras caer en combate en el último Santuario consagrado conservando enemigos muertos, jefes vencidos y equipo. */
  respawnAtLastSanctuary() {
    if (this.mode !== 'run') return this.enterSanctuary();
    this.snapshotCurrentRoom();
    const targetId = (this.lastSanctuaryId && ROOM_TEMPLATES[this.lastSanctuaryId]) ? this.lastSanctuaryId : 'sanctuary';
    const seqIdx = this.sequence.indexOf(targetId);
    this.stageIndex = seqIdx !== -1 ? seqIdx : -1;
    return this._activateRoom(targetId, 'default');
  }

  /** Registra un enemigo común eliminado en la sala activa para que no reaparezca al volver o morir. */
  markEnemyDead(spawnIndex) {
    if (spawnIndex === undefined || spawnIndex === null || !this.currentRoom) return;
    if (!this.currentRoom.deadEnemies) this.currentRoom.deadEnemies = new Set();
    this.currentRoom.deadEnemies.add(spawnIndex);
    this.snapshotCurrentRoom();
  }

  /** Renueva únicamente los enemigos comunes de todas las salas (nunca revive jefes ya derrotados). */
  respawnCommonEnemies() {
    for (const entry of this.roomCache.values()) {
      entry.deadEnemies = [];
    }
    if (this.currentRoom?.deadEnemies) {
      this.currentRoom.deadEnemies.clear();
    }
    this.snapshotCurrentRoom();
  }

  startNewRun(ngPlusLevel = 0) {
    this.mode = 'run';
    this.sequence = CAMPAIGN_SEQUENCE;
    this.ngPlusLevel = Math.max(0, ngPlusLevel || 0);
    this.stageIndex = 0;
    this.runSouls = 0;
    this.enemiesSlain = 0;
    this.startTime = Date.now();
    this.roomCache.clear();
    this.visitedRooms.clear();
    this.visitedRooms.add('sanctuary');
    this.discoveredBonfires = new Set(['sanctuary']);
    this.consecratedSanctuaries = new Set(['sanctuary']);
    this.lastSanctuaryId = 'sanctuary';
    this.runState = null;
    return this.loadCurrentStage('left');
  }

  startBossRush(ngPlusLevel = 0) {
    this.mode = 'boss_rush';
    this.sequence = BOSS_RUSH_SEQUENCE;
    this.ngPlusLevel = Math.max(0, ngPlusLevel || 0);
    this.stageIndex = 0;
    this.runSouls = 0;
    this.enemiesSlain = 0;
    this.startTime = Date.now();
    this.roomCache.clear();
    this.visitedRooms.clear();
    this.discoveredBonfires.clear();
    this.consecratedSanctuaries.clear();
    this.lastSanctuaryId = 'sanctuary';
    this.runState = null;
    return this.loadCurrentStage('left');
  }

  /** Guarda el estado mutable actual de la sala activa para conservar progreso al retroceder. */
  snapshotCurrentRoom() {
    const room = this.currentRoom;
    const tp = this.tilePhysics;
    if (!room) return;
    const staticChests = (room.chests || []).filter((c) => !c.isDynamic);
    const dynamicChests = (room.chests || []).filter((c) => c.isDynamic);
    this.roomCache.set(room.id, {
      locked: !!room.locked,
      bossDefeated: !!room.bossDefeated,
      deadEnemies: Array.from(room.deadEnemies || []),
      chestsOpened: staticChests.map((c) => !!c.opened),
      extraChests: dynamicChests.map((c) => ({ ...c, isDynamic: true })),
      gatesOpened: (room.gates || []).map((g) => !!g.open),
      shrinesCollected: (room.shrines || []).map((s) => !!s.collected),
      trialsCompleted: (room.trials || []).map((t) => !!t.completed),
      altarsUsed: (room.altars || []).map((a) => !!a.used),
      urnsBroken: (room.urns || []).map((u) => !!u.broken),
      brokenSecrets: tp ? Array.from(tp.brokenSecrets) : [],
      brokenCandles: tp ? Array.from(tp.brokenCandles) : []
    });
  }

  _activateRoom(roomId, entryKey = 'default') {
    const room = buildRoomFromTemplate(roomId);
    room.deadEnemies = new Set();
    const cached = this.roomCache.get(roomId);
    if (cached) {
      room.locked = room.isBossArena ? !!cached.locked : false;
      room.bossDefeated = !!cached.bossDefeated;
      room.deadEnemies = new Set(cached.deadEnemies || []);
      (room.chests || []).forEach((c, idx) => {
        if (cached.chestsOpened?.[idx]) c.opened = true;
      });
      if (Array.isArray(cached.extraChests)) {
        for (const ec of cached.extraChests) {
          const copy = { ...ec, isDynamic: true };
          room.extraChests.push(copy);
          room.chests.push(copy);
        }
      }
      (room.gates || []).forEach((g, idx) => {
        if (cached.gatesOpened?.[idx]) g.open = true;
      });
      (room.shrines || []).forEach((s, idx) => {
        if (cached.shrinesCollected?.[idx]) s.collected = true;
      });
      (room.trials || []).forEach((t, idx) => {
        if (cached.trialsCompleted?.[idx]) t.completed = true;
      });
      (room.altars || []).forEach((a, idx) => {
        if (cached.altarsUsed?.[idx]) a.used = true;
      });
      (room.urns || []).forEach((u, idx) => {
        if (cached.urnsBroken?.[idx]) u.broken = true;
      });
    }
    for (const a of room.altars || []) {
      if (a.isPrieDieu) {
        a.consecrated = this.consecratedSanctuaries.has(roomId) || !!room.isSafe;
        a.isActiveAnchor = this.lastSanctuaryId === roomId;
      }
    }

    // En modo Boss Rush las salidas retroactivas permanecen selladas y solo avanza hacia el siguiente jefe
    if (this.mode === 'boss_rush') {
      const nextBossId = this.sequence[this.stageIndex + 1] || 'VICTORY';
      room.exits = (room.exits || [])
        .filter((ex) => ex.side === 'right' || ex.side === 'top')
        .map((ex) => ({
          ...ex,
          targetRoomId: nextBossId,
          targetEntry: nextBossId === 'VICTORY' ? 'VICTORY' : 'left'
        }));
    }

    const tp = new TilePhysics(room.cols, room.rows, room.grid, room);
    if (cached) {
      for (const idx of cached.brokenSecrets || []) tp.brokenSecrets.add(idx);
      for (const idx of cached.brokenCandles || []) tp.brokenCandles.add(idx);
    }

    // Si regresa desde el Crisol del Minotauro hacia el pasaje secreto de abyss_shaft, abre el muro secreto
    if (roomId === 'abyss_shaft' && entryKey === 'rightBottom') {
      for (let r = 27; r <= 30; r++) {
        for (let c = room.cols - 3; c < room.cols; c++) {
          if (tp.getTile(c, r) === TILE_TYPES.SECRET) {
            tp.brokenSecrets.add(r * room.cols + c);
          }
        }
      }
    }

    this.currentRoom = room;
    this.tilePhysics = tp;
    this.entryKey = entryKey || 'default';
    this.visitedRooms.add(roomId);
    if (room.isSafe || (room.altars || []).some((a) => a.kind === 'bonfire')) {
      this.discoveredBonfires.add(roomId);
    }
    return room;
  }

  /** Viaje rápido entre Hogueras descubiertas conservando toda la caché del mundo. */
  teleportToBonfire(targetRoomId) {
    if (!targetRoomId || !ROOM_TEMPLATES[targetRoomId]) return null;
    this.snapshotCurrentRoom();
    const seqIdx = this.sequence.indexOf(targetRoomId);
    if (seqIdx !== -1) this.stageIndex = seqIdx;
    else if (targetRoomId === 'sanctuary') this.stageIndex = -1;
    const nextRoom = this._activateRoom(targetRoomId, 'default');
    return { room: nextRoom, entryKey: 'default' };
  }

  /** Registra un cofre dinámico (ej. recompensa de jefe) para que persista si el jugador sale de la sala. */
  addDynamicChest(chest) {
    const room = this.currentRoom;
    if (!room || !chest) return null;
    const entry = { ...chest, isDynamic: true };
    room.extraChests = room.extraChests || [];
    room.extraChests.push(entry);
    room.chests.push(entry);
    this.snapshotCurrentRoom();
    return entry;
  }

  /**
   * Transiciona por una salida física en el borde de la sala (`TilePhysics.checkEdgeExit`).
   * Preserva todo el progreso de las salas visitadas para permitir exploración bidireccional.
   */
  transitionByExit(exit) {
    if (!exit || !exit.targetRoomId) return null;

    if (exit.targetRoomId === 'VICTORY') {
      this.snapshotCurrentRoom();
      return { victory: true, room: null, entryKey: 'VICTORY' };
    }

    if (this.mode === 'boss_rush') {
      this.snapshotCurrentRoom();
      this.stageIndex++;
      if (this.stageIndex >= this.sequence.length) {
        return { victory: true, room: null, entryKey: 'VICTORY' };
      }
      const nextRoom = this._activateRoom(this.sequence[this.stageIndex], 'left');
      return { victory: false, room: nextRoom, entryKey: 'left' };
    }

    if (this.mode === 'sanctuary' && this.currentRoom?.id === 'sanctuary') {
      const nextRoom = this.startNewRun(this.ngPlusLevel);
      return { victory: false, room: nextRoom, entryKey: exit.targetEntry || 'left' };
    }

    this.snapshotCurrentRoom();
    const targetId = exit.targetRoomId;
    const entryKey = exit.targetEntry || 'default';
    const seqIdx = this.sequence.indexOf(targetId);
    if (seqIdx !== -1) {
      this.stageIndex = seqIdx;
    } else if (targetId === 'sanctuary') {
      this.stageIndex = -1;
    }
    const nextRoom = this._activateRoom(targetId, entryKey);
    return { victory: false, room: nextRoom, entryKey };
  }

  advanceStage(targetRoomId = null) {
    if (this.mode === 'sanctuary') {
      return this.startNewRun(this.ngPlusLevel);
    }

    this.snapshotCurrentRoom();
    const explicitId = targetRoomId || (this.mode === 'run' ? this.currentRoom?.nextRoomId : null) || null;
    if (explicitId) {
      const seqIdx = this.sequence.indexOf(explicitId);
      if (seqIdx !== -1) {
        this.stageIndex = seqIdx;
        return this.loadCurrentStage('left');
      }
      return this._activateRoom(explicitId, 'left');
    }

    this.stageIndex++;
    if (this.stageIndex >= this.sequence.length) {
      return null; // Run completada (victoria!)
    }
    return this.loadCurrentStage('left');
  }

  loadCurrentStage(entryKey = 'default') {
    const id = this.sequence[this.stageIndex] || this.sequence[0];
    return this._activateRoom(id, entryKey);
  }

  getRouteNodes() {
    if (this.mode === 'sanctuary' && this.currentRoom?.id === 'sanctuary') return [];
    const curId = this.currentRoom?.id || '';
    const nodes = this.sequence.map((id, idx) => {
      const isBoss = id.includes('boss') || id === 'minotaur_vault';
      const isRest = id.includes('rest');
      return {
        id,
        kind: isBoss ? 'boss' : (isRest ? 'rest' : 'combat'),
        current: curId === id,
        done: this.visitedRooms.has(id) && curId !== id && idx <= this.stageIndex
      };
    });
    if (curId === 'minotaur_vault' && !nodes.some((n) => n.current)) {
      nodes.splice(2, 0, { id: 'minotaur_vault', kind: 'branch', current: true, done: false });
    }
    return nodes;
  }

  /** Devuelve la topología descubierta del mapa Metroidvania para dibujar el minimapa en HUD. */
  getMinimapData() {
    const curId = this.currentRoom?.id || 'sanctuary';
    const adjacentIds = new Set();

    for (const vId of this.visitedRooms) {
      const tpl = ROOM_TEMPLATES[vId];
      if (!tpl) continue;
      for (const ex of tpl.exits || []) {
        if (ex.targetRoomId && ex.targetRoomId !== 'VICTORY' && !ex.secret) {
          adjacentIds.add(ex.targetRoomId);
        }
      }
    }

    if (this.mode === 'boss_rush') {
      const cells = this.sequence.map((id, idx) => {
        const tpl = ROOM_TEMPLATES[id];
        const cached = this.roomCache.get(id);
        const cur = id === curId;
        const bossDefeated = cur ? !!this.currentRoom?.bossDefeated : !!cached?.bossDefeated;
        return {
          id,
          mapRect: { x: idx, y: 0, w: 1, h: 1 },
          isSafe: false,
          isBossArena: true,
          isSecret: id === 'minotaur_vault',
          visited: this.visitedRooms.has(id),
          adjacent: idx === this.stageIndex + 1,
          current: cur,
          bossDefeated,
          hasUnopenedChest: false,
          exits: []
        };
      });
      return { mode: this.mode, currentId: curId, rooms: cells };
    }

    const cells = [];
    for (const [id, tpl] of Object.entries(ROOM_TEMPLATES)) {
      const visited = this.visitedRooms.has(id);
      const adjacent = !visited && adjacentIds.has(id);
      if (!visited && !adjacent && !(this.mode === 'sanctuary' && id === 'sanctuary')) continue;

      const cur = id === curId;
      const cached = this.roomCache.get(id);
      const bossDefeated = cur
        ? !!this.currentRoom?.bossDefeated
        : !!cached?.bossDefeated;
      const chestsOpened = cur
        ? (this.currentRoom?.chests || []).map((c) => !!c.opened)
        : cached?.chestsOpened;
      const chestCount = cur
        ? (this.currentRoom?.chests?.length || 0)
        : (tpl.grid.join('').match(/X/g)?.length || 0);
      const openedCount = (chestsOpened || []).filter(Boolean).length;
      const dynamicUnopened = cur
        ? (this.currentRoom?.extraChests || []).some((c) => !c.opened)
        : (cached?.extraChests || []).some((c) => !c.opened);
      const hasUncollectedShrine = cur
        ? (this.currentRoom?.shrines || []).some((s) => !s.collected)
        : (cached
          ? (tpl.shrines || []).some((_, idx) => !cached.shrinesCollected?.[idx])
          : (tpl.shrines || []).length > 0);
      const hasLockedGate = cur
        ? (this.currentRoom?.gates || []).some((g) => !g.open)
        : (cached
          ? (tpl.gates || []).some((_, idx) => !cached.gatesOpened?.[idx])
          : (tpl.gates || []).length > 0);
      const lockedGateRequirements = cur
        ? (this.currentRoom?.gates || []).filter((g) => !g.open).map((g) => g.requiredAbility)
        : (cached
          ? (tpl.gates || []).filter((_, idx) => !cached.gatesOpened?.[idx]).map((g) => g.requiredAbility)
          : (tpl.gates || []).map((g) => g.requiredAbility));
      const hasIncompleteTrial = cur
        ? (this.currentRoom?.trials || []).some((t) => !t.completed)
        : (cached
          ? (tpl.trials || []).some((_, idx) => !cached.trialsCompleted?.[idx])
          : (tpl.trials || []).length > 0);

      cells.push({
        id,
        title: tpl.title,
        biome: tpl.biome,
        mapRect: tpl.mapRect || { x: 0, y: 0, w: 1, h: 1 },
        isSafe: !!tpl.isSafe,
        isBossArena: !!tpl.isBossArena,
        isSecret: [
          'minotaur_vault', 'minotaur_reliquary', 'necro_sanctum', 'summit_vault',
          'abyss_sunken_crypt', 'necro_ossuary_depths', 'citadel_clockwork'
        ].includes(id),
        visited,
        adjacent,
        current: cur,
        bossDefeated,
        hasUnopenedChest: visited && (chestCount > openedCount || dynamicUnopened),
        hasUncollectedShrine: visited && hasUncollectedShrine,
        hasLockedGate: visited && hasLockedGate,
        lockedGateRequirements,
        hasIncompleteTrial: visited && hasIncompleteTrial,
        hasBonfire: this.discoveredBonfires.has(id),
        consecrated: this.consecratedSanctuaries.has(id) || !!tpl.isSafe,
        isActiveAnchor: this.lastSanctuaryId === id,
        exits: tpl.exits || []
      });
    }
    return { mode: this.mode, currentId: curId, rooms: cells };
  }

  getExplorationStats() {
    const totalRooms = Object.keys(ROOM_TEMPLATES).length;
    const visitedCount = this.visitedRooms.size;
    return {
      visitedCount,
      totalRooms,
      pct: Math.round((visitedCount / Math.max(1, totalRooms)) * 100)
    };
  }

  getProgressInfo() {
    if (this.mode === 'sanctuary' || this.currentRoom?.id === 'sanctuary') {
      return {
        stage: 0,
        total: this.sequence.length,
        roomId: 'sanctuary',
        title: 'Santuario del Despertar',
        mode: this.mode,
        ngPlusLevel: this.ngPlusLevel
      };
    }
    return {
      stage: Math.max(1, this.stageIndex + 1),
      total: this.sequence.length,
      roomId: this.currentRoom?.id || '',
      title: this.currentRoom?.title || '',
      mode: this.mode,
      ngPlusLevel: this.ngPlusLevel
    };
  }

  /** Serializa todo el estado del mundo para auto-guardado y reanudación entre sesiones. */
  exportSnapshot() {
    this.snapshotCurrentRoom();
    return {
      mode: this.mode,
      sequence: [...this.sequence],
      ngPlusLevel: this.ngPlusLevel || 0,
      stageIndex: this.stageIndex,
      currentRoomId: this.currentRoom?.id || 'abyss_entry',
      entryKey: this.entryKey || 'default',
      roomCache: Array.from(this.roomCache.entries()),
      visitedRooms: Array.from(this.visitedRooms),
      discoveredBonfires: Array.from(this.discoveredBonfires),
      consecratedSanctuaries: Array.from(this.consecratedSanctuaries),
      lastSanctuaryId: this.lastSanctuaryId || 'sanctuary',
      runState: this.runState ? structuredCloneSafe(this.runState) : null,
      runSouls: this.runSouls || 0,
      enemiesSlain: this.enemiesSlain || 0,
      elapsedMs: Math.max(0, Date.now() - (this.startTime || Date.now()))
    };
  }

  /** Restaura una partida completa previamente exportada desde SaveManager.activeRun. */
  importSnapshot(snap) {
    if (!snap || typeof snap !== 'object' || !snap.currentRoomId || !ROOM_TEMPLATES[snap.currentRoomId]) {
      return null;
    }
    this.mode = snap.mode === 'boss_rush' ? 'boss_rush' : 'run';
    this.sequence = Array.isArray(snap.sequence) && snap.sequence.length ? [...snap.sequence] : [...CAMPAIGN_SEQUENCE];
    this.ngPlusLevel = snap.ngPlusLevel || 0;
    this.stageIndex = Number.isFinite(snap.stageIndex) ? snap.stageIndex : 0;
    this.roomCache = new Map(Array.isArray(snap.roomCache) ? snap.roomCache : []);
    this.visitedRooms = new Set(Array.isArray(snap.visitedRooms) ? snap.visitedRooms : ['sanctuary', snap.currentRoomId]);
    this.discoveredBonfires = new Set(Array.isArray(snap.discoveredBonfires) ? snap.discoveredBonfires : ['sanctuary']);
    this.consecratedSanctuaries = new Set(Array.isArray(snap.consecratedSanctuaries) ? snap.consecratedSanctuaries : ['sanctuary']);
    this.lastSanctuaryId = ROOM_TEMPLATES[snap.lastSanctuaryId] ? snap.lastSanctuaryId : 'sanctuary';
    this.runState = snap.runState ? structuredCloneSafe(snap.runState) : null;
    this.runSouls = snap.runSouls || 0;
    this.enemiesSlain = snap.enemiesSlain || 0;
    this.startTime = Date.now() - (snap.elapsedMs || 0);
    return this._activateRoom(snap.currentRoomId, snap.entryKey || 'default');
  }
}
