import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './PixelRenderer.js';

/**
 * Pase dedicado de iluminación 2D separado del raster pixel-art:
 * mantiene píxeles nítidos en los sprites mientras baña las cámaras con oscuridad ambiental,
 * antorchas cálidas, destellos arcanos y rayos de penumbra.
 */
export class LightingPass {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = LOGICAL_WIDTH;
    this.canvas.height = LOGICAL_HEIGHT;
    this.ctx = this.canvas.getContext('2d');

    this.glowCanvas = document.createElement('canvas');
    this.glowCanvas.width = LOGICAL_WIDTH;
    this.glowCanvas.height = LOGICAL_HEIGHT;
    this.glowCtx = this.glowCanvas.getContext('2d');

    this.lights = [];
    this.ambientColor = 'rgba(12, 8, 22, 0.58)';
  }

  begin(ambientColor) {
    this.ambientColor = ambientColor || 'rgba(12, 8, 22, 0.58)';
    this.lights.length = 0;
  }

  /** @param {number} x @param {number} y @param {number} radius @param {string} color @param {number} [intensity] */
  addLight(x, y, radius, color = '#ff9248', intensity = 0.75) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(radius) || !Number.isFinite(intensity)) {
      return;
    }
    if (radius <= 1 || intensity <= 0.01) return;
    if (x + radius < -16 || x - radius > LOGICAL_WIDTH + 16 || y + radius < -16 || y - radius > LOGICAL_HEIGHT + 16) {
      return;
    }
    this.lights.push({
      x: Math.round(x),
      y: Math.round(y),
      radius: Math.max(2, radius),
      color,
      intensity: Math.max(0.01, Math.min(1, intensity))
    });
  }

  compositeOnto(targetCtx) {
    const lctx = this.ctx;
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    lctx.fillStyle = this.ambientColor;
    lctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    const gctx = this.glowCtx;
    gctx.globalCompositeOperation = 'source-over';
    gctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Recortar oscuridad allí donde hay fuentes de luz
    lctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i];
      const cutGrad = lctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.radius);
      cutGrad.addColorStop(0, `rgba(0, 0, 0, ${Math.min(1, l.intensity * 1.1)})`);
      cutGrad.addColorStop(0.55, `rgba(0, 0, 0, ${Math.min(1, l.intensity * 0.55)})`);
      cutGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      lctx.fillStyle = cutGrad;
      lctx.fillRect(l.x - l.radius, l.y - l.radius, l.radius * 2, l.radius * 2);

      // Halo de color aditivo suave
      const glowRadius = l.radius * 0.85;
      const glowGrad = gctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, glowRadius);
      glowGrad.addColorStop(0, l.color);
      glowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      gctx.globalAlpha = Math.min(0.32, l.intensity * 0.28);
      gctx.fillStyle = glowGrad;
      gctx.fillRect(l.x - glowRadius, l.y - glowRadius, glowRadius * 2, glowRadius * 2);
    }
    gctx.globalAlpha = 1;

    targetCtx.save();
    targetCtx.globalCompositeOperation = 'source-over';
    targetCtx.drawImage(this.canvas, 0, 0);
    targetCtx.globalCompositeOperation = 'lighter';
    targetCtx.drawImage(this.glowCanvas, 0, 0);
    targetCtx.restore();
  }
}
