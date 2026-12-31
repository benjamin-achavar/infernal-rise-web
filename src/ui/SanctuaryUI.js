import { PACT_DEFINITIONS, TALENT_DEFINITIONS } from '../core/SaveManager.js';
import {
  ARCHETYPE_DEFS, BLOOD_PACTS, CURSED_VOW_DEFS, MINOR_PASSIVE_POOL, RARITY_META,
  RELIC_POOL, RELIC_SYNERGIES, RUN_ABILITY_DEFS, SUBWEAPON_DEFS, WEAPON_STYLES, getForgeCost
} from '../combat/RelicCatalog.js';
import { ROOM_TEMPLATES } from '../world/RoomCatalog.js';

/**
 * Controla modales limpios de progresión: Altar de Cenizas, Pactos, Botín de Cofres, Diálogo y Resumen.
 */
export class SanctuaryUI {
  constructor(saveManager, onCloseCallback) {
    this.save = saveManager;
    this.onClose = onCloseCallback;

    this.modal = document.getElementById('modal-overlay');
    this.titleEl = document.getElementById('modal-title');
    this.subEl = document.getElementById('modal-subtitle');
    this.bodyEl = document.getElementById('modal-body');
    this.closeBtn = document.getElementById('modal-close');
    this.modalToken = 0;
    this.allowEscapeClose = true;

    if (this.closeBtn) {
      this.closeBtn.addEventListener('click', () => this.close());
    }
  }

  isOpen() {
    return this.modal && !this.modal.classList.contains('hidden');
  }

  close() {
    if (!this.modal) return;
    if (this._choiceKeyHandler && typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._choiceKeyHandler);
      this._choiceKeyHandler = null;
    }
    this.modal.classList.add('hidden');
    if (this.onClose) this.onClose();
  }

  openTalents(onBuy = null, onBack = null) {
    this.modalToken++;
    this.allowEscapeClose = true;
    this.titleEl.textContent = 'ALTAR DE CENIZAS';
    this.subEl.textContent = `Almas disponibles: ${this.save.data.souls} · Multiplicador actual: x${this.save.getSoulMultiplier().toFixed(2)}`;
    this.bodyEl.innerHTML = '';

    if (onBack) {
      const topBar = document.createElement('div');
      topBar.style.marginBottom = '10px';
      const backBtn = document.createElement('button');
      backBtn.className = 'btn-gothic btn-small';
      backBtn.textContent = '← VOLVER AL RECLINATORIO';
      backBtn.addEventListener('click', () => onBack());
      topBar.appendChild(backBtn);
      this.bodyEl.appendChild(topBar);
    }

    const grid = document.createElement('div');
    grid.className = 'card-grid';
    for (const def of TALENT_DEFINITIONS) {
      const rank = this.save.data.talents[def.id] || 0;
      const cost = this.save.getTalentCost(def.id);
      const maxed = rank >= def.max;
      const canBuy = !maxed && this.save.data.souls >= cost;

      const card = document.createElement('div');
      card.className = 'gothic-card';
      card.innerHTML = `
        <div class="card-head">
          <span class="card-title">${def.name}</span>
          <span class="card-rank">${rank}/${def.max}</span>
        </div>
        <p class="card-desc">${def.desc}</p>
        <button class="btn-gothic btn-small" ${canBuy ? '' : 'disabled'}>
          ${maxed ? 'MAESTRÍA COMPLETA' : `FORJAR · ${cost} ALMAS`}
        </button>
      `;
      card.querySelector('button').addEventListener('click', () => {
        if (this.save.buyTalent(def.id)) {
          onBuy?.(def.id);
          this.openTalents(onBuy, onBack);
        }
      });
      grid.appendChild(card);
    }

    this.bodyEl.appendChild(grid);
    this.closeBtn.classList.remove('hidden');
    this.modal.classList.remove('hidden');
  }

  openPacts(onBack = null) {
    this.modalToken++;
    this.allowEscapeClose = true;
    this.titleEl.textContent = 'ESTELA DE PENITENCIA';
    this.subEl.textContent = `Activa aflicciones para aumentar las Almas obtenidas (Multiplicador: x${this.save.getSoulMultiplier().toFixed(2)})`;
    this.bodyEl.innerHTML = '';

    if (onBack) {
      const topBar = document.createElement('div');
      topBar.style.marginBottom = '10px';
      const backBtn = document.createElement('button');
      backBtn.className = 'btn-gothic btn-small';
      backBtn.textContent = '← VOLVER AL RECLINATORIO';
      backBtn.addEventListener('click', () => onBack());
      topBar.appendChild(backBtn);
      this.bodyEl.appendChild(topBar);
    }

    const grid = document.createElement('div');
    grid.className = 'card-grid';
    for (const p of PACT_DEFINITIONS) {
      const lvl = this.save.data.pacts[p.id] || 0;
      const card = document.createElement('div');
      card.className = `gothic-card ${lvl > 0 ? 'active-pact' : ''}`;
      card.innerHTML = `
        <div class="card-head">
          <span class="card-title">${p.name}</span>
          <span class="card-rank">NV. ${lvl}/${p.max} (+${lvl * p.bonusPct}%)</span>
        </div>
        <p class="card-desc">${p.desc}</p>
        <button class="btn-gothic btn-small">CAMBIAR RANGO</button>
      `;
      card.querySelector('button').addEventListener('click', () => {
        this.save.togglePact(p.id);
        this.openPacts(onBack);
      });
      grid.appendChild(card);
    }

    this.bodyEl.appendChild(grid);
    this.closeBtn.classList.remove('hidden');
    this.modal.classList.remove('hidden');
  }

  openRelicChoice(player, onPick, game = null, excludeIds = null) {
    const token = ++this.modalToken;
    this.allowEscapeClose = true;
    const ownedRelics = Array.isArray(player.relics) ? player.relics : [];
    const ownedIds = new Set(ownedRelics.map((r) => r.id));
    let availableRelics = RELIC_POOL.filter((r) => !ownedIds.has(r.id));
    if (excludeIds && availableRelics.length > 3) {
      const fresh = availableRelics.filter((r) => !excludeIds.has(r.id));
      if (fresh.length >= 2) availableRelics = fresh;
    }
    const weightedSort = (list) => [...list].sort((a, b) => {
      const wa = (RARITY_META[a.rarity]?.weight || 1) * (0.4 + Math.random());
      const wb = (RARITY_META[b.rarity]?.weight || 1) * (0.4 + Math.random());
      return wb - wa;
    });
    const relicPicks = weightedSort(availableRelics).slice(0, 3);
    const neededPassives = Math.max(0, 3 - relicPicks.length);
    const passivePicks = neededPassives > 0
      ? [...MINOR_PASSIVE_POOL].sort(() => Math.random() - 0.5).slice(0, neededPassives)
      : [];
    const choices = [
      ...relicPicks.map((item) => ({ kind: 'relic', item })),
      ...passivePicks.map((item) => ({ kind: 'passive', item }))
    ];
    if (choices.length === 0) return false;

    this.titleEl.textContent = relicPicks.length ? 'RELICARIO DEL AVERNO' : 'BENDICIONES DE ASCENSIÓN';
    const passiveCount = Array.isArray(player.passives) ? player.passives.length : 0;
    const diceCount = player.rerollDice || 0;
    this.subEl.textContent = `Reliquias: ${ownedRelics.length}${passiveCount ? ` · Pasivas: ${passiveCount}` : ''}${diceCount > 0 ? ` · Dados: ${diceCount}` : ''} · Pulsa [1/2/3] o clic`;
    this.bodyEl.innerHTML = '';

    const pickButtons = [];
    const grid = document.createElement('div');
    grid.className = 'card-grid cols-3';
    choices.forEach((entry, idx) => {
      const item = entry.item;
      const isRelic = entry.kind === 'relic';
      const rar = isRelic ? (RARITY_META[item.rarity] || RARITY_META.comun) : null;
      const completingSyn = isRelic
        ? RELIC_SYNERGIES.find((syn) => syn.requires.includes(item.id) && syn.requires.every((req) => req === item.id || ownedIds.has(req)))
        : null;
      const card = document.createElement('div');
      card.className = 'gothic-card choice-card';
      card.style.borderColor = item.color;
      card.innerHTML = `
        <div class="card-head">
          <span class="card-title" style="color:${item.color}">[${idx + 1}] ${item.name}</span>
          <span class="card-rank">${item.tag}</span>
        </div>
        ${rar ? `<span class="rarity-badge" style="color:${rar.color}">${rar.label}</span>` : ''}
        <p class="card-desc">${item.desc}</p>
        ${completingSyn ? `<div class="synergy-hint">COMPLETA SINERGIA: ${completingSyn.name.toUpperCase()}</div>` : ''}
        <button class="btn-gothic btn-small">${isRelic ? 'TOMAR RELIQUIA' : 'ABSORBER PASIVA'}</button>
      `;
      const btn = card.querySelector('button');
      btn.addEventListener('click', () => {
        const prevSynIds = new Set((player.getActiveSynergies?.() || []).map((s) => s.id));
        if (isRelic) {
          player.addRelic(item);
          this.save.markCodex(item.id);
        } else if (typeof player.addPassive === 'function') {
          player.addPassive(item);
        } else if (typeof item.apply === 'function') {
          item.apply(player);
        }
        const nowSyns = player.getActiveSynergies?.() || [];
        const newlyActive = nowSyns.find((s) => !prevSynIds.has(s.id));
        if (newlyActive) {
          game?.audio?.playFanfare?.();
          game?.hud?.pushToast?.(`SINERGIA: ${newlyActive.name.toUpperCase()}`, newlyActive.desc, newlyActive.color, 4.0);
        }
        game?.syncPlayerRunState?.();
        if (onPick) onPick(item);
        this.close();
      });
      pickButtons.push(btn);
      grid.appendChild(card);
    });

    // Mantener `grid` como primer hijo de `bodyEl` para compatibilidad DOM y añadir Reroll debajo
    this.bodyEl.appendChild(grid);

    let rerollBtn = null;
    if (relicPicks.length > 0 && diceCount > 0) {
      const rerollBar = document.createElement('div');
      rerollBar.className = 'reroll-bar';
      rerollBar.innerHTML = `<span>Dados de Ceniza restantes: <strong>${diceCount}</strong></span>`;
      rerollBtn = document.createElement('button');
      rerollBtn.id = 'btn-reroll-relics';
      rerollBtn.className = 'btn-gothic btn-small';
      rerollBtn.textContent = 'RELANZAR OFRENDA [R] (-1 DADO)';
      rerollBtn.addEventListener('click', () => {
        if ((player.rerollDice || 0) <= 0) return;
        player.rerollDice -= 1;
        game?.audio?.playReroll?.();
        game?.syncPlayerRunState?.();
        this.openRelicChoice(player, onPick, game, new Set(choices.map((c) => c.item.id)));
      });
      rerollBar.appendChild(rerollBtn);
      this.bodyEl.appendChild(rerollBar);
    }

    if (this._choiceKeyHandler && typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._choiceKeyHandler);
      this._choiceKeyHandler = null;
    }
    if (typeof window !== 'undefined') {
      this._choiceKeyHandler = (ev) => {
        if (this.modalToken !== token || !this.isOpen()) {
          window.removeEventListener('keydown', this._choiceKeyHandler);
          this._choiceKeyHandler = null;
          return;
        }
        if (ev.code === 'KeyR' && rerollBtn) {
          ev.preventDefault();
          rerollBtn.click();
          return;
        }
        const idxMap = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 };
        const pickIdx = idxMap[ev.code];
        if (pickIdx !== undefined && pickButtons[pickIdx]) {
          ev.preventDefault();
          pickButtons[pickIdx].click();
        }
      };
      window.addEventListener('keydown', this._choiceKeyHandler);
    }

    this.closeBtn.classList.remove('hidden');
    this.modal.classList.remove('hidden');
    return true;
  }

  openBloodAltar(player, game, altar) {
    if (altar?.used) return;
    const token = ++this.modalToken;
    this.allowEscapeClose = true;
    this.titleEl.textContent = 'ALTAR DE SANGRE ANTIGUA';
    this.subEl.textContent = 'Sellos prohibidos y Votos Malditos: arriesga tu carne por poder legendario.';
    this.bodyEl.innerHTML = '';

    const grid = document.createElement('div');
    grid.className = 'card-grid cols-3';
    for (const pact of BLOOD_PACTS) {
      const card = document.createElement('div');
      card.className = 'gothic-card pact-card';
      card.innerHTML = `
        <div class="card-head">
          <span class="card-title">${pact.name}</span>
        </div>
        <p class="card-cost">COSTE: ${pact.costDesc}</p>
        <p class="card-boon">PODER: ${pact.boonDesc}</p>
        <button class="btn-gothic btn-small">SELLAR PACTO</button>
      `;
      card.querySelector('button').addEventListener('click', () => {
        if (altar.used) return;
        pact.apply(player, game);
        altar.used = true;
        game?.syncPlayerRunState?.();
        game?.runDirector?.snapshotCurrentRoom?.();
        if (this.modalToken === token) {
          this.close();
        }
      });
      grid.appendChild(card);
    }

    this.bodyEl.appendChild(grid);

    if (!player.activeVow) {
      const vowHead = document.createElement('h3');
      vowHead.style.marginTop = '12px';
      vowHead.textContent = 'VOTOS MALDITOS (ALTO RIESGO · RECOMPENSA ÉPICA)';
      this.bodyEl.appendChild(vowHead);

      const vowGrid = document.createElement('div');
      vowGrid.className = 'card-grid cols-2';
      for (const vow of CURSED_VOW_DEFS) {
        const card = document.createElement('div');
        card.className = 'gothic-card pact-card';
        card.style.borderColor = vow.color;
        card.innerHTML = `
          <div class="card-head">
            <span class="card-title" style="color:${vow.color}">${vow.name}</span>
            <span class="card-rank">${vow.targetKills} BAJAS</span>
          </div>
          <p class="card-desc">${vow.desc}</p>
          <button class="btn-gothic btn-small">ACEPTAR VOTO</button>
        `;
        card.querySelector('button').addEventListener('click', () => {
          if (altar.used || player.activeVow) return;
          if (vow.hpPenalty > 0) {
            player.maxHp = Math.max(40, player.maxHp - vow.hpPenalty);
            player.hp = Math.min(player.hp, player.maxHp);
          }
          player.activeVow = { ...vow, kills: 0 };
          altar.used = true;
          game?.audio?.playBell?.();
          game?.hud?.pushToast?.(`VOTO SELLADO: ${vow.name.toUpperCase()}`, vow.desc, vow.color, 3.6);
          game?.syncPlayerRunState?.();
          game?.runDirector?.snapshotCurrentRoom?.();
          if (this.modalToken === token) this.close();
        });
        vowGrid.appendChild(card);
      }
      this.bodyEl.appendChild(vowGrid);
    }

    this.closeBtn.classList.remove('hidden');
    this.modal.classList.remove('hidden');
  }

  openWeaponModal(onSelect, onSelectSub = null, player = null, game = null) {
    this.modalToken++;
    this.allowEscapeClose = true;
    const currentId = player?.weaponStyle || this.save.data.weaponStyle || 'ash_blade';
    const currentSubId = player?.subweapon || this.save.data.subweapon || 'kunai';
    const curDef = WEAPON_STYLES[currentId] || WEAPON_STYLES.ash_blade;
    const curForge = player?.getWeaponForgeLevel?.(currentId) || 0;
    const forgeCost = getForgeCost(curForge);

    this.titleEl.textContent = 'YUNQUE DE FORJA';
    this.subEl.textContent = `Almas disponibles: ${this.save.data.souls} · Alterna arma con [Tab]/[R] y subarma con [T].`;
    this.bodyEl.innerHTML = '';

    if (player) {
      const forgeBar = document.createElement('div');
      forgeBar.className = 'forge-bar';
      const maxed = curForge >= 5;
      const canForge = !maxed && this.save.data.souls >= forgeCost;
      forgeBar.innerHTML = `
        <div>
          <strong style="color:${curDef.color}">TEMPLE DE HOJA: ${curDef.name.toUpperCase()} +${curForge}/5</strong>
          <div style="font-size:11px;color:#cbd5e1">Bono actual: +${curForge * 12}% Daño · +${(curForge * 2.5).toFixed(1)}% Crítico${curForge >= 3 ? ' · Filo Luminoso' : ''}</div>
        </div>
        <button id="btn-forge-weapon" class="btn-gothic btn-small btn-primary" ${canForge ? '' : 'disabled'}>
          ${maxed ? 'TEMPLE MÁXIMO (+5)' : `FORJAR +${curForge + 1} (${forgeCost} ALMAS)`}
        </button>
      `;
      forgeBar.querySelector('button').addEventListener('click', () => {
        if (maxed || this.save.data.souls < forgeCost) return;
        this.save.data.souls -= forgeCost;
        const nextLvl = player.upgradeWeapon(currentId);
        this.save.save();
        game?.audio?.playForge?.();
        game?.vfx?.spawnSparks?.(player.x + 8, player.y + 8, 18, curDef.color, 140);
        game?.hud?.pushToast?.(`ARMA TEMPLADA +${nextLvl}`, `${curDef.name}: +${nextLvl * 12}% Daño y +${(nextLvl * 2.5).toFixed(1)}% Crítico`, curDef.color, 3.2);
        game?.syncPlayerRunState?.();
        this.openWeaponModal(onSelect, onSelectSub, player, game);
      });
      this.bodyEl.appendChild(forgeBar);
    }

    const wHead = document.createElement('h3');
    wHead.textContent = 'ARMAS DE PENITENCIA';
    this.bodyEl.appendChild(wHead);

    const grid = document.createElement('div');
    grid.className = 'card-grid cols-4';
    for (const w of Object.values(WEAPON_STYLES)) {
      const equipped = w.id === currentId;
      const wLvl = player?.getWeaponForgeLevel?.(w.id) || 0;
      const card = document.createElement('div');
      card.className = `gothic-card choice-card ${equipped ? 'equipped' : ''}`;
      card.style.borderColor = equipped ? w.color : '';
      card.innerHTML = `
        <div class="card-head">
          <span class="card-title" style="color:${w.color}">${w.name}${wLvl > 0 ? ` +${wLvl}` : ''}</span>
          <span class="card-rank">${w.tag}</span>
        </div>
        <p class="card-desc">${w.desc}</p>
        <p class="card-boon">Daño x${w.damageMult.toFixed(2)} · Alcance ${w.reachBonus >= 0 ? '+' : ''}${w.reachBonus}px · Postura x${(w.postureMult || 1).toFixed(1)}</p>
        <button class="btn-gothic btn-small" ${equipped ? 'disabled' : ''}>
          ${equipped ? 'ARMA EQUIPADA' : 'EMPUÑAR ARMA'}
        </button>
      `;
      card.querySelector('button').addEventListener('click', () => {
        this.save.setWeaponStyle(w.id);
        if (onSelect) onSelect(w);
        game?.syncPlayerRunState?.();
        this.openWeaponModal(onSelect, onSelectSub, player, game);
      });
      grid.appendChild(card);
    }

    this.bodyEl.appendChild(grid);

    const subHead = document.createElement('h3');
    subHead.textContent = 'SUBARMAS DEL LINAJE (MAGIA [U/X] · ARTE DE SANGRE [G])';
    this.bodyEl.appendChild(subHead);

    const subGrid = document.createElement('div');
    subGrid.className = 'card-grid cols-4';
    for (const sw of Object.values(SUBWEAPON_DEFS)) {
      const equipped = sw.id === currentSubId;
      const card = document.createElement('div');
      card.className = `gothic-card choice-card ${equipped ? 'equipped' : ''}`;
      card.style.borderColor = equipped ? sw.color : '';
      card.innerHTML = `
        <div class="card-head">
          <span class="card-title" style="color:${sw.color}">${sw.name}</span>
          <span class="card-rank">${sw.cost} MN</span>
        </div>
        <p class="card-desc">${sw.desc}</p>
        <button class="btn-gothic btn-small" ${equipped ? 'disabled' : ''}>
          ${equipped ? 'EQUIPADA' : 'PREPARAR'}
        </button>
      `;
      card.querySelector('button').addEventListener('click', () => {
        this.save.setSubweapon(sw.id);
        if (onSelectSub) onSelectSub(sw);
        game?.syncPlayerRunState?.();
        this.openWeaponModal(onSelect, onSelectSub, player, game);
      });
      subGrid.appendChild(card);
    }

    this.bodyEl.appendChild(subGrid);
    this.closeBtn.classList.remove('hidden');
    this.modal.classList.remove('hidden');
  }

  openArchetypeModal(player, game, onBack = null) {
    this.modalToken++;
    this.allowEscapeClose = true;
    const currentId = this.save.data.archetypeId || 'penitent';
    this.titleEl.textContent = 'ARQUETIPOS DE PENITENCIA';
    this.subEl.textContent = 'Elige tu Juramento inicial: arma, pasivas de partida y Dados de Ceniza.';
    this.bodyEl.innerHTML = '';

    if (onBack) {
      const bar = document.createElement('div');
      bar.style.marginBottom = '10px';
      const back = document.createElement('button');
      back.className = 'btn-gothic btn-small';
      back.textContent = '← VOLVER';
      back.addEventListener('click', () => onBack());
      bar.appendChild(back);
      this.bodyEl.appendChild(bar);
    }

    const grid = document.createElement('div');
    grid.className = 'card-grid cols-3';
    for (const arch of Object.values(ARCHETYPE_DEFS)) {
      const active = arch.id === currentId;
      const card = document.createElement('div');
      card.className = `gothic-card choice-card ${active ? 'equipped' : ''}`;
      card.style.borderColor = active ? arch.color : '';
      card.innerHTML = `
        <div class="card-head">
          <span class="card-title" style="color:${arch.color}">${arch.name}</span>
          <span class="card-rank">${arch.tag}</span>
        </div>
        <p class="card-desc">${arch.desc}</p>
        <button class="btn-gothic btn-small" ${active ? 'disabled' : ''}>
          ${active ? 'ARQUETIPO ACTIVO' : 'JURAR PENITENCIA'}
        </button>
      `;
      card.querySelector('button').addEventListener('click', () => {
        this.save.setArchetype(arch.id);
        this.save.setWeaponStyle(arch.weaponStyle);
        this.save.setSubweapon(arch.subweapon);
        if (game?.runDirector?.mode === 'sanctuary') {
          game.enterSanctuary();
          return;
        }
        this.openArchetypeModal(player, game, onBack);
      });
      grid.appendChild(card);
    }
    this.bodyEl.appendChild(grid);
    this.closeBtn.classList.remove('hidden');
    this.modal.classList.remove('hidden');
  }

  openMerchantModal(player, game) {
    const token = ++this.modalToken;
    this.allowEscapeClose = true;
    const wares = [
      {
        id: 'heal_full',
        name: 'Bálsamo Carmesí',
        cost: 45,
        desc: 'Restaura toda la Salud y recarga 1 Frasco de Sangre.',
        apply: () => {
          player.hp = player.maxHp;
          player.flasks = Math.min(player.maxFlasks, player.flasks + 1);
          game?.audio?.playHeal?.();
        }
      },
      {
        id: 'extra_flask',
        name: 'Frasco de Obsidiana',
        cost: 90,
        desc: '+1 Frasco máximo (y recargado) durante esta Ascensión.',
        apply: () => {
          player.maxFlasks += 1;
          player.flasks += 1;
          game?.audio?.playPickup?.();
        }
      },
      {
        id: 'steel_temper',
        name: 'Piedra de Afilar Abisal',
        cost: 85,
        desc: '+18% de daño con arma hasta terminar la partida.',
        apply: () => {
          player.damageMult = (player.damageMult || 1) * 1.18;
          game?.audio?.playParry?.();
        }
      },
      {
        id: 'arcane_vessel',
        name: 'Cáliz de Éter',
        cost: 70,
        desc: '+35 Arcano máximo y +20% de potencia Arcana durante esta partida.',
        apply: () => {
          player.maxMana += 35;
          player.mana = player.maxMana;
          player.arcaneMult = (player.arcaneMult || 1) * 1.2;
          game?.audio?.playArcane?.();
        }
      },
      {
        id: 'mystery_relic',
        name: 'Relicario Sellado',
        cost: 110,
        desc: 'Abre una elección inmediata de Reliquia o Pasiva permanente (+40 HP si no queda ninguna).',
        apply: () => {
          if (!this.openRelicChoice(player, null, game)) {
            player.maxHp += 40;
            player.hp += 40;
          }
        }
      }
    ];

    this.titleEl.textContent = 'VESPERA, MERCADER ERRANTE';
    this.subEl.textContent = `Almas disponibles: ${this.save.data.souls} · Las compras fortalecen toda la Run actual.`;
    this.bodyEl.innerHTML = '';

    const readyQuests = game?.questManager?.getReadyQuests?.() || [];
    if (readyQuests.length > 0) {
      const banner = document.createElement('div');
      banner.className = 'lore-box';
      banner.style.marginBottom = '10px';
      banner.innerHTML = `<p style="color:#fbbf24;margin-bottom:6px"><strong>MISIONES LISTAS PARA ENTREGAR (${readyQuests.length}):</strong></p>`;
      for (const rq of readyQuests) {
        const qId = rq.id || rq.def?.id;
        const qTitle = rq.title || rq.def?.title || qId;
        const qReward = rq.rewardDesc || rq.def?.rewardDesc || '';
        const btn = document.createElement('button');
        btn.className = 'btn-gothic btn-small';
        btn.style.marginRight = '8px';
        btn.textContent = `ENTREGAR: ${qTitle} (${qReward})`;
        btn.addEventListener('click', () => {
          const openedRelic = game.claimQuestWithUI(qId);
          if (!openedRelic && this.modalToken === token && this.titleEl.textContent === 'VESPERA, MERCADER ERRANTE') {
            this.openMerchantModal(player, game);
          }
        });
        banner.appendChild(btn);
      }
      this.bodyEl.appendChild(banner);
    }

    const grid = document.createElement('div');
    grid.className = 'card-grid cols-3';
    for (const item of wares) {
      const canBuy = this.save.data.souls >= item.cost;
      const card = document.createElement('div');
      card.className = 'gothic-card choice-card';
      card.innerHTML = `
        <div class="card-head">
          <span class="card-title">${item.name}</span>
          <span class="card-rank">${item.cost} ALMAS</span>
        </div>
        <p class="card-desc">${item.desc}</p>
        <button class="btn-gothic btn-small" ${canBuy ? '' : 'disabled'}>COMPRAR</button>
      `;
      card.querySelector('button').addEventListener('click', () => {
        if (this.save.data.souls < item.cost) return;
        this.save.data.souls -= item.cost;
        this.save.save();
        item.apply();
        game?.syncPlayerRunState?.();
        if (this.modalToken === token && this.titleEl.textContent === 'VESPERA, MERCADER ERRANTE') {
          this.openMerchantModal(player, game);
        }
      });
      grid.appendChild(card);
    }

    this.bodyEl.appendChild(grid);
    this.closeBtn.classList.remove('hidden');
    this.modal.classList.remove('hidden');
  }

  openNpcLore(name, lines, questCtx = null) {
    const token = ++this.modalToken;
    this.allowEscapeClose = true;
    this.titleEl.textContent = name.toUpperCase();
    this.subEl.textContent = 'Custodio del Santuario';
    this.bodyEl.innerHTML = `<div class="lore-box">${lines.map((l) => `<p>${l}</p>`).join('')}</div>`;
    const ready = questCtx?.questManager?.getReadyQuests?.() || [];
    if (ready.length > 0 && questCtx?.game) {
      const box = document.createElement('div');
      box.className = 'lore-box';
      box.style.marginTop = '10px';
      box.innerHTML = `<p style="color:#fbbf24"><strong>Tributos de Misión listos:</strong></p>`;
      for (const rq of ready) {
        const qId = rq.id || rq.def?.id;
        const qTitle = rq.title || rq.def?.title || qId || 'Misión';
        const btn = document.createElement('button');
        btn.className = 'btn-gothic btn-small';
        btn.style.marginRight = '8px';
        btn.textContent = `ENTREGAR ${String(qTitle).toUpperCase()}`;
        btn.addEventListener('click', () => {
          const openedRelic = questCtx.game.claimQuestWithUI(qId);
          if (!openedRelic && this.modalToken === token) {
            this.openNpcLore(name, lines, questCtx);
          }
        });
        box.appendChild(btn);
      }
      this.bodyEl.appendChild(box);
    }
    if (questCtx?.game?.runDirector?.mode === 'sanctuary') {
      const archBtn = document.createElement('button');
      archBtn.className = 'btn-gothic btn-small';
      archBtn.style.marginTop = '10px';
      archBtn.textContent = 'ELEGIR ARQUETIPO DE PENITENCIA';
      archBtn.addEventListener('click', () => this.openArchetypeModal(questCtx.game.player, questCtx.game, () => this.openNpcLore(name, lines, questCtx)));
      this.bodyEl.appendChild(archBtn);
    }
    this.closeBtn.classList.remove('hidden');
    this.modal.classList.remove('hidden');
  }

  openQuestJournal(questManager, player, game = null) {
    const token = ++this.modalToken;
    this.allowEscapeClose = true;
    const entries = questManager.getAllEntries();
    const relics = Array.isArray(player?.relics) ? player.relics : [];
    const passives = Array.isArray(player?.passives) ? player.passives : [];
    const rawAbi = player?.abilities;
    const abilities = rawAbi instanceof Set
      ? Array.from(rawAbi)
      : Array.isArray(rawAbi)
        ? rawAbi
        : Object.keys(rawAbi || {}).filter((k) => rawAbi[k]);

    this.titleEl.textContent = 'DIARIO DE PENITENCIA Y EQUIPO';
    this.subEl.textContent = `Reliquias: ${relics.length} · Pasivas: ${passives.length} · Reliquias Clave: ${abilities.length}/5`;
    this.bodyEl.innerHTML = '';

    const loadOut = document.createElement('div');
    loadOut.className = 'lore-box';
    loadOut.style.marginBottom = '10px';
    const relStr = relics.length ? relics.map((r) => `<span style="color:${r.color}">${r.name}</span>`).join(' · ') : 'Ninguna todavía';
    const pasStr = passives.length ? passives.map((p) => `${p.name} x${p.count || 1}`).join(' · ') : 'Ninguna todavía';
    const abiStr = abilities.length ? abilities.map((id) => RUN_ABILITY_DEFS[id]?.name || id).join(' · ') : 'Ninguna desbloqueada';
    const exp = game?.runDirector?.getExplorationStats?.() || { visitedCount: 1, totalRooms: 32, pct: 3 };
    const wDef = player?.weaponDef || { name: 'Sable Penitente', damageMult: 1, artName: 'Corte del Juicio' };
    const forgeLvl = player?.getWeaponForgeLevel?.() || 0;
    const effDmg = Math.round((player?.baseDamage || 24) * (player?.damageMult || 1) * (wDef.damageMult || 1) * (1 + forgeLvl * 0.12));
    const critPct = Math.round(((player?.critChance || 0.08) + (wDef.critBonus || 0) + forgeLvl * 0.025 + (player?.hasRelic?.('lunar_fang') ? 0.12 : 0)) * 100);
    const mitPct = Math.min(68, Math.round((1 - (1 - Math.min(0.45, player?.damageReduction || 0)) * (player?.hasRelic?.('iron_ward') ? 0.8 : 1) * (player?.hasRelic?.('iron_bastion') ? 0.88 : 1) * (player?.hasRelic?.('thorn_crown') ? 0.9 : 1)) * 100));
    loadOut.innerHTML = `
      <div class="journal-stats-strip">
        <span><strong>VIDA:</strong> ${Math.ceil(player?.hp || 0)}/${player?.maxHp || 100}</span>
        <span><strong>ARCANO:</strong> ${Math.floor(player?.mana || 0)}/${player?.maxMana || 100}</span>
        <span><strong>DAÑO EFECTIVO:</strong> ${effDmg}</span>
        <span><strong>CRÍTICO:</strong> ${critPct}%</span>
        <span><strong>MITIGACIÓN:</strong> ${mitPct}%</span>
        <span><strong>EXPLORACIÓN:</strong> ${exp.visitedCount}/${exp.totalRooms} (${exp.pct}%)</span>
      </div>
      <p><strong>Arma y Arte:</strong> <span style="color:${wDef.color || '#fbbf24'}">${wDef.name}${forgeLvl > 0 ? ` +${forgeLvl}` : ''}</span> · Arte [G]: ${wDef.artName || 'Corte'} · Dados Ceniza: ${player?.rerollDice || 0}</p>
      <p><strong>Reliquias activas:</strong> ${relStr}</p>
      <p><strong>Pasivas acumuladas:</strong> ${pasStr}</p>
      <p><strong>Habilidades / Llaves de Mundo:</strong> <span style="color:#38bdf8">${abiStr}</span></p>
      <div style="margin-top:4px"><button id="btn-journal-open-map" class="btn-gothic btn-small">VER MAPA CARTOGRÁFICO [N]</button></div>
    `;
    loadOut.querySelector('#btn-journal-open-map')?.addEventListener('click', () => {
      if (game?.runDirector) this.openWorldMapModal(game.runDirector, player, game);
    });
    this.bodyEl.appendChild(loadOut);

    const grid = document.createElement('div');
    grid.className = 'card-grid cols-2';
    for (const q of entries) {
      const def = q.def || q;
      const status = q.status || q.state?.status || 'active';
      const isClaimed = q.claimed ?? (status === 'completed');
      const isReady = q.ready ?? (status === 'ready');
      const isTracked = q.tracked ?? (questManager.trackedQuestId === def.id);
      const badge = isClaimed ? 'COMPLETADA' : (isReady ? '¡LISTA!' : (isTracked ? 'SEGUIDA' : (status === 'locked' ? 'OCULTA' : 'ACTIVA')));
      const col = isClaimed ? '#4ade80' : (isReady ? '#fbbf24' : '#94a3b8');
      const card = document.createElement('div');
      card.className = `gothic-card ${isTracked ? 'active-pact' : ''}`;
      card.style.borderColor = isReady ? '#fbbf24' : '';
      card.innerHTML = `
        <div class="card-head">
          <span class="card-title" style="color:${col}">${def.title}</span>
          <span class="card-rank">${badge} · ${q.progressText || ''}</span>
        </div>
        <p class="card-desc">${def.desc}</p>
        <p class="card-boon">Recompensa: ${def.rewardDesc}</p>
        <p class="card-desc" style="color:#94a3b8;font-size:11px">Entrega: ${def.turnInHint}</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
          ${!isClaimed ? `<button data-act="track" class="btn-gothic btn-small" ${isTracked ? 'disabled' : ''}>${isTracked ? 'SIGUIENDO' : 'SEGUIR'}</button>` : ''}
          ${isReady && !isClaimed ? `<button data-act="claim" class="btn-gothic btn-small btn-primary">RECLAMAR RECOMPENSA</button>` : ''}
        </div>
      `;
      const trackBtn = card.querySelector('[data-act="track"]');
      if (trackBtn) {
        trackBtn.addEventListener('click', () => {
          questManager.setTrackedQuest(def.id);
          this.openQuestJournal(questManager, player, game);
        });
      }
      const claimBtn = card.querySelector('[data-act="claim"]');
      if (claimBtn) {
        claimBtn.addEventListener('click', () => {
          let openedRelic = false;
          if (game?.claimQuestWithUI) openedRelic = !!game.claimQuestWithUI(def.id);
          else questManager.claimQuest(def.id, player, game);
          if (!openedRelic && this.modalToken === token && this.isOpen()) {
            this.openQuestJournal(questManager, player, game);
          }
        });
      }
      grid.appendChild(card);
    }

    this.bodyEl.appendChild(grid);
    this.closeBtn.classList.remove('hidden');
    this.modal.classList.remove('hidden');
  }

  openFastTravelModal(bonfireRooms, currentRoomId, altar, player, questManager, game, onHeal, onTeleport) {
    const token = ++this.modalToken;
    this.allowEscapeClose = true;
    const isPrieDieu = !!(altar?.isPrieDieu || ROOM_TEMPLATES[currentRoomId]?.isSafe || altar?.kind === 'bonfire');
    const oneShotConsumed = !isPrieDieu && !!altar?.used;
    const activeAnchor = game?.runDirector?.lastSanctuaryId || 'sanctuary';
    const isConsecratedHere = !!(altar?.consecrated || game?.runDirector?.consecratedSanctuaries?.has(currentRoomId));

    this.titleEl.textContent = 'RECLINATORIO · PRIE-DIEU';
    this.subEl.textContent = isConsecratedHere
      ? 'Santuario consagrado como tu punto de reaparición. Ora para sanar por completo, mejorar talentos o viajar entre reclinatorios.'
      : 'Arrodíllate para consagrar este Reclinatorio como tu nuevo punto de reaparición y recuperar Salud, Maná y Frascos.';
    this.bodyEl.innerHTML = '';

    const actions = document.createElement('div');
    actions.className = 'lore-box';
    actions.style.marginBottom = '10px';
    actions.style.display = 'flex';
    actions.style.gap = '10px';
    actions.style.flexWrap = 'wrap';
    actions.style.alignItems = 'center';

    const healBtn = document.createElement('button');
    healBtn.id = 'btn-prie-dieu-pray';
    healBtn.className = 'btn-gothic btn-small btn-primary';
    healBtn.disabled = oneShotConsumed;
    healBtn.textContent = oneShotConsumed
      ? 'BRASAS YA CONSUMIDAS EN ESTA CÁMARA'
      : (isConsecratedHere ? 'ARRODILLARSE Y REZAR (100% VIDA, MANÁ Y FRASCOS)' : 'CONSAGRAR Y REZAR (FIJAR RESPAWN + 100% VIDA)');
    healBtn.addEventListener('click', () => {
      if (oneShotConsumed) return;
      onHeal?.();
      const updatedRooms = game?.getFastTravelRoomIds?.() || bonfireRooms;
      this.openFastTravelModal(updatedRooms, currentRoomId, altar, player, questManager, game, onHeal, onTeleport);
    });
    actions.appendChild(healBtn);

    const reopen = () => {
      const updatedRooms = game?.getFastTravelRoomIds?.() || bonfireRooms;
      this.openFastTravelModal(updatedRooms, currentRoomId, altar, player, questManager, game, onHeal, onTeleport);
    };

    const talentBtn = document.createElement('button');
    talentBtn.id = 'btn-prie-dieu-talents';
    talentBtn.className = 'btn-gothic btn-small';
    talentBtn.textContent = `ALTAR DE CENIZAS (ALMAS: ${this.save.data.souls})`;
    talentBtn.addEventListener('click', () => {
      this.openTalents((id) => game?.onTalentPurchasedInRun?.(id), reopen);
    });
    actions.appendChild(talentBtn);

    const pactBtn = document.createElement('button');
    pactBtn.id = 'btn-prie-dieu-pacts';
    pactBtn.className = 'btn-gothic btn-small';
    pactBtn.textContent = 'ESTELA DE PENITENCIA';
    pactBtn.addEventListener('click', () => {
      this.openPacts(reopen);
    });
    actions.appendChild(pactBtn);

    const forgeBtn = document.createElement('button');
    forgeBtn.id = 'btn-prie-dieu-forge';
    forgeBtn.className = 'btn-gothic btn-small';
    forgeBtn.textContent = `YUNQUE DE FORJA (+${player?.getWeaponForgeLevel?.() || 0}/5)`;
    forgeBtn.addEventListener('click', () => {
      this.openWeaponModal(
        (w) => player?.setWeaponStyle?.(w.id),
        (sw) => player?.setSubweapon?.(sw.id),
        player,
        game
      );
    });
    actions.appendChild(forgeBtn);

    if (game?.runDirector?.mode === 'run') {
      const respawnBtn = document.createElement('button');
      respawnBtn.id = 'btn-prie-dieu-renew-enemies';
      respawnBtn.className = 'btn-gothic btn-small';
      respawnBtn.textContent = 'RENOVAR ENEMIGOS COMUNES (FARMEAR ALMAS)';
      respawnBtn.addEventListener('click', () => {
        game?.respawnCommonEnemiesWithUI?.();
        reopen();
      });
      actions.appendChild(respawnBtn);

      if (currentRoomId !== 'sanctuary') {
        const hubBtn = document.createElement('button');
        hubBtn.id = 'btn-prie-dieu-return-hub';
        hubBtn.className = 'btn-gothic btn-small';
        hubBtn.textContent = 'REGRESAR AL SANTUARIO DEL DESPERTAR';
        hubBtn.addEventListener('click', () => {
          this.close();
          game?.returnToSanctuaryPreserveRun?.();
        });
        actions.appendChild(hubBtn);
      }
    }

    const readyQuests = questManager?.getReadyQuests?.() || [];
    for (const rq of readyQuests) {
      const qId = rq.id || rq.def?.id;
      const qTitle = rq.title || rq.def?.title || qId;
      const qBtn = document.createElement('button');
      qBtn.className = 'btn-gothic btn-small';
      qBtn.textContent = `ENTREGAR MISIÓN: ${qTitle}`;
      qBtn.addEventListener('click', () => {
        const openedRelic = game?.claimQuestWithUI?.(qId);
        if (!openedRelic && this.modalToken === token) reopen();
      });
      actions.appendChild(qBtn);
    }
    this.bodyEl.appendChild(actions);

    const grid = document.createElement('div');
    grid.className = 'card-grid cols-2';
    for (const rId of bonfireRooms) {
      const tpl = ROOM_TEMPLATES[rId];
      if (!tpl) continue;
      const isCur = rId === currentRoomId;
      const isAnchor = rId === activeAnchor;
      const isConsecrated = !!game?.runDirector?.consecratedSanctuaries?.has(rId) || rId === 'sanctuary';
      const statusBadge = isCur ? 'ACTUAL' : (isAnchor ? 'ANCLA DE RESPAWN' : (isConsecrated ? 'CONSAGRADO' : tpl.biome.toUpperCase()));
      const card = document.createElement('div');
      card.className = `gothic-card ${isCur ? 'equipped' : ''}`;
      card.innerHTML = `
        <div class="card-head">
          <span class="card-title">${tpl.title}</span>
          <span class="card-rank">${statusBadge}</span>
        </div>
        <p class="card-desc">${isCur ? 'Te encuentras arrodillado junto a este sagrario.' : (isAnchor ? 'Tu último Santuario consagrado para reaparecer.' : 'Viaje instantáneo conservando enemigos caídos, cofres y reliquias.')}</p>
        <button class="btn-gothic btn-small" ${isCur ? 'disabled' : ''}>${isCur ? 'AQUÍ ESTÁS' : 'VIAJAR AL SANTUARIO'}</button>
      `;
      card.querySelector('button').addEventListener('click', () => {
        if (isCur) return;
        this.close();
        onTeleport?.(rId);
      });
      grid.appendChild(card);
    }

    this.bodyEl.appendChild(grid);
    this.closeBtn.classList.remove('hidden');
    this.modal.classList.remove('hidden');
  }

  openWorldMapModal(runDirector, player, game = null) {
    this.modalToken++;
    this.allowEscapeClose = true;
    const mm = runDirector.getMinimapData();
    const exp = runDirector.getExplorationStats?.() || { visitedCount: 1, totalRooms: 32, pct: 3 };
    const shrinesCount = Array.from(runDirector.consecratedSanctuaries || []).length;
    const bossesDone = Object.values(ROOM_TEMPLATES).filter((t) => t.isBossArena).filter((t) => {
      if (runDirector.currentRoom?.id === t.id) return !!runDirector.currentRoom.bossDefeated;
      return !!runDirector.roomCache.get(t.id)?.bossDefeated;
    }).length;

    this.titleEl.textContent = 'MAPA CARTOGRÁFICO DEL AVERNO';
    this.subEl.textContent = `Exploración: ${exp.visitedCount}/${exp.totalRooms} cámaras (${exp.pct}%) · Reclinatorios consagrados: ${shrinesCount} · Guardianes caídos: ${bossesDone}`;
    this.bodyEl.innerHTML = '';

    const wrap = document.createElement('div');
    wrap.className = 'world-map-wrap';
    wrap.innerHTML = `
      <div class="world-map-legend">
        <span><i class="dot dot-cur"></i> Actual</span>
        <span><i class="dot dot-safe"></i> Santuario / Prie-Dieu</span>
        <span><i class="dot dot-secret"></i> Secreta / Opcional</span>
        <span><i class="dot dot-boss"></i> Guardián</span>
        <span><i class="dot dot-eclipse"></i> Acto V Eclipse</span>
        <span><i class="dot dot-chest"></i> Cofre / Llave</span>
        <span><i class="dot dot-gate"></i> Sello / Obelisco</span>
      </div>
      <canvas id="world-map-canvas" class="world-map-canvas" width="580" height="236"></canvas>
      <div id="world-map-detail" class="lore-box world-map-detail">
        <p><strong>${ROOM_TEMPLATES[mm.currentId]?.title || mm.currentId}</strong> · Haz clic o pasa el cursor sobre cualquier cámara descubierta para ver sus pendientes.</p>
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end">
        <button id="btn-map-open-journal" class="btn-gothic btn-small">DIARIO Y ESTADÍSTICAS [M]</button>
      </div>
    `;
    wrap.querySelector('#btn-map-open-journal')?.addEventListener('click', () => {
      if (game?.questManager) this.openQuestJournal(game.questManager, player, game);
    });
    this.bodyEl.appendChild(wrap);

    const canvas = wrap.querySelector('#world-map-canvas');
    const detail = wrap.querySelector('#world-map-detail');
    const ctx = canvas?.getContext ? canvas.getContext('2d') : null;

    if (ctx && canvas) {
      const cw = 21;
      const ch = 26;
      const offX = 24;
      const offY = 74;
      const biomeFill = {
        sanctuary: 'rgba(6, 95, 70, 0.9)',
        abyss: 'rgba(127, 29, 29, 0.85)',
        necropolis: 'rgba(15, 76, 92, 0.86)',
        citadel: 'rgba(67, 56, 202, 0.85)',
        summit: 'rgba(29, 78, 216, 0.85)',
        eclipse: 'rgba(146, 64, 14, 0.92)'
      };
      const rects = [];

      ctx.fillStyle = '#07040b';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      for (const r of mm.rooms || []) {
        const mr = r.mapRect || { x: 0, y: 0, w: 1, h: 1 };
        const rx = Math.round(offX + mr.x * cw);
        const ry = Math.round(offY + mr.y * ch);
        const rw = Math.round(mr.w * cw);
        const rh = Math.round(mr.h * ch);
        rects.push({ r, rx, ry, rw, rh });

        if (r.adjacent) {
          ctx.fillStyle = 'rgba(51, 65, 85, 0.28)';
          ctx.fillRect(rx + 1, ry + 1, rw - 2, rh - 2);
          ctx.strokeStyle = 'rgba(100, 116, 139, 0.65)';
          ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
          continue;
        }

        ctx.fillStyle = biomeFill[r.biome] || 'rgba(30, 58, 138, 0.82)';
        if (r.isSecret) ctx.fillStyle = 'rgba(154, 52, 18, 0.88)';
        ctx.fillRect(rx + 1, ry + 1, rw - 2, rh - 2);

        ctx.strokeStyle = r.current ? '#fde047' : (r.consecrated ? '#34d399' : (r.isBossArena ? '#f87171' : '#94a3b8'));
        ctx.lineWidth = r.current ? 2 : 1;
        ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
        ctx.lineWidth = 1;

        ctx.fillStyle = '#fef08a';
        for (const ex of r.exits || []) {
          if (ex.secret && !r.visited) continue;
          if (ex.side === 'right') ctx.fillRect(rx + rw - 1, Math.round(ry + rh * 0.5) - 1, 2, 3);
          else if (ex.side === 'left') ctx.fillRect(rx - 1, Math.round(ry + rh * 0.5) - 1, 2, 3);
          else if (ex.side === 'top') ctx.fillRect(Math.round(rx + rw * 0.5) - 1, ry - 1, 3, 2);
          else if (ex.side === 'bottom') ctx.fillRect(Math.round(rx + rw * 0.5) - 1, ry + rh - 1, 3, 2);
        }

        const cx = Math.round(rx + rw * 0.5);
        const cy = Math.round(ry + rh * 0.5);
        if (r.current) {
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(cx - 3, cy - 3, 6, 6);
        } else if (r.isBossArena && !r.bossDefeated) {
          ctx.fillStyle = '#fca5a5';
          ctx.fillRect(cx - 3, cy - 3, 6, 6);
        } else if (r.consecrated && r.hasBonfire) {
          ctx.fillStyle = '#6ee7b7';
          ctx.fillRect(cx - 2, cy - 2, 4, 4);
        }
        if (r.hasUnopenedChest || r.hasUncollectedShrine) {
          ctx.fillStyle = r.hasUncollectedShrine ? '#38bdf8' : '#fbbf24';
          ctx.fillRect(rx + 3, ry + 3, 4, 4);
        }
        if (r.hasLockedGate || r.hasIncompleteTrial) {
          ctx.fillStyle = '#f43f5e';
          ctx.fillRect(rx + rw - 7, ry + 3, 4, 4);
        }
      }

      const describeRoom = (ev) => {
        const rect = canvas.getBoundingClientRect();
        const mx = (ev.clientX - rect.left) * (canvas.width / Math.max(1, rect.width));
        const my = (ev.clientY - rect.top) * (canvas.height / Math.max(1, rect.height));
        const hit = rects.find((item) => mx >= item.rx && mx <= item.rx + item.rw && my >= item.ry && my <= item.ry + item.rh);
        if (!hit || !detail) return;
        const r = hit.r;
        const tags = [];
        if (r.adjacent) tags.push('Sin explorar todavía');
        if (r.current) tags.push('Ubicación actual');
        if (r.isActiveAnchor) tags.push('Reclinatorio de respawn activo');
        if (r.hasUnopenedChest) tags.push('Relicario sin abrir');
        if (r.hasUncollectedShrine) tags.push('Reliquia clave / objeto pendiente');
        if (r.hasIncompleteTrial) tags.push('Obelisco de Penitencia activo');
        if (r.hasLockedGate && r.lockedGateRequirements?.length) {
          const reqs = r.lockedGateRequirements.map((id) => RUN_ABILITY_DEFS[id]?.name || id).join(', ');
          tags.push(`Sello cerrado (requiere: ${reqs})`);
        }
        if (r.isBossArena) tags.push(r.bossDefeated ? 'Guardián derrotado' : 'Guardián pendiente');
        const canQuickTravel = !r.current && r.hasBonfire && r.consecrated && runDirector?.mode === 'run' && !runDirector.currentRoom?.locked && typeof game?.teleportViaBonfire === 'function';
        detail.innerHTML = `<p><strong>${r.title || r.id}</strong> (${(r.biome || '').toUpperCase()})</p><p>${tags.length ? tags.join(' · ') : 'Cámara despejada.'}</p>`;
        if (canQuickTravel) {
          const tpBtn = document.createElement('button');
          tpBtn.className = 'btn-gothic btn-small btn-primary';
          tpBtn.style.marginTop = '6px';
          tpBtn.textContent = `VIAJAR A ${(r.title || r.id).toUpperCase()}`;
          tpBtn.addEventListener('click', () => {
            this.close();
            game.teleportViaBonfire(r.id);
          });
          detail.appendChild(tpBtn);
        }
      };
      canvas.addEventListener('mousemove', describeRoom);
      canvas.addEventListener('click', describeRoom);
    }

    this.closeBtn.classList.remove('hidden');
    this.modal.classList.remove('hidden');
  }

  openPenitenceRespawnModal(stats, sanctuaryTitle, onRespawn, onAbandon) {
    this.modalToken++;
    this.allowEscapeClose = false;
    this.titleEl.textContent = 'LA PENITENCIA CONTINÚA';
    this.subEl.textContent = `Has caído en combate. Despiertas en ${sanctuaryTitle} conservando reliquias, pasivas, habilidades, enemigos caídos y jefes derrotados.`;

    const extraBadges = [];
    if (stats.synergies && stats.synergies.length) {
      extraBadges.push(`<div><strong>Sinergias Activas:</strong> ${stats.synergies.map((s) => s.name).join(' · ')}</div>`);
    }

    this.bodyEl.innerHTML = `
      <div class="summary-grid">
        <div class="sum-item"><span>CÁMARA DE CAÍDA</span><strong>${stats.stageName}</strong></div>
        <div class="sum-item"><span>RECLINATORIO DE RESPAWN</span><strong>${sanctuaryTitle}</strong></div>
        <div class="sum-item"><span>ENEMIGOS ABATIDOS</span><strong>${stats.kills}</strong></div>
        <div class="sum-item"><span>RANGO MÁX. / PARRIES</span><strong>${stats.peakStyle || 'D'} · ${stats.parries || 0} Parries</strong></div>
        <div class="sum-item"><span>ALMAS GUARDADAS</span><strong>+${stats.souls}</strong></div>
        <div class="sum-item"><span>TIEMPO DE RUN</span><strong>${stats.duration}s</strong></div>
      </div>
      ${extraBadges.length ? `<div class="summary-badges">${extraBadges.join('')}</div>` : ''}
      <div class="summary-actions" style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center;">
        <button id="btn-penitence-respawn" class="btn-gothic btn-primary">DESPERTAR EN EL RECLINATORIO</button>
        <button id="btn-penitence-abandon" class="btn-gothic">ABANDONAR RUN Y REINICIAR</button>
      </div>
    `;
    this.bodyEl.querySelector('#btn-penitence-respawn').addEventListener('click', () => {
      this.modal.classList.add('hidden');
      onRespawn?.();
    });
    this.bodyEl.querySelector('#btn-penitence-abandon').addEventListener('click', () => {
      this.modal.classList.add('hidden');
      onAbandon?.();
    });
    this.closeBtn.classList.add('hidden');
    this.modal.classList.remove('hidden');
  }

  openRunSummary(isVictory, stats, onReturnSanctuary) {
    this.modalToken++;
    this.allowEscapeClose = false;
    this.titleEl.textContent = isVictory ? 'REDENCIÓN EN LA SUPERFICIE' : 'CAÍDA EN EL ABISMO';
    this.subEl.textContent = isVictory
      ? 'Has quebrado el umbral y visto el alba.'
      : 'Tus cenizas regresan al Santuario con las Almas recolectadas.';

    const extraBadges = [];
    if (stats.synergies && stats.synergies.length) {
      extraBadges.push(`<div><strong>Sinergias Activas:</strong> ${stats.synergies.map((s) => s.name).join(' · ')}</div>`);
    }
    if (stats.achievements && stats.achievements.length) {
      extraBadges.push(`<div><strong>Logros Nuevos:</strong> ${stats.achievements.map((a) => `${a.name} (+${a.rewardSouls} Almas)`).join(' · ')}</div>`);
    }

    this.bodyEl.innerHTML = `
      <div class="summary-grid">
        <div class="sum-item"><span>CÁMARA ALCANZADA</span><strong>${stats.stageName}</strong></div>
        <div class="sum-item"><span>MODO / ARMA</span><strong>${stats.modeLabel || 'Ascensión'} · ${stats.weaponName || 'Hoja de Ceniza'}</strong></div>
        <div class="sum-item"><span>ENEMIGOS ABATIDOS</span><strong>${stats.kills}</strong></div>
        <div class="sum-item"><span>RANGO MÁX. / PARRIES</span><strong>${stats.peakStyle || 'D'} · ${stats.parries || 0} Parries</strong></div>
        <div class="sum-item"><span>ALMAS GUARDADAS</span><strong>+${stats.souls}</strong></div>
        <div class="sum-item"><span>TIEMPO</span><strong>${stats.duration}s</strong></div>
      </div>
      ${extraBadges.length ? `<div class="summary-badges">${extraBadges.join('')}</div>` : ''}
      <div class="summary-actions">
        <button id="btn-summary-return" class="btn-gothic btn-primary">VOLVER AL SANTUARIO</button>
      </div>
    `;
    this.bodyEl.querySelector('#btn-summary-return').addEventListener('click', () => {
      this.modal.classList.add('hidden');
      if (onReturnSanctuary) onReturnSanctuary();
    });
    this.closeBtn.classList.add('hidden');
    this.modal.classList.remove('hidden');
  }
}
