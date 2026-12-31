import { ENEMY_DEFS } from '../entities/EnemyAI.js';
import { BOSS_DEFS } from '../entities/BossDirector.js';
import { ACHIEVEMENT_DEFS, ARCHETYPE_DEFS, MINOR_PASSIVE_POOL, RARITY_META, RELIC_POOL, RELIC_SYNERGIES, RUN_ABILITY_DEFS, SUBWEAPON_DEFS, WEAPON_STYLES } from '../combat/RelicCatalog.js';
import { ROOM_TEMPLATES } from '../world/RoomCatalog.js';

/**
 * Gestiona Menú Principal en vivo, Pausa, Configuración (volumen + rebind) y Códice.
 */
export class MenuUI {
  constructor(saveManager, inputManager, audioEngine, callbacks) {
    this.save = saveManager;
    this.input = inputManager;
    this.audio = audioEngine;
    this.cb = callbacks;

    this.menuRoot = document.getElementById('main-menu');
    this.pauseRoot = document.getElementById('pause-menu');
    this.settingsModal = document.getElementById('settings-panel');
    this.codexModal = document.getElementById('codex-panel');

    this.bindEvents();
  }

  bindEvents() {
    document.getElementById('btn-continue-run')?.addEventListener('click', () => this.cb.onContinueRun?.());
    document.getElementById('btn-play')?.addEventListener('click', () => this.cb.onEnterSanctuary());
    document.getElementById('btn-quick-run')?.addEventListener('click', () => this.cb.onStartRun());
    document.getElementById('btn-archetype')?.addEventListener('click', () => {
      this.cb.onCycleArchetype?.();
      this.refreshStats();
    });
    document.getElementById('btn-boss-rush')?.addEventListener('click', () => this.cb.onStartBossRush?.());
    document.getElementById('btn-ng-plus')?.addEventListener('click', () => {
      this.cb.onToggleNgPlus?.();
      this.refreshStats();
    });
    document.getElementById('btn-codex')?.addEventListener('click', () => this.openCodex());
    document.getElementById('btn-settings')?.addEventListener('click', () => this.openSettings());
    document.getElementById('btn-quit')?.addEventListener('click', () => {
      if (window.desktopAPI?.quit) window.desktopAPI.quit();
    });

    document.getElementById('btn-resume')?.addEventListener('click', () => this.cb.onResume());
    document.getElementById('btn-pause-map')?.addEventListener('click', () => this.cb.onMap?.());
    document.getElementById('btn-pause-journal')?.addEventListener('click', () => this.cb.onJournal?.());
    document.getElementById('btn-pause-sanctuary')?.addEventListener('click', () => this.cb.onReturnSanctuary());
    document.getElementById('btn-pause-menu')?.addEventListener('click', () => this.cb.onMainMenu());
    document.getElementById('btn-pause-settings')?.addEventListener('click', () => this.openSettings());

    document.getElementById('btn-close-codex')?.addEventListener('click', () => {
      this.codexModal?.classList.add('hidden');
    });
    document.getElementById('btn-close-settings')?.addEventListener('click', () => {
      this.input.cancelCapture?.();
      this.settingsModal?.classList.add('hidden');
    });
    document.getElementById('btn-reset-save')?.addEventListener('click', () => {
      const confirmBtn = document.getElementById('btn-reset-save');
      if (confirmBtn.dataset.armed !== '1') {
        confirmBtn.dataset.armed = '1';
        confirmBtn.textContent = 'PULSA DE NUEVO PARA CONFIRMAR BORRADO';
        setTimeout(() => {
          confirmBtn.dataset.armed = '';
          confirmBtn.textContent = 'REINICIAR PROGRESO';
        }, 3000);
        return;
      }
      this.save.reset();
      this.input.cancelCapture?.();
      this.input.bindings = this.input.cloneBindings(this.save.data.settings.bindings);
      confirmBtn.dataset.armed = '';
      confirmBtn.textContent = 'PROGRESO REINICIADO';
      this.refreshStats();
    });
  }

  refreshStats() {
    const s = this.save.data;
    const set = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = `${v}`;
    };
    set('stat-souls', s.souls);
    set('stat-victories', s.victories);
    set('stat-deaths', s.deaths);
    set('stat-streak', s.records?.bestKillStreak || 0);

    const contBtn = document.getElementById('btn-continue-run');
    if (contBtn) {
      const hasActive = this.save.hasActiveRun?.();
      contBtn.classList.toggle('hidden', !hasActive);
      if (hasActive) {
        const roomId = s.activeRun?.runDirectorSnapshot?.currentRoomId;
        const rTitle = ROOM_TEMPLATES[roomId]?.title || 'En Ascensión';
        contBtn.textContent = `CONTINUAR ASCENSIÓN · ${rTitle.toUpperCase()}`;
      }
    }

    const archBtn = document.getElementById('btn-archetype');
    if (archBtn) {
      const arch = ARCHETYPE_DEFS[s.archetypeId] || ARCHETYPE_DEFS.penitent;
      archBtn.textContent = `ARQUETIPO: ${arch.name.toUpperCase()}`;
      archBtn.title = arch.desc;
      archBtn.style.borderLeftColor = arch.color;
    }

    const endUnlocked = s.victories > 0 || s.ngPlusUnlocked;
    const rushBtn = document.getElementById('btn-boss-rush');
    const ngBtn = document.getElementById('btn-ng-plus');
    if (rushBtn) rushBtn.classList.toggle('hidden', !endUnlocked);
    if (ngBtn) {
      ngBtn.classList.toggle('hidden', !endUnlocked);
      const active = !!this.cb.isNgPlusEnabled?.();
      ngBtn.classList.toggle('btn-ng-active', active);
      ngBtn.textContent = active ? 'MODO NG+: ACTIVO (+50% DESAFÍO)' : 'MODO NG+: DESACTIVADO';
    }
  }

  showMainMenu(show) {
    if (show) this.refreshStats();
    this.menuRoot?.classList.toggle('hidden', !show);
  }

  showPause(show) {
    this.pauseRoot?.classList.toggle('hidden', !show);
  }

  isSubModalOpen() {
    const settingsOpen = this.settingsModal && !this.settingsModal.classList.contains('hidden');
    const codexOpen = this.codexModal && !this.codexModal.classList.contains('hidden');
    return !!(settingsOpen || codexOpen);
  }

  closeSubModals() {
    this.input.cancelCapture?.();
    this.settingsModal?.classList.add('hidden');
    this.codexModal?.classList.add('hidden');
  }

  openCodex() {
    const body = document.getElementById('codex-body');
    if (!body || !this.codexModal) return;

    const weaponsHtml = Object.values(WEAPON_STYLES).map((w) => `
      <div class="codex-entry">
        <strong style="color:${w.color}">${w.name} [${w.tag}]</strong>
        <span>Daño x${w.damageMult.toFixed(2)} · Alcance ${w.reachBonus >= 0 ? '+' : ''}${w.reachBonus}px · Vel x${w.speedMult.toFixed(2)}</span>
        <small>${w.desc}</small>
      </div>
    `).join('');

    const subweaponsHtml = Object.values(SUBWEAPON_DEFS).map((sw) => `
      <div class="codex-entry">
        <strong style="color:${sw.color}">${sw.name} [${sw.tag}]</strong>
        <span>Coste ${sw.cost} Arcano · Potencia base ${sw.damage}</span>
        <small>${sw.desc}</small>
      </div>
    `).join('');

    const bossesHtml = Object.entries(BOSS_DEFS).map(([, def]) => `
      <div class="codex-entry">
        <strong style="color:${def.glow}">${def.name}</strong>
        <span>HP ${def.hp} · DAÑO ${def.dmg} · ${def.souls} ALMAS</span>
        <small>Guardián de cámara con Fase II enfurecida e invocaciones.</small>
      </div>
    `).join('');

    const enemiesHtml = Object.entries(ENEMY_DEFS).map(([, def]) => `
      <div class="codex-entry">
        <strong>${def.name}</strong>
        <span>HP ${def.hp} · DAÑO ${def.dmg}</span>
        <small>${def.ranged ? 'Ataque a distancia — desviable con Parry Dorado o Pogo.' : 'Combate cercano — busca su señal (!) para contraatacar.'}</small>
      </div>
    `).join('');

    const relicsHtml = RELIC_POOL.map((r) => {
      const rar = RARITY_META[r.rarity] || RARITY_META.comun;
      return `
        <div class="codex-entry">
          <strong style="color:${r.color}">${r.name} [${r.tag} · ${rar.label}]</strong>
          <small>${r.desc}</small>
        </div>
      `;
    }).join('');

    const archetypesHtml = Object.values(ARCHETYPE_DEFS).map((a) => `
      <div class="codex-entry">
        <strong style="color:${a.color}">${a.name} [${a.tag}]</strong>
        <span>Dados iniciales: ${a.rerollDice}</span>
        <small>${a.desc}</small>
      </div>
    `).join('');

    const rec = this.save.data.records || {};
    const bestTimeTxt = rec.bestTimeSec ? `${Math.floor(rec.bestTimeSec / 60)}m ${rec.bestTimeSec % 60}s` : 'Sin registrar';
    const recordsHtml = `
      <div class="codex-entry"><strong>MEJOR TIEMPO DE VICTORIA</strong><span>${bestTimeTxt}</span></div>
      <div class="codex-entry"><strong>MEJOR RACHA DE ASESINATOS</strong><span>x${rec.bestKillStreak || 0}</span></div>
      <div class="codex-entry"><strong>ENEMIGOS ABATIDOS TOTALES</strong><span>${rec.totalKills || 0}</span></div>
      <div class="codex-entry"><strong>GUARDIANES DERROTADOS</strong><span>${rec.totalBossesSlain || 0}</span></div>
    `;

    const relicName = (id) => RELIC_POOL.find((r) => r.id === id)?.name || id;
    const synHtml = RELIC_SYNERGIES.map((s) => `
      <div class="codex-entry">
        <strong style="color:${s.color}">✦ ${s.name}</strong>
        <span>Requiere: ${s.requires.map(relicName).join(' + ')}</span>
        <small>${s.desc}</small>
      </div>
    `).join('');

    const achMap = this.save.data.achievements || {};
    const achHtml = ACHIEVEMENT_DEFS.map((a) => {
      const done = !!achMap[a.id];
      return `
        <div class="codex-entry ${done ? 'unlocked' : 'locked'}">
          <strong>${done ? '✓ ' : ''}${a.name}</strong>
          <span>${done ? 'DESBLOQUEADO' : `RECOMPENSA: +${a.rewardSouls} ALMAS`}</span>
          <small>${a.desc}</small>
        </div>
      `;
    }).join('');

    const abilitiesHtml = Object.values(RUN_ABILITY_DEFS).map((a) => `
      <div class="codex-entry">
        <strong style="color:${a.color}">${a.name}</strong>
        <small>${a.desc}</small>
      </div>
    `).join('');

    const passivesHtml = MINOR_PASSIVE_POOL.map((p) => `
      <div class="codex-entry">
        <strong style="color:${p.color}">${p.name} [${p.tag}]</strong>
        <small>${p.desc}</small>
      </div>
    `).join('');

    body.innerHTML = `
      <h3>RÉCORDS DE ASCENSIÓN</h3>
      <div class="codex-grid">${recordsHtml}</div>
      <h3>ARQUETIPOS DE PENITENCIA</h3>
      <div class="codex-grid">${archetypesHtml}</div>
      <h3>LOGROS ETERNOS</h3>
      <div class="codex-grid">${achHtml}</div>
      <h3>ARMAS DE FORJA [TAB / R]</h3>
      <div class="codex-grid">${weaponsHtml}</div>
      <h3>SUBARMAS DEL LINAJE [T]</h3>
      <div class="codex-grid">${subweaponsHtml}</div>
      <h3>GUARDIANES DEL ABISMO</h3>
      <div class="codex-grid">${bossesHtml}</div>
      <h3>SELLOS Y LLAVES METROIDVANIA</h3>
      <div class="codex-grid">${abilitiesHtml}</div>
      <h3>SINERGIAS DE RELIQUIAS</h3>
      <div class="codex-grid">${synHtml}</div>
      <h3>BENDICIONES PASIVAS (ACUMULABLES)</h3>
      <div class="codex-grid">${passivesHtml}</div>
      <h3>BESTIARIO DEL AVERNO</h3>
      <div class="codex-grid">${enemiesHtml}</div>
      <h3>RELIQUIAS DE ASCENSIÓN</h3>
      <div class="codex-grid">${relicsHtml}</div>
    `;
    this.codexModal.classList.remove('hidden');
  }

  openSettings() {
    const body = document.getElementById('settings-body');
    if (!body || !this.settingsModal) return;
    const st = this.save.data.settings;

    const actions = [
      ['left', 'Mover Izquierda'],
      ['right', 'Mover Derecha'],
      ['up', 'Subir / Golpe Antiaéreo'],
      ['down', 'Bajar / Pogo / Picado'],
      ['jump', 'Saltar'],
      ['attack', 'Ataque (Combo)'],
      ['dash', 'Dash Sombrío / Picado'],
      ['backdash', 'Esquive Atrás (Backdash)'],
      ['parry', 'Parry Dorado'],
      ['arcane', 'Subarma / Magia'],
      ['weaponArt', 'Arte de Sangre (Habilidad de Arma)'],
      ['swapWeapon', 'Rotar Arma (+ Golpe)'],
      ['swapSubweapon', 'Rotar Subarma'],
      ['heal', 'Frasco de Sangre'],
      ['interact', 'Ejecutar / Interactuar / Gancho'],
      ['journal', 'Diario de Misiones'],
      ['map', 'Mapa Cartográfico']
    ];

    body.innerHTML = `
      <div class="settings-section">
        <label>Volumen General <input type="range" id="vol-master" min="0" max="1" step="0.05" value="${st.masterVol}"></label>
        <label>Música <input type="range" id="vol-music" min="0" max="1" step="0.05" value="${st.musicVol}"></label>
        <label>Efectos <input type="range" id="vol-sfx" min="0" max="1" step="0.05" value="${st.sfxVol}"></label>
        <label>Sacudida de Cámara <input type="range" id="set-shake" min="0" max="1.5" step="0.1" value="${st.screenShake}"></label>
        <label class="check-row"><input type="checkbox" id="set-light" ${st.lighting ? 'checked' : ''}> Iluminación Dinámica 2D</label>
        <label class="check-row"><input type="checkbox" id="set-timer" ${st.showTimer !== false ? 'checked' : ''}> Cronómetro en HUD</label>
      </div>
      <div class="settings-section">
        <h4>CONTROLES (Pulsa para reasignar)</h4>
        <div class="rebind-list">
          ${actions.map(([key, label]) => `
            <div class="rebind-row">
              <span>${label}</span>
              <button class="btn-gothic btn-tiny" data-action="${key}">${(st.bindings[key] || []).join(' / ')}</button>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    const updateAudio = () => {
      st.masterVol = Number(document.getElementById('vol-master').value);
      st.musicVol = Number(document.getElementById('vol-music').value);
      st.sfxVol = Number(document.getElementById('vol-sfx').value);
      st.screenShake = Number(document.getElementById('set-shake').value);
      st.lighting = document.getElementById('set-light').checked;
      const timerInput = document.getElementById('set-timer');
      if (timerInput) st.showTimer = timerInput.checked;
      this.audio.applyVolumes(st.masterVol, st.musicVol, st.sfxVol);
      this.cb.onSettingsChanged();
      this.save.save();
    };

    body.querySelectorAll('input').forEach((el) => el.addEventListener('input', updateAudio));
    body.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action;
        btn.textContent = 'PULSA UNA TECLA...';
        this.input.waitForNextKey((code) => {
          if (code) {
            st.bindings[action] = [code];
            this.input.bindings = this.input.cloneBindings(st.bindings);
            this.save.save();
          }
          btn.textContent = (st.bindings[action] || []).join(' / ');
        });
      });
    });

    this.settingsModal.classList.remove('hidden');
  }
}
