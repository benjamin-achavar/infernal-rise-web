import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { EventBus } from '../src/core/EventBus.js';
import { InputManager } from '../src/core/InputManager.js';
import { SaveManager } from '../src/core/SaveManager.js';
import { ROOM_TEMPLATES, buildRoomFromTemplate } from '../src/world/RoomCatalog.js';
import { CAMPAIGN_SEQUENCE, BOSS_RUSH_SEQUENCE, RunDirector } from '../src/world/RunDirector.js';
import { TilePhysics, TILE_TYPES } from '../src/world/TilePhysics.js';
import { CombatEngine } from '../src/combat/CombatEngine.js';
import {
  ARCHETYPE_DEFS,
  CURSED_VOW_DEFS,
  RARITY_META,
  RELIC_POOL,
  WEAPON_STYLES,
  WEAPON_ORDER,
  SUBWEAPON_DEFS,
  SUBWEAPON_ORDER,
  RELIC_SYNERGIES,
  ACHIEVEMENT_DEFS,
  getActiveSynergies,
  getForgeCost
} from '../src/combat/RelicCatalog.js';
import { PlayerFSM, PLAYER_STATES } from '../src/entities/PlayerFSM.js';
import { ENEMY_DEFS, EnemyEntity } from '../src/entities/EnemyAI.js';
import { BOSS_DEFS, BossActor } from '../src/entities/BossDirector.js';
import { ENEMY_SHEETS, BOSS_SHEETS, ENV_PATHS, PLAYER_CLIPS } from '../src/assets/AssetManifest.js';
import { InfernalRiseGame } from '../src/main.js';
import { BLOOD_PACTS, MINOR_PASSIVE_POOL } from '../src/combat/RelicCatalog.js';
import { SanctuaryUI } from '../src/ui/SanctuaryUI.js';
import { AudioEngine } from '../src/audio/AudioEngine.js';
import { LightingPass } from '../src/render/LightingPass.js';
import { QUEST_DEFINITIONS, QuestManager } from '../src/world/QuestManager.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  PASS: ${name}`);
}

function createMockClipMap() {
  const frames = new Array(8).fill(null);
  return {
    idle: { frames, fps: 8, loop: true },
    run: { frames, fps: 12, loop: true },
    jump: { frames, fps: 12, loop: false },
    fall: { frames, fps: 10, loop: true },
    wallSlide: { frames, fps: 8, loop: true },
    dash: { frames, fps: 18, loop: false },
    attack1: { frames, fps: 16, loop: false },
    attack2: { frames, fps: 16, loop: false },
    attack3: { frames, fps: 16, loop: false },
    hurt: { frames, fps: 12, loop: false },
    death: { frames, fps: 10, loop: false },
    walk: { frames, fps: 10, loop: true },
    attack: { frames, fps: 14, loop: false },
    special: { frames, fps: 14, loop: false }
  };
}

function createMockVfx() {
  return {
    spawnSlashArc() {},
    spawnScreenSlash() {},
    spawnShockwave() {},
    spawnLightningArc() {},
    spawnSparks() {},
    spawnBloodBurst() {},
    spawnHitSprite() {},
    spawnDamage() {},
    spawnDust() {},
    spawnAfterimage() {},
    spawnFireball() {}
  };
}

function createMockRenderer() {
  return { addShake() {}, addFlash() {} };
}

function createMockLoop() {
  return { freeze() {}, setSlowMo() {} };
}

console.log('=== Infernal Rise Reborn — Suite de Validación ===');

test('1. Todas las plantillas de sala tienen dimensiones uniformes y bordes coherentes con salidas Metroidvania', () => {
  for (const [id, tpl] of Object.entries(ROOM_TEMPLATES)) {
    const w = tpl.grid[0].length;
    const h = tpl.grid.length;
    assert.ok(w >= 40, `Sala ${id} debe cubrir al menos 640px (${w} cols)`);
    assert.ok(Array.isArray(tpl.exits) && tpl.exits.length >= 1, `Sala ${id} debe declarar salidas Metroidvania en bordes`);
    assert.ok(tpl.mapRect && Number.isFinite(tpl.mapRect.x) && Number.isFinite(tpl.mapRect.y), `Sala ${id} debe declarar mapRect`);

    const isAllowedBorder = (side, index, ch) => {
      for (const ex of tpl.exits) {
        if (ex.side !== side) continue;
        if (side === 'left' || side === 'right') {
          if (index >= ex.rowStart && index <= ex.rowEnd) {
            return ex.secret ? (ch === '?' || ch === '.') : ch === '.';
          }
        } else if (index >= ex.colStart && index <= ex.colEnd) {
          return side === 'top' ? (ch === '.' || ch === 'L') : (ch === '.' || ch === '=');
        }
      }
      return ch === '#';
    };

    for (let r = 0; r < h; r++) {
      assert.equal(tpl.grid[r].length, w, `Sala ${id} fila ${r} tiene longitud ${tpl.grid[r].length} != ${w}`);
      assert.ok(isAllowedBorder('left', r, tpl.grid[r][0]), `Sala ${id} fila ${r} borde izquierdo inesperado '${tpl.grid[r][0]}'`);
      assert.ok(isAllowedBorder('right', r, tpl.grid[r][w - 1]), `Sala ${id} fila ${r} borde derecho inesperado '${tpl.grid[r][w - 1]}'`);
    }
    for (const ex of tpl.exits) {
      if (ex.side === 'left' || ex.side === 'right') {
        const col = ex.side === 'left' ? 0 : w - 1;
        assert.equal(tpl.grid[ex.rowEnd + 1]?.[col], '#', `Sala ${id} salida ${ex.side} debe apoyarse sobre umbral '#'`);
      }
    }
    const room = buildRoomFromTemplate(id);
    assert.ok(room.exits.length >= 1, `Sala ${id} debe compilar exits`);
    assert.ok(room.entries?.default, `Sala ${id} debe definir entries.default`);
    assert.ok(room.spawn, `Sala ${id} debe tener punto de aparición @`);
    if (tpl.isBossArena) {
      assert.ok(room.bossSpawn, `Arena de jefe ${id} debe tener jefe Z`);
    }
  }
});

test('2. Todos los archivos declarados en AssetManifest existen en assets/', () => {
  const paths = [];
  for (const c of Object.values(PLAYER_CLIPS)) paths.push(c.path);
  for (const e of Object.values(ENEMY_SHEETS)) {
    for (const c of Object.values(e.clips)) {
      if (c.path) paths.push(c.path);
      if (c.paths) paths.push(...c.paths);
    }
  }
  for (const b of Object.values(BOSS_SHEETS)) {
    for (const c of Object.values(b.clips)) {
      if (c.path) paths.push(c.path);
      if (c.paths) paths.push(...c.paths);
    }
  }
  for (const v of Object.values(ENV_PATHS)) {
    if (Array.isArray(v)) paths.push(...v);
    else paths.push(v);
  }
  for (const rel of new Set(paths)) {
    assert.ok(fs.existsSync(path.resolve(rel)), `Asset faltante: ${rel}`);
  }
});

test('3. Física sobre Tilemap resuelve gravedad, suelo sólido y plataformas one-way', () => {
  const dir = new RunDirector();
  const room = dir.enterSanctuary();
  const tp = dir.tilePhysics;
  const body = { x: room.spawn.x - 7, y: room.spawn.y - 30, w: 14, h: 30, vx: 0, vy: 120, grounded: false, onWall: 0 };
  for (let i = 0; i < 20; i++) tp.moveAndCollide(body, 1 / 60);
  assert.equal(body.grounded, true, 'El cuerpo debe posarse sobre suelo sólido');
  assert.equal(body.vy, 0, 'vy debe anularse al tocar el suelo');
  assert.ok(tp.isSolidTile(0, 0), 'Esquina superior izquierda debe ser sólida');
  assert.equal(tp.getTile(2, 2), TILE_TYPES.AIR);
});

test('4. SaveManager gestiona compras de talentos, pactos y reset limpio', () => {
  const save = new SaveManager('test_key');
  save.data.souls = 500;
  const ok = save.buyTalent('vigor');
  assert.equal(ok, true);
  assert.equal(save.data.talents.vigor, 1);
  assert.ok(save.data.souls < 500);
  const rank = save.togglePact('emberTide');
  assert.equal(rank, 1);
  assert.ok(save.getSoulMultiplier() > 1.2);
  save.reset();
  assert.equal(save.data.talents.vigor, 0);
});

test('5. Campaña completa recorre todas las cámaras hasta la Cumbre sin salas huérfanas', () => {
  const dir = new RunDirector();
  const r0 = dir.startNewRun();
  assert.equal(r0.id, CAMPAIGN_SEQUENCE[0]);
  for (let i = 1; i < CAMPAIGN_SEQUENCE.length; i++) {
    const next = dir.advanceStage();
    assert.ok(next, `Debe existir cámara ${i}`);
    assert.equal(next.id, CAMPAIGN_SEQUENCE[i]);
  }
  const end = dir.advanceStage();
  assert.equal(end, null, 'Al terminar el jefe final avanza a pantalla de victoria');
  assert.ok(Object.keys(ENEMY_DEFS).length >= 8);
  assert.ok(Object.keys(BOSS_DEFS).length >= 4);
});

test('6. EventBus entrega y desuscribe eventos correctamente', () => {
  const bus = new EventBus();
  let count = 0;
  const off = bus.on('ping', () => { count++; });
  bus.emit('ping');
  off();
  bus.emit('ping');
  assert.equal(count, 1);
});

test('7. InputManager mantiene held, justPressed y buffer táctil de 140 ms', () => {
  const input = new InputManager();
  input.downCodes.add('KeyJ');
  input.poll(1 / 60);
  assert.equal(input.held('attack'), true);
  assert.equal(input.justPressed('attack'), true);
  assert.equal(input.hasBuffer('attack'), true);

  input.downCodes.delete('KeyJ');
  input.poll(1 / 60);
  assert.equal(input.held('attack'), false);
  assert.equal(input.justReleased('attack'), true);
  assert.equal(input.hasBuffer('attack'), true);

  assert.equal(input.consumeBuffer('attack'), true);
  assert.equal(input.hasBuffer('attack'), false);
});

test('8. PlayerFSM ejecuta combo, activa ventana de Parry Dorado y curación por frasco', () => {
  const dir = new RunDirector();
  const room = dir.enterSanctuary();
  const tp = dir.tilePhysics;
  const bus = new EventBus();
  const vfx = createMockVfx();
  const combat = new CombatEngine(bus, vfx, createMockRenderer(), createMockLoop());
  const input = new InputManager();

  const player = new PlayerFSM(room.spawn.x, room.spawn.y, createMockClipMap(), new SaveManager('t').data, bus, vfx);
  for (let i = 0; i < 10; i++) {
    input.poll(1 / 60);
    player.update(1 / 60, input, room, tp, combat, [], null);
  }
  assert.equal(player.grounded, true);

  // Activar Parry Dorado (tecla L)
  input.downCodes.add('KeyL');
  input.poll(1 / 60);
  player.update(1 / 60, input, room, tp, combat, [], null);
  input.downCodes.delete('KeyL');
  assert.equal(player.state, PLAYER_STATES.PARRY);
  assert.equal(player.isParrying(), true);

  // Curación consume frasco solo si ha perdido vida
  player.hp = player.maxHp - 40;
  const healed = player.healWithFlask();
  assert.equal(healed, true);
  assert.equal(player.flasks, player.maxFlasks - 1);
  assert.ok(player.hp > player.maxHp - 40);
});

test('9. CombatEngine ejecuta Parry Dorado contra proyectiles/golpes y aplica daños con Reliquias', () => {
  const dir = new RunDirector();
  const room = dir.enterSanctuary();
  const bus = new EventBus();
  const vfx = createMockVfx();
  const combat = new CombatEngine(bus, vfx, createMockRenderer(), createMockLoop());
  const player = new PlayerFSM(room.spawn.x, room.spawn.y, createMockClipMap(), new SaveManager('t').data, bus, vfx);
  player.enterState(PLAYER_STATES.PARRY);

  const emberRelic = RELIC_POOL.find((r) => r.id === 'ember_parry');
  assert.ok(emberRelic);
  player.addRelic(emberRelic);

  const enemy = new EnemyEntity('skeleton', room.spawn.x + 8, room.spawn.y, createMockClipMap());
  const initialHp = enemy.hp;
  let parryEvents = 0;
  bus.on('combat:parry', () => { parryEvents++; });

  const strikeBox = { x: player.x - 2, y: player.y, w: 30, h: 30 };
  const resolved = combat.resolveEnemyStrike(enemy, strikeBox, 25, player, [enemy], null);

  assert.equal(resolved, true);
  assert.equal(parryEvents, 1);
  assert.equal(player.hp, player.maxHp, 'Parry Dorado bloquea el daño recibido');
  assert.ok(enemy.hp < initialHp, 'Parry Dorado inflige contraataque y nova al enemigo');
});

test('10. EnemyEntity transiciona por CHASE -> WINDUP -> ATTACK y entra en STAGGER al romper postura', () => {
  const dir = new RunDirector();
  const room = dir.startNewRun();
  const tp = dir.tilePhysics;
  const bus = new EventBus();
  const vfx = createMockVfx();
  const combat = new CombatEngine(bus, vfx, createMockRenderer(), createMockLoop());
  const player = new PlayerFSM(room.spawn.x, room.spawn.y, createMockClipMap(), new SaveManager('t').data, bus, vfx);

  const enemy = new EnemyEntity('skeleton', room.spawn.x + 12, room.spawn.y, createMockClipMap());
  // Posar al enemigo sobre el mismo suelo del jugador
  enemy.y = player.y;
  for (let i = 0; i < 65; i++) {
    enemy.update(1 / 60, player, tp, combat, [enemy], null);
    if (enemy.state === 'ATTACK' || enemy.state === 'WINDUP') break;
  }
  assert.ok(['WINDUP', 'ATTACK', 'CHASE', 'RECOVER'].includes(enemy.state));

  // Romper postura con daño de postura alto
  enemy.takeDamage(5, 1, enemy.maxPosture + 10);
  assert.equal(enemy.state, 'STAGGER');
});

test('11. BossActor activa Fase II bajo el 55% de vida y emite boss:defeated al caer', () => {
  const bus = new EventBus();
  const vfx = createMockVfx();
  const boss = new BossActor('demon_slime', 320, 260, createMockClipMap(), 1.0, 1.0, bus, vfx);

  let phase2Count = 0;
  let defeatedCount = 0;
  bus.on('boss:phase2', () => { phase2Count++; });
  bus.on('boss:defeated', () => { defeatedCount++; });

  boss.takeDamage(Math.ceil(boss.maxHp * 0.5), 1, 10);
  assert.equal(boss.phase, 2);
  assert.equal(phase2Count, 1);

  boss.takeDamage(boss.hp + 100, 1, 10);
  assert.equal(boss.dead, true);
  assert.equal(defeatedCount, 1);
});

test('12. Contrato DOM entre index.html y los módulos de interfaz está completo y sin emojis', () => {
  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  const requiredIds = [
    'game-canvas', 'loading-screen', 'loading-label', 'loading-fill',
    'hud', 'hud-hp-text', 'hud-hp-ghost', 'hud-hp-fill', 'hud-mana-fill',
    'hud-flasks', 'hud-stage', 'hud-souls', 'hud-relics', 'hud-prompt',
    'hud-boss', 'hud-boss-name', 'hud-boss-fill',
    'main-menu', 'btn-play', 'btn-quick-run', 'btn-codex', 'btn-settings', 'btn-quit',
    'stat-souls', 'stat-victories', 'stat-deaths',
    'pause-menu', 'btn-resume', 'btn-pause-settings', 'btn-pause-sanctuary', 'btn-pause-menu',
    'modal-overlay', 'modal-title', 'modal-subtitle', 'modal-body', 'modal-close',
    'codex-panel', 'codex-body', 'btn-close-codex',
    'settings-panel', 'settings-body', 'btn-reset-save', 'btn-close-settings'
  ];

  for (const id of requiredIds) {
    assert.ok(html.includes(`id="${id}"`), `Falta el elemento id="${id}" en index.html`);
  }
  assert.ok(html.includes('src="js/game.bundle.js"'), 'index.html debe cargar js/game.bundle.js');
  // Verificar ausencia de rangos emoji Unicode comunes
  assert.equal(/[\u{1F300}-\u{1FAFF}]/u.test(html), false, 'index.html no debe contener emojis');
});

test('13. Orquestación completa InfernalRiseGame arranca Santuario, Ascensión y renderizado sin errores', () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  try {
    const grad = { addColorStop() {} };
    const makeCtx = () => ({
      imageSmoothingEnabled: false,
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      font: '10px monospace',
      textAlign: 'left',
      textBaseline: 'top',
      save() {},
      restore() {},
      translate() {},
      scale() {},
      rotate() {},
      setTransform() {},
      resetTransform() {},
      setLineDash() {},
      fillRect() {},
      strokeRect() {},
      clearRect() {},
      rect() {},
      clip() {},
      drawImage() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      quadraticCurveTo() {},
      arc() {},
      ellipse() {},
      fill() {},
      stroke() {},
      fillText() {},
      strokeText() {},
      measureText(t) { return { width: (t || '').length * 6 }; },
      createRadialGradient() { return grad; },
      createLinearGradient() { return grad; }
    });
    const makeEl = () => ({
      width: 640,
      height: 360,
      style: {},
      dataset: {},
      innerHTML: '',
      textContent: '',
      classList: {
        add() {},
        remove() {},
        toggle() {},
        contains() { return true; }
      },
      addEventListener() {},
      removeEventListener() {},
      appendChild() {},
      querySelector() { return null; },
      querySelectorAll() { return []; },
      getContext() { return makeCtx(); }
    });

    const elements = new Map();
    globalThis.window = {
      innerWidth: 1280,
      innerHeight: 720,
      devicePixelRatio: 1,
      addEventListener() {},
      removeEventListener() {}
    };
    globalThis.document = {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, makeEl());
        return elements.get(id);
      },
      createElement() {
        return makeEl();
      }
    };

    const game = new InfernalRiseGame();
    game.assets.player = createMockClipMap();
    for (const k of Object.keys(ENEMY_DEFS)) game.assets.enemies[k] = createMockClipMap();
    for (const k of Object.keys(BOSS_DEFS)) game.assets.bosses[k] = createMockClipMap();

    game.returnToMenu();
    game.render();

    game.enterSanctuary();
    for (let i = 0; i < 15; i++) {
      game.update(1 / 60);
      game.render();
    }

    game.startRun();
    for (let i = 0; i < 20; i++) {
      game.update(1 / 60);
      game.render();
    }

    // Avanzar hasta la primera arena de jefe (Abismo Jefe)
    let room = game.runDirector.currentRoom;
    while (room && !room.isBossArena) {
      room = game.runDirector.advanceStage();
    }
    assert.ok(room && room.isBossArena, 'Debe existir arena de jefe');
    game.setupRoom(room, false);
    assert.ok(game.boss, 'Debe haberse instanciado BossActor');
    for (let i = 0; i < 15; i++) {
      game.update(1 / 60);
      game.render();
    }
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});

test('14. Regresiones: Vaelen accesible en Santuario, drop one-way seguro, modalToken y cofre de jefe', () => {
  const dir = new RunDirector();
  const sanct = dir.enterSanctuary();
  const pactAltar = sanct.altars.find((a) => a.kind === 'pact');
  assert.ok(pactAltar && sanct.npc);
  assert.ok(Math.abs(sanct.npc.x - pactAltar.x) > 80, 'NPC Vaelen debe estar separado de la Estela de Pactos');

  const abRoom = dir.startNewRun();
  const tp = dir.tilePhysics;
  const solidBody = { x: abRoom.spawn.x, y: (abRoom.rows - 2) * 16 - 30, w: 14, h: 30 };
  assert.equal(tp.isStandingOnOneWay(solidBody), false, 'Suelo sólido no se confunde con plataforma one-way');

  // Test SanctuaryUI modalToken: Ceniza Ardiente no cierra el relicario recién abierto
  const prevDoc = globalThis.document;
  try {
    const elements = new Map();
    const makeNode = () => ({
      innerHTML: '',
      textContent: '',
      style: {},
      classList: {
        set: new Set(['hidden']),
        add(c) { this.set.add(c); },
        remove(c) { this.set.delete(c); },
        toggle(c, f) { f ? this.set.delete(c) : this.set.add(c); },
        contains(c) { return this.set.has(c); }
      },
      addEventListener() {},
      appendChild() {},
      querySelector() { return makeNode(); }
    });
    globalThis.document = {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, makeNode());
        return elements.get(id);
      },
      createElement() { return makeNode(); }
    };

    const ui = new SanctuaryUI(new SaveManager('t_token'), () => {});
    const fakePlayer = { relics: [], addRelic(r) { this.relics.push(r); }, hp: 100 };
    ui.openBloodAltar(fakePlayer, { grantRandomRelicOrSouls() { ui.openRelicChoice(fakePlayer); } }, { used: false });
    const tokenBefore = ui.modalToken;
    const amber = BLOOD_PACTS.find((p) => p.id === 'pact_amber');
    amber.apply(fakePlayer, { grantRandomRelicOrSouls() { ui.openRelicChoice(fakePlayer); } });
    assert.ok(ui.modalToken > tokenBefore, 'Ceniza Ardiente reemplaza el modal con un nuevo token');
    assert.equal(ui.isOpen(), true, 'El modal de elección de reliquia permanece abierto');
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});

test('15. Todos los props, entradas, spawns y enemigos terrestres tienen soporte sólido', () => {
  const grounded = new Set(['U', 'X', 'Y', 'V', 'P', 'H', 'Q', 'O', 'F', 'K', 'A', '@', 'D', 'Z', '1', '2', '3', '4', '5', '8', '9', 'S', 'E', 'I']);
  for (const [id, tpl] of Object.entries(ROOM_TEMPLATES)) {
    const g = tpl.grid;
    for (let r = 0; r < g.length; r++) {
      for (let c = 0; c < g[r].length; c++) {
        const ch = g[r][c];
        if (grounded.has(ch)) {
          assert.ok(r + 1 < g.length, `Sala ${id} (${r},${c}) '${ch}' en el borde inferior sin soporte`);
          const below = g[r + 1][c];
          assert.ok(
            below === '#' || below === '=',
            `Sala ${id} (${r},${c}) '${ch}' sin soporte '#' o '=' debajo (tiene '${below}')`
          );
        }
        if (ch === 'D') {
          assert.ok(r >= 4, `Sala ${id} (${r},${c}) puerta D demasiado alta (r < 4)`);
          for (let dr = 1; dr <= 3; dr++) {
            assert.notEqual(
              g[r - dr][c],
              '#',
              `Sala ${id} (${r},${c}) puerta D bloqueada por '#' ${dr} fila(s) arriba`
            );
          }
        }
      }
    }
    for (const [entryKey, ent] of Object.entries(tpl.entries || {})) {
      const ec = Math.floor(ent.x / 16);
      const erBelow = Math.floor(ent.y / 16);
      const below = g[erBelow]?.[ec];
      assert.ok(
        below === '#' || below === '=',
        `Sala ${id} entry '${entryKey}' (${erBelow},${ec}) sin suelo '#' o '=' debajo (tiene '${below}')`
      );
    }
  }
});

test('16. Fluidez de combate-movimiento: ataque móvil, jump-cancel, cero congelamiento en combo normal y tap sub-frame', () => {
  // 1) Sub-frame tap no se pierde entre polls (ej. durante hitstop o frame drop)
  const tapInput = new InputManager();
  tapInput.handleKeyDown({ code: 'KeyJ', preventDefault() {} });
  tapInput.handleKeyUp({ code: 'KeyJ' });
  tapInput.poll(1 / 60);
  assert.equal(tapInput.justPressed('attack'), true, 'Tap rápido antes de poll no debe perderse');
  assert.equal(tapInput.consumeBuffer('attack'), true, 'El buffer táctil debe conservar el tap rápido');

  // 2) Golpe normal no congela GameLoop; ataque + movimiento continuo y jump-cancel funcionan al instante
  let freezeCalls = 0;
  const spyLoop = { freeze() { freezeCalls++; }, setSlowMo() {} };
  const dir = new RunDirector();
  const room = dir.startNewRun();
  const tp = dir.tilePhysics;
  const bus = new EventBus();
  const vfx = createMockVfx();
  const combat = new CombatEngine(bus, vfx, createMockRenderer(), spyLoop);
  const input = new InputManager();
  const player = new PlayerFSM(room.spawn.x, room.spawn.y, createMockClipMap(), new SaveManager('t_fluid').data, bus, vfx);

  for (let i = 0; i < 6; i++) {
    input.poll(1 / 60);
    player.update(1 / 60, input, room, tp, combat, [], null);
  }
  assert.equal(player.grounded, true);

  // Golpe normal contra enemigo no congela el loop
  const dummy = new EnemyEntity('skeleton', player.x + 14, player.y, createMockClipMap());
  combat.applyHitToEnemy(player, dummy, 1, 1.0);
  // Reset garantizando crit total <= 0 incluso con critBonus de arma para probar golpe básico determinista
  player.critChance = -1;
  freezeCalls = 0;
  dummy.staggerTimer = 0;
  combat.applyHitToEnemy(player, dummy, 1, 1.0);
  assert.equal(freezeCalls, 0, 'Un ataque básico sin crítico no debe congelar la simulación');

  // Correr a la derecha, atacar y cambiar inmediatamente a la izquierda: nunca se atasca y recupera RUN ágilmente
  input.downCodes.add('KeyD');
  for (let i = 0; i < 8; i++) {
    input.poll(1 / 60);
    player.update(1 / 60, input, room, tp, combat, [], null);
  }
  input.downCodes.delete('KeyD');
  input.downCodes.add('KeyJ');
  input.downCodes.add('KeyA');
  input.poll(1 / 60);
  input.downCodes.delete('KeyJ');
  player.update(1 / 60, input, room, tp, combat, [], null);
  assert.equal(player.state, PLAYER_STATES.ATTACK1);

  for (let i = 0; i < 12; i++) {
    input.poll(1 / 60);
    player.update(1 / 60, input, room, tp, combat, [], null);
  }
  assert.ok(player.vx < -40, `Kael debe desplazarse hacia atrás sin quedarse clavado (vx=${player.vx})`);
  assert.equal(player.state, PLAYER_STATES.RUN, 'Tras terminar los frames activos, debe cancelar recuperación a RUN al moverse');
  input.downCodes.delete('KeyA');

  // Jump-cancel inmediato tras atacar
  input.downCodes.add('KeyJ');
  input.poll(1 / 60);
  input.downCodes.delete('KeyJ');
  player.update(1 / 60, input, room, tp, combat, [], null);
  assert.equal(player.state, PLAYER_STATES.ATTACK1);

  input.downCodes.add('Space');
  input.poll(1 / 60);
  input.downCodes.delete('Space');
  player.update(1 / 60, input, room, tp, combat, [], null);
  assert.equal(player.state, PLAYER_STATES.JUMP, 'Saltar durante ataque debe responder al instante');
  assert.ok(player.vy < -200);
});

test('17. Salas ampliadas e IA táctica de enemigos/jefes (salto de plataforma, evasión, kiting, blink y salto de jefe)', () => {
  // 1) Dimensiones ampliadas en RoomCatalog
  const sanct = buildRoomFromTemplate('sanctuary');
  assert.ok(sanct.cols >= 60 && sanct.rows >= 22, 'Santuario ampliado');
  assert.equal(sanct.npc.y, (sanct.rows - 1) * 16, 'Vaelen alineado al suelo del Santuario ampliado');

  for (const [id, tpl] of Object.entries(ROOM_TEMPLATES)) {
    if (id === 'sanctuary') continue;
    const cols = tpl.grid[0].length;
    const rows = tpl.grid.length;
    if (tpl.isSafe) {
      assert.ok(cols >= 52 && rows >= 18, `Sala de descanso ${id} ampliada (${cols}x${rows})`);
    } else if (tpl.isBossArena) {
      assert.ok(cols >= 60 && rows >= 20, `Arena de jefe ${id} ampliada (${cols}x${rows})`);
    } else if (tpl.gates || tpl.shrines || ['necro_archives', 'summit_gauntlet'].includes(id)) {
      assert.ok(cols >= 52 && rows >= 22, `Cámara Metroidvania ${id} ampliada (${cols}x${rows})`);
    } else if (id === 'necro_bell_tower') {
      assert.ok(cols >= 52 && rows >= 26, `Campanario ${id} ampliado (${cols}x${rows})`);
    } else {
      assert.ok(cols >= 56 && rows >= 26, `Cámara de combate ${id} ampliada (${cols}x${rows})`);
    }
  }

  // 2) IA Enemiga: evitación de lava, salto de plataforma, retroceso del invocador y separación de manada
  const dir = new RunDirector();
  const room = dir.startNewRun(); // abyss_entry (60x26) con lava en fila 25 cols 18..27
  const tp = dir.tilePhysics;
  const bus = new EventBus();
  const vfx = createMockVfx();
  const combat = new CombatEngine(bus, vfx, createMockRenderer(), createMockLoop());
  const player = new PlayerFSM(room.spawn.x, room.spawn.y, createMockClipMap(), new SaveManager('t_ai').data, bus, vfx);

  // Evitación de lava en patrulla/persecución
  const lavaWatcher = new EnemyEntity('skeleton', 17 * 16 + 8, 25 * 16, createMockClipMap());
  assert.equal(lavaWatcher.hasFloorAhead(tp, 1), false, 'Enemigo detecta lava en fila derecha y evita caer');

  // Salto táctico al perseguir objetivo elevado sobre plataforma
  const jumper = new EnemyEntity('skeleton', 6 * 16, 25 * 16, createMockClipMap());
  jumper.grounded = true;
  player.x = 6 * 16;
  player.y = 21 * 16 - 30;
  jumper.update(1 / 60, player, tp, combat, [jumper], null);
  assert.ok(jumper.vy < -150, `Esqueleto debe saltar hacia plataforma superior (vy=${jumper.vy})`);

  // Kiting del Invocador Rúnico (retrocede si Kael se acerca demasiado)
  const necroDir = new RunDirector();
  necroDir.enterSanctuary();
  const necromancer = new EnemyEntity('necromancer', 240, (sanct.rows - 1) * 16, createMockClipMap());
  necromancer.grounded = true;
  necromancer.attackCooldown = 2.0;
  player.x = 210; // a la izquierda (< 68px de distancia)
  player.y = necromancer.y;
  necromancer.update(1 / 60, player, necroDir.tilePhysics, combat, [necromancer], null);
  assert.ok(necromancer.vx > 0, `Invocador debe retroceder lejos de Kael (vx=${necromancer.vx})`);

  // Separación de manada entre dos esqueletos solapados
  const s1 = new EnemyEntity('skeleton', 300, (sanct.rows - 1) * 16, createMockClipMap());
  const s2 = new EnemyEntity('skeleton', 302, (sanct.rows - 1) * 16, createMockClipMap());
  s1.grounded = true;
  s2.grounded = true;
  s1.attackCooldown = 2.0;
  s2.attackCooldown = 2.0;
  player.x = 420;
  player.y = s1.y;
  const beforeVx1 = s1.vx;
  s1.applyAllySeparation(1 / 60, [s1, s2], necroDir.tilePhysics);
  assert.ok(s1.vx < beforeVx1, 'Aliado cercano genera empuje de separación para flanqueo');

  // Fantasma acorralado realiza teletransporte táctico (blink)
  const phantom = new EnemyEntity('ghost', 250, 200, createMockClipMap());
  phantom.specialCooldown = 0;
  player.x = 240;
  player.y = 200;
  phantom.update(1 / 60, player, necroDir.tilePhysics, combat, [phantom], null);
  assert.ok(phantom.specialCooldown > 0, 'Fantasma debe activar teletransporte táctico al verse acorralado');

  // 3) BossActor salto sísmico anti-camping cuando Kael sube a plataformas altas
  const boss = new BossActor('demon_slime', 420, (sanct.rows - 1) * 16, createMockClipMap(), 1.0, 1.0, bus, vfx);
  boss.grounded = true;
  boss.leapCooldown = 0;
  player.x = 340;
  player.y = boss.y - 75;
  boss.update(1 / 60, player, necroDir.tilePhysics, combat, []);
  assert.equal(boss.state, 'WINDUP');
  assert.equal(boss.attackPattern, 3, 'Jefe debe elegir patrón LEAP (3) ante objetivo elevado');
});

test('18. Cero crashes en ataque a distancia (flyingEye/ghost/necromancer/angel), jefes, AudioEngine y LightingPass', () => {
  const dir = new RunDirector();
  const room = dir.enterSanctuary();
  const tp = dir.tilePhysics;
  const bus = new EventBus();
  const vfx = createMockVfx();
  const combat = new CombatEngine(bus, vfx, createMockRenderer(), createMockLoop());

  // 1) Todos los arquetipos enemigos completan ataque real (proyectiles incluidos) sin lanzar errores ni NaN
  for (const enemyType of Object.keys(ENEMY_DEFS)) {
    combat.clearRoom();
    const player = new PlayerFSM(260, room.spawn.y, createMockClipMap(), new SaveManager('t_crash').data, bus, vfx);
    const enemy = new EnemyEntity(
      enemyType,
      360,
      room.spawn.y - (ENEMY_DEFS[enemyType].flying ? 48 : 0),
      createMockClipMap()
    );
    const enemies = [enemy];
    let firedOrStruck = false;
    for (let i = 0; i < 420; i++) {
      player.hp = player.maxHp;
      player.invulnTimer = 0;
      if (!enemy.ranged) player.x += Math.sign(enemy.x - player.x) * 1.1;
      enemy.update(1 / 60, player, tp, combat, enemies, null);
      combat.update(1 / 60, player, room, enemies, null, tp);
      if (combat.enemyProjectiles.length > 0 || player.hp < player.maxHp || enemy.specialCooldown > 0) {
        firedOrStruck = true;
      }
      assert.ok(Number.isFinite(enemy.x) && Number.isFinite(enemy.y), `${enemyType} mantiene coords finitas`);
    }
    if (enemy.ranged) {
      assert.ok(firedOrStruck, `${enemyType} debe poder disparar sin TypeError`);
    }
  }

  // 2) Todos los jefes completan Fase I + Fase II sin excepciones ni NaN
  for (const bossId of Object.keys(BOSS_DEFS)) {
    combat.clearRoom();
    const player = new PlayerFSM(220, room.spawn.y, createMockClipMap(), new SaveManager('t_boss').data, bus, vfx);
    const boss = new BossActor(bossId, 420, room.spawn.y, createMockClipMap(), 1.0, 1.0, bus, vfx);
    const enemies = [];
    for (let i = 0; i < 600; i++) {
      player.hp = player.maxHp;
      if (i === 240) boss.takeDamage(Math.ceil(boss.maxHp * 0.55), 1, 0);
      boss.update(1 / 60, player, tp, combat, enemies);
      for (let j = enemies.length - 1; j >= 0; j--) {
        enemies[j].update(1 / 60, player, tp, combat, enemies, boss);
        if (enemies[j].removeFlag) enemies.splice(j, 1);
      }
      combat.update(1 / 60, player, room, enemies, boss, tp);
      assert.ok(Number.isFinite(boss.x) && Number.isFinite(boss.y), `Jefe ${bossId} mantiene coords finitas`);
    }
  }

  // 3) AudioEngine y LightingPass ignoran entradas inválidas / NaN sin lanzar excepciones
  const audio = new AudioEngine();
  audio.resume();
  audio.applyVolumes(Number.NaN, Infinity, -2);
  audio.setPaused(true);
  audio.playSwing(1);
  audio.playHit(true);
  audio.playParry();

  const prevDoc = globalThis.document;
  try {
    globalThis.document = {
      createElement: () => ({ width: 640, height: 360, getContext: () => ({}) })
    };
    const lighting = new LightingPass();
    lighting.addLight(Number.NaN, 100, 80);
    lighting.addLight(100, 100, -10);
    lighting.addLight(120, 140, 70, '#ff9248', 0.8);
    assert.equal(lighting.lights.length, 1, 'LightingPass debe descartar luces NaN o radio inválido');
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});

test('19. Expansión: Minotauro, bifurcación, Pogo aéreo, Antiaéreo, 4 Armas, Sinergias, Estilo, Boss Rush y Logros', () => {
  // 1) Ruta opcional al Minotauro vía muro secreto en abyss_shaft + retorno a abyss_rest + Boss Rush de 5 jefes
  assert.ok(ROOM_TEMPLATES.minotaur_vault, 'Debe existir la sala oculta minotaur_vault');
  const secExit = ROOM_TEMPLATES.abyss_shaft.exits.find((e) => e.targetRoomId === 'minotaur_vault');
  assert.ok(secExit && secExit.secret, 'abyss_shaft debe conectar con minotaur_vault por pasaje secreto');
  const dir = new RunDirector();
  dir.startNewRun(1);
  assert.equal(dir.ngPlusLevel, 1);
  dir.advanceStage(); // abyss_shaft
  const vault = dir.advanceStage('minotaur_vault');
  assert.equal(vault.id, 'minotaur_vault');
  assert.equal(vault.bossId, 'minotaur');
  const backRest = dir.advanceStage();
  assert.equal(backRest.id, 'abyss_rest', 'Al vencer al Minotauro debe regresar a abyss_rest');
  assert.ok(backRest.merchant, 'abyss_rest debe incluir al mercader Vespera');

  const rushDir = new RunDirector();
  const seenBossRooms = [];
  let rRoom = rushDir.startBossRush(0);
  while (rRoom) {
    seenBossRooms.push(rRoom.id);
    rRoom = rushDir.advanceStage();
  }
  assert.deepEqual(seenBossRooms, BOSS_RUSH_SEQUENCE, 'Boss Rush recorre los 5 jefes exactos');

  // 2) Santuario posee Yunque de Forja y el pasaje secreto inferior de abyss_shaft descansa en suelo sólido
  const sanct = dir.enterSanctuary();
  assert.ok(sanct.props.some((p) => p.kind === 'anvil'), 'Santuario debe incluir Yunque de Forja');
  const shaftCols = ROOM_TEMPLATES.abyss_shaft.grid[0].length;
  assert.equal(ROOM_TEMPLATES.abyss_shaft.grid[secExit.rowEnd][shaftCols - 1], '?', 'Pasaje secreto cubierto por muro rompible ?');
  assert.equal(ROOM_TEMPLATES.abyss_shaft.grid[secExit.rowEnd + 1][shaftCols - 1], '#', 'Pasaje secreto debe apoyarse en suelo sólido');

  // 3) Combate direccional (Pogo vs enemigo/pinchos, Antiaéreo, Tormenta Arcana), Estilo, Sinergias y Armas
  const bus = new EventBus();
  const vfx = createMockVfx();
  const combat = new CombatEngine(bus, vfx, createMockRenderer(), createMockLoop());
  const save = new SaveManager('t_exp');
  const beforeSouls = save.data.souls;
  save.setWeaponStyle('crimson_scythe');
  assert.equal(save.data.weaponStyle, 'crimson_scythe');
  assert.ok(save.unlockAchievement('minotaur_slayer', 120));
  assert.equal(save.unlockAchievement('minotaur_slayer', 120), false, 'Logro ya desbloqueado no paga doble');
  assert.equal(save.data.souls, beforeSouls + 120);

  const player = new PlayerFSM(240, 200, createMockClipMap(), save.data, bus, vfx);
  assert.equal(player.weaponDef.id, 'crimson_scythe');
  assert.equal(Object.keys(WEAPON_STYLES).length, 4);
  player.addRelic(RELIC_POOL.find((r) => r.id === 'blood_fang'));
  player.addRelic(RELIC_POOL.find((r) => r.id === 'crimson_edge'));
  assert.ok(player.hasSynergy('blood_frenzy'), 'Debe activar sinergia Frenesí Carmesí');
  assert.equal(getActiveSynergies(['arcane_twin', 'quicksilver'])[0].id, 'arcane_tempest');
  for (const syn of RELIC_SYNERGIES) {
    assert.ok(syn.requires.every((id) => RELIC_POOL.some((r) => r.id === id)), `Sinergia ${syn.id} usa reliquias válidas`);
  }
  assert.ok(RELIC_SYNERGIES.length >= 7, 'Incluye sinergias base + expansión');
  assert.ok(ACHIEVEMENT_DEFS.length >= 11, 'Incluye logros base + expansión');

  // Pogo aéreo contra enemigo y contra pinchos
  const spikeRoom = dir.startNewRun();
  const tp = dir.tilePhysics;
  player.grounded = false;
  player.vy = 120;
  player.canAirDash = false;
  player.attackDir = 'down';
  player.attackActive = true;
  player.pogoUsedThisSwing = false;
  player.hitSetThisSwing.clear();
  const enemy = new EnemyEntity('bloodFiend', player.x + 2, player.y + 24, createMockClipMap());
  combat.resolvePlayerSwing(player, player.getAttackHitbox(), spikeRoom, [enemy], null, 1, tp);
  assert.ok(player.vy < -200, 'Pogo aéreo contra enemigo debe impulsar al jugador hacia arriba');
  assert.ok(player.canAirDash, 'Pogo aéreo debe recargar Air Dash');

  // Pinchos debajo del jugador para validar pogo sobre terreno
  const spikeCol = 12;
  const spikeRow = 10;
  spikeRoom.grid[spikeRow * spikeRoom.cols + spikeCol] = TILE_TYPES.SPIKE;
  player.x = spikeCol * 16 + 2;
  player.y = spikeRow * 16 - player.h - 14;
  player.grounded = false;
  player.vy = 90;
  player.attackDir = 'down';
  player.pogoUsedThisSwing = false;
  player.hitSetThisSwing.clear();
  combat.resolvePlayerSwing(player, player.getAttackHitbox(), spikeRoom, [], null, 1, tp);
  assert.ok(player.vy < -200, 'Pogo contra pinchos debe rebotar al jugador hacia arriba');

  // Ataque Antiaéreo y Tormenta Arcana (Arriba + Arcano)
  const inp = new InputManager();
  inp.handleKeyDown({ code: 'KeyW', preventDefault() {} });
  inp.handleKeyDown({ code: 'KeyU', preventDefault() {} });
  inp.poll(1 / 60);
  player.grounded = true;
  player.mana = player.maxMana;
  player.enterState(PLAYER_STATES.IDLE);
  player.update(1 / 60, inp, spikeRoom, tp, combat, [], null);
  assert.equal(combat.playerProjectiles.length, 3, 'Arriba + Arcano debe invocar 3 proyectiles ascendentes');

  // Medidor de Estilo
  player.addStylePoints(260);
  assert.equal(player.getStyleInfo().rank, 'INFERNAL');
});

test('20. Integridad limpia de assets/: cero faltantes y cero archivos huérfanos en disco', () => {
  const referenced = new Set();
  const track = (p) => { if (typeof p === 'string' && p.startsWith('assets/')) referenced.add(p.replace(/\\/g, '/')); };
  for (const c of Object.values(PLAYER_CLIPS)) track(c.path);
  for (const en of Object.values(ENEMY_SHEETS)) {
    for (const cl of Object.values(en.clips)) {
      track(cl.path);
      for (const p of cl.paths || []) track(p);
    }
  }
  for (const bs of Object.values(BOSS_SHEETS)) {
    for (const cl of Object.values(bs.clips)) {
      track(cl.path);
      for (const p of cl.paths || []) track(p);
    }
  }
  for (const val of Object.values(ENV_PATHS)) {
    if (typeof val === 'string') track(val);
    else if (Array.isArray(val)) val.forEach(track);
  }
  const fontsCss = fs.readFileSync(path.resolve('assets/fonts/fonts.css'), 'utf8');
  for (const m of fontsCss.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)) {
    referenced.add(`assets/fonts/${m[1].replace(/^\.\//, '')}`);
  }
  referenced.add('assets/fonts/fonts.css');

  for (const ref of referenced) {
    assert.ok(fs.existsSync(path.resolve(ref)), `Asset referenciado faltante en disco: ${ref}`);
  }

  const walk = (dir) => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else out.push(full.replace(/\\/g, '/'));
    }
    return out;
  };
  const onDisk = walk('assets');
  const orphans = onDisk.filter((f) => !referenced.has(f));
  assert.deepEqual(orphans, [], `Assets huérfanos sin usar encontrados: ${orphans.join(', ')}`);
});

test('21. Blasphemous II / Castlevania / Ragebound: Ledge Mantle, Backdash, Picado, Campana+Fantasma, Muro Secreto, Ejecución y 5 Subarmas', () => {
  const bus = new EventBus();
  const vfx = createMockVfx();
  const combat = new CombatEngine(bus, vfx, createMockRenderer(), createMockLoop());
  const save = new SaveManager('t_blasphemous');
  const dir = new RunDirector();
  const room = dir.startNewRun();
  const tp = dir.tilePhysics;
  const player = new PlayerFSM(room.spawn.x, room.spawn.y, createMockClipMap(), save.data, bus, vfx);

  // 1) Hot-swap de Armas y Subarmas (4 armas + 5 subarmas)
  assert.equal(WEAPON_ORDER.length, 4);
  assert.equal(SUBWEAPON_ORDER.length, 5);
  player.setWeaponStyle('ash_blade');
  player.cycleWeapon(false);
  assert.equal(player.weaponStyle, 'crimson_scythe');
  player.cycleWeapon(false);
  assert.equal(player.weaponStyle, 'quicksilver_daggers');
  player.cycleWeapon(false);
  assert.equal(player.weaponStyle, 'eclipse_greatsword');
  player.cycleWeapon(false);
  assert.equal(player.weaponStyle, 'ash_blade');

  player.setSubweapon('kunai');
  const seenSubs = [];
  for (let i = 0; i < 5; i++) {
    seenSubs.push(player.subweapon);
    player.cycleSubweapon();
  }
  assert.deepEqual(seenSubs, ['kunai', 'axe', 'holy_fire', 'cross', 'chrono_watch']);

  // 2) Campana activa puentes fantasma, Muro Secreto abre paso y Candelabro dropea orbe
  tp.setTile(15, 10, TILE_TYPES.BELL);
  tp.setTile(17, 10, TILE_TYPES.PHANTOM);
  tp.setTile(19, 10, TILE_TYPES.SECRET);
  tp.setTile(21, 10, TILE_TYPES.CANDLE);
  assert.equal(tp.isStandingOnOneWay({ x: 17 * 16 + 1, y: 10 * 16 - 31, w: 14, h: 30 }), false, 'Puente fantasma empieza inactivo');
  assert.equal(tp.isSolidTile(19, 10), true, 'Muro secreto empieza sólido');

  const wideHitbox = { x: 15 * 16 - 4, y: 10 * 16 - 4, w: 7 * 16 + 8, h: 24, dir: 'down', combo: 1 };
  combat.resolvePlayerSwing(player, wideHitbox, room, [], null, 1, tp);
  assert.ok(tp.phantomTimer > 3, 'Campana activa temporizador de puentes fantasma');
  assert.equal(tp.isStandingOnOneWay({ x: 17 * 16 + 1, y: 10 * 16 - 31, w: 14, h: 30 }), true, 'Puente fantasma se vuelve pisable al tocar campana');
  assert.equal(tp.isSolidTile(19, 10), false, 'Muro secreto se destruye al golpearlo');
  assert.equal(tp.brokenCandles.size, 1, 'Candelabro se rompe al golpearlo');
  assert.ok(room.pickups.length >= 2, 'Muro secreto y candelabro generan pickups');

  // 3) Pogo sobre sierra móvil
  room.saws.push({ x1: 220, y1: 180, x2: 220, y2: 180, radius: 10, speed: 0, phase: 0 });
  player.x = 213;
  player.y = 148;
  player.grounded = false;
  player.vy = 110;
  player.pogoUsedThisSwing = false;
  player.attackDir = 'down';
  combat.sawClock = 0;
  combat.resolvePlayerSwing(player, player.getAttackHitbox(), room, [], null, 1, tp);
  assert.ok(player.vy < -200, 'Pogo contra sierra rotatoria debe impulsar arriba a Kael');

  // 4) Backdash + Picado Sísmico + Ledge Mantle
  const inp = new InputManager();
  player.facing = 1;
  player.grounded = true;
  player.enterState(PLAYER_STATES.IDLE);
  inp.handleKeyDown({ code: 'KeyV', preventDefault() {} });
  inp.poll(1 / 60);
  player.update(1 / 60, inp, room, tp, combat, [], null);
  inp.handleKeyUp({ code: 'KeyV' });
  assert.equal(player.state, PLAYER_STATES.BACKDASH, 'Tecla V/Ctrl debe activar Backdash');
  assert.ok(player.vx < -200, 'Backdash debe retroceder rápido respecto a facing');
  assert.ok(player.invulnTimer > 0.1, 'Backdash otorga i-frames breves');

  // Ledge grab detection en esquina libre
  tp.setTile(28, 12, TILE_TYPES.SOLID);
  tp.setTile(28, 11, TILE_TYPES.AIR);
  tp.setTile(28, 10, TILE_TYPES.AIR);
  tp.setTile(27, 11, TILE_TYPES.AIR);
  tp.setTile(27, 10, TILE_TYPES.AIR);
  const grab = tp.findLedgeGrab({ x: 28 * 16 - 14, y: 12 * 16 - 1, w: 14, h: 30, grounded: false, vy: 20 }, 1);
  assert.ok(grab && grab.col === 28 && grab.row === 12, 'findLedgeGrab detecta saliente escalable');

  // Plunge slam rompe CRUMBLE underfoot y lanza onda de choque
  tp.setTile(20, 20, TILE_TYPES.CRUMBLE);
  player.x = 20 * 16 + 1;
  player.y = 20 * 16 - player.h;
  player.grounded = true;
  player.plungeHitSet.clear();
  combat.triggerPlungeSlam(player, room, [], null, tp);
  assert.equal(tp.getTile(20, 20), TILE_TYPES.AIR, 'Picado destruye bloques frágiles bajo Kael');

  // 5) Ejecución Barroca + Hipercarga 2.1x + Subarmas (Axe, Holy Fire, Cross)
  const victim = new EnemyEntity('skeleton', player.x + 18, player.y, createMockClipMap());
  victim.state = 'STAGGER';
  player.hp = Math.max(10, player.maxHp - 20);
  player.mana = 10;
  const okExec = combat.performExecution(player, victim);
  assert.equal(okExec, true);
  assert.equal(victim.dead, true, 'Ejecución elimina al enemigo aturdido');
  assert.ok(player.hyperchargeTimer > 3, 'Ejecución activa Hipercarga');
  assert.ok(player.mana > 10, 'Ejecución restaura Maná');

  // Hipercarga se consume potenciando el próximo golpe
  const tank = new EnemyEntity('warden', player.x + 20, player.y, createMockClipMap());
  const hpBefore = tank.hp;
  player.critChance = 0;
  combat.applyHitToEnemy(player, tank, 1, 1.0);
  assert.equal(player.hyperchargeTimer, 0, 'Hipercarga se consume al impactar');
  assert.ok(hpBefore - tank.hp > player.baseDamage * 2, 'Hipercarga aplica multiplicador masivo 2.1x');

  // Fuego Sagrado genera zona en tierra y Cruz retorna como bumerán
  combat.clearRoom();
  player.mana = player.maxMana;
  player.setSubweapon('holy_fire');
  combat.spawnPlayerProjectile(200, 180, 120, 40, 26, SUBWEAPON_DEFS.holy_fire.color, false, { kind: 'holy_fire', gravity: 690, life: 1.0 });
  combat.playerProjectiles[0].y = (room.rows - 1) * 16 - 2; // impacto contra suelo
  combat.update(1 / 60, player, room, [], null, tp);
  assert.ok(combat.fireZones.length >= 1, 'Fuego Sagrado genera zona ardiente al impactar suelo');

  combat.clearRoom();
  combat.spawnPlayerProjectile(200, 150, 260, 0, 28, '#fbbf24', true, { kind: 'cross', boomerang: true, life: 1.75 });
  for (let i = 0; i < 65; i++) combat.update(1 / 60, player, room, [], null, tp);
  assert.ok(combat.playerProjectiles[0].flippedBoomerang, 'Cruz Bumerán invierte su sentido tras alejarse');
});

test('22. Mundo Metroidvania conectado: bordes transitables, persistencia de caché, sellos de jefe y BFS de alcanzabilidad', () => {
  // 1) Consistencia espacial del mapa global (sin solapamientos y enlaces recíprocos)
  const occupied = new Map();
  for (const [id, tpl] of Object.entries(ROOM_TEMPLATES)) {
    const mr = tpl.mapRect;
    for (let dx = 0; dx < mr.w; dx++) {
      for (let dy = 0; dy < mr.h; dy++) {
        const key = `${mr.x + dx},${mr.y + dy}`;
        assert.ok(!occupied.has(key), `Solapamiento en mapRect ${key}: ${occupied.get(key)} y ${id}`);
        occupied.set(key, id);
      }
    }
    for (const ex of tpl.exits) {
      if (ex.targetRoomId === 'VICTORY') continue;
      const dst = ROOM_TEMPLATES[ex.targetRoomId];
      assert.ok(dst, `Salida de ${id} apunta a sala inexistente ${ex.targetRoomId}`);
      assert.ok(dst.entries?.[ex.targetEntry], `Entrada ${ex.targetEntry} no existe en ${ex.targetRoomId}`);
      assert.ok(
        dst.exits.some((b) => b.targetRoomId === id),
        `Falta salida recíproca desde ${ex.targetRoomId} hacia ${id}`
      );
    }
  }

  // 2) Alcanzabilidad algorítmica BFS en TODAS las 14 salas y desde TODAS sus entradas
  for (const [id, tpl] of Object.entries(ROOM_TEMPLATES)) {
    const g = tpl.grid;
    const rows = g.length;
    const cols = g[0].length;
    for (const [entryKey, ent] of Object.entries(tpl.entries)) {
      let bellActive = false;
      const brokenQ = new Set();
      let progress = true;
      const visited = new Set();
      const ec = Math.max(0, Math.min(cols - 1, Math.floor(ent.x / 16)));
      const er = Math.max(1, Math.min(rows - 2, Math.floor((ent.y - 2) / 16)));
      const isSolidChar = (c, r) => (c < 0 || c >= cols || r < 0 || r >= rows ? r < rows : g[r][c] === '#' || (g[r][c] === '?' && !brokenQ.has(`${c},${r}`)));
      const isSupportChar = (c, r) => isSolidChar(c, r) || g[r]?.[c] === '=' || (bellActive && g[r]?.[c] === '%');
      const canOccupy = (c, r) => c >= 0 && c < cols && r >= 1 && r < rows && !isSolidChar(c, r) && !isSolidChar(c, r - 1) && g[r][c] !== '~' && g[r][c] !== '^';

      visited.add(`${ec},${er}`);
      const queue = [[ec, er]];
      while (progress) {
        progress = false;
        while (queue.length) {
          const [c, r] = queue.shift();
          for (let dc = -3; dc <= 3; dc++) {
            for (let dr = -3; dr <= 2; dr++) {
              if (g[r + dr]?.[c + dc] === 'G' && !bellActive) {
                bellActive = true;
                progress = true;
              }
              if (Math.abs(dc) <= 2 && Math.abs(dr) <= 1 && g[r + dr]?.[c + dc] === '?') {
                const bq = [[c + dc, r + dr]];
                while (bq.length) {
                  const [qc, qr] = bq.shift();
                  const qk = `${qc},${qr}`;
                  if (brokenQ.has(qk) || g[qr]?.[qc] !== '?') continue;
                  brokenQ.add(qk);
                  progress = true;
                  bq.push([qc + 1, qr], [qc - 1, qr], [qc, qr + 1], [qc, qr - 1]);
                }
              }
            }
          }
          const pushNode = (nc, nr) => {
            const nk = `${nc},${nr}`;
            if (!visited.has(nk) && canOccupy(nc, nr)) {
              visited.add(nk);
              queue.push([nc, nr]);
            }
          };
          const grounded = isSupportChar(c, r + 1) || g[r][c] === 'L';
          if (g[r][c] === 'L') {
            if (r - 1 >= 0 && (g[r - 1][c] === 'L' || isSupportChar(c, r))) pushNode(c, r - 1);
            if (r + 1 < rows && g[r + 1][c] === 'L') pushNode(c, r + 1);
          }
          for (const dc of [-1, 1]) {
            if (!canOccupy(c + dc, r)) continue;
            if (isSupportChar(c + dc, r + 1) || g[r][c + dc] === 'L') pushNode(c + dc, r);
            else {
              for (let fr = r + 1; fr < rows - 1; fr++) {
                if (isSolidChar(c + dc, fr) || g[fr][c + dc] === '~' || g[fr][c + dc] === '^') break;
                if (isSupportChar(c + dc, fr + 1) || g[fr][c + dc] === 'L') {
                  pushNode(c + dc, fr);
                  if (g[fr][c + dc] !== 'L') break;
                }
              }
            }
          }
          if (grounded) {
            for (let dr = -3; dr <= 3; dr++) {
              for (let dx = -5; dx <= 5; dx++) {
                const nc = c + dx;
                const nr = r - dr;
                if (nr < 1 || nr >= rows - 1 || nc < 0 || nc >= cols) continue;
                if (dr === 3 && Math.abs(dx) > 4) continue;
                if (!canOccupy(nc, nr) || !(isSupportChar(nc, nr + 1) || g[nr][nc] === 'L')) continue;
                if (dr >= 2 && isSolidChar(c, r - 1) && isSolidChar(nc, r - 1)) continue;
                pushNode(nc, nr);
              }
            }
          }
          for (let gc = 0; gc < cols; gc++) {
            for (let gr = 0; gr < rows; gr++) {
              if (g[gr][gc] !== 'R' || Math.hypot(gc - c, gr - r) > 7.2) continue;
              for (let tc = Math.max(1, gc - 6); tc <= Math.min(cols - 2, gc + 6); tc++) {
                for (let tr = Math.max(1, gr - 1); tr <= Math.min(rows - 2, gr + 6); tr++) {
                  if (canOccupy(tc, tr) && (isSupportChar(tc, tr + 1) || g[tr][tc] === 'L')) pushNode(tc, tr);
                }
              }
            }
          }
        }
        if (progress) for (const vk of visited) queue.push(vk.split(',').map(Number));
      }

      for (const ex of tpl.exits) {
        let reached = false;
        if (ex.side === 'left' || ex.side === 'right') {
          const nearCol = ex.side === 'left' ? 1 : cols - 2;
          const borderCol = ex.side === 'left' ? 0 : cols - 1;
          for (let r = ex.rowStart; r <= ex.rowEnd; r++) {
            if (visited.has(`${nearCol},${r}`) || visited.has(`${borderCol},${r}`)) reached = true;
          }
        } else if (ex.side === 'top') {
          for (let c = ex.colStart; c <= ex.colEnd; c++) {
            if (visited.has(`${c},0`) || visited.has(`${c},1`)) reached = true;
          }
        } else if (ex.side === 'bottom') {
          for (let c = ex.colStart; c <= ex.colEnd; c++) {
            if (visited.has(`${c},${rows - 2}`)) reached = true;
          }
        }
        assert.ok(reached, `Salida ${ex.side}->${ex.targetRoomId} inalcanzable en ${id} desde ${entryKey}`);
      }
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const ch = g[r][c];
          if (ch === 'X' || ch === 'V' || ch === 'Y' || ch === 'H' || ch === 'P') {
            let near = false;
            for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
              if (visited.has(`${c + dc},${r + dr}`)) near = true;
            }
            assert.ok(near, `Objeto '${ch}' en (${r},${c}) de ${id} inalcanzable desde ${entryKey}`);
          }
        }
      }
    }
  }

  // 3) Transición física por bordes, bloqueo de jefe, bucle secreto del Minotauro y caché persistente
  const dir = new RunDirector();
  const sRoom = dir.enterSanctuary();
  const rightEx = dir.tilePhysics.checkEdgeExit({ x: sRoom.width - 14, y: 19 * 16, w: 14, h: 30 }, sRoom);
  assert.ok(rightEx && rightEx.targetRoomId === 'abyss_entry', 'Caminar al borde derecho del Santuario entra al Abismo');

  const tr1 = dir.transitionByExit(rightEx);
  assert.equal(tr1.room.id, 'abyss_entry');
  assert.equal(tr1.entryKey, 'left');
  tr1.room.chests[0].opened = true;

  // Avanza a abyss_shaft y rompe muro secreto hacia minotaur_vault
  const toShaftEx = tr1.room.exits.find((e) => e.side === 'right');
  const tr2 = dir.transitionByExit(toShaftEx);
  assert.equal(tr2.room.id, 'abyss_shaft');
  const minEx = tr2.room.exits.find((e) => e.targetRoomId === 'minotaur_vault');
  dir.tilePhysics.revealSecretAtRect({ x: (tr2.room.cols - 3) * 16, y: 28 * 16, w: 48, h: 32 });
  assert.equal(dir.tilePhysics.isSolidTile(tr2.room.cols - 1, 29), false, 'Muro secreto inferior debe abrirse para pasar');

  const tr3 = dir.transitionByExit(minEx);
  assert.equal(tr3.room.id, 'minotaur_vault');
  assert.equal(tr3.room.locked, true, 'Arena del Minotauro bloqueada al entrar');
  assert.equal(dir.tilePhysics.checkEdgeExit({ x: 0, y: 19 * 16, w: 14, h: 30 }, tr3.room), null, 'Salida bloqueada mientras el jefe siga vivo');

  // Tras vencer al Minotauro, las salidas se liberan y el pozo superior lleva a abyss_rest
  tr3.room.locked = false;
  tr3.room.bossDefeated = true;
  const topEx = dir.tilePhysics.checkEdgeExit({ x: 29 * 16, y: 0, w: 14, h: 30 }, tr3.room);
  assert.ok(topEx && topEx.targetRoomId === 'abyss_rest', 'Escalar chimenea superior del Minotauro lleva a abyss_rest');
  const tr4 = dir.transitionByExit(topEx);
  assert.equal(tr4.room.id, 'abyss_rest');
  assert.equal(tr4.entryKey, 'bottom');

  // Retroceder hacia minotaur_vault y luego abyss_entry preserva jefe derrotado y cofre abierto
  const downHatchEx = tr4.room.exits.find((e) => e.side === 'bottom');
  const backVault = dir.transitionByExit(downHatchEx);
  assert.equal(backVault.room.id, 'minotaur_vault');
  assert.equal(backVault.room.bossDefeated, true, 'Caché conserva derrota del jefe al retroceder');
  assert.equal(backVault.room.locked, false, 'Caché conserva salidas desbloqueadas al retroceder');

  const backEntry = dir.transitionByExit(
    backVault.room.exits.find((e) => e.side === 'left')
  );
  assert.equal(backEntry.room.id, 'abyss_shaft');
  const toEntryAgain = dir.transitionByExit(backEntry.room.exits.find((e) => e.side === 'left'));
  assert.equal(toEntryAgain.room.id, 'abyss_entry');
  assert.equal(toEntryAgain.room.chests[0].opened, true, 'Caché conserva cofre abierto al retroceder por varias salas');

  // Minimapa refleja salas visitadas y jefe abatido
  const mm = dir.getMinimapData();
  assert.ok(mm.rooms.some((r) => r.id === 'abyss_entry' && r.current), 'Minimapa marca sala actual');
  assert.ok(mm.rooms.some((r) => r.id === 'minotaur_vault' && r.visited && r.bossDefeated), 'Minimapa conserva estado de sala secreta descubierta');
});

test('23. Regresión de debugging exhaustivo: sanitización de guardado, física de bordes, parry de sierras, Fuego Sagrado, cancelCapture y seguridad ante nulos', () => {
  // 1) SaveManager.load() sanitiza datos corruptos, NaN, negativos y bindings inválidos
  const prevWin = globalThis.window;
  try {
    const storeMap = new Map();
    storeMap.set('corrupt_save_key', JSON.stringify({
      souls: -500,
      ashes: 'NaN',
      runs: null,
      deaths: 12.9,
      talents: { vigor: 99, edge: -4 },
      pacts: { emberTide: 9, ironFoes: 'bad' },
      codexSeen: ['minotaur', '', 42],
      weaponStyle: 'invalid_weapon',
      subweapon: 'invalid_sub',
      settings: {
        masterVol: 5,
        musicVol: -2,
        sfxVol: 'oops',
        screenShake: 9,
        bindings: { jump: [''], attack: ['KeyZ'] }
      }
    }));
    globalThis.window = {
      localStorage: {
        getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
        setItem: (k, v) => { storeMap.set(k, v); },
        removeItem: (k) => { storeMap.delete(k); }
      }
    };
    const saveMgr = new SaveManager('corrupt_save_key');
    assert.equal(saveMgr.data.souls, 0);
    assert.equal(saveMgr.data.ashes, 0);
    assert.equal(saveMgr.data.runs, 0);
    assert.equal(saveMgr.data.deaths, 12);
    assert.equal(saveMgr.data.talents.vigor, 5);
    assert.equal(saveMgr.data.talents.edge, 0);
    assert.equal(saveMgr.data.pacts.emberTide, 2);
    assert.equal(saveMgr.data.pacts.ironFoes, 0);
    assert.deepEqual(saveMgr.data.codexSeen, ['minotaur']);
    assert.equal(saveMgr.data.weaponStyle, 'ash_blade');
    assert.equal(saveMgr.data.subweapon, 'kunai');
    assert.equal(saveMgr.data.settings.masterVol, 1);
    assert.equal(saveMgr.data.settings.musicVol, 0);
    assert.equal(saveMgr.data.settings.sfxVol, 0.7);
    assert.equal(saveMgr.data.settings.screenShake, 1.5);
    assert.ok(Array.isArray(saveMgr.data.settings.bindings.jump) && saveMgr.data.settings.bindings.jump.length > 0);
    assert.deepEqual(saveMgr.data.settings.bindings.attack, ['KeyZ']);
  } finally {
    globalThis.window = prevWin;
  }

  // 2) CombatEngine: seguridad ante subsistemas nulos, dt inválido, clearRoom, holy_fire en el aire, OOB y Saw Parry sin multiconteo
  const dir = new RunDirector();
  const room = dir.startNewRun();
  const tp = dir.tilePhysics;
  const bus = new EventBus();
  let sawParries = 0;
  bus.on('combat:parry', () => { sawParries++; });

  const player = new PlayerFSM(room.spawn.x, room.spawn.y, createMockClipMap(), new SaveManager('t').data, bus, null);
  const combat = new CombatEngine(bus, null, null, null);
  combat._pendingChainLightning = { from: null, x: 100, y: 100, dmg: 15, facing: 1 };
  combat.sawClock = 12.5;
  combat.clearRoom();
  assert.equal(combat._pendingChainLightning, null);
  assert.equal(combat.sawClock, 0);

  combat.update(Number.NaN, player, room, null, null, null);
  combat.update(0, player, room, null, null, null);

  // Fuego Sagrado que expira en el aire sin impactar suelo NO crea zona de fuego
  combat.spawnPlayerProjectile(room.spawn.x, room.spawn.y - 32, 0, 0, 20, '#fb923c', false, { kind: 'holy_fire', life: 0.01 });
  combat.update(0.05, player, room, [], null, tp);
  assert.equal(combat.playerProjectiles.length, 0);
  assert.equal(combat.fireZones.length, 0, 'holy_fire expirado en aire no debe crear zona de fuego');

  // Proyectiles fuera de límites se depuran correctamente
  combat.spawnPlayerProjectile(-100, 100, -100, 0, 10);
  combat.spawnEnemyProjectile(tp.width + 100, 100, 100, 0, 10);
  combat.update(1 / 60, player, room, [], null, tp);
  assert.equal(combat.playerProjectiles.length, 0);
  assert.equal(combat.enemyProjectiles.length, 0);

  // Saw Parry emite una sola vez aunque se solapen múltiples frames
  const sawRoom = {
    ...room,
    saws: [{ x: player.x + 8, y: player.y + 14, rangeX: 0, rangeY: 0, r: 10 }]
  };
  player.invulnTimer = 0;
  player.enterState(PLAYER_STATES.PARRY);
  for (let i = 0; i < 4; i++) {
    combat.update(1 / 60, player, sawRoom, [], null, tp);
  }
  assert.equal(sawParries, 1, 'Parry de sierra debe dispararse una sola vez por ventana');
  assert.ok(player.invulnTimer >= 0.2, 'Parry de sierra otorga invulnerabilidad breve');
  assert.equal(player.hp, player.maxHp);

  // 3) TilePhysics: rechazo de agarre en salientes con pinchos/lava y bloqueo de bordes para jefes/enemigos
  const cols = 12;
  const rows = 10;
  const makeTestTP = (hazardTile) => {
    const grid = new Uint8Array(cols * rows);
    for (let c = 0; c < cols; c++) grid[(rows - 1) * cols + c] = TILE_TYPES.SOLID;
    grid[5 * cols + 6] = TILE_TYPES.SOLID;
    if (hazardTile !== TILE_TYPES.AIR) grid[4 * cols + 6] = hazardTile;
    return new TilePhysics(cols, rows, grid, {
      exits: [{ side: 'left', rowStart: 1, rowEnd: 8, targetRoomId: 'x' }],
      locked: false
    });
  };

  const ledgeBody = { x: 6 * 16 - 14 - 1, y: 5 * 16 - 2, w: 14, h: 28, vx: 0, vy: 30, grounded: false };
  assert.equal(makeTestTP(TILE_TYPES.SPIKE).findLedgeGrab(ledgeBody, 1), null, 'No agarrar saliente con pinchos encima');
  assert.equal(makeTestTP(TILE_TYPES.HAZARD).findLedgeGrab(ledgeBody, 1), null, 'No agarrar saliente con magma encima');
  assert.ok(makeTestTP(TILE_TYPES.AIR).findLedgeGrab(ledgeBody, 1), 'Saliente despejado sí permite agarre');

  const tpBorder = makeTestTP(TILE_TYPES.AIR);
  const boss = new BossActor('minotaur', 100, 80, null, 1, 1, bus, null);
  assert.equal(boss.type, 'minotaur');
  assert.equal(boss.bossId, 'minotaur');
  assert.equal(tpBorder.isSolidTile(-1, 4, boss), true, 'Borde abierto bloquea a BossActor');
  assert.equal(tpBorder.isSolidTile(-1, 4, {}), false, 'Borde abierto permanece transitable para el jugador');

  const enemy = new EnemyEntity('skeleton', 2, 80, null);
  enemy.vx = -200;
  enemy.stepPhysics(tpBorder, 1 / 60);
  assert.ok(enemy.x >= 6, 'EnemyEntity queda contenido dentro del margen izquierdo');
  enemy.y = tpBorder.height + 24;
  enemy.stepPhysics(tpBorder, 1 / 60);
  assert.equal(enemy.dead, true, 'EnemyEntity que cae al abismo muere limpiamente');

  const deadPlayer = new PlayerFSM(200, 80, null, new SaveManager('t2').data, bus, null);
  deadPlayer.dead = true;
  boss.x = 2;
  boss.vx = -200;
  boss.update(Number.NaN, deadPlayer, tpBorder, combat, []);
  boss.stepPhysics(tpBorder, 1 / 60);
  assert.ok(Number.isFinite(boss.x) && boss.x >= 16, 'BossActor soporta dt inválido y queda contenido en arena');

  // 4) PlayerFSM world object priority & InputManager.cancelCapture + form guard
  const dummyRoom = {
    id: 'abyss_entry',
    altars: [
      { x: player.x + 8, y: player.y + 20, kind: 'blood', used: true },
      { x: player.x + 8, y: player.y + 20, kind: 'bonfire', used: true }
    ],
    chests: [{ x: player.x + 8, y: player.y + 20, opened: true }]
  };
  assert.equal(player.hasNearbyWorldObject(dummyRoom, []), false, 'Objetos ya consumidos no bloquean gancho');
  const staggered = new EnemyEntity('skeleton', player.x + 6, player.y, null);
  staggered.state = 'STAGGER';
  assert.equal(player.hasNearbyWorldObject(dummyRoom, [staggered]), true, 'Enemigo en STAGGER prioriza ejecución');

  const input = new InputManager();
  let captured = false;
  input.waitForNextKey(() => { captured = true; });
  input.cancelCapture();
  input.handleKeyDown({ code: 'KeyK', preventDefault() {} });
  assert.equal(captured, false, 'cancelCapture anula captura pendiente de rebind');

  let prevented = false;
  input.handleKeyDown({
    code: 'Space',
    target: { tagName: 'INPUT' },
    preventDefault() { prevented = true; }
  });
  assert.equal(prevented, false, 'handleKeyDown no bloquea Space dentro de un INPUT');
});

test('24. Regresión Metroidvania: Reliquias ilimitadas, pasivas acumulables, RunPlayerState, puertas por habilidad, teletransporte y Misiones', () => {
  const prevDoc = globalThis.document;
  const makeEl = (tag = 'div') => {
    const classes = new Set();
    const el = {
      tagName: tag,
      className: '',
      textContent: '',
      style: {},
      children: [],
      _listeners: {},
      _btn: null,
      classList: {
        add: (...cs) => cs.forEach((c) => classes.add(c)),
        remove: (...cs) => cs.forEach((c) => classes.delete(c)),
        contains: (c) => classes.has(c)
      },
      appendChild(c) {
        this.children.push(c);
        return c;
      },
      addEventListener(type, fn) {
        (this._listeners[type] ||= []).push(fn);
      },
      querySelector(sel) {
        if (sel === 'button') {
          if (!this._btn) this._btn = makeEl('button');
          return this._btn;
        }
        return makeEl('div');
      },
      set innerHTML(v) {
        this._html = v;
        this.children = [];
        this._btn = null;
      },
      get innerHTML() {
        return this._html || '';
      }
    };
    return el;
  };

  try {
    const elements = {
      'modal-overlay': makeEl('div'),
      'modal-title': makeEl('h2'),
      'modal-subtitle': makeEl('p'),
      'modal-body': makeEl('div'),
      'modal-close': makeEl('button')
    };
    elements['modal-overlay'].classList.add('hidden');
    globalThis.document = {
      getElementById: (id) => elements[id] || makeEl('div'),
      createElement: (tag) => makeEl(tag)
    };

    const bus = new EventBus();
    const save = new SaveManager('t_metroid24');
    const ui = new SanctuaryUI(save, () => {});
    const dir = new RunDirector();
    const firstRoom = dir.startNewRun(0);
    assert.ok(Object.keys(ROOM_TEMPLATES).length >= 26, 'El mundo expandido debe contar con al menos 26 salas');

    const player = new PlayerFSM(firstRoom.spawn.x, firstRoom.spawn.y, createMockClipMap(), save.data, bus, null);
    player.setWeaponStyle('crimson_scythe');
    player.setSubweapon('cross');

    // 1. Reliquias ilimitadas (>3) + cierre sin selección no marca cofre como abierto + fallback MINOR_PASSIVE_POOL
    const testChest = firstRoom.chests[0];
    assert.ok(testChest, 'abyss_entry debe tener al menos un cofre estático');
    for (let i = 0; i < 4; i++) {
      player.addRelic(RELIC_POOL[i]);
    }
    assert.equal(player.relics.length, 4, 'Debe aceptar 4 reliquias sin sobrescribir');

    // Abrir y cerrar con Escape sin elegir -> el cofre sigue sin abrir
    const openedOnce = ui.openRelicChoice(player, () => {
      testChest.opened = true;
      dir.snapshotCurrentRoom();
    });
    assert.equal(openedOnce, true, 'El modal de elección de reliquia debe abrirse');
    ui.close();
    assert.equal(testChest.opened, false, 'Cerrar el modal sin escoger no debe marcar el cofre como abierto');

    // Abrir y confirmar elección -> 5 y luego 6 reliquias activas sin evicción (.shift)
    for (let pick = 0; pick < 2; pick++) {
      ui.openRelicChoice(player, () => {
        testChest.opened = true;
        dir.snapshotCurrentRoom();
      });
      const firstCardBtn = elements['modal-body'].children[0].children[0]._btn;
      firstCardBtn._listeners.click.forEach((fn) => fn());
    }
    assert.equal(testChest.opened, true, 'Al elegir una carta debe marcarse el cofre como abierto');
    assert.equal(player.relics.length, 6, 'Las 6 reliquias deben conservarse sin límite ni reemplazo');

    // Llenar todas las 16 reliquias y verificar el fallback a MINOR_PASSIVE_POOL
    for (const rel of RELIC_POOL) {
      player.addRelic(rel);
    }
    assert.equal(player.relics.length, RELIC_POOL.length, 'Todas las 16 reliquias activas simultáneamente');
    const passiveFallbackOpened = ui.openRelicChoice(player, () => {});
    assert.equal(passiveFallbackOpened, true, 'Con todas las reliquias recogidas debe ofrecer pasivas acumulables');
    assert.equal(elements['modal-title'].textContent, 'BENDICIONES DE ASCENSIÓN');
    const passiveBtn = elements['modal-body'].children[0].children[0]._btn;
    passiveBtn._listeners.click.forEach((fn) => fn());
    assert.equal(player.passives.length, 1, 'La pasiva menor elegida debe quedar registrada en player.passives');

    // 2. Juramento de Sangre (-20 MaxHP) + stats + cofre dinámico de jefe persisten al cambiar sala y volver al Santuario
    const maxHpBeforePact = player.maxHp;
    const pact = BLOOD_PACTS.find((p) => p.id === 'pact_glass_cannon');
    pact.apply(player);
    assert.equal(player.maxHp, maxHpBeforePact - 20, 'Juramento de Sangre reduce MaxHP intencionalmente en 20');

    const windPassive = MINOR_PASSIVE_POOL.find((p) => p.id === 'wind_sole');
    player.addPassive(windPassive);
    player.parryBonusDuration = (player.parryBonusDuration || 0) + 0.04;
    player.parryBonusMult = (player.parryBonusMult || 1) + 0.18;
    player.unlockAbility('abyss_key');
    player.unlockAbility('seismic_break');
    player.addQuestItem('minotaur_horn');

    const bossChest = dir.addDynamicChest({ x: 340, y: 280, opened: false });
    assert.ok(bossChest, 'Debe registrar el cofre dinámico en la sala actual');

    const exportedState = player.exportRunState();
    dir.setRunState(exportedState);

    // Viajar rápido al Santuario y regresar a abyss_entry
    dir.teleportToBonfire('sanctuary');
    const resumedRoom = dir.teleportToBonfire('abyss_entry').room;
    assert.equal(
      resumedRoom.chests.some((c) => c.x === testChest.x && c.opened === true),
      true,
      'El cofre normal abierto persiste tras volver del Santuario'
    );
    assert.equal(
      resumedRoom.chests.some((c) => c.x === bossChest.x && c.opened === false),
      true,
      'El cofre dinámico de jefe pendiente persiste intacto tras cambiar de sala y volver'
    );

    const restoredPlayer = new PlayerFSM(
      resumedRoom.spawn.x,
      resumedRoom.spawn.y,
      createMockClipMap(),
      save.data,
      bus,
      null
    );
    restoredPlayer.applyRunState(dir.getRunState());
    assert.equal(restoredPlayer.maxHp, exportedState.maxHp, 'MaxHP (incluida reducción por Pacto) se preserva intacta');
    assert.equal(restoredPlayer.relics.length, RELIC_POOL.length, 'Las reliquias se preservan completas entre salas');
    assert.equal(restoredPlayer.passives.length, 2, 'Las pasivas acumulables se preservan entre salas');
    assert.ok(restoredPlayer.moveSpeedBonus > 0 && restoredPlayer.attackSpeedBonus > 0, 'Bonos de velocidad preservados');
    assert.ok(restoredPlayer.parryBonusDuration >= 0.04 && restoredPlayer.parryBonusMult > 1, 'Bonos de parry preservados');
    assert.equal(restoredPlayer.weaponStyle, 'crimson_scythe', 'El arma equipada se preserva');
    assert.equal(restoredPlayer.subweapon, 'cross', 'La subarma equipada se preserva');
    assert.equal(restoredPlayer.hasAbility('abyss_key'), true, 'Llave/habilidad persistida en RunPlayerState');
    assert.equal(restoredPlayer.hasAbility('seismic_break'), true, 'Impacto del Crisol persistido en RunPlayerState');
    assert.equal(restoredPlayer.hasQuestItem('minotaur_horn'), true, 'Objeto de misión persistido en RunPlayerState');

    // 3. Puertas selladas (TilePhysics.isClosedGateTile + plunge sísmico + persistencia tras teletransporte)
    const citTr = dir.teleportToBonfire('citadel_reliquary');
    const citRoom = citTr.room;
    const tpCit = dir.tilePhysics;
    assert.equal(tpCit.isClosedGateTile(28, 7), true, 'La puerta gate_seismic_citadel comienza cerrada');
    assert.equal(tpCit.isSolidTile(28, 7), true, 'TilePhysics.isSolidTile bloquea el paso con la puerta cerrada');

    const combat = new CombatEngine(bus, null, null, null);
    let gateOpenedEvents = 0;
    bus.on('gate:opened', () => {
      gateOpenedEvents++;
    });

    const lockedPlayer = new PlayerFSM(28 * 16, 10 * 16 - 30, createMockClipMap(), save.data, bus, null);
    lockedPlayer.h = 30;
    lockedPlayer.w = 14;
    lockedPlayer.plungeHitSet = new Set();
    combat.triggerPlungeSlam(lockedPlayer, citRoom, [], null, tpCit);
    assert.equal(tpCit.isClosedGateTile(28, 7), true, 'Sin seismic_break el picado NO debe abrir gate_seismic_citadel');

    lockedPlayer.unlockAbility('seismic_break');
    combat.triggerPlungeSlam(lockedPlayer, citRoom, [], null, tpCit);
    assert.equal(gateOpenedEvents, 1, 'Con seismic_break el picado emite gate:opened');
    assert.equal(tpCit.isClosedGateTile(28, 7), false, 'gate_seismic_citadel se abre tras el picado sísmico');
    assert.equal(tpCit.isSolidTile(28, 7), false, 'El paso queda libre tras abrir la puerta');

    dir.snapshotCurrentRoom();
    dir.teleportToBonfire('abyss_rest');
    const citBack = dir.teleportToBonfire('citadel_reliquary').room;
    assert.equal(citBack.gates.find((g) => g.id === 'gate_seismic_citadel')?.open, true, 'El estado abierto de la puerta persiste tras viajar rápido');

    // 4. QuestManager: las 5 misiones multi-bioma y cobro único de recompensas
    const qm = new QuestManager();
    qm.resetRun();
    for (let k = 0; k < 8; k++) qm.onEnemyKilled('abyss');
    qm.onItemAcquired('minotaur_horn');
    qm.onItemAcquired('ossuary_tome');
    qm.onRoomEntered('citadel_sewers');
    for (let k = 0; k < 7; k++) qm.onEnemyKilled('citadel');
    qm.onItemAcquired('dawn_crest');
    qm.onRoomEntered('summit_vault');

    const readyIds = qm.getReadyQuests().map((e) => e.def.id);
    for (const qId of ['basalt_hunt', 'minotaur_debt', 'ossuary_echoes', 'citadel_purge', 'dawn_vigil']) {
      assert.ok(readyIds.includes(qId), `La misión ${qId} debe quedar lista para entrega`);
    }

    let soulsEarned = 0;
    const mockGame = {
      grantSouls(amt) {
        soulsEarned += amt;
      },
      syncPlayerRunState() {},
      tryUnlockAchievement() {},
      grantRandomRelicOrSouls() {}
    };
    const qMaxHp0 = restoredPlayer.maxHp;
    const qDmg0 = restoredPlayer.damageMult;
    const qFlasks0 = restoredPlayer.maxFlasks;
    const qMana0 = restoredPlayer.maxMana;
    const qCrit0 = restoredPlayer.critChance;

    assert.ok(qm.claimQuest('basalt_hunt', restoredPlayer, mockGame));
    assert.ok(restoredPlayer.maxHp > qMaxHp0, 'basalt_hunt aumenta la salud máxima');
    assert.ok(qm.claimQuest('minotaur_debt', restoredPlayer, mockGame));
    assert.equal(restoredPlayer.maxFlasks, qFlasks0 + 1, 'minotaur_debt otorga +1 Frasco máximo');
    assert.ok(qm.claimQuest('ossuary_echoes', restoredPlayer, mockGame));
    assert.ok(restoredPlayer.damageMult > qDmg0, 'ossuary_echoes aumenta el daño de hoja');
    assert.ok(qm.claimQuest('citadel_purge', restoredPlayer, mockGame));
    assert.ok(restoredPlayer.maxMana > qMana0, 'citadel_purge aumenta el maná máximo');
    assert.ok(qm.claimQuest('dawn_vigil', restoredPlayer, mockGame));
    assert.ok(restoredPlayer.critChance > qCrit0, 'dawn_vigil aumenta la probabilidad crítica');

    assert.equal(qm.completedCount, 5, 'Las 5 misiones quedan completadas');
    assert.ok(soulsEarned >= 920, 'Las recompensas de almas se entregan al cobrar misiones');
    assert.equal(qm.claimQuest('dawn_vigil', restoredPlayer, mockGame), null, 'No permite doble cobro de una misión completada');
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});

test('25. Abajo+Espacio atraviesa escotillas, Santuarios Prie-Dieu consagran respawn y enemigos muertos persisten hasta renovarse', () => {
  const bus = new EventBus();
  const dir = new RunDirector();
  const entryRoom = dir.startNewRun(0);
  const tp = dir.tilePhysics;
  const save = new SaveManager('t25');
  const combat = new CombatEngine(bus, null);

  // 1. Abajo+Espacio desde borde de escotilla #====# en abyss_entry cae sin rebote coyote y dispara exit bottom->top
  const bottomExit = entryRoom.exits.find((ex) => ex.side === 'bottom');
  assert.ok(bottomExit, 'abyss_entry debe declarar salida inferior');
  const hatchXEdge = bottomExit.colStart * 16 + 4; // pies rozando el borde izquierdo '#' de la escotilla
  const hatchY = (entryRoom.rows - 1) * 16;
  const dropper = new PlayerFSM(hatchXEdge, hatchY, null, save.data, bus, null);
  dropper.canCrossExits = true;
  dropper.grounded = true;
  dropper.coyoteTimer = 0.08;

  const inp = new InputManager();
  inp.handleKeyDown({ code: 'KeyS', preventDefault() {} });
  inp.poll(1 / 60);
  inp.handleKeyDown({ code: 'Space', preventDefault() {} });
  inp.poll(1 / 60);
  dropper.update(1 / 60, inp, entryRoom, tp, combat, [], null);
  assert.ok(dropper.dropThroughTimer > 0, 'Abajo+Espacio activa dropThroughTimer desde el primer frame');
  assert.ok(dropper.vy > 0, 'Abajo+Espacio empuja hacia abajo sin rebote de coyote jump en frame 1');

  inp.handleKeyUp({ code: 'Space' });
  let triggeredBottom = null;
  for (let f = 0; f < 30; f++) {
    inp.poll(1 / 60);
    dropper.update(1 / 60, inp, entryRoom, tp, combat, [], null);
    triggeredBottom = tp.checkEdgeExit(dropper);
    if (triggeredBottom) break;
  }
  assert.ok(triggeredBottom, 'La caída por Abajo+Espacio alcanza la transición de salida inferior');
  assert.equal(triggeredBottom.side, 'bottom');
  assert.equal(triggeredBottom.targetRoomId, 'abyss_catacomb_west');

  // 2. Persistencia de enemigos caídos, Santuarios Prie-Dieu y retorno no destructivo al Santuario
  assert.ok(entryRoom.enemySpawns.every((sp, idx) => sp.spawnIndex === idx), 'Cada spawn tiene spawnIndex estable');
  dir.setRunState({ hp: 40, maxHp: 120, flasks: 1, maxFlasks: 2, relics: ['iron_heart'], abilities: ['dash'], passives: [], questItems: [] });
  dir.markEnemyDead(0);

  const hubRoom = dir.returnToSanctuaryDuringRun();
  assert.equal(hubRoom.id, 'sanctuary');
  assert.equal(dir.mode, 'run', 'Regresar al Santuario conserva mode === run');
  const resumed = dir.transitionByExit(hubRoom.exits.find((ex) => ex.side === 'right')).room;
  assert.equal(resumed.id, 'abyss_entry');
  assert.equal(resumed.deadEnemies.has(0), true, 'El enemigo eliminado sigue muerto al volver desde el Santuario');
  assert.equal(dir.getRunState().relics.includes('iron_heart'), true, 'Las reliquias siguen intactas tras regresar al Santuario');

  // Consagrar Reclinatorio en abyss_rest y derrotar jefe en abyss_boss
  dir.teleportToBonfire('abyss_boss');
  dir.currentRoom.bossDefeated = true;
  dir.discoveredBonfires.add('abyss_boss');
  dir.snapshotCurrentRoom();

  const restRes = dir.teleportToBonfire('abyss_rest');
  assert.ok(restRes.room.altars.some((a) => a.isPrieDieu), 'abyss_rest posee Reclinatorio Prie-Dieu');
  dir.consecrateSanctuary('abyss_rest');
  assert.equal(dir.lastSanctuaryId, 'abyss_rest');
  assert.equal(dir.consecratedSanctuaries.has('abyss_rest'), true);

  const necroHall = buildRoomFromTemplate('necro_hall');
  assert.ok(necroHall.altars.some((a) => a.isPrieDieu), 'necro_hall también cuenta con Reclinatorio Prie-Dieu');

  // Reaparición tras muerte: conserva enemigos muertos y jefe derrotado
  const respawned = dir.respawnAtLastSanctuary();
  assert.equal(respawned.id, 'abyss_rest', 'Reaparece en el último Prie-Dieu consagrado');
  assert.equal(dir.roomCache.get('abyss_entry').deadEnemies.includes(0), true, 'Al morir, los enemigos ya abatidos siguen muertos');
  assert.equal(dir.roomCache.get('abyss_boss').bossDefeated, true, 'Al morir, el jefe derrotado sigue vencido');

  // Renovación explícita en Prie-Dieu: renueva enemigos comunes pero nunca reviven jefes
  dir.respawnCommonEnemies();
  assert.equal(dir.roomCache.get('abyss_entry').deadEnemies.length, 0, 'Renovar enemigos comunes restablece enemigos de sala');
  assert.equal(dir.roomCache.get('abyss_boss').bossDefeated, true, 'Renovar enemigos comunes nunca regenera jefes derrotados');

  // 3. Reclinatorios reutilizables y compra de talentos en caliente
  assert.equal(
    dropper.hasNearbyWorldObject({
      id: 'abyss_rest',
      altars: [{ x: dropper.x + 8, y: dropper.y + 10, kind: 'bonfire', isPrieDieu: true, used: true }]
    }, []),
    true,
    'Un Reclinatorio Prie-Dieu nunca queda bloqueado tras usarse'
  );
  const hp0 = dropper.maxHp;
  const dmg0 = dropper.baseDamage;
  const fl0 = dropper.maxFlasks;
  const mp0 = dropper.maxMana;
  const parry0 = dropper.parryBonusDuration;
  dropper.applyTalentPurchase('vigor');
  dropper.applyTalentPurchase('edge');
  dropper.applyTalentPurchase('flasks');
  dropper.applyTalentPurchase('arcana');
  dropper.applyTalentPurchase('parryWindow');
  assert.equal(dropper.maxHp, hp0 + 18);
  assert.ok(Math.abs(dropper.baseDamage - (dmg0 + 24 * 0.14)) < 1e-6);
  assert.equal(dropper.maxFlasks, fl0 + 1);
  assert.equal(dropper.maxMana, mp0 + 18);
  assert.ok(Math.abs(dropper.parryBonusDuration - (parry0 + 0.03)) < 1e-6);
});

test('26. Eclipse Edition: 32 salas, Seraphiel, Mandoble, Cronómetro, 4 Artes de Sangre, Élites, Obeliscos, 20 Reliquias y Mapa [N]', () => {
  assert.equal(Object.keys(ROOM_TEMPLATES).length, 32, 'El mundo Metroidvania debe contar con 32 cámaras');
  assert.equal(RELIC_POOL.length, 20, 'RELIC_POOL ampliado a 20 Reliquias');
  assert.equal(MINOR_PASSIVE_POOL.length, 8, 'MINOR_PASSIVE_POOL ampliado a 8 Pasivas');
  assert.equal(RELIC_SYNERGIES.length, 10, '10 Sinergias de Reliquias');
  assert.equal(ACHIEVEMENT_DEFS.length, 15, '15 Logros totales');
  assert.equal(QUEST_DEFINITIONS.length, 8, '8 Misiones del Averno');
  assert.equal(BOSS_RUSH_SEQUENCE.at(-1), 'eclipse_throne', 'Boss Rush culmina con Seraphiel en Trono del Sol Negro');

  const bus = new EventBus();
  const dir = new RunDirector();
  const save = new SaveManager('t26');
  const combat = new CombatEngine(bus, createMockVfx(), createMockRenderer(), createMockLoop());

  // 1) Acto V Eclipse y Jefe Supremo eclipse_archon
  const gateRes = dir.teleportToBonfire('eclipse_gate');
  assert.equal(gateRes.room.biome, 'eclipse');
  const sanctumRes = dir.transitionByExit(gateRes.room.exits.find((e) => e.side === 'right'));
  assert.equal(sanctumRes.room.id, 'eclipse_sanctum');
  assert.ok(sanctumRes.room.trials.length >= 1, 'eclipse_sanctum incluye Obelisco de Penitencia');
  sanctumRes.room.trials[0].completed = true;
  dir.snapshotCurrentRoom();
  const sanctumReload = dir.teleportToBonfire('eclipse_sanctum').room;
  assert.equal(sanctumReload.trials[0].completed, true, 'El estado completado de Obeliscos persiste en roomCache');

  const throneRes = dir.transitionByExit(sanctumRes.room.exits.find((e) => e.side === 'right'));
  assert.equal(throneRes.room.id, 'eclipse_throne');
  assert.equal(throneRes.room.isFinalBoss, true);
  assert.equal(throneRes.room.bossId, 'eclipse_archon');

  const archon = new BossActor('eclipse_archon', throneRes.room.bossSpawn.x, throneRes.room.bossSpawn.y, createMockClipMap(), 1, 1, bus, createMockVfx());
  assert.equal(archon.maxHp, 2450);
  archon.takeDamage(1300, 1, 10);
  assert.equal(archon.phase, 2, 'Seraphiel entra en Fase II bajo el 55% HP');

  // 2) Mandoble del Eclipse, Cronómetro Sagrado, 4 Artes de Sangre y Élites
  const p = new PlayerFSM(200, 300, createMockClipMap(), save.data, bus, createMockVfx());
  const fo = new EnemyEntity('skeleton', 240, 300, createMockClipMap());
  fo.promoteToElite('bulwark');
  assert.equal(fo.isElite, true);
  assert.equal(fo.eliteLabel, 'ACORAZADO');
  assert.ok(fo.maxHp > 80 && fo.souls > 35, 'Campeón Élite multiplica HP y Almas');

  p.setSubweapon('chrono_watch');
  p.mana = p.maxMana;
  archon.x = 250;
  archon.y = 264;
  combat.spawnEnemyProjectile(230, 290, 100, 0, 20, '#ef4444', 5);
  combat.triggerChronoPulse(p, [fo], archon);
  assert.ok(fo.slowTimer > 2.5, 'Cronómetro Sagrado ralentiza enemigos');
  assert.ok(archon.slowTimer > 2.5, 'Cronómetro Sagrado también ralentiza al jefe');
  assert.ok(combat.enemyProjectiles[0].vx < 60, 'Cronómetro Sagrado ralentiza proyectiles hostiles');

  const foeHpBeforeArt = fo.hp;
  for (const wId of WEAPON_ORDER) {
    p.setWeaponStyle(wId);
    p.weaponArtCooldown = 0;
    combat.performWeaponArt(p, sanctumRes.room, [fo], null, dir.tilePhysics);
  }
  assert.ok(fo.hp < foeHpBeforeArt, 'Las 4 Artes de Sangre infligen daño al activarse');

  const artInp = new InputManager();
  p.setWeaponStyle('eclipse_greatsword');
  p.weaponArtCooldown = 0;
  p.mana = p.maxMana;
  p.grounded = true;
  p.enterState(PLAYER_STATES.IDLE);
  artInp.handleKeyDown({ code: 'KeyG', preventDefault() {} });
  artInp.poll(1 / 60);
  p.update(1 / 60, artInp, sanctumRes.room, dir.tilePhysics, combat, [fo], null);
  artInp.handleKeyUp({ code: 'KeyG' });
  assert.ok(p.weaponArtCooldown > 2.5, 'Tecla [G] activa Arte de Sangre con enfriamiento');

  // 3) Pasivas gargoyle_skin / ash_fervor y persistencia + nuevas Reliquias + 3 nuevas Misiones
  const gargoyle = MINOR_PASSIVE_POOL.find((x) => x.id === 'gargoyle_skin');
  const fervor = MINOR_PASSIVE_POOL.find((x) => x.id === 'ash_fervor');
  p.addPassive(gargoyle);
  p.addPassive(fervor);
  const exported = p.exportRunState();
  const pCopy = new PlayerFSM(200, 300, createMockClipMap(), save.data, bus, createMockVfx());
  pCopy.applyRunState(exported);
  assert.ok(Math.abs(pCopy.damageReduction - 0.06) < 1e-6, 'damageReduction persiste en RunPlayerState');
  assert.ok(Math.abs(pCopy.postureBonusMult - 1.12) < 1e-6, 'postureBonusMult persiste en RunPlayerState');

  const qm = new QuestManager();
  qm.resetRun();
  qm.onRoomEntered('abyss_sunken_crypt');
  qm.onItemAcquired('basalt_relic');
  qm.onRoomEntered('citadel_clockwork');
  qm.onItemAcquired('astral_gear');
  qm.onRoomEntered('eclipse_gate');
  qm.onItemAcquired('eclipse_shard');
  const readyIds = qm.getReadyQuests().map((q) => q.def.id);
  assert.ok(readyIds.includes('sunken_idol'));
  assert.ok(readyIds.includes('clockwork_heart'));
  assert.ok(readyIds.includes('eclipse_requiem'));

  // 4) Mapa Cartográfico y métricas de exploración
  const mm = dir.getMinimapData();
  const expStats = dir.getExplorationStats();
  assert.equal(expStats.totalRooms, 32);
  assert.ok(mm.rooms.some((r) => r.biome === 'eclipse'), 'Minimapa expone nodos del bioma Eclipse');
});

test('27. Remake 3.0 Bugs Críticos: Campanas/AirDash, Quest UI sin undefined ni doble modal, Sub-stepping, Corner-correction y Gamepad', () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    // 1) Campanas de resonancia reactivan airDash, pogo y emiten combat:bellRing
    const grid = new Uint8Array(10 * 5);
    grid[1 * 10 + 4] = TILE_TYPES.BELL;
    for (let c = 0; c < 10; c++) grid[4 * 10 + c] = TILE_TYPES.SOLID;
    const tp = new TilePhysics(10, 5, grid);
    const bus = new EventBus();
    const combat = new CombatEngine(bus, createMockVfx(), createMockRenderer(), createMockLoop());
    const player = new PlayerFSM(4 * 16 + 8, 3 * 16, createMockClipMap(), new SaveManager('t27').data, bus, createMockVfx());
    player.grounded = false;
    player.canAirDash = false;
    player.vy = 40;
    let bellEvents = 0;
    bus.on('combat:bellRing', () => { bellEvents++; });
    combat.resolvePlayerSwing(player, { x: 4 * 16, y: 16, w: 16, h: 16, dir: 'down', combo: 1 }, { urns: [], saws: [] }, [], null, 1, tp);
    assert.equal(bellEvents, 1, 'Golpear una campana emite combat:bellRing');
    assert.equal(player.canAirDash, true, 'Golpear una campana recarga canAirDash');
    assert.ok(player.vy < -200, 'Ataque descendente sobre campana activa pogo bounce');

    // 2) Sub-stepping (vy=540 no atraviesa suelo sólido de 16px) + Corner-correction vertical al saltar
    const subGrid = new Uint8Array(10 * 5);
    subGrid[0 * 10 + 0] = TILE_TYPES.SOLID;
    subGrid[0 * 10 + 1] = TILE_TYPES.SOLID;
    for (let c = 0; c < 10; c++) subGrid[3 * 10 + c] = TILE_TYPES.SOLID;
    const tpSub = new TilePhysics(10, 5, subGrid);
    const fallBody = { x: 48, y: 20, w: 14, h: 28, vx: 0, vy: 540, grounded: false, onWall: 0 };
    tpSub.moveAndCollide(fallBody, 0.04); // dy = 21.6px (>16px suelo!)
    assert.equal(fallBody.grounded, true, 'Sub-stepping impide atravesar suelo sólido de 16px a alta velocidad');
    assert.equal(Math.round(fallBody.y + fallBody.h), 3 * 16, 'La entidad reposa exactamente encima del suelo');

    const cornerBody = { x: 28, y: 17, w: 14, h: 30, vx: 0, vy: -260, grounded: false, onWall: 0 };
    tpSub.moveAndCollide(cornerBody, 1 / 60); // body.x+2=30 roza col 1 (tileRight=32) por 2px -> desliza a >= 32 sin anular vy
    assert.ok(cornerBody.vy < -200 && cornerBody.x >= 32, 'Corner-correction desliza suavemente alrededor de esquinas al saltar');

    // 3) Gamepad sin colisiones de botones (Y=3 solo interact, LB=4 solo heal)
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        getGamepads: () => [{
          connected: true,
          axes: [0, 0],
          buttons: Array.from({ length: 16 }, (_, idx) => ({ pressed: idx === 3 }))
        }]
      }
    });
    const gpInput = new InputManager();
    const gpOut = gpInput.readGamepad();
    assert.equal(gpOut.interact, true);
    assert.equal(gpOut.heal, false, 'Botón Y (interact) no debe activar Curar');
    assert.equal(gpOut.up, false, 'Botón Y (interact) no debe activar Arriba');

    // 4) QuestManager campos planos + UI sin "undefined" + cero doble modal de reliquia
    const elements = new Map();
    const grad = { addColorStop() {} };
    const makeCtx = () => ({
      imageSmoothingEnabled: false, globalAlpha: 1, globalCompositeOperation: 'source-over',
      fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, font: '10px monospace',
      textAlign: 'left', textBaseline: 'top',
      save() {}, restore() {}, translate() {}, scale() {}, rotate() {}, setTransform() {}, resetTransform() {},
      setLineDash() {}, fillRect() {}, strokeRect() {}, clearRect() {}, rect() {}, clip() {}, drawImage() {},
      beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, arc() {}, ellipse() {},
      fill() {}, stroke() {}, fillText() {}, strokeText() {}, measureText: () => ({ width: 20 }),
      createRadialGradient: () => grad, createLinearGradient: () => grad
    });
    const makeEl = (tag = 'div') => {
      const cls = new Set();
      return {
        tagName: tag,
        width: 640,
        height: 360,
        textContent: '',
        innerHTML: '',
        style: {},
        dataset: {},
        children: [],
        _listeners: {},
        classList: {
          add: (...c) => c.forEach((x) => cls.add(x)),
          remove: (...c) => c.forEach((x) => cls.delete(x)),
          toggle: (x, f) => (f ? cls.add(x) : cls.delete(x)),
          contains: (x) => cls.has(x)
        },
        appendChild(ch) { this.children.push(ch); return ch; },
        addEventListener(t, fn) { (this._listeners[t] ||= []).push(fn); },
        querySelector() { return makeEl('button'); },
        querySelectorAll() { return []; },
        getContext() { return makeCtx(); }
      };
    };
    globalThis.document = {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, makeEl('div'));
        return elements.get(id);
      },
      createElement(tag) { return makeEl(tag); }
    };
    globalThis.window = {
      innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
      addEventListener() {}, removeEventListener() {}
    };

    const qm = new QuestManager();
    qm.onItemAcquired('minotaur_horn');
    const ready = qm.getReadyQuests();
    assert.equal(ready[0].id, 'minotaur_debt');
    assert.equal(ready[0].title, 'El Cuerno de Asterión');
    const allEntries = qm.getAllEntries();
    assert.equal(allEntries.some((e) => e.title === 'El Cuerno de Asterión' && e.ready === true), true);

    const ui = new SanctuaryUI(new SaveManager('t27_ui'), () => {});
    ui.openQuestJournal(qm, player, null);
    assert.equal(elements.get('modal-body').children.length >= 2, true);
    ui.openNpcLore('Vaelen', ['Saludos'], { questManager: qm, game: { claimQuestWithUI: () => false, runDirector: { mode: 'run' } } });
    const npcBanner = elements.get('modal-body').children[1];
    assert.equal(npcBanner.children.some((b) => String(b.textContent).includes('undefined')), false, 'NPC lore no contiene undefined en botones de misión');

    // claimQuestWithUI abre RelicChoice una sola vez
    const game = new InfernalRiseGame();
    game.assets.player = createMockClipMap();
    for (const k of Object.keys(ENEMY_DEFS)) game.assets.enemies[k] = createMockClipMap();
    for (const k of Object.keys(BOSS_DEFS)) game.assets.bosses[k] = createMockClipMap();
    game.startRun();
    let relicModalCount = 0;
    const origOpen = game.sanctuaryUI.openRelicChoice.bind(game.sanctuaryUI);
    game.sanctuaryUI.openRelicChoice = (...args) => { relicModalCount++; return origOpen(...args); };
    game.questManager.onItemAcquired('minotaur_horn');
    game.claimQuestWithUI('minotaur_debt');
    assert.equal(relicModalCount, 1, 'claimQuestWithUI debe abrir el Relicario exactamente una vez');
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
    if (prevNavDesc) Object.defineProperty(globalThis, 'navigator', prevNavDesc);
    else delete globalThis.navigator;
  }
});

test('28. Remake 3.0 Sistemas: Persistencia activeRun, 3 Arquetipos, Forja +1..+5, Rarezas + Reroll, Voto Maldito, Racha y Cero Emojis', () => {
  // 1) 3 Arquetipos jugables y rarezas en las 20 reliquias
  assert.equal(Object.keys(ARCHETYPE_DEFS).length, 3, 'Debe haber 3 Arquetipos jugables');
  assert.ok(RELIC_POOL.every((r) => Boolean(RARITY_META[r.rarity])), 'Las 20 Reliquias deben tener rareza válida');

  const save = new SaveManager('t28');
  save.setArchetype('executioner');
  const bus = new EventBus();
  const pExec = new PlayerFSM(120, 200, createMockClipMap(), save.data, bus, createMockVfx());
  assert.equal(pExec.archetypeId, 'executioner');
  assert.ok(pExec.maxHp >= 125 && pExec.rerollDice === 1, 'Arquetipo Verdugo aplica HP y Dados');

  // 2) Forja de armas +1..+5 sube daño real y persiste
  const combat = new CombatEngine(bus, createMockVfx(), createMockRenderer(), createMockLoop());
  const foe0 = new EnemyEntity('skeleton', 140, 200, createMockClipMap());
  const foe5 = new EnemyEntity('skeleton', 140, 200, createMockClipMap());
  foe0.hp = 1000; foe0.maxHp = 1000;
  foe5.hp = 1000; foe5.maxHp = 1000;
  pExec.critChance = -1;
  combat.applyHitToEnemy(pExec, foe0, 1, 1.0);
  const dmg0 = 1000 - foe0.hp;
  for (let i = 0; i < 5; i++) pExec.upgradeWeapon(pExec.weaponStyle);
  assert.equal(pExec.getWeaponForgeLevel(), 5);
  assert.equal(getForgeCost(5), Infinity);
  combat.applyHitToEnemy(pExec, foe5, 1, 1.0);
  const dmg5 = 1000 - foe5.hp;
  assert.ok(dmg5 > dmg0 * 1.45, `Forja +5 debe incrementar claramente el daño (${dmg0} -> ${dmg5})`);

  // 3) Racha de asesinatos (Fiebre Carmesí)
  for (let k = 0; k < 6; k++) pExec.registerKill();
  const st6 = pExec.getStreakInfo();
  assert.equal(st6.count, 6);
  assert.equal(st6.label, 'FRENESÍ');
  assert.ok(st6.soulBonus >= 0.2 && st6.speedBonus >= 0.1);
  pExec.takeDamage(5, 1);
  assert.equal(pExec.getStreakInfo().count, 0, 'Recibir daño reinicia la racha');

  // 4) Exportación y reanudación completa (activeRun) en RunDirector + QuestManager
  const dir1 = new RunDirector();
  dir1.startNewRun(1);
  dir1.markEnemyDead(0);
  dir1.consecrateSanctuary('abyss_entry');
  dir1.setRunState(pExec.exportRunState());
  const snapDir = dir1.exportSnapshot();

  const qm1 = new QuestManager();
  qm1.onEnemyKilled('abyss');
  qm1.onEnemyKilled('abyss');
  const snapQuest = qm1.exportSnapshot();

  save.saveActiveRun({ runDirectorSnapshot: snapDir, questSnapshot: snapQuest, ngPlusActive: true });
  assert.equal(save.hasActiveRun(), true);

  const dir2 = new RunDirector();
  const restoredRoom = dir2.importSnapshot(save.data.activeRun.runDirectorSnapshot);
  const qm2 = new QuestManager();
  qm2.importSnapshot(save.data.activeRun.questSnapshot);
  assert.equal(restoredRoom.id, 'abyss_entry');
  assert.equal(restoredRoom.deadEnemies.has(0), true, 'Enemigos muertos se conservan al reanudar activeRun');
  assert.equal(dir2.getRunState().weaponUpgrades[pExec.weaponStyle], 5, 'Nivel de forja se conserva en activeRun');
  assert.equal(qm2.getState('basalt_hunt').kills, 2, 'Progreso de misiones se conserva en activeRun');

  // 5) Reroll consume 1 Dado y Voto Maldito existe
  assert.ok(CURSED_VOW_DEFS.length >= 2);
  const prevDoc = globalThis.document;
  try {
    const els = new Map();
    const makeNode = (tag = 'div') => {
      const cls = new Set();
      return {
        tagName: tag, textContent: '', innerHTML: '', style: {}, children: [], _listeners: {},
        classList: { add: (...c) => c.forEach((x) => cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)), toggle: () => {}, contains: (x) => cls.has(x) },
        appendChild(ch) { this.children.push(ch); return ch; },
        addEventListener(t, fn) { (this._listeners[t] ||= []).push(fn); },
        querySelector() { return makeNode('button'); },
        querySelectorAll() { return []; }
      };
    };
    globalThis.document = {
      getElementById(id) { if (!els.has(id)) els.set(id, makeNode('div')); return els.get(id); },
      createElement(tag) { return makeNode(tag); }
    };
    pExec.rerollDice = 2;
    const ui = new SanctuaryUI(save, () => {});
    ui.openRelicChoice(pExec, () => {}, null);
    const rerollBar = els.get('modal-body').children[1];
    assert.ok(rerollBar && rerollBar.children[0], 'Relicario muestra barra de Dados de Ceniza');
    rerollBar.children[0]._listeners.click[0]();
    assert.equal(pExec.rerollDice, 1, 'Relanzar Ofrenda consume 1 Dado de Ceniza');
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }

  // 6) Ausencia estricta de emojis en index.html y UI
  const uiFiles = ['index.html', 'src/ui/HudCanvas.js', 'src/ui/MenuUI.js', 'src/ui/SanctuaryUI.js'];
  for (const rel of uiFiles) {
    const txt = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.equal(/[\u{1F300}-\u{1FAFF}]/u.test(txt), false, `${rel} no debe contener emojis`);
  }
});

console.log(`\nTodos los tests pasaron (${passed}/${passed}).`);
