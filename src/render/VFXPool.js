let tintCanvas = null;
let tintCtx = null;

function tintFrame(frame, color) {
  if (typeof document === 'undefined' || !frame || !color) return frame;
  const w = frame.width || 120;
  const h = frame.height || 80;
  if (!tintCanvas) {
    tintCanvas = document.createElement('canvas');
    tintCtx = tintCanvas.getContext('2d');
  }
  if (!tintCtx) return frame;
  if (tintCanvas.width < w) tintCanvas.width = w;
  if (tintCanvas.height < h) tintCanvas.height = h;
  tintCtx.globalCompositeOperation = 'source-over';
  tintCtx.clearRect(0, 0, w, h);
  tintCtx.imageSmoothingEnabled = false;
  tintCtx.drawImage(frame, 0, 0);
  tintCtx.globalCompositeOperation = 'source-in';
  tintCtx.fillStyle = color;
  tintCtx.fillRect(0, 0, w, h);
  tintCtx.globalCompositeOperation = 'source-over';
  return tintCanvas;
}

/**
 * Pool de partículas pixel-art, estelas fantasma, chispas, calcomanías de sangre
 * persistentes en el mundo y números de daño nítidos dibujados en espacio lógico.
 */
export class VFXPool {
  constructor() {
    this.particles = [];
    this.decals = [];
    this.afterimages = [];
    this.slashes = [];
    this.screenSlashes = [];
    this.shockwaves = [];
    this.lightningArcs = [];
    this.damageNumbers = [];
    this.hitEffects = [];
  }

  clearRoom() {
    this.particles.length = 0;
    this.decals.length = 0;
    this.afterimages.length = 0;
    this.slashes.length = 0;
    this.screenSlashes.length = 0;
    this.shockwaves.length = 0;
    this.lightningArcs.length = 0;
    this.damageNumbers.length = 0;
    this.hitEffects.length = 0;
  }

  spawnScreenSlash(x, y, angle = -0.35, color = '#fb7185', length = 220) {
    this.screenSlashes.push({ x, y, angle, color, length, life: 0.22, maxLife: 0.22 });
  }

  spawnShockwave(x, y, maxRadius = 46, color = '#fbbf24') {
    this.shockwaves.push({ x, y, radius: 6, maxRadius, color, life: 0.24, maxLife: 0.24 });
  }

  spawnLightningArc(x1, y1, x2, y2, color = '#2dd4bf') {
    const pts = [{ x: x1, y: y1 }];
    for (let i = 1; i <= 3; i++) {
      const t = i / 4;
      pts.push({
        x: x1 + (x2 - x1) * t + (Math.random() - 0.5) * 14,
        y: y1 + (y2 - y1) * t + (Math.random() - 0.5) * 14
      });
    }
    pts.push({ x: x2, y: y2 });
    this.lightningArcs.push({ pts, color, life: 0.16, maxLife: 0.16 });
  }

  spawnSparks(x, y, count = 10, color = '#fbbf24', speed = 130) {
    if (this.particles.length > 360) return;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 30,
        gravity: 360,
        size: Math.random() > 0.6 ? 2 : 1,
        color,
        life: 0.22 + Math.random() * 0.22,
        maxLife: 0.44
      });
    }
  }

  spawnBloodBurst(x, y, dir = 1, count = 12) {
    if (this.particles.length > 360) return;
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.3;
      const spd = 65 + Math.random() * 145;
      this.particles.push({
        x, y,
        vx: dir * Math.cos(spread) * spd + (Math.random() - 0.5) * 40,
        vy: -40 - Math.random() * 90,
        gravity: 480,
        size: Math.random() > 0.55 ? 2 : 1,
        color: Math.random() > 0.3 ? '#b91c1c' : '#ef4444',
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        stainOnHit: true
      });
    }
  }

  spawnDust(x, y, count = 5, color = '#94a3b8') {
    if (this.particles.length > 320) return;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 10,
        y: y - Math.random() * 3,
        vx: (Math.random() - 0.5) * 42,
        vy: -12 - Math.random() * 24,
        gravity: 30,
        size: Math.random() > 0.5 ? 2 : 1,
        color,
        life: 0.25 + Math.random() * 0.2,
        maxLife: 0.45
      });
    }
  }

  spawnAmbientBiomeParticle(biomeId, camX, camY, width = 640, height = 360) {
    if (this.particles.length > 140) return;
    if (biomeId === 'summit') {
      this.particles.push({
        x: camX + Math.random() * width,
        y: camY - 4,
        vx: -24 - Math.random() * 25,
        vy: 38 + Math.random() * 24,
        gravity: 0,
        size: Math.random() > 0.7 ? 2 : 1,
        color: '#e0f2fe',
        life: 3.5,
        maxLife: 3.5
      });
    } else if (biomeId === 'necropolis') {
      this.particles.push({
        x: camX + Math.random() * width,
        y: camY + Math.random() * height,
        vx: (Math.random() - 0.5) * 14,
        vy: -10 - Math.random() * 14,
        gravity: 0,
        size: 1,
        color: '#5eead4',
        life: 2.0,
        maxLife: 2.0
      });
    } else if (biomeId === 'eclipse') {
      this.particles.push({
        x: camX + Math.random() * width,
        y: camY + height + 2,
        vx: (Math.random() - 0.5) * 20,
        vy: -28 - Math.random() * 26,
        gravity: 0,
        size: Math.random() > 0.65 ? 2 : 1,
        color: Math.random() > 0.35 ? '#fbbf24' : '#e11d48',
        life: 2.8,
        maxLife: 2.8
      });
    } else {
      this.particles.push({
        x: camX + Math.random() * width,
        y: camY + height + 2,
        vx: (Math.random() - 0.5) * 18,
        vy: -24 - Math.random() * 30,
        gravity: 0,
        size: Math.random() > 0.75 ? 2 : 1,
        color: biomeId === 'citadel' ? '#c084fc' : '#f97316',
        life: 2.6,
        maxLife: 2.6
      });
    }
  }

  spawnSlashArc(x, y, facing, radius = 34, color = '#f8fafc', comboStep = 1, weaponStyle = 'ash_blade', forgeLevel = 0) {
    this.slashes.push({
      x, y,
      facing,
      radius,
      color,
      comboStep,
      weaponStyle,
      forgeLevel,
      life: 0.14,
      maxLife: 0.14
    });
  }

  spawnAfterimage(frameCanvas, footX, footY, facing, anchorX, anchorY, scale = 1, tint = '#38bdf8') {
    if (!frameCanvas) return;
    if (this.afterimages.length > 36) this.afterimages.shift();
    this.afterimages.push({
      frame: frameCanvas,
      x: footX,
      y: footY,
      facing,
      anchorX,
      anchorY,
      scale,
      tint,
      life: 0.18,
      maxLife: 0.18
    });
  }

  spawnHitSprite(x, y, scale = 0.45) {
    if (this.hitEffects.length > 36) this.hitEffects.shift();
    this.hitEffects.push({ x, y, scale, timer: 0, frame: 0 });
  }

  spawnDamage(x, y, amount, kind = 'normal') {
    if (this.damageNumbers.length > 48) this.damageNumbers.shift();
    const palette = {
      normal: '#f8fafc',
      crit: '#fbbf24',
      parry: '#fef08a',
      player: '#ef4444',
      heal: '#4ade80',
      arcane: '#c084fc'
    };
    this.damageNumbers.push({
      x: x + (Math.random() - 0.5) * 10,
      y: y - 4,
      vy: -42,
      text: kind === 'heal' ? `+${Math.round(amount)}` : `${Math.round(amount)}`,
      color: palette[kind] || palette.normal,
      scale: kind === 'crit' || kind === 'parry' ? 1.25 : 1,
      life: 0.68,
      maxLife: 0.68
    });
  }

  addDecal(x, y, color = '#7f1d1d') {
    if (this.decals.length > 90) this.decals.shift();
    this.decals.push({
      x: Math.round(x),
      y: Math.round(y),
      w: 3 + Math.floor(Math.random() * 5),
      h: 1 + (Math.random() > 0.6 ? 1 : 0),
      color
    });
  }

  update(dt, tilePhysics = null) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.stainOnHit && tilePhysics && tilePhysics.isSolidAtPixel(p.x, p.y)) {
        this.addDecal(p.x, p.y - 1, p.color);
        this.particles.splice(i, 1);
      }
    }

    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }

    for (let i = this.slashes.length - 1; i >= 0; i--) {
      this.slashes[i].life -= dt;
      if (this.slashes[i].life <= 0) this.slashes.splice(i, 1);
    }

    for (let i = this.screenSlashes.length - 1; i >= 0; i--) {
      this.screenSlashes[i].life -= dt;
      if (this.screenSlashes[i].life <= 0) this.screenSlashes.splice(i, 1);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      const pct = 1 - Math.max(0, sw.life / sw.maxLife);
      sw.radius = 6 + (sw.maxRadius - 6) * pct;
      if (sw.life <= 0) this.shockwaves.splice(i, 1);
    }

    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      this.lightningArcs[i].life -= dt;
      if (this.lightningArcs[i].life <= 0) this.lightningArcs.splice(i, 1);
    }

    for (let i = this.damageNumbers.length - 1; i >= 0; i--) {
      const dn = this.damageNumbers[i];
      dn.life -= dt;
      dn.vy += 65 * dt;
      dn.y += dn.vy * dt;
      if (dn.life <= 0) this.damageNumbers.splice(i, 1);
    }

    for (let i = this.hitEffects.length - 1; i >= 0; i--) {
      const h = this.hitEffects[i];
      h.timer += dt;
      h.frame = Math.floor(h.timer * 32);
      if (h.frame >= 7) this.hitEffects.splice(i, 1);
    }
  }

  drawDecals(ctx, camX, camY) {
    for (let i = 0; i < this.decals.length; i++) {
      const d = this.decals[i];
      ctx.fillStyle = d.color;
      ctx.fillRect(Math.round(d.x - camX), Math.round(d.y - camY), d.w, d.h);
    }
  }

  drawForeground(ctx, camX, camY, assetLoader) {
    for (let i = 0; i < this.afterimages.length; i++) {
      const a = this.afterimages[i];
      const fw = a.frame.width || 120;
      const fh = a.frame.height || 80;
      const src = tintFrame(a.frame, a.tint || '#38bdf8');
      ctx.save();
      ctx.globalAlpha = Math.max(0, (a.life / a.maxLife) * 0.45);
      ctx.translate(Math.round(a.x - camX), Math.round(a.y - camY));
      ctx.scale(a.facing * a.scale, a.scale);
      if (src === tintCanvas) {
        ctx.drawImage(src, 0, 0, fw, fh, -a.anchorX, -a.anchorY, fw, fh);
      } else {
        ctx.drawImage(a.frame, -a.anchorX, -a.anchorY);
      }
      ctx.restore();
    }

    for (let i = 0; i < this.slashes.length; i++) {
      const s = this.slashes[i];
      const t = 1 - s.life / s.maxLife;
      const cx = Math.round(s.x - camX);
      const cy = Math.round(s.y - camY);
      const forgeBoost = (s.forgeLevel || 0) >= 3 ? 1 : 0;
      ctx.save();
      ctx.globalAlpha = Math.max(0, (1 - t) * 0.92);
      ctx.translate(cx, cy);
      ctx.scale(s.facing, s.comboStep === 2 ? -1 : 1);

      if (s.weaponStyle === 'quicksilver_daggers') {
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2 + forgeBoost;
        ctx.beginPath();
        ctx.moveTo(-s.radius * 0.45, -s.radius * 0.55);
        ctx.lineTo(s.radius * 0.9, s.radius * 0.45);
        ctx.moveTo(-s.radius * 0.35, s.radius * 0.55);
        ctx.lineTo(s.radius * 0.95, -s.radius * 0.4);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-s.radius * 0.2, -s.radius * 0.4);
        ctx.lineTo(s.radius * 0.85, s.radius * 0.3);
        ctx.stroke();
      } else if (s.weaponStyle === 'crimson_scythe') {
        ctx.strokeStyle = s.color;
        ctx.lineWidth = (s.comboStep === 3 ? 5 : 4) + forgeBoost;
        ctx.beginPath();
        ctx.arc(0, 0, s.radius + 4, -Math.PI * 0.62, Math.PI * 0.48);
        ctx.stroke();
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, s.radius - 2, -Math.PI * 0.52, Math.PI * 0.42);
        ctx.stroke();
      } else if (s.weaponStyle === 'eclipse_greatsword') {
        ctx.strokeStyle = s.color;
        ctx.lineWidth = (s.comboStep === 3 ? 6 : 5) + forgeBoost;
        ctx.beginPath();
        ctx.arc(0, 0, s.radius + 5, -Math.PI * 0.55, Math.PI * 0.44);
        ctx.stroke();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, s.radius + 8, -Math.PI * 0.45, Math.PI * 0.34);
        ctx.stroke();
      } else {
        ctx.strokeStyle = s.color;
        ctx.lineWidth = (s.comboStep === 3 ? 4 : 3) + forgeBoost;
        ctx.beginPath();
        ctx.arc(0, 0, s.radius, -Math.PI * 0.44, Math.PI * 0.38);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, s.radius + 2, -Math.PI * 0.36, Math.PI * 0.28);
        ctx.stroke();
      }
      ctx.restore();
    }

    for (let i = 0; i < this.shockwaves.length; i++) {
      const sw = this.shockwaves[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, (sw.life / sw.maxLife) * 0.85);
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(Math.round(sw.x - camX), Math.round(sw.y - camY), sw.radius, sw.radius * 0.38, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (let i = 0; i < this.lightningArcs.length; i++) {
      const la = this.lightningArcs[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, la.life / la.maxLife);
      ctx.strokeStyle = la.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(Math.round(la.pts[0].x - camX), Math.round(la.pts[0].y - camY));
      for (let j = 1; j < la.pts.length; j++) {
        ctx.lineTo(Math.round(la.pts[j].x - camX), Math.round(la.pts[j].y - camY));
      }
      ctx.stroke();
      ctx.restore();
    }

    for (let i = 0; i < this.screenSlashes.length; i++) {
      const ss = this.screenSlashes[i];
      const alpha = Math.max(0, ss.life / ss.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(Math.round(ss.x - camX), Math.round(ss.y - camY));
      ctx.rotate(ss.angle);
      ctx.fillStyle = ss.color;
      ctx.fillRect(-ss.length, -2, ss.length * 2, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-ss.length * 0.85, -1, ss.length * 1.7, 2);
      ctx.restore();
    }

    const hitFrames = assetLoader?.fx?.hitFrames;
    if (hitFrames && hitFrames.length > 0) {
      for (let i = 0; i < this.hitEffects.length; i++) {
        const h = this.hitEffects[i];
        const img = hitFrames[Math.min(h.frame, hitFrames.length - 1)];
        if (!img) continue;
        const size = Math.round(128 * h.scale);
        ctx.drawImage(img, Math.round(h.x - camX - size / 2), Math.round(h.y - camY - size / 2), size, size);
      }
    }

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / Math.max(0.001, Math.min(0.2, p.maxLife))));
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x - camX), Math.round(p.y - camY), p.size, p.size);
      ctx.restore();
    }

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < this.damageNumbers.length; i++) {
      const dn = this.damageNumbers[i];
      if (!Number.isFinite(dn.x) || !Number.isFinite(dn.y)) continue;
      const px = Math.round(dn.x - camX);
      const py = Math.round(dn.y - camY);
      ctx.globalAlpha = Math.max(0, Math.min(1, (dn.life / Math.max(0.001, dn.maxLife)) * 1.4));
      ctx.font = dn.scale > 1 ? 'bold 13px "VT323", monospace' : 'bold 11px "VT323", monospace';
      ctx.fillStyle = '#09060c';
      ctx.fillText(dn.text, px + 1, py + 1);
      ctx.fillText(dn.text, px - 1, py);
      ctx.fillStyle = dn.color;
      ctx.fillText(dn.text, px, py);
    }
    ctx.restore();
  }
}
