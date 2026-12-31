import { RUN_ABILITY_DEFS } from '../combat/RelicCatalog.js';

/**
 * HUD Pixel-Gothic minimalista sin emojis:
 * Barra de Salud + fantasma retardado, Energía Arcana, Frascos de Sangre,
 * Ranuras ilimitadas de Reliquias, Pasivas, Habilidades Metroidvania y Misión Activa.
 */
export class HudController {
  constructor() {
    this.root = document.getElementById('hud');
    this.hpFill = document.getElementById('hud-hp-fill');
    this.hpGhost = document.getElementById('hud-hp-ghost');
    this.hpText = document.getElementById('hud-hp-text');
    this.manaFill = document.getElementById('hud-mana-fill');
    this.flasksEl = document.getElementById('hud-flasks');
    this.relicsEl = document.getElementById('hud-relics');
    this.weaponEl = document.getElementById('hud-weapon');
    this.subweaponEl = document.getElementById('hud-subweapon');
    this.weaponStateEl = document.getElementById('hud-weapon-state');
    this.synergiesEl = document.getElementById('hud-synergies');
    this.abilitiesEl = document.getElementById('hud-abilities');
    this.questEl = document.getElementById('hud-quest');
    this.timerEl = document.getElementById('hud-timer');
    this.diceEl = document.getElementById('hud-dice');
    this.streakEl = document.getElementById('hud-streak');
    this.vowEl = document.getElementById('hud-vow');
    this.toastsEl = document.getElementById('hud-toasts');
    this.lowHpEl = document.getElementById('hud-low-hp');
    this.soulsEl = document.getElementById('hud-souls');
    this.stageEl = document.getElementById('hud-stage');
    this.minimapEl = document.getElementById('hud-minimap');
    this.minimapCtx = this.minimapEl?.getContext ? this.minimapEl.getContext('2d') : null;
    this.styleEl = document.getElementById('hud-style');
    this.styleRankEl = document.getElementById('hud-style-rank');
    this.styleFillEl = document.getElementById('hud-style-fill');
    this.styleBonusEl = document.getElementById('hud-style-bonus');
    this.bossBar = document.getElementById('hud-boss');
    this.bossNameEl = document.getElementById('hud-boss-name');
    this.bossFillEl = document.getElementById('hud-boss-fill');
    this.bossPostureFillEl = document.getElementById('hud-boss-posture-fill');
    this.promptEl = document.getElementById('hud-prompt');

    this.ghostPct = 100;
    this.lastRelicKey = null;
    this.lastFlaskKey = null;
    this.lastSynergyKey = null;
    this.lastAbilityKey = null;
    this.lastWeaponId = null;
    this.lastWeaponForge = -1;
    this.lastSubweaponId = null;
    this.minimapClock = 0;
    this.toasts = [];
    this._lastToastSig = '';
  }

  pushToast(title, sub = '', color = '#fbbf24', duration = 3.2) {
    if (!title) return;
    this.toasts.push({ title, sub, color, life: duration });
    if (this.toasts.length > 4) this.toasts.shift();
    this._renderToasts();
  }

  _renderToasts() {
    if (!this.toastsEl || typeof document === 'undefined') return;
    const sig = this.toasts.map((t) => `${t.title}|${t.sub}`).join(';;');
    if (sig === this._lastToastSig) return;
    this._lastToastSig = sig;
    this.toastsEl.innerHTML = '';
    for (const t of this.toasts) {
      const box = document.createElement('div');
      box.className = 'toast-item';
      box.style.borderColor = t.color || '#fbbf24';
      box.innerHTML = `
        <div class="toast-title" style="color:${t.color || '#fef08a'}">${t.title}</div>
        ${t.sub ? `<div class="toast-sub">${t.sub}</div>` : ''}
      `;
      this.toastsEl.appendChild(box);
    }
  }

  setVisible(visible) {
    if (!this.root) return;
    this.root.classList.toggle('hidden', !visible);
  }

  update(dt, player, runDirector, totalSouls, boss, promptText, questSummary = null, extras = null) {
    if (!player) return;

    if (this.toasts.length > 0 && dt > 0) {
      let dirty = false;
      for (let i = this.toasts.length - 1; i >= 0; i--) {
        this.toasts[i].life -= dt;
        if (this.toasts[i].life <= 0) {
          this.toasts.splice(i, 1);
          dirty = true;
        }
      }
      if (dirty) this._renderToasts();
    }

    const hpPct = Math.max(0, Math.min(100, (player.hp / Math.max(1, player.maxHp)) * 100));
    this.ghostPct += (hpPct - this.ghostPct) * Math.min(1, dt * 4.5);
    if (this.hpFill) this.hpFill.style.width = `${hpPct.toFixed(1)}%`;
    if (this.hpGhost) this.hpGhost.style.width = `${Math.max(hpPct, this.ghostPct).toFixed(1)}%`;
    if (this.hpText) this.hpText.textContent = `${Math.ceil(player.hp)} / ${player.maxHp}`;

    const manaPct = Math.max(0, Math.min(100, (player.mana / Math.max(1, player.maxMana)) * 100));
    if (this.manaFill) this.manaFill.style.width = `${manaPct.toFixed(1)}%`;

    // Frascos de Sangre
    const fKey = `${player.flasks}/${player.maxFlasks}`;
    if (this.flasksEl && fKey !== this.lastFlaskKey) {
      this.lastFlaskKey = fKey;
      this.flasksEl.innerHTML = '';
      for (let i = 0; i < player.maxFlasks; i++) {
        const pip = document.createElement('span');
        pip.className = i < player.flasks ? 'flask-pip full' : 'flask-pip empty';
        this.flasksEl.appendChild(pip);
      }
    }

    // Todas las reliquias y bendiciones pasivas activas (sin límite de 3 ranuras)
    const passiveList = Array.isArray(player.passives) ? player.passives : [];
    const rKey = `${player.relics.map((r) => r.id).join(',')}|${passiveList.map((p) => `${p.id}:${p.count}`).join(',')}`;
    if (this.relicsEl && rKey !== this.lastRelicKey) {
      this.lastRelicKey = rKey;
      this.relicsEl.innerHTML = '';
      if (player.relics.length === 0 && passiveList.length === 0) {
        for (let i = 0; i < 3; i++) {
          const slot = document.createElement('div');
          slot.className = 'relic-slot empty';
          slot.innerHTML = `<span class="relic-empty-label">RANURA VACÍA</span>`;
          this.relicsEl.appendChild(slot);
        }
      } else {
        for (const r of player.relics) {
          const slot = document.createElement('div');
          slot.className = 'relic-slot filled';
          slot.style.borderColor = r.color;
          slot.title = `${r.name}: ${r.desc}`;
          slot.innerHTML = `<span class="relic-tag" style="color:${r.color}">${r.tag}</span><span class="relic-name">${r.name}</span>`;
          this.relicsEl.appendChild(slot);
        }
        for (const p of passiveList) {
          const slot = document.createElement('div');
          slot.className = 'relic-slot filled passive-pill';
          slot.style.borderColor = p.color || '#fbbf24';
          slot.title = `${p.name}: ${p.desc}`;
          slot.innerHTML = `<span class="relic-tag" style="color:${p.color || '#fbbf24'}">x${p.count || 1}</span><span class="relic-name">${p.name}</span>`;
          this.relicsEl.appendChild(slot);
        }
      }
    }

    // Arma y Subarma equipadas + estado elemental / Hipercarga
    const forgeLvl = player.getWeaponForgeLevel?.() || 0;
    if (this.weaponEl && player.weaponDef && (player.weaponDef.id !== this.lastWeaponId || forgeLvl !== this.lastWeaponForge)) {
      this.lastWeaponId = player.weaponDef.id;
      this.lastWeaponForge = forgeLvl;
      const plusTag = forgeLvl > 0 ? ` +${forgeLvl}` : '';
      this.weaponEl.textContent = `${player.weaponDef.name}${plusTag} [Tab]`;
      this.weaponEl.style.borderLeftColor = player.weaponDef.color || '#cbd5e1';
      this.weaponEl.title = player.weaponDef.desc || '';
    }
    if (this.subweaponEl && player.subweaponDef && player.subweaponDef.id !== this.lastSubweaponId) {
      this.lastSubweaponId = player.subweaponDef.id;
      this.subweaponEl.textContent = `${player.subweaponDef.name} [T]`;
      this.subweaponEl.style.borderLeftColor = player.subweaponDef.color || '#38bdf8';
      this.subweaponEl.title = `${player.subweaponDef.tag} (${player.subweaponDef.cost} Maná): ${player.subweaponDef.desc}`;
    }
    if (this.weaponStateEl) {
      let stateText = '';
      let stateCol = '#fbbf24';
      if (player.hyperchargeTimer > 0) {
        stateText = `HIPERCARGA 2.1x`;
        stateCol = '#f43f5e';
      } else if (player.weaponStyle === 'crimson_scythe' && player.fireBuffTimer > 0) {
        stateText = `CRISOL ARDIENTE`;
        stateCol = '#fb923c';
      } else if (player.weaponStyle === 'quicksilver_daggers' && player.staticCharge > 0) {
        stateText = `CENTELLA ${player.staticCharge}/3`;
        stateCol = '#38bdf8';
      } else if (player.weaponArtCooldown > 0) {
        stateText = `ARTE ${player.weaponArtCooldown.toFixed(1)}s`;
        stateCol = '#94a3b8';
      } else if (player.weaponDef?.artName) {
        stateText = `${player.weaponDef.artName.toUpperCase()} [G]`;
        stateCol = player.weaponDef.color || '#fbbf24';
      }
      this.weaponStateEl.classList.toggle('hidden', !stateText);
      if (stateText) {
        this.weaponStateEl.textContent = stateText;
        this.weaponStateEl.style.borderColor = stateCol;
        this.weaponStateEl.style.color = stateCol;
      }
    }
    if (this.lowHpEl) {
      this.lowHpEl.classList.toggle('hidden', player.dead || hpPct > 28);
    }

    // Sinergias de Reliquias activas
    if (this.synergiesEl && typeof player.getActiveSynergies === 'function') {
      const syns = player.getActiveSynergies();
      const sKey = syns.map((s) => s.id).join(',');
      if (sKey !== this.lastSynergyKey) {
        this.lastSynergyKey = sKey;
        this.synergiesEl.innerHTML = syns
          .map((s) => `<span class="synergy-badge" title="${s.desc}" style="border-color:${s.color};color:${s.color}">✦ ${s.name}</span>`)
          .join('');
      }
    }

    // Reliquias clave / habilidades de exploración Metroidvania
    if (this.abilitiesEl && player.abilities) {
      const rawAbi = player.abilities;
      const unlocked = rawAbi instanceof Set
        ? Array.from(rawAbi)
        : Array.isArray(rawAbi)
          ? rawAbi
          : Object.keys(rawAbi).filter((k) => rawAbi[k]);
      const aKey = unlocked.join(',');
      if (aKey !== this.lastAbilityKey) {
        this.lastAbilityKey = aKey;
        this.abilitiesEl.innerHTML = unlocked
          .map((id) => {
            const def = RUN_ABILITY_DEFS[id];
            return `<span class="ability-badge" title="${def?.desc || ''}" style="border-color:${def?.color || '#38bdf8'};color:${def?.color || '#bae6fd'}">${def?.name || id}</span>`;
          })
          .join('');
      }
    }

    // Misión activa / Tracker [M]
    if (this.questEl) {
      if (questSummary && runDirector?.mode !== 'boss_rush') {
        this.questEl.classList.remove('hidden');
        this.questEl.classList.toggle('ready', !!questSummary.ready);
        this.questEl.textContent = questSummary.ready
          ? `${questSummary.title} · ¡LISTA! [M]`
          : `${questSummary.title} (${questSummary.progressText}) [M]`;
      } else {
        this.questEl.classList.add('hidden');
      }
    }

    if (this.soulsEl) {
      this.soulsEl.textContent = `${totalSouls}`;
    }

    if (this.diceEl) {
      const dice = player.rerollDice || 0;
      this.diceEl.classList.toggle('hidden', dice <= 0 && runDirector?.mode === 'sanctuary');
      this.diceEl.textContent = `DADOS CENIZA: ${dice}`;
    }

    if (this.streakEl && typeof player.getStreakInfo === 'function') {
      const st = player.getStreakInfo();
      const showStreak = st.count >= 2;
      this.streakEl.classList.toggle('hidden', !showStreak);
      if (showStreak) {
        const bonusTxt = st.soulBonus > 0 ? ` · +${Math.round(st.soulBonus * 100)}% ALMAS` : '';
        this.streakEl.textContent = `${st.label || 'RACHA'} x${st.count}${bonusTxt}`;
        this.streakEl.style.borderColor = st.color;
        this.streakEl.style.color = st.color;
      }
    }

    if (this.vowEl) {
      const vow = player.activeVow;
      this.vowEl.classList.toggle('hidden', !vow);
      if (vow) {
        this.vowEl.textContent = `${vow.name.toUpperCase()} ${vow.kills || 0}/${vow.targetKills}`;
      }
    }

    if (this.timerEl && runDirector) {
      const showT = extras?.showTimer !== false && runDirector.mode !== 'sanctuary';
      this.timerEl.classList.toggle('hidden', !showT);
      if (showT) {
        const ms = Math.max(0, Date.now() - (runDirector.startTime || Date.now()));
        const totalDeci = Math.floor(ms / 100);
        const deci = totalDeci % 10;
        const totalSec = Math.floor(totalDeci / 10);
        const sec = totalSec % 60;
        const min = Math.floor(totalSec / 60);
        this.timerEl.textContent = `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${deci}`;
      }
    }

    // Estilo de combate dinámico (D -> C -> B -> A -> S -> INFERNAL)
    if (this.styleEl && typeof player.getStyleInfo === 'function') {
      const st = player.getStyleInfo();
      const showStyle = runDirector?.mode !== 'sanctuary' || st.score > 0;
      this.styleEl.classList.toggle('hidden', !showStyle);
      if (showStyle) {
        this.styleEl.style.borderColor = st.color;
        if (this.styleRankEl) {
          this.styleRankEl.textContent = st.rank;
          this.styleRankEl.style.color = st.color;
        }
        if (this.styleFillEl) {
          this.styleFillEl.style.width = `${Math.round(st.pct * 100)}%`;
          this.styleFillEl.style.background = st.color;
        }
        if (this.styleBonusEl) {
          const bonuses = [];
          if (st.soulBonus > 0) bonuses.push(`+${Math.round(st.soulBonus * 100)}% ALMAS`);
          if (st.critBonus > 0) bonuses.push(`+${Math.round(st.critBonus * 100)}% CRIT`);
          this.styleBonusEl.textContent = bonuses.length ? bonuses.join(' · ') : 'COMBO BASE';
        }
      }
    }

    if (this.stageEl && runDirector) {
      const info = runDirector.getProgressInfo();
      const prefix = info.mode === 'boss_rush' ? 'BOSS RUSH ' : (info.ngPlusLevel > 0 ? `NG+${info.ngPlusLevel} ` : '');
      this.stageEl.textContent = info.stage === 0 ? info.title : `${prefix}PISO ${info.stage}/${info.total} — ${info.title}`;
    }

    // Minimapa Metroidvania en grilla pixel-art con salas descubiertas y conexiones
    this.minimapClock += dt || 0.016;
    if (this.minimapEl && typeof runDirector?.getMinimapData === 'function') {
      const mm = runDirector.getMinimapData();
      const show = mm && mm.rooms && mm.rooms.length > 0 && !(mm.mode === 'sanctuary' && mm.rooms.length <= 1);
      this.minimapEl.classList.toggle('hidden', !show);
      if (show && this.minimapCtx) {
        this.renderMinimap(mm);
      }
    }

    // Jefe + barra de postura
    if (this.bossBar) {
      if (boss && !boss.dead) {
        this.bossBar.classList.remove('hidden');
        if (this.bossNameEl) {
          this.bossNameEl.textContent = boss.state === 'STAGGER'
            ? `${boss.name} · POSTURA ROTA`
            : (boss.phase === 2 ? `${boss.name} · FASE II` : boss.name);
        }
        if (this.bossFillEl) this.bossFillEl.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100).toFixed(1)}%`;
        if (this.bossPostureFillEl) {
          const pPct = Math.max(0, Math.min(100, ((boss.posture || 0) / Math.max(1, boss.maxPosture || 100)) * 100));
          this.bossPostureFillEl.style.width = `${pPct.toFixed(1)}%`;
        }
      } else {
        this.bossBar.classList.add('hidden');
      }
    }

    // Prompt contextual en mundo
    if (this.promptEl) {
      if (promptText) {
        this.promptEl.textContent = promptText;
        this.promptEl.classList.remove('hidden');
      } else {
        this.promptEl.classList.add('hidden');
      }
    }
  }

  /** Renderiza el minimapa Metroidvania en píxeles nítidos (Castlevania / Blasphemous II). */
  renderMinimap(mm) {
    const ctx = this.minimapCtx;
    const canvas = this.minimapEl;
    if (!ctx || !canvas) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // Sutil grilla de fondo gótica
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.22)';
    ctx.lineWidth = 1;
    const cw = 9;
    const ch = 11;
    const curRoom = (mm.rooms || []).find((r) => r.current);
    const curMr = curRoom?.mapRect || { x: 0, y: 2, w: 1, h: 1 };
    const offX = mm.mode === 'boss_rush'
      ? 50
      : Math.round(W * 0.5 - (curMr.x + curMr.w * 0.5) * cw);
    const offY = mm.mode === 'boss_rush'
      ? 23
      : Math.round(H * 0.5 - (curMr.y + curMr.h * 0.5) * ch);

    for (const r of mm.rooms || []) {
      const mr = r.mapRect || { x: 0, y: 0, w: 1, h: 1 };
      const rx = Math.round(offX + mr.x * cw);
      const ry = Math.round(offY + mr.y * ch);
      const rw = Math.round(mr.w * cw);
      const rh = Math.round(mr.h * ch);

      if (r.adjacent) {
        ctx.fillStyle = 'rgba(51, 65, 85, 0.28)';
        ctx.fillRect(rx + 1, ry + 1, rw - 2, rh - 2);
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.55)';
        ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
        continue;
      }

      if (r.isSafe) ctx.fillStyle = 'rgba(6, 95, 70, 0.85)';
      else if (r.biome === 'eclipse') ctx.fillStyle = r.isBossArena ? 'rgba(153, 27, 27, 0.92)' : 'rgba(146, 64, 14, 0.86)';
      else if (r.isSecret) ctx.fillStyle = 'rgba(154, 52, 18, 0.88)';
      else if (r.isBossArena) ctx.fillStyle = r.bossDefeated ? 'rgba(71, 85, 105, 0.85)' : 'rgba(153, 27, 27, 0.88)';
      else ctx.fillStyle = 'rgba(30, 58, 138, 0.78)';
      ctx.fillRect(rx + 1, ry + 1, rw - 2, rh - 2);

      ctx.strokeStyle = r.current
        ? '#fde047'
        : r.isSafe
          ? '#34d399'
          : r.biome === 'eclipse'
            ? '#f59e0b'
            : r.isSecret
              ? '#fb923c'
              : r.isBossArena
                ? (r.bossDefeated ? '#94a3b8' : '#f87171')
                : '#60a5fa';
      ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);

      // Muescas de conexión en las salidas visibles
      ctx.fillStyle = '#fef08a';
      for (const ex of r.exits || []) {
        if (ex.secret && !r.visited) continue;
        if (ex.side === 'right') {
          const cy = Math.round(ry + (ex.rowStart < 10 ? 4 : rh - 5));
          ctx.fillRect(rx + rw - 1, cy, 2, 2);
        } else if (ex.side === 'left') {
          const cy = Math.round(ry + (ex.rowStart < 10 ? 4 : rh - 5));
          ctx.fillRect(rx - 1, cy, 2, 2);
        } else if (ex.side === 'top') {
          ctx.fillRect(Math.round(rx + rw * 0.5) - 1, ry - 1, 2, 2);
        } else if (ex.side === 'bottom') {
          ctx.fillRect(Math.round(rx + rw * 0.5) - 1, ry + rh - 1, 2, 2);
        }
      }

      // Íconos miniatura (cofre / hoguera / jefe / jugador activo)
      const cx = Math.round(rx + rw * 0.5);
      const cy = Math.round(ry + rh * 0.5);
      if (r.current) {
        if (Math.floor(this.minimapClock * 4) % 2 === 0) {
          ctx.fillStyle = '#fef9c3';
          ctx.fillRect(cx - 2, cy - 2, 4, 4);
        }
      } else if (r.hasUnopenedChest || r.hasIncompleteTrial) {
        ctx.fillStyle = r.hasIncompleteTrial ? '#f43f5e' : '#fbbf24';
        ctx.fillRect(cx - 1, cy - 1, 2, 2);
      } else if (r.isBossArena && !r.bossDefeated) {
        ctx.fillStyle = '#fca5a5';
        ctx.fillRect(cx - 1, cy - 1, 2, 2);
      } else if (r.isSafe) {
        ctx.fillStyle = '#6ee7b7';
        ctx.fillRect(cx - 1, cy - 1, 2, 2);
      }
    }
  }
}
