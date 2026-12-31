import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './PixelRenderer.js';
import { TILE_SIZE, TILE_TYPES } from '../world/TilePhysics.js';

/**
 * Renderiza mapas de tiles 16x16 con autotiling por vecindad, props arquitectónicos,
 * lava animada, escaleras de cadenas y luces dinámicas para LightingPass.
 */
export class TilemapRenderer {
  draw(ctx, room, tilePhysics, assetLoader, camX, camY, lightingPass, time = 0) {
    const biome = assetLoader.biomes[room.biome] || assetLoader.biomes.abyss;
    if (!biome) return;

    const cStart = Math.max(0, Math.floor(camX / TILE_SIZE) - 1);
    const cEnd = Math.min(tilePhysics.cols - 1, Math.ceil((camX + LOGICAL_WIDTH) / TILE_SIZE) + 1);
    const rStart = Math.max(0, Math.floor(camY / TILE_SIZE) - 1);
    const rEnd = Math.min(tilePhysics.rows - 1, Math.ceil((camY + LOGICAL_HEIGHT) / TILE_SIZE) + 1);

    // 1. Muro de fondo arquitectónico dentro de los límites de la cámara (solo en interiores)
    if (biome.backWall && room.biome !== 'summit') {
      ctx.save();
      ctx.globalAlpha = 0.28;
      const bw = 32;
      const startX = Math.floor(camX / bw) * bw;
      const startY = Math.floor(camY / bw) * bw;
      for (let y = startY; y < camY + LOGICAL_HEIGHT + bw; y += bw) {
        for (let x = startX; x < camX + LOGICAL_WIDTH + bw; x += bw) {
          ctx.drawImage(biome.backWall, Math.round(x - camX), Math.round(y - camY));
        }
      }
      ctx.restore();
    }

    // 2. Props arquitectónicos de fondo (columnas, vidrieras, estandartes, estatuas)
    this.drawProps(ctx, room, assetLoader, camX, camY, lightingPass, time);

    // 3. Antorchas e interactuables traseros (puertas, altares, cofres, urnas)
    this.drawInteractables(ctx, room, assetLoader, camX, camY, lightingPass, time);

    // 4. Calcomanías de sangre sobre la piedra (se dibujan encima de plataformas abajo en paso posterior)
    // 5. Tiles del mundo (autotiling 16x16 nítido)
    for (let r = rStart; r <= rEnd; r++) {
      for (let c = cStart; c <= cEnd; c++) {
        const t = tilePhysics.getTile(c, r);
        if (t === TILE_TYPES.AIR) continue;
        const dx = Math.round(c * TILE_SIZE - camX);
        const dy = Math.round(r * TILE_SIZE - camY);

        if (t === TILE_TYPES.SOLID) {
          const topAir = tilePhysics.getTile(c, r - 1) !== TILE_TYPES.SOLID;
          const leftAir = c > 0 && tilePhysics.getTile(c - 1, r) !== TILE_TYPES.SOLID;
          const rightAir = c < tilePhysics.cols - 1 && tilePhysics.getTile(c + 1, r) !== TILE_TYPES.SOLID;
          const botAir = r < tilePhysics.rows - 1 && tilePhysics.getTile(c, r + 1) !== TILE_TYPES.SOLID;

          let stamp;
          if (topAir) {
            if (leftAir) stamp = biome.topLeft;
            else if (rightAir) stamp = biome.topRight;
            else stamp = biome.topMid[(c * 3 + r) % biome.topMid.length];
          } else if (leftAir) {
            stamp = biome.leftEdge;
          } else if (rightAir) {
            stamp = biome.rightEdge;
          } else {
            stamp = biome.fill[(c + r * 2) % biome.fill.length];
          }

          if (stamp) ctx.drawImage(stamp, dx, dy, TILE_SIZE, TILE_SIZE);

          // Borde superior iluminado para legibilidad instantánea en combate/plataformeo
          if (topAir) {
            ctx.fillStyle = biome.rimColor;
            ctx.fillRect(dx, dy, TILE_SIZE, 1);
          }
          if (botAir) {
            ctx.fillStyle = 'rgba(0,0,0,0.55)';
            ctx.fillRect(dx, dy + TILE_SIZE - 2, TILE_SIZE, 2);
          }
        } else if (t === TILE_TYPES.ONEWAY) {
          ctx.drawImage(biome.oneWay, dx, dy, TILE_SIZE, TILE_SIZE);
        } else if (t === TILE_TYPES.LADDER) {
          this.drawChainLadder(ctx, dx, dy);
        } else if (t === TILE_TYPES.SPIKE) {
          this.drawSpikes(ctx, dx, dy, biome.spikeColor);
        } else if (t === TILE_TYPES.CRUMBLE) {
          const st = tilePhysics.crumbleStates.get(r * tilePhysics.cols + c);
          if (st && st.state !== 'broken') {
            const jx = st.state === 'shaking' ? Math.round(Math.sin(time * 55 + c * 3 + r) * 1.5) : 0;
            const stamp = biome.topMid[0];
            if (stamp) ctx.drawImage(stamp, dx + jx, dy, TILE_SIZE, TILE_SIZE);
            ctx.fillStyle = st.state === 'shaking' ? '#ef4444' : '#f59e0b';
            ctx.fillRect(dx + jx + 2, dy + 4, 12, 1);
            ctx.fillRect(dx + jx + 6, dy + 8, 5, 1);
          } else {
            ctx.fillStyle = 'rgba(255,255,255,0.12)';
            ctx.fillRect(dx + 2, dy + 6, 3, 2);
            ctx.fillRect(dx + 10, dy + 6, 3, 2);
          }
        } else if (t === TILE_TYPES.HAZARD) {
          const wave = Math.round(Math.sin(time * 5 + c * 0.8) * 1.5);
          ctx.fillStyle = '#9a140a';
          ctx.fillRect(dx, dy + 2, TILE_SIZE, TILE_SIZE - 2);
          ctx.fillStyle = '#f97316';
          ctx.fillRect(dx, dy + 2 + wave, TILE_SIZE, 3);
          ctx.fillStyle = '#fde047';
          ctx.fillRect(dx + ((c * 5) % 8), dy + 2 + wave, 5, 1);
          if (c % 3 === 0 && lightingPass) {
            lightingPass.addLight(dx + 8, dy + 4, 48, '#f97316', 0.45);
          }
        } else if (t === TILE_TYPES.SECRET) {
          const idx = r * tilePhysics.cols + c;
          if (tilePhysics.brokenSecrets.has(idx)) continue;
          const stamp = biome.fill[(c + r * 2) % biome.fill.length];
          if (stamp) ctx.drawImage(stamp, dx, dy, TILE_SIZE, TILE_SIZE);
          // Grietas rúnicas sutiles estilo muro ilusorio Castlevania
          ctx.fillStyle = 'rgba(251, 191, 36, 0.38)';
          ctx.fillRect(dx + 3, dy + 3, 5, 1);
          ctx.fillRect(dx + 7, dy + 4, 1, 5);
          ctx.fillRect(dx + 8, dy + 8, 5, 1);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
          ctx.fillRect(dx + 4, dy + 4, 3, 1);
        } else if (t === TILE_TYPES.BELL) {
          const idx = r * tilePhysics.cols + c;
          const ringing = tilePhysics.bellCooldowns.has(idx) || tilePhysics.phantomTimer > 0;
          const sway = ringing ? Math.round(Math.sin(time * 18) * 2) : 0;
          ctx.fillStyle = '#475569';
          ctx.fillRect(dx + 7, dy, 2, 4);
          ctx.fillStyle = ringing ? '#fef08a' : '#d97706';
          ctx.fillRect(dx + 4 + sway, dy + 4, 8, 7);
          ctx.fillStyle = ringing ? '#ffffff' : '#fbbf24';
          ctx.fillRect(dx + 3 + sway, dy + 11, 10, 2);
          ctx.fillStyle = '#991b1b';
          ctx.fillRect(dx + 7 + sway, dy + 13, 2, 2);
          if (lightingPass) lightingPass.addLight(dx + 8, dy + 8, ringing ? 64 : 38, '#fbbf24', ringing ? 0.85 : 0.45);
        } else if (t === TILE_TYPES.PHANTOM) {
          const active = tilePhysics.phantomTimer > 0;
          if (active) {
            const flicker = tilePhysics.phantomTimer < 1.2 && Math.floor(time * 14) % 2 === 0;
            ctx.save();
            ctx.globalAlpha = flicker ? 0.45 : 0.92;
            ctx.fillStyle = '#1e3a8a';
            ctx.fillRect(dx, dy + 2, TILE_SIZE, 6);
            ctx.fillStyle = '#38bdf8';
            ctx.fillRect(dx, dy + 2, TILE_SIZE, 2);
            ctx.fillStyle = '#e0f2fe';
            ctx.fillRect(dx + 2, dy + 4, 4, 1);
            ctx.fillRect(dx + 10, dy + 4, 4, 1);
            ctx.restore();
            if (lightingPass && c % 2 === 0) lightingPass.addLight(dx + 8, dy + 5, 36, '#38bdf8', 0.42);
          } else {
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
            ctx.strokeRect(dx + 1, dy + 2, TILE_SIZE - 2, 5);
          }
        } else if (t === TILE_TYPES.CANDLE) {
          const idx = r * tilePhysics.cols + c;
          if (tilePhysics.brokenCandles.has(idx)) continue;
          const flick = Math.round(Math.sin(time * 16 + c) * 1);
          ctx.fillStyle = '#78350f';
          ctx.fillRect(dx + 7, dy + 8, 2, 8);
          ctx.fillStyle = '#d97706';
          ctx.fillRect(dx + 5, dy + 14, 6, 2);
          ctx.fillRect(dx + 4, dy + 7, 8, 2);
          ctx.fillStyle = '#f97316';
          ctx.fillRect(dx + 6 + flick, dy + 3, 4, 4);
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(dx + 7 + flick, dy + 2, 2, 3);
          if (lightingPass) lightingPass.addLight(dx + 8, dy + 5, 42, '#fb923c', 0.5);
        }
      }
    }

    // Sierras / péndulos cortantes móviles (estilo Castlevania / Blasphemous II)
    if (room.saws) {
      for (const saw of room.saws) {
        const t = 0.5 + 0.5 * Math.sin(time * (saw.speed || 2.0) + (saw.phase || 0));
        const sx = saw.x1 + (saw.x2 - saw.x1) * t;
        const sy = saw.y1 + (saw.y2 - saw.y1) * t;
        saw.cx = sx;
        saw.cy = sy;
        const rad = saw.radius || 10;

        // Raíl guía discreto
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(Math.round(saw.x1 - camX), Math.round(saw.y1 - camY));
        ctx.lineTo(Math.round(saw.x2 - camX), Math.round(saw.y2 - camY));
        ctx.stroke();

        const dsx = Math.round(sx - camX);
        const dsy = Math.round(sy - camY);
        ctx.save();
        ctx.translate(dsx, dsy);
        ctx.rotate(time * 11);
        ctx.fillStyle = '#334155';
        ctx.fillRect(-rad, -rad * 0.35, rad * 2, rad * 0.7);
        ctx.fillRect(-rad * 0.35, -rad, rad * 0.7, rad * 2);
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(0, 0, rad * 0.72, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#991b1b';
        ctx.fillRect(-3, -3, 6, 6);
        ctx.restore();
        if (lightingPass) lightingPass.addLight(dsx, dsy, 32, '#ef4444', 0.36);
      }
    }

    // Puntos de gancho en techo
    if (room.grapplePoints) {
      for (const gp of room.grapplePoints) {
        const gx = Math.round(gp.x - camX);
        const gy = Math.round(gp.y - camY);
        ctx.fillStyle = '#475569';
        ctx.fillRect(gx - 1, gy - 8, 2, 6);
        ctx.strokeStyle = gp.highlighted ? '#fbbf24' : '#94a3b8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(gx, gy, 5, 0, Math.PI * 2);
        ctx.stroke();
        if (gp.highlighted && lightingPass) {
          lightingPass.addLight(gx, gy, 34, '#fbbf24', 0.5);
        }
      }
    }

    // Salidas Metroidvania en los bordes de sala / Barreras rúnicas de jefe
    this.drawEdgePortals(ctx, room, tilePhysics, camX, camY, lightingPass, time);
  }

  /** Dibuja umbrales luminosos en salidas abiertas o sellos carmesí cuando un Guardián bloquea la sala. */
  drawEdgePortals(ctx, room, tilePhysics, camX, camY, lightingPass, time) {
    if (!room.exits || room.exits.length === 0) return;
    const pulse = 0.55 + 0.35 * Math.sin(time * 4.5);

    for (const ex of room.exits) {
      // No revelar pasajes secretos hasta que el muro rompible sea derribado
      if (ex.secret && tilePhysics) {
        const bCol = ex.side === 'right' ? room.cols - 1 : 0;
        let stillSealed = false;
        for (let r = ex.rowStart; r <= ex.rowEnd; r++) {
          const idx = r * tilePhysics.cols + bCol;
          if (tilePhysics.getTile(bCol, r) === TILE_TYPES.SECRET && !tilePhysics.brokenSecrets.has(idx)) {
            stillSealed = true;
            break;
          }
        }
        if (stillSealed) continue;
      }

      let px = 0;
      let py = 0;
      let pw = 10;
      let ph = 10;
      if (ex.side === 'left' || ex.side === 'right') {
        px = (ex.side === 'left' ? 0 : room.width - 10) - camX;
        py = ex.rowStart * TILE_SIZE - camY;
        pw = 10;
        ph = (ex.rowEnd - ex.rowStart + 1) * TILE_SIZE;
      } else {
        px = ex.colStart * TILE_SIZE - camX;
        py = (ex.side === 'top' ? 0 : room.height - 10) - camY;
        pw = (ex.colEnd - ex.colStart + 1) * TILE_SIZE;
        ph = 10;
      }

      const rx = Math.round(px);
      const ry = Math.round(py);
      const isVictory = ex.targetRoomId === 'VICTORY';

      if (room.locked) {
        // Sello de Guardián: barrera carmesí vibrante bloqueando la salida
        ctx.fillStyle = `rgba(220, 38, 38, ${(0.45 + 0.25 * pulse).toFixed(2)})`;
        ctx.fillRect(rx, ry, pw, ph);
        ctx.fillStyle = '#fca5a5';
        if (ex.side === 'left' || ex.side === 'right') {
          const bx = ex.side === 'left' ? rx + 2 : rx + pw - 4;
          ctx.fillRect(bx, ry, 2, ph);
        } else {
          const by = ex.side === 'top' ? ry + 2 : ry + ph - 4;
          ctx.fillRect(rx, by, pw, 2);
        }
        if (lightingPass) lightingPass.addLight(rx + pw * 0.5, ry + ph * 0.5, 48, '#ef4444', 0.55);
      } else {
        // Umbral transitable: halo sutil dorado/alba + chevrón direccional animado
        const glowColor = isVictory
          ? `rgba(253, 224, 71, ${(0.35 + 0.2 * pulse).toFixed(2)})`
          : `rgba(251, 191, 36, ${(0.18 + 0.14 * pulse).toFixed(2)})`;
        ctx.fillStyle = glowColor;
        ctx.fillRect(rx, ry, pw, ph);

        const shift = Math.round(Math.sin(time * 5) * 1.5);
        ctx.fillStyle = isVictory ? '#fef08a' : 'rgba(253, 230, 138, 0.85)';
        const mcx = Math.round(rx + pw * 0.5);
        const mcy = Math.round(ry + ph * 0.5);
        if (ex.side === 'right') {
          ctx.fillRect(mcx - 1 + shift, mcy - 4, 2, 2);
          ctx.fillRect(mcx + 1 + shift, mcy - 2, 2, 4);
          ctx.fillRect(mcx - 1 + shift, mcy + 2, 2, 2);
        } else if (ex.side === 'left') {
          ctx.fillRect(mcx + 1 - shift, mcy - 4, 2, 2);
          ctx.fillRect(mcx - 1 - shift, mcy - 2, 2, 4);
          ctx.fillRect(mcx + 1 - shift, mcy + 2, 2, 2);
        } else if (ex.side === 'top') {
          ctx.fillRect(mcx - 4, mcy + 1 - shift, 2, 2);
          ctx.fillRect(mcx - 2, mcy - 1 - shift, 4, 2);
          ctx.fillRect(mcx + 2, mcy + 1 - shift, 2, 2);
        } else {
          ctx.fillRect(mcx - 4, mcy - 1 + shift, 2, 2);
          ctx.fillRect(mcx - 2, mcy + 1 + shift, 4, 2);
          ctx.fillRect(mcx + 2, mcy - 1 + shift, 2, 2);
        }
        if (lightingPass) {
          lightingPass.addLight(rx + pw * 0.5, ry + ph * 0.5, isVictory ? 84 : 44, isVictory ? '#fde047' : '#f59e0b', isVictory ? 0.8 : 0.38);
        }
      }
    }
  }

  drawChainLadder(ctx, dx, dy) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(dx + 3, dy, 2, TILE_SIZE);
    ctx.fillRect(dx + 11, dy, 2, TILE_SIZE);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(dx + 3, dy + 3, 10, 2);
    ctx.fillRect(dx + 3, dy + 11, 10, 2);
  }

  drawSpikes(ctx, dx, dy, color = '#94a3b8') {
    for (let i = 0; i < 3; i++) {
      const sx = dx + 1 + i * 5;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(sx, dy + 13, 4, 3);
      ctx.fillStyle = color;
      ctx.fillRect(sx + 1, dy + 9, 2, 5);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(sx + 1, dy + 6, 1, 4);
    }
  }

  drawProps(ctx, room, assetLoader, camX, camY, lightingPass, time) {
    const env = assetLoader.env || {};
    for (const p of room.props || []) {
      const px = Math.round(p.x - camX);
      const py = Math.round(p.y - camY);
      if (px < -180 || px > LOGICAL_WIDTH + 180 || py < -220 || py > LOGICAL_HEIGHT + 180) continue;

      if (p.kind === 'column' && env.churchColumn) {
        ctx.save();
        ctx.globalAlpha = 0.78;
        ctx.drawImage(env.churchColumn, px - 28, py - 95, 57, 95);
        ctx.restore();
      } else if (p.kind === 'window' && env.window) {
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.drawImage(env.window, px - 16, py - 53);
        // Rayos volumétricos diagonales de catedral (God-Rays)
        const rayColor = room.biome === 'eclipse'
          ? 'rgba(245, 158, 11, 0.08)'
          : (room.biome === 'citadel' || room.biome === 'summit')
            ? 'rgba(147, 197, 253, 0.08)'
            : 'rgba(251, 146, 60, 0.07)';
        const rayAlpha = 0.72 + Math.sin(time * 1.4 + p.x * 0.03) * 0.22;
        ctx.globalAlpha = rayAlpha;
        ctx.fillStyle = rayColor;
        ctx.beginPath();
        ctx.moveTo(px - 10, py - 46);
        ctx.lineTo(px + 10, py - 46);
        ctx.lineTo(px + 38, py + 76);
        ctx.lineTo(px - 2, py + 76);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        if (lightingPass) lightingPass.addLight(px, py - 26, 72, room.biome === 'eclipse' ? '#f59e0b' : '#60a5fa', 0.46);
      } else if (p.kind === 'banner' && env.banner) {
        ctx.drawImage(env.banner, px - 18, py, 36, 44);
      } else if (p.kind === 'flag' && env.flag) {
        ctx.drawImage(env.flag, px - 8, py - 63, 16, 63);
      } else if (p.kind === 'statue' && env.statue) {
        ctx.drawImage(env.statue, px - 21, py - 50, 42, 50);
      } else if (p.kind === 'stone' && env.stone1) {
        ctx.drawImage(env.stone1, px - 12, py - 35, 24, 35);
      } else if (p.kind === 'stone2' && env.stone2) {
        ctx.drawImage(env.stone2, px - 13, py - 40, 27, 40);
      } else if (p.kind === 'tree' && env.tree1) {
        ctx.drawImage(env.tree1, px - 64, py - 92, 128, 92);
      } else if (p.kind === 'anvil') {
        // Yunque rúnico de forja en el Santuario
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(px - 11, py - 6, 22, 6);
        ctx.fillStyle = '#475569';
        ctx.fillRect(px - 14, py - 14, 28, 8);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(px - 16, py - 16, 30, 3);
        const ember = 0.65 + Math.sin(time * 6) * 0.25;
        ctx.fillStyle = `rgba(249, 115, 22, ${ember.toFixed(2)})`;
        ctx.fillRect(px - 4, py - 18, 8, 2);
        if (lightingPass) lightingPass.addLight(px, py - 14, 58, '#fb923c', 0.65);
      }
    }

    // Antorchas verticales animadas (con aplique discreto si van fijadas al muro)
    const torchFrames = env.torchC || env.torchA || [];
    const fIdx = torchFrames.length ? Math.floor(time * 8) % torchFrames.length : 0;
    const torchGlowColor = (room.biome === 'necropolis' || room.biome === 'summit') ? '#38bdf8' : '#ff9442';
    for (const t of room.torches || []) {
      const tx = Math.round(t.x - camX);
      const ty = Math.round(t.y - camY);
      if (tx < -40 || tx > LOGICAL_WIDTH + 40 || ty < -40 || ty > LOGICAL_HEIGHT + 40) continue;

      const tCol = Math.floor(t.x / TILE_SIZE);
      const tRow = Math.floor(t.y / TILE_SIZE);
      const onFloor = tRow >= 0 && tRow < room.rows && room.grid[tRow * room.cols + tCol] === TILE_TYPES.SOLID;
      if (!onFloor) {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(tx - 2, ty - 14, 4, 12);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(tx - 4, ty - 11, 8, 2);
      }

      if (torchFrames[fIdx]) {
        ctx.drawImage(torchFrames[fIdx], tx - 8, ty - 28);
      } else {
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(tx - 2, ty - 14, 4, 8);
      }
      if (lightingPass) {
        const flicker = Math.sin(time * 13 + t.x) * 4;
        lightingPass.addLight(tx, ty - 18, 86 + flicker, torchGlowColor, 0.82);
      }
    }
  }

  drawInteractables(ctx, room, assetLoader, camX, camY, lightingPass, time) {
    const env = assetLoader.env || {};

    // Puerta de salida (54x45 proporción exacta 6:5)
    if (room.door) {
      const dx = Math.round(room.door.x - camX);
      const dy = Math.round(room.door.y - camY);
      const unlocked = !room.locked;
      if (env.door) {
        ctx.save();
        if (!unlocked) ctx.globalAlpha = 0.54;
        ctx.drawImage(env.door, dx - 27, dy - 45, 54, 45);
        ctx.restore();
      } else {
        ctx.fillStyle = unlocked ? '#fbbf24' : '#475569';
        ctx.fillRect(dx - 16, dy - 42, 32, 42);
      }
      if (!unlocked) {
        // Sello rúnico carmesí bloqueando el paso hasta derrotar al guardián
        ctx.fillStyle = 'rgba(220, 38, 38, 0.76)';
        ctx.fillRect(dx - 13, dy - 31, 26, 2);
        ctx.fillRect(dx - 13, dy - 17, 26, 2);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(dx - 2, dy - 26, 4, 4);
      }
      if (lightingPass) {
        lightingPass.addLight(dx, dy - 22, unlocked ? 62 : 40, unlocked ? '#fbbf24' : '#ef4444', unlocked ? 0.68 : 0.45);
      }
    }

    // Puerta secundaria (desvío opcional de desafío / cámara del Minotauro)
    if (room.secondaryDoor) {
      const sdx = Math.round(room.secondaryDoor.x - camX);
      const sdy = Math.round(room.secondaryDoor.y - camY);
      const unlocked = !room.locked;
      if (env.door) {
        ctx.save();
        if (!unlocked) ctx.globalAlpha = 0.54;
        ctx.drawImage(env.door, sdx - 27, sdy - 45, 54, 45);
        ctx.restore();
      } else {
        ctx.fillStyle = unlocked ? '#f97316' : '#475569';
        ctx.fillRect(sdx - 16, sdy - 42, 32, 42);
      }
      // Halo carmesí/dorado distintivo para ruta opcional de riesgo
      ctx.fillStyle = unlocked ? 'rgba(249, 115, 22, 0.78)' : 'rgba(220, 38, 38, 0.76)';
      ctx.fillRect(sdx - 14, sdy - 48, 28, 3);
      if (lightingPass) {
        lightingPass.addLight(sdx, sdy - 24, unlocked ? 68 : 36, '#f97316', unlocked ? 0.76 : 0.42);
      }
    }

    // Portones y sellos Metroidvania (bloquean atajos o bóvedas hasta obtener llave/habilidad)
    for (const g of room.gates || []) {
      const col0 = typeof g.col === 'number' ? g.col : g.colStart;
      const col1 = typeof g.col === 'number' ? (g.colEnd ?? g.col) : g.colEnd;
      const row0 = typeof g.row === 'number' ? g.row : g.rowStart;
      const row1 = typeof g.row === 'number' ? (g.rowEnd ?? g.row) : g.rowEnd;
      const gx = Math.round(col0 * TILE_SIZE - camX);
      const gy = Math.round(row0 * TILE_SIZE - camY);
      const gw = Math.max(TILE_SIZE, (col1 - col0 + 1) * TILE_SIZE);
      const gh = Math.max(TILE_SIZE, (row1 - row0 + 1) * TILE_SIZE);
      const sealCol = g.color || '#e11d48';

      if (!g.open) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(gx + 1, gy, gw - 2, gh);
        ctx.fillStyle = '#475569';
        ctx.fillRect(gx + 3, gy, 3, gh);
        ctx.fillRect(gx + gw - 6, gy, 3, gh);
        ctx.fillStyle = sealCol;
        const pulseA = 0.65 + Math.sin(time * 6) * 0.25;
        ctx.save();
        ctx.globalAlpha = pulseA;
        ctx.fillRect(gx + 1, Math.round(gy + gh * 0.35), gw - 2, 2);
        ctx.fillRect(gx + 1, Math.round(gy + gh * 0.65), gw - 2, 2);
        ctx.fillRect(Math.round(gx + gw * 0.5 - 3), Math.round(gy + gh * 0.5 - 3), 6, 6);
        ctx.restore();
        if (lightingPass) lightingPass.addLight(gx + gw * 0.5, gy + gh * 0.5, 52, sealCol, 0.55);
      } else {
        ctx.fillStyle = 'rgba(100, 116, 139, 0.38)';
        ctx.fillRect(gx + 2, gy, gw - 4, 4);
      }
    }

    // Altares de Habilidad Clave / Objetos de Misión (Shrines)
    for (const sh of room.shrines || []) {
      const sx = Math.round(sh.x - camX);
      const sy = Math.round(sh.y - camY);
      const col = sh.kind === 'questItem' ? '#facc15' : '#38bdf8';
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(sx - 10, sy - 6, 20, 6);
      ctx.fillStyle = '#475569';
      ctx.fillRect(sx - 6, sy - 11, 12, 5);
      if (!sh.collected) {
        const bob = Math.round(Math.sin(time * 5 + sh.x) * 3);
        ctx.fillStyle = col;
        ctx.fillRect(sx - 4, sy - 23 + bob, 8, 8);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx - 2, sy - 21 + bob, 4, 4);
        if (lightingPass) lightingPass.addLight(sx, sy - 19 + bob, 60, col, 0.72);
      }
    }

    // Altares / Reclinatorios (Prie-Dieu estilo Blasphemous)
    for (const a of room.altars || []) {
      const ax = Math.round(a.x - camX);
      const ay = Math.round(a.y - camY);
      if (a.isPrieDieu) {
        const lit = !!(a.consecrated || room.isSafe);
        const pulse = Math.round(Math.sin(time * 6) * 2);
        // Grada de piedra y cojín carmesí del reclinatorio
        ctx.fillStyle = '#1c1917';
        ctx.fillRect(ax - 17, ay - 5, 34, 5);
        ctx.fillStyle = lit ? '#991b1b' : '#450a0a';
        ctx.fillRect(ax - 15, ay - 8, 12, 3);
        // Atril tallado y paño penitente
        ctx.fillStyle = '#292524';
        ctx.fillRect(ax - 3, ay - 19, 15, 14);
        ctx.fillStyle = '#57534e';
        ctx.fillRect(ax - 5, ay - 21, 18, 3);
        ctx.fillStyle = lit ? '#7f1d1d' : '#3f1d28';
        ctx.fillRect(ax + 1, ay - 18, 7, 11);
        ctx.fillStyle = lit ? '#fbbf24' : '#78716c';
        ctx.fillRect(ax + 3, ay - 16, 3, 2);
        // Cruz / relicario dorsal
        ctx.fillStyle = lit ? '#d97706' : '#57534e';
        ctx.fillRect(ax + 7, ay - 30, 3, 10);
        ctx.fillRect(ax + 4, ay - 27, 9, 2);
        // Cirios laterales y llama consagrada
        ctx.fillStyle = '#e7e5e4';
        ctx.fillRect(ax - 3, ay - 25, 2, 4);
        ctx.fillRect(ax + 10, ay - 24, 2, 3);
        if (lit) {
          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(ax - 4, ay - 29 - pulse, 4, 4 + pulse);
          ctx.fillRect(ax + 9, ay - 28 - pulse, 4, 4 + pulse);
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(ax - 3, ay - 28 - Math.max(0, pulse), 2, 2);
          ctx.fillRect(ax + 10, ay - 27 - Math.max(0, pulse), 2, 2);
          if (a.isActiveAnchor) {
            ctx.strokeStyle = `rgba(251, 191, 36, ${0.32 + Math.sin(time * 4) * 0.14})`;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(ax + 3, ay - 18, 17, 0, Math.PI * 2);
            ctx.stroke();
          }
          if (lightingPass) lightingPass.addLight(ax + 2, ay - 20, a.isActiveAnchor ? 108 : 88, '#f59e0b', a.isActiveAnchor ? 0.88 : 0.72);
        } else {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(ax - 3, ay - 27 - Math.max(0, pulse), 2, 2);
          if (lightingPass) lightingPass.addLight(ax + 2, ay - 18, 52, '#38bdf8', 0.34);
        }
        continue;
      }
      ctx.fillStyle = '#334155';
      ctx.fillRect(ax - 12, ay - 6, 24, 6);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(ax - 8, ay - 14, 16, 8);
      const col = a.kind === 'blood' ? '#ef4444' : (a.kind === 'pact' ? '#a855f7' : (a.used ? '#64748b' : '#f59e0b'));
      const pulse = Math.round(Math.sin(time * 7) * 2);
      ctx.fillStyle = col;
      ctx.fillRect(ax - 3, ay - 22 - pulse, 6, 8 + pulse);
      if (lightingPass) lightingPass.addLight(ax, ay - 18, 66, col, a.used ? 0.25 : 0.72);
    }

    // Cofres de Reliquias
    for (const c of room.chests || []) {
      const cx = Math.round(c.x - camX);
      const cy = Math.round(c.y - camY);
      ctx.fillStyle = '#451a03';
      ctx.fillRect(cx - 10, cy - 14, 20, 14);
      ctx.fillStyle = c.opened ? '#78350f' : '#fbbf24';
      ctx.fillRect(cx - 10, cy - 14, 20, 3);
      ctx.fillRect(cx - 2, cy - 11, 4, 4);
      if (!c.opened && lightingPass) lightingPass.addLight(cx, cy - 8, 42, '#fbbf24', 0.5);
    }

    // Obeliscos de Penitencia (Desafíos por oleadas)
    for (const tr of room.trials || []) {
      const tx = Math.round(tr.x - camX);
      const ty = Math.round(tr.y - camY);
      const pulse = Math.round(Math.sin(time * 5) * 2);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(tx - 8, ty - 6, 16, 6);
      ctx.fillStyle = '#334155';
      ctx.fillRect(tx - 5, ty - 28, 10, 22);
      ctx.fillStyle = '#475569';
      ctx.fillRect(tx - 3, ty - 33, 6, 5);
      const gemCol = tr.completed ? '#64748b' : (tr.active ? '#f97316' : '#e11d48');
      ctx.fillStyle = gemCol;
      ctx.fillRect(tx - 2, ty - 22 + (tr.completed ? 0 : Math.min(0, pulse)), 4, 9);
      if (!tr.completed && lightingPass) {
        lightingPass.addLight(tx, ty - 18, tr.active ? 86 : 64, gemCol, tr.active ? 0.85 : 0.62);
      }
    }

    // Urnas destructibles
    for (const u of room.urns || []) {
      if (u.broken) continue;
      const ux = Math.round(u.x - camX);
      const uy = Math.round(u.y - camY);
      ctx.fillStyle = '#7c2d12';
      ctx.fillRect(ux - 5, uy - 12, 10, 12);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(ux - 4, uy - 14, 8, 3);
    }

    // Almas / Orbes sueltos
    const dia = env.diamond || [];
    const dFrame = dia.length ? dia[Math.floor(time * 10) % dia.length] : null;
    for (const o of room.pickups || []) {
      const ox = Math.round(o.x - camX);
      const oy = Math.round(o.y - camY + Math.sin(time * 6 + o.x) * 2);
      if (o.kind === 'soul' && dFrame) {
        ctx.drawImage(dFrame, ox - 4, oy - 5);
      } else {
        ctx.fillStyle = o.kind === 'heal' ? '#ef4444' : '#38bdf8';
        ctx.fillRect(ox - 3, oy - 3, 6, 6);
      }
    }
  }
}
