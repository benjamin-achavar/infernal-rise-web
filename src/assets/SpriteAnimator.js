let flashCanvas = null;
let flashCtx = null;

function getTintedSilhouette(frame, w, h, color) {
  if (typeof document === 'undefined' || w <= 0 || h <= 0) return null;
  if (!flashCanvas) {
    flashCanvas = document.createElement('canvas');
    flashCtx = flashCanvas.getContext('2d');
  }
  if (!flashCtx) return null;
  if (flashCanvas.width < w) flashCanvas.width = w;
  if (flashCanvas.height < h) flashCanvas.height = h;

  flashCtx.globalCompositeOperation = 'source-over';
  flashCtx.clearRect(0, 0, w, h);
  flashCtx.imageSmoothingEnabled = false;
  flashCtx.drawImage(frame, 0, 0);
  flashCtx.globalCompositeOperation = 'source-in';
  flashCtx.fillStyle = color;
  flashCtx.fillRect(0, 0, w, h);
  flashCtx.globalCompositeOperation = 'source-over';
  return flashCanvas;
}

/**
 * Controla reproducción por frames de clips curados, flipping limpio por dirección nativa
 * y eventos exactos por fotograma (golpes, pasos, partículas).
 */
export class SpriteAnimator {
  constructor(clipMap) {
    this.clipMap = clipMap || {};
    this.currentName = null;
    this.timer = 0;
    this.frameIndex = 0;
    this.finished = false;
    this.eventsFired = new Set();
    this.frameEvents = {}; // clipName -> Map<frameIndex, fn>
  }

  onFrame(clipName, frameIndex, callback) {
    if (!this.frameEvents[clipName]) this.frameEvents[clipName] = new Map();
    this.frameEvents[clipName].set(frameIndex, callback);
  }

  play(name, restart = false) {
    if (!this.clipMap[name]) return;
    if (this.currentName === name && !restart) return;
    this.currentName = name;
    this.timer = 0;
    this.frameIndex = 0;
    this.finished = false;
    this.eventsFired.clear();
    this.fireFrameEvent(0);
  }

  fireFrameEvent(idx) {
    const map = this.frameEvents[this.currentName];
    if (!map) return;
    if (map.has(idx) && !this.eventsFired.has(idx)) {
      this.eventsFired.add(idx);
      map.get(idx)();
    }
  }

  update(dt, speedMult = 1) {
    const clip = this.clipMap[this.currentName];
    if (!clip || !clip.frames || clip.frames.length === 0) return;

    const frameDur = 1 / Math.max(1, clip.fps * speedMult);
    this.timer += dt;
    while (this.timer >= frameDur) {
      this.timer -= frameDur;
      if (this.frameIndex + 1 < clip.frames.length) {
        this.frameIndex++;
        this.fireFrameEvent(this.frameIndex);
      } else if (clip.loop) {
        this.frameIndex = 0;
        this.eventsFired.clear();
        this.fireFrameEvent(0);
      } else {
        this.finished = true;
        break;
      }
    }
  }

  /**
   * Dibuja el frame actual anclado exactamente en (footCenterX, feetY) en coordenadas de pantalla enteras.
   */
  draw(ctx, footCenterX, feetY, facing = 1, options = {}) {
    const clip = this.clipMap[this.currentName];
    if (!clip || !clip.frames || clip.frames.length === 0) return;

    const frame = clip.frames[Math.min(this.frameIndex, clip.frames.length - 1)];
    if (!frame) return;
    if (!Number.isFinite(footCenterX) || !Number.isFinite(feetY)) return;
    if (frame.complete === false || frame.naturalWidth === 0) return;

    const fw = frame.width || clip.fw || 0;
    const fh = frame.height || clip.fh || 0;
    if (fw <= 0 || fh <= 0) return;

    const rawScale = options.scale ?? clip.scale ?? 1;
    const scale = Number.isFinite(rawScale) && rawScale > 0 ? rawScale : 1;
    const flipX = (facing >= 0 ? 1 : -1) * (clip.nativeFacing || 1);

    ctx.save();
    if (Number.isFinite(options.alpha)) ctx.globalAlpha = Math.max(0, Math.min(1, options.alpha));
    ctx.translate(Math.round(footCenterX), Math.round(feetY));
    ctx.scale(flipX * scale, scale);
    ctx.drawImage(frame, -clip.anchorX, -clip.anchorY);

    if (options.flashColor) {
      const sil = getTintedSilhouette(frame, fw, fh, options.flashColor);
      if (sil) {
        const baseAlpha = Number.isFinite(options.alpha) ? options.alpha : 1;
        ctx.globalAlpha = Math.max(0, Math.min(1, baseAlpha * (options.flashAlpha ?? 0.72)));
        ctx.drawImage(sil, 0, 0, fw, fh, -clip.anchorX, -clip.anchorY, fw, fh);
      }
    }
    ctx.restore();
  }
}
