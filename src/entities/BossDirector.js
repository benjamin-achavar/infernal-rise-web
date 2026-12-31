import { SpriteAnimator } from '../assets/SpriteAnimator.js';

export const BOSS_DEFS = {
  demon_slime: {
    name: 'AZGALOR, COLOSO DEL BASALTO',
    w: 58,
    h: 72,
    hp: 950,
    speed: 62,
    dmg: 28,
    souls: 180,
    glow: '#f97316'
  },
  gollux: {
    name: 'GOLLUX, CENTINELA DEL OSARIO',
    w: 56,
    h: 56,
    hp: 1250,
    speed: 55,
    dmg: 32,
    souls: 240,
    glow: '#38bdf8'
  },
  bringer: {
    name: 'VAELGOR, SEGADOR DEL UMBRAL',
    w: 38,
    h: 58,
    hp: 1550,
    speed: 88,
    dmg: 34,
    souls: 320,
    glow: '#a855f7'
  },
  frost_guardian: {
    name: 'BOROS, GUARDIÁN DE LA CUMBRE',
    w: 54,
    h: 74,
    hp: 1950,
    speed: 72,
    dmg: 38,
    souls: 500,
    glow: '#7dd3fc'
  },
  minotaur: {
    name: 'ASTERION, MINOTAURO DEL CRISOL',
    w: 58,
    h: 72,
    hp: 1120,
    speed: 82,
    dmg: 33,
    souls: 260,
    glow: '#f97316'
  },
  eclipse_archon: {
    name: 'SERAPHIEL, ARCONTE DEL ECLIPSE',
    w: 42,
    h: 66,
    hp: 2450,
    speed: 92,
    dmg: 42,
    souls: 800,
    glow: '#f59e0b'
  }
};

/**
 * Jefes con FSM limpia de 2 fases (Fase 2 < 55% HP), ataques telegrafiados y vulnerabilidad por postura.
 */
export class BossActor {
  constructor(bossId, x, y, clipMap, pactIronMult = 1.0, pactSpeedMult = 1.0, bus = null, vfx = null) {
    const def = BOSS_DEFS[bossId] || BOSS_DEFS.demon_slime;
    this.bossId = bossId;
    this.type = bossId;
    this.name = def.name;
    this.w = def.w;
    this.h = def.h;
    this.x = x - this.w * 0.5;
    this.y = y - this.h;
    this.vx = 0;
    this.vy = 0;
    this.facing = -1;
    this.grounded = false;
    this.onWall = 0;

    this.maxHp = Math.round(def.hp * pactIronMult);
    this.hp = this.maxHp;
    this.baseSpeed = def.speed * pactSpeedMult;
    this.damage = Math.round(def.dmg * (1 + (pactIronMult - 1) * 0.5));
    this.souls = def.souls;
    this.glow = def.glow;
    this.speedMult = pactSpeedMult;

    this.phase = 1;
    this.posture = 0;
    this.maxPosture = 260;
    this.staggerTimer = 0;
    this.hurtTimer = 0;
    this.state = 'IDLE'; // IDLE | APPROACH | WINDUP | CLEAVE | SPECIAL | LEAP | RECOVER | STAGGER | DEAD
    this.stateTimer = 0.8;
    this.attackPattern = 0;
    this.lastPattern = 0;
    this.repeatPatternCount = 0;
    this.leapCooldown = 1.8;
    this.slowTimer = 0;
    this.burnTimer = 0;
    this.burnTickTimer = 0;
    this.didStrike = false;
    this.didLandSlam = false;
    this.dead = false;
    this.defeatedAwarded = false;

    this.bus = bus;
    this.vfx = vfx;
    this.animator = new SpriteAnimator(clipMap || {});
    this.animator.play('idle');
  }

  stepPhysics(tilePhysics, dt, gravAccel = 950, maxFall = 340) {
    this.vy = Math.min(maxFall, this.vy + gravAccel * dt);
    tilePhysics.moveAndCollide(this, dt);
    const minX = 16;
    const maxX = Math.max(minX, tilePhysics.width - this.w - 16);
    if (this.x < minX) {
      this.x = minX;
      if (this.vx < 0) this.vx = 0;
      this.onWall = -1;
    } else if (this.x > maxX) {
      this.x = maxX;
      if (this.vx > 0) this.vx = 0;
      this.onWall = 1;
    }
  }

  getHurtbox() {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  }

  takeDamage(amount, knockDir = 1, postureDamage = 20) {
    if (this.dead) return;
    const mult = this.staggerTimer > 0 ? 1.4 : 1.0;
    this.hp = Math.max(0, this.hp - Math.round(amount * mult));
    this.posture += postureDamage;
    this.hurtTimer = 0.1;

    if (this.phase === 1 && this.hp > 0 && this.hp <= this.maxHp * 0.55) {
      this.phase = 2;
      this.vfx?.spawnSparks(this.x + this.w * 0.5, this.y + this.h * 0.5, 24, this.glow, 180);
      this.bus?.emit('boss:phase2', this);
    }

    if (this.hp <= 0) {
      this.dead = true;
      this.state = 'DEAD';
      this.vx = knockDir * 45;
      this.vy = -80;
      const dClip = this.animator.clipMap.death ? 'death' : (this.animator.clipMap.hurt ? 'hurt' : 'idle');
      this.animator.play(dClip, true);
      this.bus?.emit('boss:defeated', this);
      return;
    }

    if (this.posture >= this.maxPosture && this.state !== 'STAGGER') {
      this.posture = 0;
      this.state = 'STAGGER';
      this.staggerTimer = 1.6;
      if (this.animator.clipMap.hurt) this.animator.play('hurt', true);
    }
  }

  update(dt, player, tilePhysics, combat, enemies) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (this.dead) {
      this.vx *= 0.86;
      this.stepPhysics(tilePhysics, dt, 900, 340);
      this.animator.update(dt);
      return;
    }

    this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    this.leapCooldown = Math.max(0, this.leapCooldown - dt);
    this.slowTimer = Math.max(0, this.slowTimer - dt);
    const timeScale = this.slowTimer > 0 ? 0.45 : 1.0;
    const effDt = dt * timeScale;
    if (this.burnTimer > 0) {
      this.burnTimer -= dt;
      this.burnTickTimer -= dt;
      if (this.burnTickTimer <= 0) {
        this.burnTickTimer = 0.5;
        this.takeDamage(Math.max(5, Math.round(this.maxHp * 0.015)), this.facing, 8);
        if (this.dead) return;
      }
    }
    const px = player.x + player.w * 0.5;
    const py = player.y + player.h * 0.5;
    const bx = this.x + this.w * 0.5;
    const by = this.y + this.h * 0.5;
    const dx = px - bx;
    const absDx = Math.abs(dx);
    const p2 = (this.phase === 2 ? 1.22 : 1.0) * timeScale;

    if (this.state === 'STAGGER') {
      this.staggerTimer -= dt;
      this.vx *= 0.85;
      this.stepPhysics(tilePhysics, dt, 950, 340);
      this.animator.update(dt);
      if (this.staggerTimer <= 0) {
        this.state = 'APPROACH';
        this.animator.play(this.animator.clipMap.walk ? 'walk' : 'idle');
      }
      return;
    }

    if (this.state === 'WINDUP') {
      this.stateTimer -= effDt;
      this.vx *= 0.8;
      this.stepPhysics(tilePhysics, effDt, 950, 340);
      this.animator.update(effDt);
      if (this.stateTimer <= 0) {
        this.facing = dx >= 0 ? 1 : -1;
        this.didStrike = false;
        this.didLandSlam = false;
        if (this.attackPattern === 3) {
          this.state = 'LEAP';
          this.stateTimer = 0.95;
          this.vy = -315;
          this.vx = Math.max(-220, Math.min(220, dx * 1.45));
          this.grounded = false;
          this.leapCooldown = this.phase === 2 ? 2.4 : 3.4;
          const jumpClip = this.animator.clipMap.walk ? 'walk' : 'idle';
          this.animator.play(jumpClip, true);
          this.vfx?.spawnSparks(bx, this.y + this.h, 12, this.glow, 130);
        } else if (this.attackPattern === 2) {
          this.state = 'SPECIAL';
          this.stateTimer = 0.58;
          const spClip = this.animator.clipMap.cast ? 'cast' : (this.animator.clipMap.attackB ? 'attackB' : 'attack');
          this.animator.play(spClip, true);
        } else {
          if (this.bossId === 'eclipse_archon' && this.phase === 2 && absDx > 95) {
            const blinkX = Math.max(24, Math.min(tilePhysics.width - this.w - 24, px - this.facing * 52 - this.w * 0.5));
            this.vfx?.spawnSparks(bx, by, 14, '#fbbf24', 140);
            this.x = blinkX;
            this.vfx?.spawnSparks(this.x + this.w * 0.5, by, 14, '#f43f5e', 140);
          }
          this.state = 'CLEAVE';
          this.stateTimer = 0.52;
          const aClip = this.animator.clipMap.attack ? 'attack' : 'attackA';
          this.animator.play(aClip, true);
        }
      }
      return;
    }

    if (this.state === 'LEAP') {
      this.stateTimer -= effDt;
      const wasGrounded = this.grounded;
      this.stepPhysics(tilePhysics, effDt, 980, 390);
      this.animator.update(effDt, p2);

      if ((!wasGrounded && this.grounded && !this.didLandSlam) || this.stateTimer <= 0) {
        this.didLandSlam = true;
        this.vx = 0;
        const slamBox = { x: bx - 44, y: this.y - 4, w: 88, h: this.h + 8 };
        combat.resolveEnemyStrike(this, slamBox, Math.round(this.damage * 1.1), player, enemies, this);
        combat.spawnEnemyProjectile(bx + 12, this.y + this.h - 10, 170, 0, Math.round(this.damage * 0.72), this.glow, 5);
        combat.spawnEnemyProjectile(bx - 12, this.y + this.h - 10, -170, 0, Math.round(this.damage * 0.72), this.glow, 5);
        this.vfx?.spawnSparks(bx, this.y + this.h - 2, 18, this.glow, 175);
        this.state = 'RECOVER';
        this.stateTimer = Math.max(0.38, 0.75 / (p2 * this.speedMult));
        this.animator.play('idle');
      }
      return;
    }

    if (this.state === 'CLEAVE') {
      this.stateTimer -= effDt;
      if (!this.didStrike && this.stateTimer <= 0.34) {
        this.didStrike = true;
        const chargeMul = this.bossId === 'minotaur' ? 1.42 : (this.bossId === 'eclipse_archon' ? 1.25 : 1.0);
        this.vx = this.facing * (this.phase === 2 ? 165 : 120) * chargeMul;
        const reach = this.bossId === 'minotaur' ? 78 : (this.bossId === 'eclipse_archon' ? 84 : 72);
        const strikeBox = {
          x: this.facing > 0 ? bx - 8 : bx - reach + 8,
          y: this.y - 6,
          w: reach,
          h: this.h + 10
        };
        combat.resolveEnemyStrike(this, strikeBox, this.damage, player, enemies, this);
        this.vfx?.spawnSparks(bx + this.facing * 32, this.y + this.h - 4, 10, this.glow, 140);
      }
      this.vx *= 0.88;
      this.stepPhysics(tilePhysics, effDt, 950, 340);
      this.animator.update(effDt, p2);
      if (this.stateTimer <= 0) {
        this.state = 'RECOVER';
        this.stateTimer = Math.max(0.35, 0.72 / (p2 * this.speedMult));
        this.animator.play('idle');
      }
      return;
    }

    if (this.state === 'SPECIAL') {
      this.stateTimer -= effDt;
      if (!this.didStrike && this.stateTimer <= 0.38) {
        this.didStrike = true;
        const shots = this.bossId === 'eclipse_archon'
          ? (this.phase === 2 ? 7 : 5)
          : (this.phase === 2 ? 5 : 3);
        const baseAng = Math.atan2(py - by, dx);
        for (let i = 0; i < shots; i++) {
          const offset = (i - (shots - 1) * 0.5) * (this.bossId === 'eclipse_archon' ? 0.2 : 0.24);
          const a = baseAng + offset;
          combat.spawnEnemyProjectile(bx + this.facing * 18, by - 6, Math.cos(a) * 185, Math.sin(a) * 185, Math.round(this.damage * 0.8), this.glow, 6);
        }
        if (this.bossId === 'eclipse_archon' && this.phase === 2) {
          for (let k = -1; k <= 2; k++) {
            const rx = Math.max(32, Math.min(tilePhysics.width - 32, px + k * 42));
            combat.spawnEnemyProjectile(rx, Math.max(20, this.y - 95), 0, 175, Math.round(this.damage * 0.72), '#e11d48', 5);
          }
        }
        if (this.phase === 2) {
          // Onda terrestre radial hacia ambos lados
          combat.spawnEnemyProjectile(bx, this.y + this.h - 10, 175, 0, Math.round(this.damage * 0.75), '#fbbf24', 5);
          combat.spawnEnemyProjectile(bx, this.y + this.h - 10, -175, 0, Math.round(this.damage * 0.75), '#fbbf24', 5);
        }
        this.vfx?.spawnSparks(bx, by, 14, this.glow, 160);
      }
      this.vx *= 0.84;
      this.stepPhysics(tilePhysics, effDt, 950, 340);
      this.animator.update(effDt, p2);
      if (this.stateTimer <= 0) {
        this.state = 'RECOVER';
        this.stateTimer = Math.max(0.45, 0.85 / (p2 * this.speedMult));
        this.animator.play('idle');
      }
      return;
    }

    if (this.state === 'RECOVER') {
      this.stateTimer -= effDt;
      this.vx *= 0.85;
      this.stepPhysics(tilePhysics, effDt, 950, 340);
      this.animator.update(effDt);
      if (this.stateTimer <= 0) {
        this.state = 'APPROACH';
        this.animator.play(this.animator.clipMap.walk ? 'walk' : 'idle');
      }
      return;
    }

    if (player.dead) {
      this.vx *= 0.85;
      this.stepPhysics(tilePhysics, dt, 950, 340);
      if (this.animator.currentName !== 'idle') this.animator.play('idle');
      this.animator.update(dt);
      return;
    }

    // IDLE / APPROACH
    this.stateTimer -= dt;
    this.facing = dx >= 0 ? 1 : -1;

    const choosePattern = (candidate) => {
      if (candidate === this.lastPattern && this.repeatPatternCount >= 2) {
        candidate = candidate === 1 ? 2 : 1;
      }
      this.repeatPatternCount = candidate === this.lastPattern ? this.repeatPatternCount + 1 : 1;
      this.lastPattern = candidate;
      this.attackPattern = candidate;
    };

    // Salto sísmico anti-camping si Kael sube a plataformas o huye demasiado lejos
    if (this.grounded && this.leapCooldown <= 0 && ((py < by - 40 && absDx < 185) || absDx > 175)) {
      choosePattern(3);
      this.state = 'WINDUP';
      this.stateTimer = Math.max(0.3, 0.48 / (p2 * this.speedMult));
      this.animator.play('idle');
      return;
    }

    if (absDx < 78) {
      choosePattern(Math.random() < 0.7 ? 1 : 2);
      this.state = 'WINDUP';
      this.stateTimer = Math.max(0.28, 0.48 / (p2 * this.speedMult));
      this.animator.play('idle');
      return;
    }

    if (this.stateTimer <= 0 && absDx >= 130) {
      choosePattern(2);
      this.state = 'WINDUP';
      this.stateTimer = Math.max(0.32, 0.52 / (p2 * this.speedMult));
      this.animator.play('idle');
      return;
    }

    this.vx = this.facing * this.baseSpeed * p2;
    this.stepPhysics(tilePhysics, dt, 950, 340);
    if (this.animator.currentName !== 'walk' && this.animator.clipMap.walk) {
      this.animator.play('walk');
    }
    this.animator.update(dt, p2);
  }

  draw(ctx, camX, camY, lightingPass = null) {
    const cx = this.x + this.w * 0.5 - camX;
    const fy = this.y + this.h - camY;

    if (!this.dead && this.grounded) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
      ctx.fillRect(Math.round(cx - this.w * 0.45), Math.round(fy - 1), Math.round(this.w * 0.9), 3);
    }

    if (!this.dead && this.bossId === 'eclipse_archon') {
      ctx.save();
      const pulse = Math.sin((this.stateTimer || 0) * 8) * 2;
      const hx = Math.round(cx);
      const hy = Math.round(fy - this.h * 0.75);
      ctx.fillStyle = this.phase === 2 ? '#e11d48' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(hx, hy, 22 + pulse * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#09060c';
      ctx.beginPath();
      ctx.arc(hx, hy, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    this.animator.draw(ctx, cx, fy, this.facing, {
      flashColor: this.hurtTimer > 0 ? '#ffffff' : (this.slowTimer > 0 ? '#38bdf8' : null),
      flashAlpha: this.hurtTimer > 0 ? 0.65 : 0.28
    });

    if (!this.dead && this.state === 'WINDUP') {
      const ix = Math.round(cx);
      const iy = Math.round(this.y - camY - 14);
      ctx.fillStyle = this.attackPattern === 3 ? '#fbbf24' : this.attackPattern === 2 ? '#c084fc' : '#ef4444';
      ctx.fillRect(ix - 2, iy, 4, 8);
      ctx.fillRect(ix - 2, iy + 10, 4, 3);
    }

    if (lightingPass) {
      lightingPass.addLight(cx, fy - this.h * 0.5, this.phase === 2 ? 120 : 85, this.glow, this.phase === 2 ? 0.85 : 0.55);
    }
  }
}
