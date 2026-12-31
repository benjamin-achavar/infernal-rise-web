export const TILE_SIZE = 16;

export const TILE_TYPES = {
  AIR: 0,
  SOLID: 1,
  ONEWAY: 2,
  SPIKE: 3,
  LADDER: 4,
  CRUMBLE: 5,
  HAZARD: 6,
  BELL: 7,
  PHANTOM: 8,
  SECRET: 9,
  CANDLE: 10
};

/**
 * Grilla de colisión AABB 16x16 con plataformas one-way, escaleras, bloques quebradizos,
 * campanas rúnicas (plataformas fantasma), muros secretos rompibles y candelabros.
 */
export class TilePhysics {
  constructor(cols, rows, grid, room = null) {
    this.cols = cols;
    this.rows = rows;
    this.grid = grid; // Uint8Array[rows * cols]
    this.room = room;
    this.width = cols * TILE_SIZE;
    this.height = rows * TILE_SIZE;
    /** @type {Map<number, {state: 'idle'|'shaking'|'broken', timer: number, col: number, row: number}>} */
    this.crumbleStates = new Map();
    this.phantomTimer = 0;
    this.bellCooldowns = new Map();
    this.brokenSecrets = new Set();
    this.brokenCandles = new Set();

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r * cols + c] === TILE_TYPES.CRUMBLE) {
          this.crumbleStates.set(r * cols + c, { state: 'idle', timer: 0, col: c, row: r });
        }
      }
    }
  }

  /** Vincula metadatos de sala (salidas por borde y bloqueo de jefe) a la física de tiles. */
  setRoom(room) {
    this.room = room || null;
  }

  /** Devuelve la salida declarada en un borde (`left`/`right` por fila, `top`/`bottom` por columna) o null. */
  _matchExitFromList(exits, side, index) {
    if (!exits || !exits.length) return null;
    for (const ex of exits) {
      if (ex.side !== side) continue;
      if (side === 'left' || side === 'right') {
        if (index >= ex.rowStart && index <= ex.rowEnd) return ex;
      } else if (index >= ex.colStart && index <= ex.colEnd) {
        return ex;
      }
    }
    return null;
  }

  _getExitAtBorder(side, index) {
    return this._matchExitFromList(this.room?.exits, side, index);
  }

  /** Indica si la celda de borde forma parte de una salida sellada por la barrera de un jefe vivo. */
  _isLockedExitBorderCell(col, row) {
    if (!this.room?.locked || !this.room.exits?.length) return false;
    if (col === 0 && this._getExitAtBorder('left', row)) return true;
    if (col === this.cols - 1 && this._getExitAtBorder('right', row)) return true;
    if (row === 0 && this._getExitAtBorder('top', col)) return true;
    if (row === this.rows - 1 && this._getExitAtBorder('bottom', col)) return true;
    return false;
  }

  getTile(col, row) {
    if (col < 0) {
      const ex = this._getExitAtBorder('left', row);
      return (ex && !this.room?.locked) ? TILE_TYPES.AIR : TILE_TYPES.SOLID;
    }
    if (col >= this.cols) {
      const ex = this._getExitAtBorder('right', row);
      return (ex && !this.room?.locked) ? TILE_TYPES.AIR : TILE_TYPES.SOLID;
    }
    if (row < 0) {
      const ex = this._getExitAtBorder('top', col);
      if (ex && !this.room?.locked) {
        if (col >= 0 && col < this.cols && this.grid[col] === TILE_TYPES.LADDER) {
          return TILE_TYPES.LADDER;
        }
        return TILE_TYPES.AIR;
      }
      return TILE_TYPES.SOLID;
    }
    if (row >= this.rows) {
      return TILE_TYPES.AIR;
    }
    return this.grid[row * this.cols + col];
  }

  setTile(col, row, tileType) {
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return;
    this.grid[row * this.cols + col] = tileType;
  }

  isClosedGateTile(col, row) {
    const gates = this.room?.gates;
    if (!gates || !gates.length) return false;
    for (let i = 0; i < gates.length; i++) {
      const g = gates[i];
      if (!g || g.open) continue;
      if (typeof g.col === 'number' && col >= g.col && col <= (g.colEnd ?? g.col) && row >= g.rowStart && row <= g.rowEnd) {
        return true;
      }
      if (typeof g.row === 'number' && row >= g.row && row <= (g.rowEnd ?? g.row) && col >= g.colStart && col <= g.colEnd) {
        return true;
      }
    }
    return false;
  }

  /** Devuelve la puerta sellada más cercana al cuerpo si está dentro de un radio en píxeles. */
  getNearbyClosedGate(body, radiusPx = 42) {
    const gates = this.room?.gates;
    if (!gates || !gates.length || !body) return null;
    const bx = body.x + body.w * 0.5;
    const by = body.y + body.h * 0.5;
    let best = null;
    let bestDist = Infinity;
    for (const g of gates) {
      if (!g || g.open) continue;
      const gx0 = (typeof g.col === 'number' ? g.col : g.colStart) * TILE_SIZE;
      const gx1 = ((typeof g.col === 'number' ? (g.colEnd ?? g.col) : g.colEnd) + 1) * TILE_SIZE;
      const gy0 = (typeof g.row === 'number' ? g.row : g.rowStart) * TILE_SIZE;
      const gy1 = ((typeof g.row === 'number' ? (g.rowEnd ?? g.row) : g.rowEnd) + 1) * TILE_SIZE;
      const cx = Math.max(gx0, Math.min(bx, gx1));
      const cy = Math.max(gy0, Math.min(by, gy1));
      const d = Math.hypot(bx - cx, by - cy);
      if (d <= radiusPx && d < bestDist) {
        best = g;
        bestDist = d;
      }
    }
    return best;
  }

  isSolidTile(col, row, body = null) {
    if (this._isLockedExitBorderCell(col, row)) return true;
    if (this.isClosedGateTile(col, row)) return true;
    // Evita que enemigos/jefes/proyectiles sin bandera de cruce escapen por bordes abiertos de transición
    if ((body?.type || body?.bossId) && !body.canCrossExits && (col < 0 || col >= this.cols || row < 0 || row >= this.rows)) {
      return true;
    }
    const t = this.getTile(col, row);
    if (t === TILE_TYPES.SOLID) return true;
    if (t === TILE_TYPES.SECRET) {
      return !this.brokenSecrets.has(row * this.cols + col);
    }
    if (t === TILE_TYPES.CRUMBLE) {
      const st = this.crumbleStates.get(row * this.cols + col);
      return !st || st.state !== 'broken';
    }
    return false;
  }

  isSolidAtPixel(px, py) {
    const c = Math.floor(px / TILE_SIZE);
    const r = Math.floor(py / TILE_SIZE);
    return this.isSolidTile(c, r);
  }

  isLadderAtRect(x, y, w, h) {
    const cx = Math.floor((x + w * 0.5) / TILE_SIZE);
    const r0 = Math.floor((y + 4) / TILE_SIZE);
    const r1 = Math.floor((y + h - 2) / TILE_SIZE);
    for (let r = r0; r <= r1; r++) {
      if (this.getTile(cx, r) === TILE_TYPES.LADDER) return { col: cx, centerX: (cx + 0.5) * TILE_SIZE };
    }
    return null;
  }

  triggerCrumble(col, row) {
    const st = this.crumbleStates.get(row * this.cols + col);
    if (st && st.state === 'idle') {
      st.state = 'shaking';
      st.timer = 0.55;
    }
  }

  update(dt) {
    if (this.phantomTimer > 0) {
      this.phantomTimer = Math.max(0, this.phantomTimer - dt);
    }
    for (const [k, cd] of this.bellCooldowns.entries()) {
      const next = cd - dt;
      if (next <= 0) this.bellCooldowns.delete(k);
      else this.bellCooldowns.set(k, next);
    }
    for (const st of this.crumbleStates.values()) {
      if (st.state === 'shaking') {
        st.timer -= dt;
        if (st.timer <= 0) {
          st.state = 'broken';
          st.timer = 2.6;
        }
      } else if (st.state === 'broken') {
        st.timer -= dt;
        if (st.timer <= 0) {
          st.state = 'idle';
          st.timer = 0;
        }
      }
    }
  }

  forEachTileInRect(box, fn) {
    const c0 = Math.max(0, Math.floor(box.x / TILE_SIZE));
    const c1 = Math.min(this.cols - 1, Math.floor((box.x + box.w) / TILE_SIZE));
    const r0 = Math.max(0, Math.floor(box.y / TILE_SIZE));
    const r1 = Math.min(this.rows - 1, Math.floor((box.y + box.h) / TILE_SIZE));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        fn(c, r, this.getTile(c, r), r * this.cols + c);
      }
    }
  }

  ringBellsInRect(box, vfx = null) {
    let hitPos = null;
    let count = 0;
    this.forEachTileInRect(box, (c, r, t, idx) => {
      if (t !== TILE_TYPES.BELL || this.bellCooldowns.has(idx)) return;
      this.bellCooldowns.set(idx, 0.25);
      this.phantomTimer = 5.0;
      const bx = c * TILE_SIZE + 8;
      const by = r * TILE_SIZE + 8;
      if (vfx) {
        vfx.spawnSparks(bx, by, 14, '#fde047', 145);
        vfx.spawnShockwave?.(bx, by, 34, '#fbbf24');
      }
      count++;
      hitPos = { x: bx, y: by, count };
    });
    return hitPos;
  }

  revealSecretAtRect(box, vfx = null, room = null) {
    const seeds = [];
    this.forEachTileInRect(box, (c, r, t, idx) => {
      if (t === TILE_TYPES.SECRET && !this.brokenSecrets.has(idx)) {
        seeds.push([c, r]);
      }
    });
    if (seeds.length === 0) return 0;

    let brokenCount = 0;
    const queue = [...seeds];
    while (queue.length > 0 && brokenCount < 16) {
      const [c, r] = queue.shift();
      const idx = r * this.cols + c;
      if (c < 0 || c >= this.cols || r < 0 || r >= this.rows || this.brokenSecrets.has(idx)) continue;
      if (this.getTile(c, r) !== TILE_TYPES.SECRET) continue;
      this.brokenSecrets.add(idx);
      brokenCount++;
      const sx = c * TILE_SIZE + 8;
      const sy = r * TILE_SIZE + 8;
      if (vfx) {
        vfx.spawnDust(sx, sy, 6, '#94a3b8');
        vfx.spawnSparks(sx, sy, 6, '#fbbf24', 95);
      }
      if (room?.pickups && brokenCount === 1) {
        room.pickups.push({ x: sx, y: sy, vx: -25, vy: -95, kind: 'soul', value: 24 });
        room.pickups.push({ x: sx + 4, y: sy, vx: 25, vy: -110, kind: 'mana', value: 20 });
      }
      queue.push([c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]);
    }
    return brokenCount;
  }

  breakCandlesInRect(box, vfx = null, room = null) {
    let broken = 0;
    this.forEachTileInRect(box, (c, r, t, idx) => {
      if (t !== TILE_TYPES.CANDLE || this.brokenCandles.has(idx)) return;
      this.brokenCandles.add(idx);
      broken++;
      const cx = c * TILE_SIZE + 8;
      const cy = r * TILE_SIZE + 8;
      if (vfx) vfx.spawnSparks(cx, cy, 8, '#fb923c', 110);
      if (room?.pickups) {
        const roll = Math.random();
        const kind = roll < 0.45 ? 'mana' : roll < 0.85 ? 'soul' : 'heal';
        const value = kind === 'mana' ? 16 : kind === 'soul' ? 12 : 10;
        room.pickups.push({ x: cx, y: cy, vx: (Math.random() - 0.5) * 40, vy: -95, kind, value });
      }
    });
    return broken;
  }

  /** Detecta un borde sólido escalable a altura de manos/pecho cuando Kael cae o salta junto a un saliente. */
  findLedgeGrab(body, facing) {
    if (body.grounded || body.vy < -90 || body.vy > 240) return null;
    const edgeX = facing > 0 ? body.x + body.w + 2 : body.x - 2;
    const edgeCol = Math.floor(edgeX / TILE_SIZE);
    if (edgeCol <= 0 || edgeCol >= this.cols - 1) return null;
    const centerCol = Math.floor((body.x + body.w * 0.5) / TILE_SIZE);

    const rTop = Math.floor((body.y - 2) / TILE_SIZE);
    const rBot = Math.floor((body.y + 10) / TILE_SIZE);
    for (let r = rTop; r <= rBot; r++) {
      if (r <= 1 || r >= this.rows - 1) continue;
      if (this.getTile(edgeCol, r) !== TILE_TYPES.SOLID) continue;
      if (this.isSolidTile(edgeCol, r - 1) || this.isSolidTile(edgeCol, r - 2)) continue;
      if (this.isSolidTile(centerCol, r - 1) || this.isSolidTile(centerCol, r - 2)) continue;
      const topTile = this.getTile(edgeCol, r - 1);
      const centerTopTile = this.getTile(centerCol, r - 1);
      if (
        topTile === TILE_TYPES.SPIKE || topTile === TILE_TYPES.HAZARD ||
        centerTopTile === TILE_TYPES.SPIKE || centerTopTile === TILE_TYPES.HAZARD
      ) {
        continue;
      }
      const ledgeTopY = r * TILE_SIZE;
      if (body.y >= ledgeTopY - 8 && body.y <= ledgeTopY + 7) {
        const snapX = facing > 0 ? edgeCol * TILE_SIZE - body.w : (edgeCol + 1) * TILE_SIZE;
        return { col: edgeCol, row: r, ledgeTopY, snapX };
      }
    }
    return null;
  }

  /**
   * Mueve una entidad AABB contra la grilla 16x16 con sub-stepping anti-túnel y corner-correction vertical.
   * @param {{x:number, y:number, w:number, h:number, vx:number, vy:number, grounded:boolean, onWall:number, dropThroughTimer?:number}} body
   */
  moveAndCollide(body, dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const totalDx = (body.vx || 0) * dt;
    const totalDy = (body.vy || 0) * dt;
    const maxDisp = Math.max(Math.abs(totalDx), Math.abs(totalDy));
    const steps = Math.max(1, Math.min(8, Math.ceil(maxDisp / 7)));
    const subDt = dt / steps;

    for (let s = 0; s < steps; s++) {
      this._stepMoveAndCollide(body, subDt);
    }
  }

  _stepMoveAndCollide(body, dt) {
    const dropThrough = (body.dropThroughTimer || 0) > 0;
    const prevBottom = body.y + body.h;

    // 1. Eje X
    body.x += body.vx * dt;
    body.onWall = 0;

    const topRow = Math.floor((body.y + 2) / TILE_SIZE);
    const botRow = Math.floor((body.y + body.h - 2) / TILE_SIZE);

    if (body.vx > 0) {
      const rightCol = Math.floor((body.x + body.w) / TILE_SIZE);
      for (let r = topRow; r <= botRow; r++) {
        if (this.isSolidTile(rightCol, r, body)) {
          body.x = rightCol * TILE_SIZE - body.w - 0.01;
          body.vx = 0;
          body.onWall = 1;
          break;
        }
      }
    } else if (body.vx < 0) {
      const leftCol = Math.floor(body.x / TILE_SIZE);
      for (let r = topRow; r <= botRow; r++) {
        if (this.isSolidTile(leftCol, r, body)) {
          body.x = (leftCol + 1) * TILE_SIZE + 0.01;
          body.vx = 0;
          body.onWall = -1;
          break;
        }
      }
    }

    // 2. Eje Y
    body.y += body.vy * dt;
    body.grounded = false;

    const leftCol = Math.floor((body.x + 2) / TILE_SIZE);
    const rightCol = Math.floor((body.x + body.w - 2) / TILE_SIZE);

    if (body.vy >= 0) {
      const footRow = Math.floor((body.y + body.h) / TILE_SIZE);
      for (let c = leftCol; c <= rightCol; c++) {
        const t = this.getTile(c, footRow);
        if (this.isSolidTile(c, footRow, body)) {
          body.y = footRow * TILE_SIZE - body.h;
          body.vy = 0;
          body.grounded = true;
          if (t === TILE_TYPES.CRUMBLE) this.triggerCrumble(c, footRow);
          break;
        }
        const isTempPassable = t === TILE_TYPES.ONEWAY || (t === TILE_TYPES.PHANTOM && this.phantomTimer > 0);
        if (isTempPassable && !dropThrough) {
          const tileTop = footRow * TILE_SIZE;
          if (prevBottom <= tileTop + 5) {
            body.y = tileTop - body.h;
            body.vy = 0;
            body.grounded = true;
            break;
          }
        }
      }
    } else if (body.vy < 0) {
      const headRow = Math.floor(body.y / TILE_SIZE);
      let hitCols = [];
      for (let c = leftCol; c <= rightCol; c++) {
        if (this.isSolidTile(c, headRow, body)) {
          hitCols.push(c);
        }
      }
      if (hitCols.length > 0) {
        // Corner-correction: si solo roza un borde por <= 5px con el lado adyacente libre, deslizar suave
        let corrected = false;
        if (hitCols.length === 1) {
          const hc = hitCols[0];
          const tileLeft = hc * TILE_SIZE;
          const tileRight = (hc + 1) * TILE_SIZE;
          const nudgeTol = 5;
          if (hc === leftCol && !this.isSolidTile(hc + 1, headRow, body)) {
            const overlap = tileRight - (body.x + 2);
            if (overlap > 0 && overlap <= nudgeTol && !this.isSolidAtPixel(tileRight + body.w - 1, body.y + 4)) {
              body.x = tileRight + 0.1;
              corrected = true;
            }
          } else if (hc === rightCol && !this.isSolidTile(hc - 1, headRow, body)) {
            const overlap = (body.x + body.w - 2) - tileLeft;
            if (overlap > 0 && overlap <= nudgeTol && !this.isSolidAtPixel(tileLeft - body.w + 1, body.y + 4)) {
              body.x = tileLeft - body.w - 0.1;
              corrected = true;
            }
          }
        }
        if (!corrected) {
          body.y = (headRow + 1) * TILE_SIZE + 0.01;
          body.vy = 0;
        }
      }
    }

    // Comprobar pared lateral en tercio superior, medio e inferior aunque vx=0
    if (body.onWall === 0) {
      const rTop = Math.floor((body.y + 4) / TILE_SIZE);
      const rMid = Math.floor((body.y + body.h * 0.5) / TILE_SIZE);
      const rBot = Math.floor((body.y + body.h - 4) / TILE_SIZE);
      const rightProbeCol = Math.floor((body.x + body.w + 1.5) / TILE_SIZE);
      const leftProbeCol = Math.floor((body.x - 1.5) / TILE_SIZE);
      if (this.isSolidTile(rightProbeCol, rMid, body) || this.isSolidTile(rightProbeCol, rTop, body) || this.isSolidTile(rightProbeCol, rBot, body)) {
        body.onWall = 1;
      } else if (this.isSolidTile(leftProbeCol, rMid, body) || this.isSolidTile(leftProbeCol, rTop, body) || this.isSolidTile(leftProbeCol, rBot, body)) {
        body.onWall = -1;
      }
    }
  }

  /**
   * Comprueba si el jugador cruzó una salida abierta en el borde de la sala.
   * @param {{x:number,y:number,w:number,h:number}} body
   * @param {object|null} room
   */
  checkEdgeExit(body, room = this.room) {
    if (!body || !room || room.locked || !Array.isArray(room.exits) || room.exits.length === 0) {
      return null;
    }
    const centerCol = Math.floor((body.x + body.w * 0.5) / TILE_SIZE);
    const midRow = Math.floor((body.y + body.h * 0.5) / TILE_SIZE);

    if (body.x <= 3) {
      const ex = this._matchExitFromList(room.exits, 'left', midRow);
      if (ex) return ex;
    }
    if (body.x + body.w >= this.width - 3) {
      const ex = this._matchExitFromList(room.exits, 'right', midRow);
      if (ex) return ex;
    }
    if (body.y <= 2) {
      const ex = this._matchExitFromList(room.exits, 'top', centerCol);
      if (ex) return ex;
    }
    if (body.y + body.h >= this.height - 2) {
      const ex = this._matchExitFromList(room.exits, 'bottom', centerCol);
      if (ex) return ex;
    }
    return null;
  }

  /** Comprueba si una celda es atravesable hacia abajo (one-way o fantasma activo). */
  _isDroppableTile(c, r) {
    const t = this.getTile(c, r);
    return t === TILE_TYPES.ONEWAY || (t === TILE_TYPES.PHANTOM && this.phantomTimer > 0);
  }

  /**
   * Calcula una posición X segura dentro del tramo one-way más cercano cuando el borde
   * del jugador roza un bloque sólido '#' junto a una escotilla (ej. `#====#`).
   */
  getDropThroughNudgeX(body, footRow = Math.floor((body.y + body.h + 1) / TILE_SIZE)) {
    const minCol = Math.floor((body.x - 4) / TILE_SIZE);
    const maxCol = Math.floor((body.x + body.w + 4) / TILE_SIZE);
    const bodyTopRow = Math.floor((body.y + 1) / TILE_SIZE);
    const bodyBotRow = Math.floor((body.y + body.h - 1) / TILE_SIZE);
    let bestX = null;
    let bestDist = Infinity;

    let c = minCol;
    while (c <= maxCol) {
      if (!this._isDroppableTile(c, footRow)) {
        c++;
        continue;
      }
      let spanStart = c;
      let spanEnd = c;
      while (spanStart > 0 && (this._isDroppableTile(spanStart - 1, footRow) || !this.isSolidTile(spanStart - 1, footRow))) {
        if (!this._isDroppableTile(spanStart - 1, footRow)) break;
        spanStart--;
      }
      while (spanEnd + 1 < this.cols && this._isDroppableTile(spanEnd + 1, footRow)) {
        spanEnd++;
      }
      const leftPx = spanStart * TILE_SIZE + 0.5;
      const rightPx = (spanEnd + 1) * TILE_SIZE - body.w - 0.5;
      if (rightPx < leftPx) {
        c = spanEnd + 1;
        continue;
      }

      const candidateX = Math.max(leftPx, Math.min(rightPx, body.x));
      const dist = Math.abs(candidateX - body.x);
      if (dist > 14 || dist >= bestDist) {
        c = spanEnd + 1;
        continue;
      }

      // Verificar que no choque lateralmente contra paredes en el cuerpo ni quede sólido bajo los pies
      const candLeftCol = Math.floor((candidateX + 0.5) / TILE_SIZE);
      const candRightCol = Math.floor((candidateX + body.w - 0.5) / TILE_SIZE);
      let blocked = false;
      for (let tc = candLeftCol; tc <= candRightCol; tc++) {
        if (this.isSolidTile(tc, footRow)) { blocked = true; break; }
        for (let tr = bodyTopRow; tr <= bodyBotRow; tr++) {
          if (this.isSolidTile(tc, tr)) { blocked = true; break; }
        }
        if (blocked) break;
      }
      if (!blocked) {
        bestDist = dist;
        bestX = candidateX;
      }
      c = spanEnd + 1;
    }
    return bestX;
  }

  /** Comprueba si una entidad está posada sobre una plataforma one-way o escotilla atravesable. */
  isStandingOnOneWay(body) {
    const leftCol = Math.floor((body.x + 2) / TILE_SIZE);
    const rightCol = Math.floor((body.x + body.w - 2) / TILE_SIZE);
    const centerCol = Math.floor((body.x + body.w * 0.5) / TILE_SIZE);
    const footRow = Math.floor((body.y + body.h + 1) / TILE_SIZE);
    let hasOneWay = false;
    let hasSolid = false;
    for (let c = leftCol; c <= rightCol; c++) {
      if (this.isSolidTile(c, footRow)) hasSolid = true;
      if (this._isDroppableTile(c, footRow)) hasOneWay = true;
    }
    if (!hasSolid) return hasOneWay;
    if (!hasOneWay && footRow !== this.rows - 1) return false;
    if (this._isDroppableTile(centerCol, footRow) || footRow === this.rows - 1) {
      return this.getDropThroughNudgeX(body, footRow) !== null;
    }
    return false;
  }

  /** Comprueba si ambas esquinas inferiores descansan sobre soporte estable (no quebradizo ni peligroso). */
  hasStableFootHold(x, y, w, h) {
    const footRow = Math.floor((y + h + 1) / TILE_SIZE);
    const cLeft = Math.floor((x + 2) / TILE_SIZE);
    const cRight = Math.floor((x + w - 2) / TILE_SIZE);
    for (let c = cLeft; c <= cRight; c++) {
      const t = this.getTile(c, footRow);
      if (t !== TILE_TYPES.SOLID && t !== TILE_TYPES.ONEWAY) return false;
    }
    return true;
  }

  /** Detecta daño ambiental (pinchos o lava) usando hitbox indulgente. */
  checkHazardAt(x, y, w, h) {
    const padX = 3;
    const padY = 4;
    const c0 = Math.floor((x + padX) / TILE_SIZE);
    const c1 = Math.floor((x + w - padX) / TILE_SIZE);
    const r0 = Math.floor((y + padY) / TILE_SIZE);
    const r1 = Math.floor((y + h - 2) / TILE_SIZE);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const t = this.getTile(c, r);
        if (t === TILE_TYPES.HAZARD) return 'lava';
        if (t === TILE_TYPES.SPIKE) {
          // Solo daña en la mitad inferior del tile de pincho
          if (y + h >= r * TILE_SIZE + 7) return 'spike';
        }
      }
    }
    return null;
  }

  /** Raycast sencillo de línea de visión entre dos puntos (para enemigos a distancia). */
  hasLineOfSight(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    const steps = Math.max(2, Math.ceil(dist / 8));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.isSolidAtPixel(x1 + dx * t, y1 + dy * t)) return false;
    }
    return true;
  }
}
