import { TILE_TYPES } from '../world/TilePhysics.js';

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/**
 * Resuelve colisiones de combate entre Kael, enemigos, jefes, proyectiles y urnas,
 * gestionando hitstop, parry dorado, ruptura de postura, reliquias y partículas.
 */
export class CombatEngine {
  constructor(eventBus, vfx, renderer, loop) {
    this.bus = eventBus;
    this.vfx = vfx;
    this.renderer = renderer;
    this.loop = loop;
    this.playerProjectiles = [];
    this.enemyProjectiles = [];
    this.fireZones = [];
    this.chronoZones = [];
    this._pendingChainLightning = null;
    this.orbitAngle = 0;
    this.orbitDamageCooldowns = new WeakMap();
    this.sawClock = 0;
  }

  clearRoom() {
    this.playerProjectiles.length = 0;
    this.enemyProjectiles.length = 0;
    this.fireZones.length = 0;
    this.chronoZones.length = 0;
    this._pendingChainLightning = null;
    this.sawClock = 0;
  }

  spawnPlayerProjectile(x, y, vx, vy, damage, color = '#c084fc', piercing = false, opts = {}) {
    const kind = opts.kind || 'bolt';
    this.playerProjectiles.push({
      x, y, vx, vy,
      w: kind === 'axe' || kind === 'cross' ? 14 : 12,
      h: kind === 'axe' || kind === 'cross' ? 14 : 8,
      damage,
      color,
      piercing,
      kind,
      gravity: opts.gravity || 0,
      boomerang: Boolean(opts.boomerang),
      initialVx: vx,
      flippedBoomerang: false,
      age: 0,
      rot: 0,
      hitIds: new Set(),
      life: opts.life || 1.6
    });
  }

  getSawPosition(saw, t = this.sawClock) {
    const speed = saw.speed || 2.0;
    const phase = saw.phase || 0;
    const w = 0.5 + 0.5 * Math.sin(t * speed + phase);
    const x1 = saw.x1 ?? ((saw.x || 0) - (saw.rangeX || 0));
    const y1 = saw.y1 ?? ((saw.y || 0) - (saw.rangeY || 0));
    const x2 = saw.x2 ?? ((saw.x || 0) + (saw.rangeX || 0));
    const y2 = saw.y2 ?? ((saw.y || 0) + (saw.rangeY || 0));
    return {
      x: x1 + (x2 - x1) * w,
      y: y1 + (y2 - y1) * w,
      r: saw.radius || saw.r || 9
    };
  }

  spawnEnemyProjectile(x, y, vx, vy, damage, color = '#fb7185', radius = 5) {
    this.enemyProjectiles.push({
      x, y, vx, vy,
      w: radius * 2,
      h: radius * 2,
      radius,
      damage,
      color,
      life: 3.2
    });
  }

  /** Resuelve la caja de golpe activa de Kael contra enemigos, jefes, urnas, proyectiles y pogo en pinchos. */
  resolvePlayerSwing(player, hitbox, room, enemies, boss, comboStep, tilePhysics = null) {
    // 1. Urnas destructibles
    for (const u of room.urns || []) {
      if (u.broken) continue;
      const box = { x: u.x - 6, y: u.y - 14, w: 12, h: 14 };
      if (rectsOverlap(hitbox, box)) {
        u.broken = true;
        this.vfx?.spawnSparks?.(u.x, u.y - 6, 8, '#fbbf24', 110);
        const urnSeed = Math.abs(Math.round(u.x * 13 + u.y * 7 + (player.hp || 0)));
        room.pickups.push({ x: u.x, y: u.y - 6, vy: -85, vx: ((urnSeed % 17) - 8) * 2.5, kind: 'soul', value: 12 });
        if (urnSeed % 4 === 0) {
          room.pickups.push({ x: u.x + 3, y: u.y - 6, vy: -95, vx: 20, kind: 'heal', value: 10 });
        }
        if (hitbox.dir === 'down' && player.applyPogoBounce) player.applyPogoBounce();
        this.bus?.emit?.('combat:urnBreak', u);
      }
    }

    // 2. Campanas de resonancia, muros secretos, candelabros y sierras pogoables
    if (tilePhysics) {
      const bellHit = tilePhysics.ringBellsInRect ? tilePhysics.ringBellsInRect(hitbox, this.vfx) : null;
      const bellCount = typeof bellHit === 'number' ? bellHit : (bellHit?.count || (bellHit ? 1 : 0));
      if (bellCount > 0) {
        player.canAirDash = true;
        if (hitbox.dir === 'down' && player.applyPogoBounce) player.applyPogoBounce();
        this.renderer?.addShake?.(2.1, 0.11);
        this.bus?.emit?.('combat:bellRing', { count: bellCount, pos: bellHit });
      }
      const secrets = tilePhysics.revealSecretAtRect ? tilePhysics.revealSecretAtRect(hitbox, this.vfx, room) : 0;
      if (secrets > 0) {
        this.renderer?.addShake?.(3.2, 0.14);
        this.bus?.emit?.('combat:secretReveal', { count: secrets });
      }
      const candles = tilePhysics.breakCandlesInRect ? tilePhysics.breakCandlesInRect(hitbox, this.vfx, room) : 0;
      if (candles > 0) {
        if (hitbox.dir === 'down' && player.applyPogoBounce) player.applyPogoBounce();
        this.bus?.emit?.('combat:urnBreak');
      }
    }

    // 2b. Pogo aéreo sobre pinchos o sierras rotatorias con Abajo+Ataque
    if (hitbox.dir === 'down' && !player.pogoUsedThisSwing) {
      if (tilePhysics) {
        const tx0 = Math.floor(hitbox.x / 16);
        const tx1 = Math.floor((hitbox.x + hitbox.w) / 16);
        const ty = Math.floor((hitbox.y + hitbox.h - 2) / 16);
        for (let tx = tx0; tx <= tx1; tx++) {
          if (tilePhysics.getTile(tx, ty) === TILE_TYPES.SPIKE) {
            player.applyPogoBounce();
            break;
          }
        }
      }
      if (!player.pogoUsedThisSwing && room?.saws) {
        for (const saw of room.saws) {
          const sp = this.getSawPosition(saw);
          const sbox = { x: sp.x - sp.r, y: sp.y - sp.r, w: sp.r * 2, h: sp.r * 2 };
          if (rectsOverlap(hitbox, sbox)) {
            this.vfx?.spawnSparks?.(sp.x, sp.y, 8, '#fde047', 120);
            player.applyPogoBounce();
            break;
          }
        }
      }
    }

    // 3. Desviar proyectiles enemigos con tajo o pogo aéreo
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const ep = this.enemyProjectiles[i];
      if (rectsOverlap(hitbox, ep)) {
        this.vfx?.spawnSparks?.(ep.x, ep.y, 7, '#fde047', 120);
        this.enemyProjectiles.splice(i, 1);
        if (hitbox.dir === 'down' && player.applyPogoBounce) player.applyPogoBounce();
        if (player.addStylePoints) player.addStylePoints(16);
      }
    }

    const targets = [...(enemies || [])];
    if (boss && !boss.dead) targets.push(boss);

    for (const target of targets) {
      if (target.dead || player.hitSetThisSwing?.has(target)) continue;
      const hurtbox = target.getHurtbox();
      if (!rectsOverlap(hitbox, hurtbox)) continue;

      player.hitSetThisSwing?.add(target);
      this.applyHitToEnemy(player, target, comboStep, 1.0, tilePhysics);
      if (hitbox.dir === 'down' && player.applyPogoBounce) {
        player.applyPogoBounce();
      }
    }
  }

  applyHitToEnemy(player, target, comboStep = 1, bonusScale = 1.0, tilePhysics = null) {
    const hurtbox = target.getHurtbox();
    const hitX = hurtbox.x + hurtbox.w * 0.5;
    const hitY = hurtbox.y + hurtbox.h * 0.45;

    const wDef = player.weaponDef || { damageMult: 1, critBonus: 0, lifestealEvery: 0, postureMult: 1 };
    const forgeLvl = player.getWeaponForgeLevel?.() || 0;
    const forgeDmgMult = 1 + forgeLvl * 0.12;
    const forgeCritBonus = forgeLvl * 0.025;
    const styleInfo = player.getStyleInfo ? player.getStyleInfo() : { critBonus: 0 };
    const synergyFrenzy = player.hasSynergy && player.hasSynergy('blood_frenzy') ? 1.2 : 1.0;
    const isHyper = player.consumeHypercharge ? player.consumeHypercharge() : false;

    let dmg = player.baseDamage
      * player.damageMult
      * (wDef.damageMult || 1)
      * forgeDmgMult
      * synergyFrenzy
      * (comboStep === 3 ? 1.45 : comboStep === 2 ? 1.15 : 1.0)
      * bonusScale;
    const totalCrit = player.critChance
      + (wDef.critBonus || 0)
      + forgeCritBonus
      + (styleInfo.critBonus || 0)
      + (player.hasRelic('lunar_fang') ? 0.12 : 0);
    let isCrit = Math.random() < totalCrit || target.staggerTimer > 0 || isHyper;

    if (player.hasRelic('crimson_edge')) dmg *= 1.25;
    if (player.hasRelic('magma_heart')) dmg *= 1.15;
    if (player.hasSynergy?.('ember_tempest') && (target.burnTimer || 0) > 0) dmg *= 1.15;
    if (!player.grounded) {
      if (player.hasRelic('lunar_fang')) dmg *= 1.22;
      if (player.hasSynergy?.('sky_seraph')) dmg *= 1.25;
    }
    if (player.hasRelic('executioner') && (target.staggerTimer > 0 || target.hp / target.maxHp <= 0.4)) {
      dmg *= 1.45;
      isCrit = true;
    }
    if (isCrit) dmg *= 1.45;
    if (isHyper) {
      dmg *= 2.1;
      const ang = player.facing > 0 ? -0.45 : Math.PI + 0.45;
      this.vfx?.spawnScreenSlash?.(hitX, hitY, ang, '#f43f5e', 165);
      this.vfx?.spawnShockwave?.(hitX, hitY, 44, '#fbbf24');
      this.renderer?.addFlash?.('#f43f5e', 0.22);
    }

    // Ruptura de postura (escalada por arma, pasivas, reliquias y sinergia)
    const bulwarkPosture = player.hasSynergy && player.hasSynergy('immortal_bulwark') ? 1.3 : 1.0;
    const bastionPosture = player.hasRelic('iron_bastion') ? 1.35 : 1.0;
    const passivePosture = player.postureBonusMult || 1.0;
    const staggerPower = (comboStep === 3 ? 38 : 22) * (wDef.postureMult || 1.0) * (player.hasRelic('iron_ward') ? 2.0 : 1.0) * bulwarkPosture * bastionPosture * passivePosture;
    target.takeDamage(dmg, player.facing, staggerPower);

    // Imbuición de fuego de la Guadaña del Crisol o Corazón de Magma
    if (((wDef.id === 'crimson_scythe' && player.fireBuffTimer > 0) || player.hasRelic('magma_heart')) && !target.dead) {
      const burnDur = player.hasSynergy?.('ember_tempest') ? 4.8 : 3.6;
      target.burnTimer = Math.max(target.burnTimer || 0, burnDur);
      this.vfx?.spawnSparks?.(hitX, hitY, 7, '#fb923c', 95);
    }

    // Mandoble del Eclipse: pilar solar ardiente en el 3er tajo del combo
    if (wDef.id === 'eclipse_greatsword' && comboStep === 3) {
      this.spawnFireZone(hitX, hurtbox.y + hurtbox.h, Math.round(dmg * 0.42));
      this.vfx?.spawnScreenSlash?.(hitX, hitY, -Math.PI * 0.5, '#fbbf24', 145);
      this.vfx?.spawnShockwave?.(hitX, hurtbox.y + hurtbox.h, 48, '#f59e0b');
    }

    // Cáliz del Eclipse: los golpes críticos recuperan energía y aceleran el Arte de Sangre
    if (isCrit && player.hasRelic('eclipse_chalice')) {
      player.mana = Math.min(player.maxMana, player.mana + 6);
      player.weaponArtCooldown = Math.max(0, (player.weaponArtCooldown || 0) - 0.4);
    }

    // Carga Estática de Dagas Centella -> Rayo en cadena al 3er impacto
    if (wDef.id === 'quicksilver_daggers') {
      player.staticCharge = (player.staticCharge || 0) + 1;
      if (player.staticCharge >= 3) {
        player.staticCharge = 0;
        const arcDmg = Math.max(8, Math.round(dmg * 0.65));
        if (!target.dead) {
          target.takeDamage(arcDmg, player.facing, 16);
          this.vfx?.spawnDamage?.(hitX, hitY - 14, arcDmg, 'arcane');
        }
        this.vfx?.spawnLightningArc?.(player.x + player.w * 0.5, player.y + 12, hitX, hitY, '#38bdf8');
        this._pendingChainLightning = { from: target, x: hitX, y: hitY, dmg: arcDmg, facing: player.facing };
      }
    }

    // Onda Penitente al 3er tajo del Sable Penitente
    if (wDef.id === 'ash_blade' && comboStep === 3) {
      this.spawnPlayerProjectile(
        hitX + player.facing * 8,
        hitY - 4,
        player.facing * 245,
        0,
        Math.max(10, Math.round(dmg * 0.4)),
        '#fbbf24',
        true,
        { kind: 'kunai', life: 0.28 }
      );
    }

    if (wDef.lifestealEvery > 0) {
      player.hitCountForLifesteal = (player.hitCountForLifesteal || 0) + 1;
      if (player.hitCountForLifesteal >= wDef.lifestealEvery && player.hp < player.maxHp) {
        player.hitCountForLifesteal = 0;
        player.hp = Math.min(player.maxHp, player.hp + 2);
        this.vfx?.spawnDamage?.(player.x + player.w * 0.5, player.y - 6, 2, 'heal');
      }
    }

    if (player.addStylePoints) {
      player.addStylePoints((comboStep === 3 ? 28 : 16) + (isCrit ? 10 : 0) + (isHyper ? 35 : 0));
    }

    // Hemorragia por 3er golpe con Filo Carmesí
    if (player.hasRelic('crimson_edge') && comboStep === 3) {
      const bleed = Math.round(dmg * 0.4);
      target.takeDamage(bleed, player.facing, 15);
      this.vfx?.spawnDamage?.(hitX, hitY - 12, bleed, 'player');
      this.vfx?.spawnBloodBurst?.(hitX, hitY, player.facing, 14);
    }

    // Campana de Bronce: onda resonante cada 4 golpes que también revela puentes fantasma
    if (player.hasRelic('bronze_bell')) {
      player.bellHitCounter = (player.bellHitCounter || 0) + 1;
      if (player.bellHitCounter >= 4) {
        player.bellHitCounter = 0;
        const harmony = player.hasSynergy?.('solar_harmony');
        const bellDmg = Math.round(32 * player.arcaneMult * (harmony ? 1.35 : 1.0));
        this.vfx?.spawnShockwave?.(hitX, hitY, 68, '#fbbf24');
        this.vfx?.spawnSparks?.(hitX, hitY, 12, '#fef08a', 140);
        if (harmony) {
          player.hp = Math.min(player.maxHp, player.hp + 3);
          this.vfx?.spawnDamage?.(player.x + player.w * 0.5, player.y - 8, 3, 'heal');
        }
        if (tilePhysics) tilePhysics.phantomTimer = Math.max(tilePhysics.phantomTimer || 0, 4.0);
        this.bus?.emit?.('combat:bellRing', { count: 1 });
        this._pendingBellPulse = { x: hitX, y: hitY, dmg: bellDmg, facing: player.facing, crit: !!harmony };
      }
    }

    // Recarga de energía arcana al golpear
    player.mana = Math.min(player.maxMana, player.mana + 12);

    this.vfx?.spawnBloodBurst?.(hitX, hitY, player.facing, 10);
    this.vfx?.spawnSparks?.(hitX, hitY, isCrit ? 12 : 6, isCrit ? '#fbbf24' : '#f8fafc', 120);
    this.vfx?.spawnHitSprite?.(hitX, hitY, comboStep === 3 ? 0.52 : 0.36);
    this.vfx?.spawnDamage?.(hitX, hurtbox.y - 4, dmg, isCrit ? 'crit' : 'normal');

    this.renderer?.addShake?.(isHyper ? 5.2 : (comboStep === 3 || isCrit ? 3.2 : 1.6), 0.12);
    if (isHyper) {
      this.loop?.freeze?.(0.04);
    } else if (comboStep === 3 || isCrit) {
      this.loop?.freeze?.(0.02);
    }
    this.bus?.emit?.('combat:hit', { target, dmg, isCrit, comboStep, isHyper });
  }

  /** Ejecuta con ceremonia barroca a un enemigo aturdido (STAGGER). */
  performExecution(player, target) {
    if (!target || target.dead || target.state !== 'STAGGER') return false;
    const hb = target.getHurtbox();
    const tx = hb.x + hb.w * 0.5;
    const ty = hb.y + hb.h * 0.45;
    target.takeDamage(9999, player.facing, 0);
    if (!target.dead) {
      target.hp = 0;
      target.dead = true;
    }

    player.hp = Math.min(player.maxHp, player.hp + 10);
    player.mana = Math.min(player.maxMana, player.mana + 25);
    player.invulnTimer = Math.max(player.invulnTimer, 0.55);
    player.hyperchargeTimer = 5.0;
    if (player.addStylePoints) player.addStylePoints(100);

    this.vfx?.spawnScreenSlash?.(tx, ty, player.facing > 0 ? -0.52 : Math.PI + 0.52, '#e11d48', 195);
    this.vfx?.spawnScreenSlash?.(tx, ty, 0.36, '#fbbf24', 145);
    this.vfx?.spawnShockwave?.(tx, ty, 54, '#f43f5e');
    this.vfx?.spawnBloodBurst?.(tx, ty, player.facing, 26);
    this.vfx?.spawnSparks?.(tx, ty, 20, '#fbbf24', 165);
    this.vfx?.spawnDamage?.(player.x + player.w * 0.5, player.y - 10, 10, 'heal');

    this.renderer?.addFlash?.('#9f1239', 0.28);
    this.renderer?.addShake?.(5.5, 0.22);
    this.loop?.freeze?.(0.055);
    this.loop?.setSlowMo?.(0.32, 0.22);
    this.bus?.emit?.('combat:execute', { target, x: tx, y: ty });
    return true;
  }

  checkPlungeDropContact(player, plungeBox, room, enemies, boss, tilePhysics) {
    if (tilePhysics) {
      if (tilePhysics.breakCandlesInRect && tilePhysics.breakCandlesInRect(plungeBox, this.vfx, room) > 0) {
        this.bus?.emit?.('combat:urnBreak');
      }
      if (tilePhysics.ringBellsInRect && tilePhysics.ringBellsInRect(plungeBox, this.vfx)) {
        player.canAirDash = true;
        this.bus?.emit?.('combat:bellRing');
      }
    }
    for (const e of [...(enemies || []), ...(boss && !boss.dead ? [boss] : [])]) {
      if (!e.dead && !player.plungeHitSet.has(e) && rectsOverlap(plungeBox, e.getHurtbox())) {
        player.plungeHitSet.add(e);
        const dropDmg = Math.round(player.baseDamage * player.damageMult * 0.9);
        e.takeDamage(dropDmg, player.facing, 24);
        this.vfx?.spawnDamage?.(e.x + e.w * 0.5, e.y - 6, dropDmg, 'crit');
        this.vfx?.spawnSparks?.(e.x + e.w * 0.5, e.y + e.h * 0.5, 8, '#fb923c', 120);
      }
    }
  }

  triggerPlungeSlam(player, room, enemies, boss, tilePhysics) {
    const cx = player.x + player.w * 0.5;
    const cy = player.y + player.h;
    const slamColor = player.weaponDef?.color || '#fb923c';
    this.vfx?.spawnShockwave?.(cx, cy - 2, 62, slamColor);
    this.vfx?.spawnSparks?.(cx, cy - 2, 16, slamColor, 150);
    this.renderer?.addShake?.(4.2, 0.16);
    this.loop?.freeze?.(0.025);

    const slamTileBox = { x: cx - 38, y: cy - 20, w: 76, h: 32 };
    if (tilePhysics) {
      if (tilePhysics.revealSecretAtRect && tilePhysics.revealSecretAtRect(slamTileBox, this.vfx, room) > 0) {
        this.bus?.emit?.('combat:secretReveal');
      }
      if (tilePhysics.ringBellsInRect && tilePhysics.ringBellsInRect(slamTileBox, this.vfx)) {
        player.canAirDash = true;
        this.bus?.emit?.('combat:bellRing');
      }
      if (tilePhysics.breakCandlesInRect) {
        tilePhysics.breakCandlesInRect(slamTileBox, this.vfx, room);
      }
      if (tilePhysics.forEachTileInRect) {
        tilePhysics.forEachTileInRect({ x: cx - 18, y: cy - 4, w: 36, h: 12 }, (c, r, tile) => {
          if (tile === TILE_TYPES.CRUMBLE) {
            tilePhysics.setTile(c, r, TILE_TYPES.AIR);
            this.vfx?.spawnSparks?.(c * 16 + 8, r * 16 + 8, 7, '#a8a29e', 95);
          }
        });
      }
    }

    const slamHurt = { x: cx - 48, y: cy - 28, w: 96, h: 34 };
    const seismicBoost = player.hasAbility?.('seismic_break') ? 1.28 : 1.0;
    const slamDmg = Math.round(player.baseDamage * player.damageMult * (player.weaponDef?.damageMult || 1) * 1.55 * seismicBoost);
    const slamPosture = 48 * (player.weaponDef?.postureMult || 1.0) * seismicBoost;
    if (player.hasAbility?.('seismic_break') && room?.gates) {
      for (const g of room.gates) {
        if (g.open || g.requiredAbility !== 'seismic_break') continue;
        const gx0 = (typeof g.col === 'number' ? g.col : g.colStart) * 16;
        const gx1 = ((typeof g.col === 'number' ? (g.colEnd ?? g.col) : g.colEnd) + 1) * 16;
        const gy0 = (typeof g.row === 'number' ? g.row : g.rowStart) * 16;
        const gy1 = ((typeof g.row === 'number' ? (g.rowEnd ?? g.row) : g.rowEnd) + 1) * 16;
        const nearX = Math.max(gx0, Math.min(cx, gx1));
        const nearY = Math.max(gy0, Math.min(cy, gy1));
        if (Math.hypot(nearX - cx, nearY - cy) <= 72) {
          g.open = true;
          this.vfx?.spawnSparks?.((gx0 + gx1) * 0.5, (gy0 + gy1) * 0.5, 18, '#fbbf24', 150);
          this.bus?.emit?.('gate:opened', g);
        }
      }
    }
    for (const t of [...(enemies || []), ...(boss && !boss.dead ? [boss] : [])]) {
      if (!t.dead && !player.plungeHitSet.has(t) && rectsOverlap(slamHurt, t.getHurtbox())) {
        player.plungeHitSet.add(t);
        t.takeDamage(slamDmg, Math.sign(t.x + t.w * 0.5 - cx) || player.facing, slamPosture);
        this.vfx?.spawnDamage?.(t.x + t.w * 0.5, t.y - 6, slamDmg, 'crit');
        if (player.addStylePoints) player.addStylePoints(24);
      }
    }
    this.bus?.emit?.('combat:plungeLand', { x: cx, y: cy });
  }

  /** Evalúa un golpe enemigo o de jefe contra Kael, activando Parry Dorado si está en ventana. */
  resolveEnemyStrike(attacker, strikeBox, damage, player, enemies, boss) {
    // Resolver golpe recibido por Kael con mitigación y contraataque de Corona de Espinas
    if (player.dead || player.invulnTimer > 0) return false;
    const pBox = player.getHurtbox();
    if (!rectsOverlap(strikeBox, pBox)) return false;

    if (player.isParrying()) {
      this.triggerGoldenParry(player, attacker, null, enemies, boss);
      return true;
    }

    this.hurtPlayer(player, damage, attacker ? Math.sign(pBox.x - (attacker.x || pBox.x)) || 1 : -player.facing, attacker);
    return true;
  }

  hurtPlayer(player, rawDamage, knockDir = 1, attacker = null) {
    if (player.dead || player.invulnTimer > 0) return;
    let dmg = rawDamage;
    if (player.hasRelic('iron_ward')) dmg *= 0.8;
    if (player.hasRelic('iron_bastion')) dmg *= 0.88;
    if (player.hasRelic('thorn_crown')) dmg *= 0.9;
    if (player.hasSynergy && player.hasSynergy('immortal_bulwark')) dmg *= 0.85;
    if (player.damageReduction > 0) dmg *= (1 - Math.min(0.45, player.damageReduction));
    dmg = Math.max(1, Math.round(dmg));

    player.takeDamage(dmg, knockDir);
    if (attacker && !attacker.dead && player.hasRelic('thorn_crown')) {
      const thornDmg = player.hasSynergy?.('penitent_martyr') ? 90 : 45;
      attacker.takeDamage(thornDmg, -knockDir, 35);
      this.vfx?.spawnDamage?.(attacker.x + attacker.w * 0.5, attacker.y - 8, thornDmg, 'parry');
      this.vfx?.spawnSparks?.(attacker.x + attacker.w * 0.5, attacker.y + attacker.h * 0.4, 10, '#e11d48', 135);
    }
    this.vfx?.spawnBloodBurst?.(player.x + player.w * 0.5, player.y + player.h * 0.4, knockDir, 10);
    this.vfx?.spawnDamage?.(player.x + player.w * 0.5, player.y - 6, dmg, 'player');
    this.renderer?.addShake?.(4.0, 0.15);
    this.renderer?.addFlash?.('#ef4444', 0.32);
    this.loop?.freeze?.(0.025);
    this.bus?.emit?.('player:damage', { dmg });
  }

  triggerGoldenParry(player, attacker, reflectedProj, enemies, boss) {
    player.onParrySuccess();
    const cx = player.x + player.w * 0.5;
    const cy = player.y + player.h * 0.45;
    this.vfx?.spawnSparks?.(cx + player.facing * 10, cy, 18, '#fef08a', 175);
    this.vfx?.spawnHitSprite?.(cx + player.facing * 10, cy, 0.62);
    this.renderer?.addFlash?.('#fde047', 0.25);
    this.renderer?.addShake?.(3.8, 0.14);
    this.loop?.freeze?.(0.036);
    this.loop?.setSlowMo?.(0.42, 0.1);

    if (attacker && !attacker.dead) {
      const martyrMult = player.hasSynergy?.('penitent_martyr') ? 1.2 : 1.0;
      const counterDmg = Math.round(player.baseDamage * (1.8 + player.parryBonusMult) * martyrMult);
      attacker.takeDamage(counterDmg, player.facing, 65);
      this.vfx?.spawnDamage?.(cx + player.facing * 16, cy - 12, counterDmg, 'parry');
      if (player.hasRelic('thorn_crown')) {
        const extra = player.hasSynergy?.('penitent_martyr') ? 90 : 45;
        attacker.takeDamage(extra, player.facing, 35);
        this.vfx?.spawnDamage?.(cx + player.facing * 20, cy - 22, extra, 'crit');
      }
    }

    if (reflectedProj) {
      this.spawnPlayerProjectile(
        reflectedProj.x,
        reflectedProj.y,
        -reflectedProj.vx * 1.65,
        -reflectedProj.vy * 1.2,
        Math.round(reflectedProj.damage * 2.4 + player.baseDamage),
        '#fbbf24',
        true
      );
    }

    if (player.hasRelic('ember_parry')) {
      player.mana = Math.min(player.maxMana, player.mana + 18);
      const hasNova = player.hasSynergy && player.hasSynergy('solar_supernova');
      if (hasNova) {
        player.hp = Math.min(player.maxHp, player.hp + 6);
        this.vfx?.spawnDamage?.(cx, cy - 16, 6, 'heal');
      }
      const radiusX = hasNova ? 82 : 52;
      const novaBox = { x: cx - radiusX, y: cy - 52, w: radiusX * 2, h: 104 };
      const all = [...(enemies || []), ...(boss && !boss.dead ? [boss] : [])];
      for (const e of all) {
        if (!e.dead && rectsOverlap(novaBox, e.getHurtbox())) {
          const nd = hasNova ? 68 : 45;
          e.takeDamage(nd, Math.sign(e.x - cx) || 1, 45);
          this.vfx?.spawnDamage?.(e.x, e.y - 16, nd, 'crit');
        }
      }
      this.vfx?.spawnSparks?.(cx, cy, hasNova ? 28 : 20, '#f97316', 175);
    }

    if (player.addStylePoints) player.addStylePoints(55);
    this.bus?.emit?.('combat:parry', { x: cx, y: cy });
  }

  spawnFireZone(x, y, damage) {
    this.fireZones.push({
      x: x - 18,
      y: y - 10,
      w: 36,
      h: 14,
      life: 2.8,
      tickTimer: 0,
      damage: Math.max(8, damage)
    });
    this.vfx?.spawnSparks?.(x, y - 4, 10, '#fb923c', 120);
  }

  /** Pulso horológico del Cronómetro Sagrado: ralentiza enemigos, jefe y proyectiles un 55%. */
  triggerChronoPulse(player, enemies, boss) {
    const cx = player.x + player.w * 0.5;
    const cy = player.y + player.h * 0.5;
    const dmg = Math.round(22 * (player.arcaneMult || 1) * (player.hasRelic?.('abyss_compass') ? 1.2 : 1.0));
    this.chronoZones.push({ x: cx, y: cy, radius: 240, life: 0.42, maxLife: 0.42 });
    this.vfx?.spawnShockwave?.(cx, cy, 120, '#38bdf8');
    this.vfx?.spawnSparks?.(cx, cy, 22, '#7dd3fc', 160);
    this.renderer?.addFlash?.('#38bdf8', 0.16);

    for (const ep of this.enemyProjectiles) {
      ep.vx *= 0.45;
      ep.vy *= 0.45;
    }
    for (const t of [...(enemies || []), ...(boss && !boss.dead ? [boss] : [])]) {
      if (t.dead) continue;
      const hb = t.getHurtbox();
      const ex = hb.x + hb.w * 0.5;
      const ey = hb.y + hb.h * 0.5;
      if (Math.hypot(ex - cx, ey - cy) <= 250) {
        t.slowTimer = Math.max(t.slowTimer || 0, 3.2);
        t.takeDamage(dmg, Math.sign(ex - cx) || player.facing, 18);
        this.vfx?.spawnDamage?.(ex, hb.y - 6, dmg, 'arcane');
        this.vfx?.spawnSparks?.(ex, ey, 8, '#38bdf8', 110);
      }
    }
    if (player.addStylePoints) player.addStylePoints(26);
    this.bus?.emit?.('player:chrono', { x: cx, y: cy });
  }

  /** Estallido etéreo al hacer Backdash con Espejo de Azogue (doble si tiene Tormenta Especular). */
  spawnMirrorBurst(player, enemies, boss) {
    const cx = player.x + player.w * 0.5;
    const cy = player.y + player.h * 0.5;
    const mirrorStorm = player.hasSynergy?.('mirror_storm');
    const dmg = Math.round(38 * (player.arcaneMult || 1) * (mirrorStorm ? 1.35 : 1.0));
    this.vfx?.spawnShockwave?.(cx, cy, mirrorStorm ? 72 : 52, '#38bdf8');
    this.vfx?.spawnSparks?.(cx, cy, 16, '#c084fc', 145);
    const box = { x: cx - 54, y: cy - 36, w: 108, h: 72 };
    for (const t of [...(enemies || []), ...(boss && !boss.dead ? [boss] : [])]) {
      if (!t.dead && rectsOverlap(box, t.getHurtbox())) {
        t.takeDamage(dmg, Math.sign(t.x - cx) || 1, 24);
        this.vfx?.spawnDamage?.(t.x + t.w * 0.5, t.y - 6, dmg, 'arcane');
        if (mirrorStorm) {
          this.vfx?.spawnLightningArc?.(cx, cy, t.x + t.w * 0.5, t.y + t.h * 0.5, '#38bdf8');
        }
      }
    }
  }

  /** Ejecuta el Arte de Sangre exclusivo del arma equipada ([Arriba + Subarma/Arcano]). */
  performWeaponArt(player, room, enemies, boss, tilePhysics) {
    const wId = player.weaponStyle || 'ash_blade';
    const cx = player.x + player.w * 0.5;
    const cy = player.y + player.h * 0.5;
    const allTargets = [...(enemies || []), ...(boss && !boss.dead ? [boss] : [])];
    const forgeLvl = player.getWeaponForgeLevel?.() || 0;
    const base = player.baseDamage * player.damageMult * (player.weaponDef?.damageMult || 1) * (1 + forgeLvl * 0.12);

    if (wId === 'crimson_scythe') {
      const box = { x: cx - 68, y: cy - 52, w: 136, h: 104 };
      const dmg = Math.round(base * 1.75);
      for (let ei = this.enemyProjectiles.length - 1; ei >= 0; ei--) {
        if (rectsOverlap(box, this.enemyProjectiles[ei])) this.enemyProjectiles.splice(ei, 1);
      }
      let healed = 0;
      for (const t of allTargets) {
        if (!t.dead && rectsOverlap(box, t.getHurtbox())) {
          t.takeDamage(dmg, Math.sign(t.x - cx) || player.facing, 45);
          t.burnTimer = Math.max(t.burnTimer || 0, 4.0);
          this.vfx?.spawnDamage?.(t.x + t.w * 0.5, t.y - 8, dmg, 'crit');
          if (healed < 16) {
            player.hp = Math.min(player.maxHp, player.hp + 4);
            healed += 4;
          }
        }
      }
      this.vfx?.spawnShockwave?.(cx, cy, 68, '#f43f5e');
      this.vfx?.spawnScreenSlash?.(cx, cy, 0.25, '#f43f5e', 140);
      this.vfx?.spawnScreenSlash?.(cx, cy, -0.25, '#fb923c', 140);
    } else if (wId === 'quicksilver_daggers') {
      const dmg = Math.round(base * 1.65);
      const near = allTargets
        .filter((t) => !t.dead && Math.hypot(t.x + t.w * 0.5 - cx, t.y + t.h * 0.5 - cy) <= 185)
        .slice(0, 4);
      for (const t of near) {
        const tx = t.x + t.w * 0.5;
        const ty = t.y + t.h * 0.5;
        t.takeDamage(dmg, player.facing, 26);
        this.vfx?.spawnLightningArc?.(cx, cy, tx, ty, '#2dd4bf');
        this.vfx?.spawnDamage?.(tx, t.y - 8, dmg, 'crit');
      }
      player.staticCharge = Math.min(2, (player.staticCharge || 0) + 2);
      this.vfx?.spawnSparks?.(cx, cy, 20, '#2dd4bf', 180);
    } else if (wId === 'eclipse_greatsword') {
      const dmg = Math.round(base * 2.1);
      const box = { x: cx - 92, y: cy - 58, w: 184, h: 116 };
      if (tilePhysics?.revealSecretAtRect) tilePhysics.revealSecretAtRect(box, this.vfx, room);
      const wBell = tilePhysics?.ringBellsInRect ? tilePhysics.ringBellsInRect(box, this.vfx) : null;
      if (wBell) this.bus?.emit?.('combat:bellRing');
      for (const t of allTargets) {
        if (!t.dead && rectsOverlap(box, t.getHurtbox())) {
          t.takeDamage(dmg, Math.sign(t.x - cx) || player.facing, 95);
          this.vfx?.spawnDamage?.(t.x + t.w * 0.5, t.y - 10, dmg, 'crit');
        }
      }
      this.spawnFireZone(cx + player.facing * 26, player.y + player.h, Math.round(dmg * 0.35));
      this.vfx?.spawnShockwave?.(cx, player.y + player.h - 2, 92, '#f59e0b');
      this.vfx?.spawnScreenSlash?.(cx, cy, -Math.PI * 0.5, '#fbbf24', 180);
    } else {
      // Sable Penitente: Corte del Juicio
      const dmg = Math.round(base * 1.85);
      player.invulnTimer = Math.max(player.invulnTimer, 0.28);
      player.vx = player.facing * 240;
      const box = { x: player.facing > 0 ? cx - 6 : cx - 104, y: cy - 26, w: 110, h: 52 };
      for (const t of allTargets) {
        if (!t.dead && rectsOverlap(box, t.getHurtbox())) {
          t.takeDamage(dmg, player.facing, 52);
          this.vfx?.spawnDamage?.(t.x + t.w * 0.5, t.y - 8, dmg, 'crit');
        }
      }
      this.spawnPlayerProjectile(cx + player.facing * 10, cy - 4, player.facing * 320, 0, Math.round(dmg * 0.55), '#fbbf24', true, { kind: 'cross', life: 0.42 });
      this.vfx?.spawnScreenSlash?.(cx + player.facing * 30, cy, -0.35, '#fbbf24', 165);
      this.vfx?.spawnScreenSlash?.(cx + player.facing * 30, cy, 0.35, '#e11d48', 150);
    }

    this.renderer?.addShake?.(4.8, 0.18);
    this.loop?.freeze?.(0.032);
    if (player.addStylePoints) player.addStylePoints(42);
    this.bus?.emit?.('player:weaponArt', { weaponStyle: wId });
  }

  update(dt, player, room, enemies, boss, tilePhysics) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.sawClock += dt;
    const safeEnemies = enemies || [];

    // Resolver cadena eléctrica pendiente de Dagas Centella
    if (this._pendingChainLightning) {
      const chain = this._pendingChainLightning;
      this._pendingChainLightning = null;
      const cand = [...safeEnemies, ...(boss && !boss.dead ? [boss] : [])]
        .filter((t) => !t.dead && t !== chain.from)
        .map((t) => {
          const hb = t.getHurtbox();
          const ex = hb.x + hb.w * 0.5;
          const ey = hb.y + hb.h * 0.45;
          return { t, ex, ey, d: Math.hypot(ex - chain.x, ey - chain.y) };
        })
        .filter((item) => item.d <= 125)
        .sort((a, b) => a.d - b.d)
        .slice(0, 2);
      for (const item of cand) {
        item.t.takeDamage(chain.dmg, chain.facing, 14);
        this.vfx?.spawnDamage?.(item.ex, item.ey - 10, chain.dmg, 'arcane');
        this.vfx?.spawnLightningArc?.(chain.x, chain.y, item.ex, item.ey, '#38bdf8');
      }
    }

    if (this._pendingBellPulse) {
      const bp = this._pendingBellPulse;
      this._pendingBellPulse = null;
      const targets = [...safeEnemies, ...(boss && !boss.dead ? [boss] : [])];
      for (const t of targets) {
        if (t.dead) continue;
        const hb = t.getHurtbox();
        const tx = hb.x + hb.w * 0.5;
        const ty = hb.y + hb.h * 0.5;
        if (Math.hypot(tx - bp.x, ty - bp.y) <= 72) {
          t.takeDamage(bp.dmg, bp.facing, 22);
          this.vfx?.spawnDamage?.(tx, hb.y - 8, bp.dmg, bp.crit ? 'crit' : 'arcane');
        }
      }
    }

    for (let i = this.chronoZones.length - 1; i >= 0; i--) {
      this.chronoZones[i].life -= dt;
      if (this.chronoZones[i].life <= 0) this.chronoZones.splice(i, 1);
    }

    // Orbital Sol Cautivo
    if (player.hasRelic('ember_orb')) {
      this.orbitAngle += dt * 4.2;
      const ox = player.x + player.w * 0.5 + Math.cos(this.orbitAngle) * 28;
      const oy = player.y + player.h * 0.45 + Math.sin(this.orbitAngle) * 24;
      const orbBox = { x: ox - 6, y: oy - 6, w: 12, h: 12 };

      // Interceptar proyectiles enemigos
      for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
        const ep = this.enemyProjectiles[i];
        if (rectsOverlap(orbBox, ep)) {
          this.vfx?.spawnSparks?.(ep.x, ep.y, 6, '#f97316', 90);
          this.enemyProjectiles.splice(i, 1);
        }
      }

      const targets = [...safeEnemies, ...(boss && !boss.dead ? [boss] : [])];
      for (const t of targets) {
        if (t.dead) continue;
        const last = this.orbitDamageCooldowns.get(t) || 0;
        if (last > 0) {
          this.orbitDamageCooldowns.set(t, last - dt);
        } else if (rectsOverlap(orbBox, t.getHurtbox())) {
          t.takeDamage(16, player.facing, 8);
          this.vfx?.spawnDamage?.(ox, oy - 6, 16, 'arcane');
          this.vfx?.spawnSparks?.(ox, oy, 5, '#f97316', 85);
          this.orbitDamageCooldowns.set(t, 0.45);
        }
      }
    }

    // Proyectiles y Subarmas de Kael
    const allTargets = [...safeEnemies, ...(boss && !boss.dead ? [boss] : [])];
    for (let i = this.playerProjectiles.length - 1; i >= 0; i--) {
      const pp = this.playerProjectiles[i];
      pp.life -= dt;
      pp.age += dt;
      pp.rot += dt * (pp.kind === 'axe' ? 14 : 18);
      if (pp.gravity) pp.vy += pp.gravity * dt;
      if (pp.boomerang && pp.age > 0.34) {
        pp.vx -= Math.sign(pp.initialVx || 1) * 620 * dt;
        if (!pp.flippedBoomerang && Math.sign(pp.vx) !== Math.sign(pp.initialVx || 1)) {
          pp.flippedBoomerang = true;
          pp.hitIds.clear();
        }
      }
      pp.x += pp.vx * dt;
      pp.y += pp.vy * dt;

      if (tilePhysics) {
        if (tilePhysics.breakCandlesInRect && tilePhysics.breakCandlesInRect(pp, this.vfx, room) > 0) {
          this.bus?.emit?.('combat:urnBreak');
        }
        if (tilePhysics.ringBellsInRect && tilePhysics.ringBellsInRect(pp, this.vfx)) {
          this.bus?.emit?.('combat:bellRing');
        }
      }

      // Kunai corta proyectiles enemigos en vuelo
      if (pp.kind === 'kunai') {
        for (let ei = this.enemyProjectiles.length - 1; ei >= 0; ei--) {
          const ep = this.enemyProjectiles[ei];
          if (rectsOverlap(pp, ep)) {
            this.vfx?.spawnSparks?.(ep.x, ep.y, 6, '#38bdf8', 110);
            this.enemyProjectiles.splice(ei, 1);
          }
        }
      }

      const ignoresTiles = pp.kind === 'axe' || pp.kind === 'cross';
      const outOfBounds = Boolean(
        tilePhysics &&
        (pp.x < -32 || pp.x > tilePhysics.width + 32 || pp.y < -32 || pp.y > tilePhysics.height + 32)
      );
      const hitSolid = !ignoresTiles && Boolean(tilePhysics?.isSolidAtPixel?.(pp.x + pp.w * 0.5, pp.y + pp.h * 0.5));
      if (pp.life <= 0 || hitSolid || outOfBounds) {
        if (pp.kind === 'holy_fire' && hitSolid && !outOfBounds) {
          this.spawnFireZone(pp.x + pp.w * 0.5, pp.y + pp.h * 0.5, Math.round(pp.damage * 0.48));
        } else if (!outOfBounds) {
          this.vfx?.spawnSparks?.(pp.x, pp.y, 6, pp.color, 95);
        }
        this.playerProjectiles.splice(i, 1);
        continue;
      }

      let consumed = false;
      for (const t of allTargets) {
        if (t.dead || pp.hitIds.has(t)) continue;
        if (rectsOverlap(pp, t.getHurtbox())) {
          pp.hitIds.add(t);
          const isHyper = player.consumeHypercharge ? player.consumeHypercharge() : false;
          const hitDmg = isHyper ? Math.round(pp.damage * 1.85) : pp.damage;
          t.takeDamage(hitDmg, Math.sign(pp.vx) || 1, pp.kind === 'axe' ? 28 : 20);
          if (pp.kind === 'holy_fire') {
            t.burnTimer = Math.max(t.burnTimer || 0, 3.0);
            this.spawnFireZone(pp.x + pp.w * 0.5, pp.y + pp.h * 0.5, Math.round(pp.damage * 0.45));
          }
          if (isHyper) {
            this.vfx?.spawnScreenSlash?.(pp.x, pp.y, -0.45, '#f43f5e', 140);
          }
          this.vfx?.spawnDamage?.(pp.x, pp.y - 8, hitDmg, isHyper ? 'crit' : 'arcane');
          this.vfx?.spawnSparks?.(pp.x, pp.y, 7, pp.color, 110);
          this.vfx?.spawnHitSprite?.(pp.x, pp.y, 0.34);
          this.bus?.emit?.('combat:hit', { target: t, dmg: hitDmg, isCrit: isHyper });
          if (!pp.piercing) {
            consumed = true;
            break;
          }
        }
      }
      if (consumed) this.playerProjectiles.splice(i, 1);
    }

    // Zonas de Fuego Sagrado activas en el suelo
    for (let i = this.fireZones.length - 1; i >= 0; i--) {
      const fz = this.fireZones[i];
      fz.life -= dt;
      fz.tickTimer -= dt;
      if (fz.life <= 0) {
        this.fireZones.splice(i, 1);
        continue;
      }
      if (fz.tickTimer <= 0) {
        fz.tickTimer = 0.34;
        this.vfx?.spawnSparks?.(fz.x + Math.random() * fz.w, fz.y + fz.h * 0.4, 2, '#fb923c', 65);
        for (const t of allTargets) {
          if (!t.dead && rectsOverlap(fz, t.getHurtbox())) {
            t.takeDamage(fz.damage, Math.sign(t.x - fz.x) || 1, 10);
            t.burnTimer = Math.max(t.burnTimer || 0, 1.4);
            this.vfx?.spawnDamage?.(t.x + t.w * 0.5, t.y - 6, fz.damage, 'player');
          }
        }
      }
    }

    // Sierras móviles (dañan o pueden rebotarse con Pogo)
    if (!player.dead && player.invulnTimer <= 0 && room?.saws) {
      const pBox = player.getHurtbox();
      for (const saw of room.saws) {
        const sp = this.getSawPosition(saw);
        const sbox = { x: sp.x - sp.r + 2, y: sp.y - sp.r + 2, w: sp.r * 2 - 4, h: sp.r * 2 - 4 };
        if (rectsOverlap(pBox, sbox)) {
          if (player.isParrying()) {
            player.onParrySuccess?.();
            player.invulnTimer = Math.max(player.invulnTimer, 0.28);
            this.vfx?.spawnSparks?.(sp.x, sp.y, 10, '#fde047', 140);
            this.bus?.emit?.('combat:parry', { x: sp.x, y: sp.y });
          } else {
            this.hurtPlayer(player, 18, Math.sign(pBox.x + pBox.w * 0.5 - sp.x) || -player.facing);
          }
          break;
        }
      }
    }

    // Proyectiles enemigos
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const ep = this.enemyProjectiles[i];
      ep.life -= dt;
      ep.x += ep.vx * dt;
      ep.y += ep.vy * dt;

      const outOfBounds = Boolean(
        tilePhysics &&
        (ep.x < -28 || ep.x > tilePhysics.width + 28 || ep.y < -28 || ep.y > tilePhysics.height + 28)
      );
      const hitSolid = Boolean(tilePhysics?.isSolidAtPixel?.(ep.x + ep.w * 0.5, ep.y + ep.h * 0.5));
      if (ep.life <= 0 || hitSolid || outOfBounds) {
        if (!outOfBounds) this.vfx?.spawnSparks?.(ep.x, ep.y, 4, ep.color, 70);
        this.enemyProjectiles.splice(i, 1);
        continue;
      }

      if (!player.dead && rectsOverlap(ep, player.getHurtbox())) {
        if (player.isParrying()) {
          this.triggerGoldenParry(player, null, ep, safeEnemies, boss);
          this.enemyProjectiles.splice(i, 1);
          continue;
        }
        if (player.invulnTimer <= 0) {
          this.hurtPlayer(player, ep.damage, Math.sign(ep.vx) || 1);
          this.enemyProjectiles.splice(i, 1);
        }
      }
    }
  }

  drawProjectiles(ctx, camX, camY, assetLoader, player, time) {
    const ballFrames = assetLoader?.fx?.energyBall || [];
    const bfIdx = ballFrames.length ? Math.floor(time * 16) % ballFrames.length : 0;

    // Ondas del Cronómetro Sagrado
    for (const cz of this.chronoZones) {
      const rx = Math.round(cz.x - camX);
      const ry = Math.round(cz.y - camY);
      const pct = 1 - cz.life / cz.maxLife;
      const rad = Math.round(24 + cz.radius * pct);
      ctx.save();
      ctx.globalAlpha = Math.max(0, (cz.life / cz.maxLife) * 0.65);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, ry, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Fuego Sagrado en tierra
    for (const fz of this.fireZones) {
      const rx = Math.round(fz.x - camX);
      const ry = Math.round(fz.y - camY);
      const flicker = Math.sin(time * 24 + fz.x) * 2;
      ctx.fillStyle = 'rgba(249, 115, 22, 0.35)';
      ctx.fillRect(rx, ry + 2, fz.w, fz.h - 2);
      ctx.fillStyle = '#fb923c';
      ctx.fillRect(rx + 4, ry + flicker * 0.5, fz.w - 8, 6);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(rx + 10, ry + 2, fz.w - 20, 3);
    }

    for (const pp of this.playerProjectiles) {
      const rx = Math.round(pp.x - camX);
      const ry = Math.round(pp.y - camY);
      if (pp.kind === 'axe' || pp.kind === 'cross') {
        ctx.save();
        ctx.translate(rx + pp.w * 0.5, ry + pp.h * 0.5);
        ctx.rotate(pp.rot);
        if (pp.kind === 'cross') {
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(-2, -7, 4, 14);
          ctx.fillRect(-7, -2, 14, 4);
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(-1, -5, 2, 10);
          ctx.fillRect(-5, -1, 10, 2);
        } else {
          ctx.fillStyle = '#94a3b8';
          ctx.fillRect(-6, -2, 12, 4);
          ctx.fillStyle = '#e11d48';
          ctx.fillRect(-4, -7, 9, 5);
          ctx.fillRect(-4, 2, 9, 5);
        }
        ctx.restore();
      } else if (pp.kind === 'kunai') {
        ctx.save();
        ctx.translate(rx + pp.w * 0.5, ry + pp.h * 0.5);
        ctx.rotate(Math.atan2(pp.vy, pp.vx));
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(-7, -1, 10, 2);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(1, -2, 6, 4);
        ctx.restore();
      } else if (pp.kind === 'holy_fire') {
        ctx.fillStyle = '#fb923c';
        ctx.fillRect(rx + 2, ry + 1, 7, 7);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(rx + 4, ry + 3, 3, 3);
      } else if (ballFrames[bfIdx]) {
        ctx.drawImage(ballFrames[bfIdx], rx - 14, ry - 14, 38, 38);
      } else {
        ctx.fillStyle = pp.color;
        ctx.fillRect(rx, ry, pp.w, pp.h);
      }
    }

    for (const ep of this.enemyProjectiles) {
      const rx = Math.round(ep.x - camX);
      const ry = Math.round(ep.y - camY);
      if (ballFrames[bfIdx]) {
        ctx.drawImage(ballFrames[bfIdx], rx - 10, ry - 10, 28, 28);
      } else {
        ctx.fillStyle = ep.color;
        ctx.fillRect(rx, ry, ep.w, ep.h);
      }
    }

    if (player && player.hasRelic('ember_orb')) {
      const ox = Math.round(player.x + player.w * 0.5 + Math.cos(this.orbitAngle) * 28 - camX);
      const oy = Math.round(player.y + player.h * 0.45 + Math.sin(this.orbitAngle) * 24 - camY);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(ox - 4, oy - 4, 8, 8);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(ox - 2, oy - 2, 4, 4);
    }
  }
}
