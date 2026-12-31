import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../render/PixelRenderer.js';

/**
 * Cámara 2D con lookahead direccional, seguimiento suave y ajuste estricto a límites de sala.
 */
export class Camera2D {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.peekOffsetY = 0;
  }

  snapTo(targetX, targetY, worldW, worldH) {
    this.peekOffsetY = 0;
    this.x = targetX - LOGICAL_WIDTH * 0.5;
    this.y = targetY - LOGICAL_HEIGHT * 0.55;
    this.clamp(worldW, worldH);
  }

  follow(targetX, targetY, facing, worldW, worldH, dt, peekY = 0, bossTarget = null) {
    let focusX = targetX + facing * 26;
    let focusY = targetY;
    if (bossTarget && !bossTarget.dead) {
      const bx = bossTarget.x + (bossTarget.w || 32) * 0.5;
      const by = bossTarget.y + (bossTarget.h || 40) * 0.5;
      focusX = targetX * 0.75 + bx * 0.25 + facing * 12;
      focusY = targetY * 0.8 + by * 0.2;
    }
    this.peekOffsetY += (peekY - this.peekOffsetY) * Math.min(1, dt * 6.5);
    const goalX = focusX - LOGICAL_WIDTH * 0.5;
    const goalY = focusY + this.peekOffsetY - LOGICAL_HEIGHT * 0.55;
    const lerp = Math.min(1, dt * 8.5);
    this.x += (goalX - this.x) * lerp;
    this.y += (goalY - this.y) * lerp;
    this.clamp(worldW, worldH);
  }

  clamp(worldW, worldH) {
    if (worldW <= LOGICAL_WIDTH) {
      this.x = (worldW - LOGICAL_WIDTH) * 0.5;
    } else {
      this.x = Math.max(0, Math.min(worldW - LOGICAL_WIDTH, this.x));
    }
    if (worldH <= LOGICAL_HEIGHT) {
      this.y = (worldH - LOGICAL_HEIGHT) * 0.5;
    } else {
      this.y = Math.max(0, Math.min(worldH - LOGICAL_HEIGHT, this.y));
    }
  }
}
