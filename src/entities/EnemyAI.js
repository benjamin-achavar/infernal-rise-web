import { SpriteAnimator } from '../assets/SpriteAnimator.js';

export const ENEMY_DEFS = {
  skeleton: {
    name: 'Espadachín Óseo', w: 16, h: 30, hp: 58, dmg: 16, speed: 58, range: 26, windup: 0.42, souls: 18,
    flying: false, ranged: false, glow: '#ef4444', behavior: 'duelist', aggroRadius: 270, canJump: true, jumpVy: -255
  },
  ghoul: {
    name: 'Neófito Ígneo', w: 18, h: 32, hp: 64, dmg: 18, speed: 74, range: 22, windup: 0.34, souls: 22,
    flying: false, ranged: false, glow: '#f97316', behavior: 'rush', aggroRadius: 290, canJump: true, jumpVy: -272
  },
  hound: {
    name: 'Sabueso Abisal', w: 26, h: 22, hp: 52, dmg: 19, speed: 112, range: 26, windup: 0.30, souls: 24,
    flying: false, ranged: false, glow: '#fb7185', behavior: 'pounce', aggroRadius: 310, canJump: true, jumpVy: -265
  },
  goblin: {
    name: 'Saqueador Sombrío', w: 18, h: 30, hp: 68, dmg: 18, speed: 84, range: 24, windup: 0.36, souls: 26,
    flying: false, ranged: false, glow: '#4ade80', behavior: 'skirmisher', aggroRadius: 285, canJump: true, jumpVy: -268
  },
  mushroom: {
    name: 'Hongo Abisal', w: 18, h: 32, hp: 96, dmg: 22, speed: 44, range: 28, windup: 0.48, souls: 30,
    flying: false, ranged: false, glow: '#a855f7', behavior: 'bruiser', aggroRadius: 250, canJump: true, jumpVy: -225, postureMult: 0.85
  },
  flyingEye: {
    name: 'Ojo Vigía', w: 18, h: 18, hp: 46, dmg: 15, speed: 72, range: 180, windup: 0.55, souls: 22,
    flying: true, ranged: true, glow: '#fb7185', behavior: 'orbiter', aggroRadius: 315, preferredDist: 105
  },
  ghost: {
    name: 'Espectro Errante', w: 18, h: 32, hp: 70, dmg: 20, speed: 62, range: 195, windup: 0.56, souls: 28,
    flying: true, ranged: true, glow: '#38bdf8', behavior: 'phaser', aggroRadius: 315, preferredDist: 135
  },
  necromancer: {
    name: 'Invocador Rúnico', w: 20, h: 36, hp: 98, dmg: 22, speed: 44, range: 220, windup: 0.60, souls: 40,
    flying: false, ranged: true, glow: '#c084fc', behavior: 'caster', aggroRadius: 325, canJump: true, jumpVy: -245, preferredDist: 145, retreatDist: 68
  },
  nightborne: {
    name: 'Caballero Nocturno', w: 20, h: 32, hp: 135, dmg: 26, speed: 80, range: 32, windup: 0.40, souls: 48,
    flying: false, ranged: false, glow: '#a855f7', behavior: 'knight', aggroRadius: 300, canJump: true, jumpVy: -285
  },
  angel: {
    name: 'Serafín Caído', w: 22, h: 36, hp: 120, dmg: 24, speed: 68, range: 205, windup: 0.52, souls: 52,
    flying: true, ranged: true, glow: '#fde047', behavior: 'seraph', aggroRadius: 330, preferredDist: 145
  },
  bloodFiend: {
    name: 'Segador Carmesí', w: 20, h: 28, hp: 92, dmg: 23, speed: 94, range: 30, windup: 0.30, souls: 34,
    flying: false, ranged: false, glow: '#f43f5e', behavior: 'knight', aggroRadius: 315, canJump: true, jumpVy: -275
  },
  demon: {
    name: 'Bruto Demoníaco', w: 22, h: 32, hp: 118, dmg: 26, speed: 58, range: 175, windup: 0.44, souls: 38,
    flying: false, ranged: true, glow: '#f97316', behavior: 'caster', aggroRadius: 310, canJump: true, jumpVy: -248, preferredDist: 92, retreatDist: 38
  }
};

/**
 * Arquetipos de enemigos con IA táctica: memoria de amenaza, evasión de peligros,
 * salto entre plataformas, separación de manada, puntería predictiva y roles diferenciados.
 */
export class EnemyEntity {
  constructor(type, x, y, clipMap, pactIronMult = 1.0, pactSpeedMult = 1.0) {
    const def = ENEMY_DEFS[type] || ENEMY_DEFS.skeleton;
    this.type = type;
    this.name = def.name;
    this.w = def.w;
    this.h = def.h;
    this.x = x - this.w * 0.5;
    this.y = def.flying ? y - this.h - 24 : y - this.h;
    this.spawnY = this.y;
    this.vx = 0;
    this.vy = 0;
    this.facing = Math.random() > 0.5 ? 1 : -1;
    this.grounded = false;
    this.onWall = 0;
    this.dropThroughTimer = 0;

    this.maxHp = Math.round(def.hp * pactIronMult);
    this.hp = this.maxHp;
    this.damage = Math.round(def.dmg * (1 + (pactIronMult - 1) * 0.6));
    this.speed = def.speed * pactSpeedMult;
    this.attackRange = def.range;
    this.windupDuration = def.windup / pactSpeedMult;
    this.souls = def.souls;
    this.flying = def.flying;
    this.ranged = def.ranged;
    this.glow = def.glow;

    this.behavior = def.behavior || 'duelist';
    this.aggroRadius = def.aggroRadius || 270;
    this.canJump = !!def.canJump;
    this.jumpVy = def.jumpVy || -255;
    this.preferredDist = def.preferredDist || (this.ranged ? 135 : 22);
    this.retreatDist = def.retreatDist || 68;

    this.posture = 0;
    this.maxPosture = this.maxHp * (def.postureMult || 0.6);
    this.staggerTimer = 0;
    this.hurtTimer = 0;
    this.slowTimer = 0;
    this.isElite = false;
    this.eliteAffix = null;
    this.eliteLabel = '';
    this.burnTimer = 0;
    this.burnTickTimer = 0;
    this.state = 'PATROL';
    this.stateTimer = 0;
    this.attackCooldown = 0.55;
    this.aggroTimer = 0;
    this.alertTimer = 0;
    this.patrolPauseTimer = 0;
    this.jumpCooldown = 0;
    this.specialCooldown = 0.8;
    this.strafeDir = Math.random() < 0.5 ? 1 : -1;
    this.strafeTimer = 1.1 + Math.random() * 1.2;

    this.didStrikeThisAttack = false;
    this.dead = false;
    this.removeFlag = false;
    this.deathFadeTimer = 0;
    this.bobPhase = Math.random() * Math.PI * 2;

    const safeClips = clipMap || {};
    this.animator = new SpriteAnimator(safeClips);
    this.animator.play(safeClips.walk ? 'walk' : 'idle');
  }

  /** Mantiene la entidad dentro de la cámara sin fugas por bordes abiertos ni abismos. */
  stepPhysics(tilePhysics, dt, gravAccel = 950, maxFall = 350) {
    if (!this.flying) {
      this.vy = Math.min(maxFall, this.vy + gravAccel * dt);
    }
    tilePhysics.moveAndCollide(this, dt);
    const minX = 6;
    const maxX = Math.max(minX, tilePhysics.width - this.w - 6);
    if (this.x < minX) {
      this.x = minX;
      if (this.vx < 0) this.vx = 0;
      this.onWall = -1;
    } else if (this.x > maxX) {
      this.x = maxX;
      if (this.vx > 0) this.vx = 0;
      this.onWall = 1;
    }
    if (!this.dead && this.y > tilePhysics.height + 16) {
      this.takeDamage(this.hp + 999, this.facing, 999);
    }
  }

  /** Asciende este enemigo a Campeón Élite con afijo táctico y doble botín de Almas. */
  promoteToElite(affix = 'frenzy') {
    const cfgMap = {
      frenzy: { label: 'FRENÉTICO', hpMult: 1.45, dmgMult: 1.12, spdMult: 1.25, postMult: 1.15, glow: '#f43f5e' },
      bulwark: { label: 'ACORAZADO', hpMult: 1.75, dmgMult: 1.08, spdMult: 0.96, postMult: 1.4, glow: '#fbbf24' },
      vampiric: { label: 'VAMPÍRICO', hpMult: 1.55, dmgMult: 1.2, spdMult: 1.08, postMult: 1.2, glow: '#ec4899' },
      storm: { label: 'TORMENTOSO', hpMult: 1.5, dmgMult: 1.15, spdMult: 1.12, postMult: 1.2, glow: '#38bdf8' }
    };
    const cfg = cfgMap[affix] || cfgMap.frenzy;
    this.isElite = true;
    this.eliteAffix = affix;
    this.eliteLabel = cfg.label;
    this.maxHp = Math.round(this.maxHp * cfg.hpMult);
    this.hp = this.maxHp;
    this.damage = Math.round(this.damage * cfg.dmgMult);
    this.speed *= cfg.spdMult;
    this.maxPosture = Math.round(this.maxPosture * cfg.postMult);
    this.souls = Math.round(this.souls * 2.2);
    this.glow = cfg.glow;
    return this;
  }

  getHurtbox() {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  }

  takeDamage(amount, knockDir = 1, postureDamage = 20) {
    if (this.dead) return;
    this.hp = Math.max(0, this.hp - amount);
    this.posture += postureDamage;
    this.aggroTimer = Math.max(this.aggroTimer, 5.2);
    this.vx = knockDir * (this.flying ? 85 : 95);
    if (!this.flying) this.vy = -65;

    if (this.hp <= 0) {
      this.dead = true;
      this.state = 'DEAD';
      this.deathFadeTimer = this.animator.clipMap.death ? 0.95 : 0.35;
      if (this.animator.clipMap.death) this.animator.play('death', true);
      return;
    }

    if (this.posture >= this.maxPosture) {
      this.posture = 0;
      this.state = 'STAGGER';
      this.staggerTimer = 1.85;
      if (this.animator.clipMap.hurt) this.animator.play('hurt', true);
      return;
    }

    this.hurtTimer = 0.14;
    if (this.state !== 'WINDUP' && this.state !== 'ATTACK' && this.animator.clipMap.hurt) {
      this.animator.play('hurt', true);
    }
  }

  /** Verifica soporte sólido/plataforma segura sin lava ni pinchos en el descenso. */
  hasSafeFloorAt(tilePhysics, worldX, footY, maxDropTiles = 1) {
    if (this.flying) return true;
    const c = Math.floor(worldX / 16);
    const startRow = Math.floor(footY / 16);
    if (c <= 0 || c >= tilePhysics.cols - 1) return false;

    const footLevelTile = tilePhysics.getTile(c, startRow - 1);
    if (footLevelTile === 3 || footLevelTile === 6) return false;

    for (let d = 0; d <= maxDropTiles; d++) {
      const r = startRow + d;
      if (r >= tilePhysics.rows) return false;
      const t = tilePhysics.getTile(c, r);
      if (t === 3 || t === 6) return false;
      if (t === 1 || t === 2 || t === 5) return true;
    }
    return false;
  }

  hasFloorAhead(tilePhysics, dir) {
    const probeX = dir > 0 ? this.x + this.w + 4 : this.x - 4;
    return this.hasSafeFloorAt(tilePhysics, probeX, this.y + this.h + 2, 1);
  }

  /** Evalúa saltos tácticos para subir a plataformas, salvar huecos cortos o bajar por one-way. */
  tryTacticalJump(tilePhysics, dir, dx, dy) {
    if (this.flying || !this.grounded || !this.canJump || this.jumpCooldown > 0) return false;

    const cx = this.x + this.w * 0.5;
    const footY = this.y + this.h;
    const footRow = Math.floor(footY / 16);

    // 1. Descender por plataforma one-way si el objetivo está claramente debajo y hay suelo seguro
    if (dy > 38 && Math.abs(dx) < 100 && tilePhysics.isStandingOnOneWay(this)) {
      if (this.hasSafeFloorAt(tilePhysics, cx, footY + 18, 6)) {
        this.dropThroughTimer = 0.25;
        this.y += 2;
        this.grounded = false;
        this.jumpCooldown = 0.7;
        return true;
      }
    }

    // Requisito de altura libre sobre la cabeza antes de saltar hacia arriba
    if (tilePhysics.isSolidAtPixel(cx, this.y - 12)) return false;

    // 2. Saltar hacia una plataforma superior cuando el jugador está por encima
    if (dy < -24 && Math.abs(dx) < 135) {
      for (let stepC = 1; stepC <= 3; stepC++) {
        const probeX = cx + dir * stepC * 16;
        const c = Math.floor(probeX / 16);
        for (let up = 1; up <= 4; up++) {
          const r = footRow - up;
          if (r <= 1) break;
          const t = tilePhysics.getTile(c, r);
          const above = tilePhysics.getTile(c, r - 1);
          if ((t === 1 || t === 2) && above === 0) {
            this.vy = this.jumpVy;
            this.vx = dir * Math.max(this.speed * 1.15, 92);
            this.grounded = false;
            this.jumpCooldown = 0.85;
            return true;
          }
        }
      }
    }

    // 3. Trepar escalón bajo si choca contra pared
    if (this.onWall === dir) {
      const checkX = dir > 0 ? this.x + this.w + 8 : this.x - 8;
      if (!tilePhysics.isSolidAtPixel(checkX, this.y - 14)) {
        this.vy = this.jumpVy * 0.92;
        this.vx = dir * Math.max(this.speed, 95);
        this.grounded = false;
        this.jumpCooldown = 0.75;
        return true;
      }
    }

    // 4. Saltar hueco o pinchos/lava de 1 a 3 tiles si existe aterrizaje seguro al otro lado
    if (!this.hasFloorAhead(tilePhysics, dir) && Math.abs(dx) > 26) {
      for (const distAhead of [30, 46, 62]) {
        const landX = cx + dir * distAhead;
        if (!tilePhysics.isSolidAtPixel(landX, footY - 12) && this.hasSafeFloorAt(tilePhysics, landX, footY + 2, 2)) {
          this.vy = this.jumpVy * 0.95;
          this.vx = dir * Math.max(this.speed * 1.25, 115);
          this.grounded = false;
          this.jumpCooldown = 0.9;
          return true;
        }
      }
    }

    return false;
  }

  /** Empuje lateral suave entre aliados para evitar apilamiento sin caer en lava. */
  applyAllySeparation(dt, enemies, tilePhysics) {
    if (!enemies || enemies.length < 2) return;
    const ex = this.x + this.w * 0.5;
    const ey = this.y + this.h * 0.5;
    for (const other of enemies) {
      if (other === this || other.dead) continue;
      const ox = other.x + other.w * 0.5;
      const oy = other.y + other.h * 0.5;
      const diffX = ex - ox;
      if (Math.abs(diffX) < 20 && Math.abs(ey - oy) < 26) {
        const pushDir = diffX === 0 ? this.strafeDir : Math.sign(diffX);
        if (this.flying || this.hasFloorAhead(tilePhysics, pushDir)) {
          this.vx += pushDir * 85 * dt;
        }
      }
    }
  }

  /** Predice ligeramente la trayectoria del jugador para proyectiles más certeros pero esquivables. */
  getPredictedAim(ex, ey, px, py, player, tilePhysics, projSpeed) {
    const dist = Math.hypot(px - ex, py - ey);
    const leadT = Math.min(0.36, dist / Math.max(1, projSpeed)) * 0.55;
    const tx = px + (player.vx || 0) * leadT;
    const ty = py + (player.vy || 0) * leadT * 0.45;
    if (tilePhysics.hasLineOfSight(ex, ey, tx, ty)) {
      return Math.atan2(ty - ey, tx - ex);
    }
    return Math.atan2(py - ey, px - ex);
  }

  update(dt, player, tilePhysics, combat, enemies, boss) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (this.dead) {
      this.deathFadeTimer -= dt;
      if (!this.flying) {
        this.stepPhysics(tilePhysics, dt, 900, 340);
      }
      this.vx *= 0.85;
      this.animator.update(dt);
      if (this.deathFadeTimer <= 0) this.removeFlag = true;
      return;
    }

    this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    this.slowTimer = Math.max(0, this.slowTimer - dt);
    const slowMul = this.slowTimer > 0 ? 0.45 : 1.0;
    const effDt = dt * slowMul;
    this.attackCooldown = Math.max(0, this.attackCooldown - effDt);
    this.aggroTimer = Math.max(0, this.aggroTimer - dt);
    this.alertTimer = Math.max(0, this.alertTimer - dt);
    this.patrolPauseTimer = Math.max(0, this.patrolPauseTimer - effDt);
    this.jumpCooldown = Math.max(0, this.jumpCooldown - effDt);
    this.specialCooldown = Math.max(0, this.specialCooldown - effDt);
    this.dropThroughTimer = Math.max(0, this.dropThroughTimer - dt);
    this.bobPhase += effDt * 4;

    if (this.burnTimer > 0) {
      this.burnTimer -= dt;
      this.burnTickTimer -= dt;
      if (this.burnTickTimer <= 0) {
        this.burnTickTimer = 0.45;
        const burnDmg = Math.max(4, Math.round(this.maxHp * 0.06));
        this.takeDamage(burnDmg, this.facing, 6);
        if (this.dead) return;
      }
    }

    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeDir *= -1;
      this.strafeTimer = 1.2 + Math.random() * 1.4;
    }

    if (this.state === 'STAGGER') {
      this.staggerTimer -= dt;
      this.vx *= 0.84;
      if (!this.flying) {
        this.stepPhysics(tilePhysics, dt, 950, 340);
      }
      this.animator.update(dt);
      if (this.staggerTimer <= 0) {
        this.state = 'CHASE';
        this.aggroTimer = 4.0;
        this.animator.play(this.animator.clipMap.walk ? 'walk' : 'idle');
      }
      return;
    }

    const px = player.x + player.w * 0.5;
    const py = player.y + player.h * 0.5;
    const ex = this.x + this.w * 0.5;
    const ey = this.y + this.h * 0.5;
    const dx = px - ex;
    const dy = py - ey;
    const dist = Math.hypot(dx, dy);

    if (this.state === 'WINDUP') {
      this.stateTimer -= effDt;
      this.vx *= 0.78;
      if (!this.flying) {
        this.stepPhysics(tilePhysics, effDt, 950, 340);
      }
      this.animator.update(effDt);
      if (this.stateTimer <= 0) {
        this.state = 'ATTACK';
        this.stateTimer = 0.28;
        this.didStrikeThisAttack = false;
        this.facing = dx >= 0 ? 1 : -1;
        if (this.animator.clipMap.attack) this.animator.play('attack', true);
      }
      return;
    }

    if (this.state === 'ATTACK') {
      this.stateTimer -= effDt;
      if (!this.didStrikeThisAttack && this.stateTimer <= 0.18) {
        this.didStrikeThisAttack = true;
        if (this.ranged && !(this.type === 'demon' && dist < 44)) {
          const projSpeed = (this.behavior === 'seraph' ? 185 : (this.type === 'demon' ? 190 : 172)) * (this.slowTimer > 0 ? 0.65 : 1.0);
          const ang = this.getPredictedAim(ex, ey, px, py, player, tilePhysics, projSpeed);
          if (this.behavior === 'seraph' && dist < 165 && this.specialCooldown <= 0) {
            this.specialCooldown = 2.6;
            for (const offset of [-0.22, 0, 0.22]) {
              const a = ang + offset;
              combat.spawnEnemyProjectile(ex, ey, Math.cos(a) * projSpeed, Math.sin(a) * projSpeed, Math.round(this.damage * 0.82), this.glow, 5);
            }
          } else {
            combat.spawnEnemyProjectile(ex, ey, Math.cos(ang) * projSpeed, Math.sin(ang) * projSpeed, this.damage, this.glow, 5);
          }
        } else {
          const lunge = this.behavior === 'knight' ? 145 : this.behavior === 'pounce' ? 120 : 95;
          this.vx = this.facing * lunge;
          const reach = this.attackRange + (this.behavior === 'knight' ? 12 : 8);
          const strikeBox = {
            x: this.facing > 0 ? ex : ex - reach,
            y: this.y - 2,
            w: reach,
            h: this.h + 4
          };
          const hitLanded = combat.resolveEnemyStrike(this, strikeBox, this.damage, player, enemies, boss);
          if (hitLanded && this.isElite && this.eliteAffix === 'vampiric' && !player.isParrying?.()) {
            this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * 0.08));
          }
          if (this.isElite && this.eliteAffix === 'storm') {
            combat.spawnEnemyProjectile(ex, ey, this.facing * 155, -20, Math.round(this.damage * 0.6), '#38bdf8', 4);
          }
        }
      }
      this.vx *= 0.86;
      if (!this.flying) {
        this.stepPhysics(tilePhysics, effDt, 950, 340);
      }
      this.animator.update(effDt);
      if (this.stateTimer <= 0) {
        this.state = 'RECOVER';
        this.stateTimer = this.behavior === 'skirmisher' ? 0.42 : 0.34;
        this.attackCooldown = this.ranged ? 1.45 : 0.9;
        this.animator.play(this.animator.clipMap.walk ? 'walk' : 'idle');
      }
      return;
    }

    if (this.state === 'RECOVER') {
      this.stateTimer -= effDt;
      // Escaramuzadores e invocadores dan un paso evasivo breve tras atacar si Kael está pegado
      if ((this.behavior === 'skirmisher' || this.behavior === 'caster') && Math.abs(dx) < 52) {
        const backDir = dx >= 0 ? -1 : 1;
        if (this.hasFloorAhead(tilePhysics, backDir)) {
          this.vx = backDir * this.speed * 0.72;
        }
      } else {
        this.vx *= 0.84;
      }
      if (!this.flying) {
        this.stepPhysics(tilePhysics, effDt, 950, 340);
      }
      this.animator.update(effDt);
      if (this.stateTimer <= 0) this.state = 'CHASE';
      return;
    }

    // Detección con línea de visión y memoria persistente
    const seesPlayer = dist < this.aggroRadius && (dist < 175 || tilePhysics.hasLineOfSight(ex, ey, px, py));
    if (seesPlayer && !player.dead) {
      if (this.state === 'PATROL' && this.aggroTimer <= 0) this.alertTimer = 0.45;
      this.aggroTimer = 4.6;
    }

    const isAggro = !player.dead && (seesPlayer || this.aggroTimer > 0) && dist < this.aggroRadius * 1.45;
    if (isAggro) {
      this.state = 'CHASE';
      const dirToPlayer = dx >= 0 ? 1 : -1;
      this.facing = dirToPlayer;

      // Fantasma: teletransporte táctico si queda acorralado en melee
      if (this.behavior === 'phaser' && dist < 56 && this.specialCooldown <= 0) {
        const blinkX = px - dirToPlayer * 105;
        const blinkY = py - 28;
        if (blinkX > 24 && blinkX < tilePhysics.width - 40 && blinkY > 24 && !tilePhysics.isSolidAtPixel(blinkX, blinkY)) {
          combat.vfx?.spawnSparks(ex, ey, 8, this.glow, 95);
          this.x = blinkX - this.w * 0.5;
          this.y = blinkY - this.h * 0.5;
          this.vx = 0;
          this.vy = 0;
          this.specialCooldown = 3.2;
          combat.vfx?.spawnSparks(blinkX, blinkY, 8, this.glow, 95);
          return;
        }
      }

      const canHit = this.ranged
        ? dist <= this.attackRange && tilePhysics.hasLineOfSight(ex, ey, px, py)
        : Math.abs(dx) <= this.attackRange && Math.abs(dy) < 34;

      if (canHit && this.attackCooldown <= 0) {
        // El invocador retrocede primero si está demasiado pegado y tiene espalda libre
        if (this.behavior === 'caster' && dist < 52 && this.hasFloorAhead(tilePhysics, -dirToPlayer)) {
          this.vx = -dirToPlayer * this.speed * 1.2;
        } else {
          this.state = 'WINDUP';
          this.stateTimer = this.windupDuration;
          this.animator.play('idle');
          return;
        }
      }

      if (this.flying) {
        this.updateFlyingChase(dt, dx, dy, dist, px, py, ex, ey);
      } else {
        this.updateGroundedChase(dx, dy, dist, dirToPlayer, tilePhysics);
      }
      this.applyAllySeparation(dt, enemies, tilePhysics);
    } else {
      this.state = 'PATROL';
      this.updatePatrol(tilePhysics);
    }

    this.stepPhysics(tilePhysics, effDt, 950, 350);
    if (this.flying && this.onWall !== 0) {
      this.facing *= -1;
      this.strafeDir *= -1;
    }

    const moveClip = Math.abs(this.vx) > 8 && this.animator.clipMap.walk ? 'walk' : 'idle';
    if (this.hurtTimer <= 0 && this.animator.currentName !== moveClip) {
      this.animator.play(moveClip);
    }
    this.animator.update(effDt);
  }

  updateFlyingChase(dt, dx, dy, dist, px, py, ex, ey) {
    const hoverOffset = this.behavior === 'seraph' ? 42 : 28;
    const hoverY = py - hoverOffset + Math.sin(this.bobPhase) * 9;
    const desiredDist = this.preferredDist;
    let targetVx = 0;

    if (dist > desiredDist + 18) {
      targetVx = Math.sign(dx) * this.speed;
    } else if (dist < desiredDist - 24) {
      targetVx = -Math.sign(dx) * this.speed * 0.78;
    } else {
      // Strafe lateral fluido manteniendo presión constante en rango óptimo
      targetVx = this.strafeDir * this.speed * 0.62;
    }

    this.vx += (targetVx - this.vx) * Math.min(1, dt * 6);
    const targetVy = Math.max(-this.speed, Math.min(this.speed, (hoverY - ey) * 3.2));
    this.vy += (targetVy - this.vy) * Math.min(1, dt * 5);
  }

  updateGroundedChase(dx, dy, dist, dir, tilePhysics) {
    if (this.behavior === 'caster') {
      if (dist < this.retreatDist) {
        const backDir = -dir;
        if (this.hasFloorAhead(tilePhysics, backDir)) {
          this.vx = backDir * this.speed * 1.15;
          return;
        }
      } else if (dist > this.preferredDist && this.hasFloorAhead(tilePhysics, dir)) {
        this.vx = dir * this.speed;
        return;
      }
      this.vx = 0;
      return;
    }

    // Sabueso: salto embestida agresivo en rango medio
    if (
      this.behavior === 'pounce' &&
      this.grounded &&
      this.specialCooldown <= 0 &&
      Math.abs(dx) > 52 &&
      Math.abs(dx) < 120 &&
      Math.abs(dy) < 34 &&
      this.hasFloorAhead(tilePhysics, dir)
    ) {
      this.vy = -215;
      this.vx = dir * Math.max(this.speed * 1.45, 165);
      this.grounded = false;
      this.specialCooldown = 2.1;
      return;
    }

    if (this.grounded) {
      if (this.tryTacticalJump(tilePhysics, dir, dx, dy)) return;

      if (Math.abs(dx) > this.attackRange * 0.68 && this.hasFloorAhead(tilePhysics, dir)) {
        const rushMult = this.behavior === 'knight' && dist < 115 && this.specialCooldown <= 0 ? 1.25 : 1.0;
        this.vx = dir * this.speed * rushMult;
      } else {
        this.vx = 0;
      }
    } else if (Math.abs(dx) > 12) {
      // Leve control aéreo durante saltos entre plataformas
      this.vx += (dir * this.speed - this.vx) * 0.08;
    }
  }

  updatePatrol(tilePhysics) {
    if (this.flying) {
      this.vx = this.facing * this.speed * 0.55;
      this.vy = Math.sin(this.bobPhase) * 18;
      return;
    }
    if (this.patrolPauseTimer > 0) {
      this.vx = 0;
      return;
    }
    if (!this.hasFloorAhead(tilePhysics, this.facing) || this.onWall !== 0) {
      this.facing *= -1;
      this.patrolPauseTimer = 0.55;
      this.vx = 0;
      return;
    }
    this.vx = this.facing * this.speed * 0.55;
  }

  draw(ctx, camX, camY, lightingPass = null) {
    const cx = this.x + this.w * 0.5 - camX;
    const fy = this.y + this.h - camY;
    const alpha = this.dead ? Math.max(0, this.deathFadeTimer * 1.2) : 1;

    if (!this.dead && this.grounded) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.fillRect(Math.round(cx - this.w * 0.45), Math.round(fy - 1), Math.round(this.w * 0.9), 2);
    }

    if (!this.dead && this.isElite) {
      ctx.save();
      ctx.strokeStyle = this.glow;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(Math.round(cx), Math.round(fy - 1), Math.round(this.w * 0.62), 3, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    this.animator.draw(ctx, cx, fy, this.facing, {
      alpha,
      flashColor: this.hurtTimer > 0 ? '#ffffff' : (this.slowTimer > 0 ? '#38bdf8' : null),
      flashAlpha: this.hurtTimer > 0 ? 0.65 : 0.25
    });

    if (!this.dead && lightingPass) {
      lightingPass.addLight(cx, fy - this.h * 0.5, this.isElite ? 62 : 40, this.glow, this.isElite ? 0.55 : 0.34);
    }

    // Telegrafiado claro de ataque (!) / Alerta / Ruptura de postura
    if (!this.dead && this.state === 'WINDUP') {
      const ix = Math.round(cx);
      const iy = Math.round(this.y - camY - 12);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(ix - 1, iy, 3, 6);
      ctx.fillRect(ix - 1, iy + 8, 3, 2);
      if (lightingPass) lightingPass.addLight(ix, iy + 4, 28, '#ef4444', 0.8);
    } else if (!this.dead && this.state === 'STAGGER') {
      const ix = Math.round(cx);
      const iy = Math.round(this.y - camY - 12);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(ix - 6, iy, 3, 3);
      ctx.fillRect(ix, iy - 2, 3, 3);
      ctx.fillRect(ix + 4, iy, 3, 3);
      // Emblema [E] barroco para Ejecución
      ctx.save();
      ctx.fillStyle = '#09060c';
      ctx.fillRect(ix - 17, iy - 13, 34, 10);
      ctx.strokeStyle = '#e11d48';
      ctx.strokeRect(ix - 17, iy - 13, 34, 10);
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 7px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('[E] EJEC.', ix, iy - 5);
      ctx.restore();
    } else if (!this.dead && this.alertTimer > 0 && this.state === 'CHASE') {
      const ix = Math.round(cx);
      const iy = Math.round(this.y - camY - 10);
      ctx.fillStyle = '#fb923c';
      ctx.fillRect(ix - 1, iy, 2, 5);
    }

    // Barra de vida y barra de postura compactas si está dañado, es Élite o tiene postura acumulada
    if (!this.dead && (this.isElite || this.hp < this.maxHp || this.posture > 0)) {
      const bw = this.isElite ? 28 : 20;
      const bx = Math.round(cx - bw * 0.5);
      const by = Math.round(this.y - camY - 6);
      if (this.isElite && this.eliteLabel) {
        ctx.save();
        ctx.fillStyle = this.glow;
        ctx.font = 'bold 6px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(this.eliteLabel, Math.round(cx), by - 3);
        ctx.restore();
      }
      ctx.fillStyle = '#09060c';
      ctx.fillRect(bx - 1, by - 1, bw + 2, 5);
      ctx.fillStyle = this.isElite ? this.glow : '#dc2626';
      ctx.fillRect(bx, by, Math.max(1, Math.round(bw * (this.hp / this.maxHp))), 2);
      if (this.posture > 0 && this.maxPosture > 0) {
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(bx, by + 2, Math.max(1, Math.round(bw * Math.min(1, this.posture / this.maxPosture))), 1);
      }
    }
  }
}
