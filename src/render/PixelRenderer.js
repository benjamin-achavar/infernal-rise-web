export const LOGICAL_WIDTH = 640;
export const LOGICAL_HEIGHT = 360;

/**
 * Lienzo lógico fijo 640x360 (16:9 exacto, escalado limpio a 1280x720 / 1920x1080)
 * que impide mezcla de escalas vectoriales sobre el pixel art.
 */
export class PixelRenderer {
  constructor(displayCanvas) {
    this.displayCanvas = displayCanvas;
    this.displayCtx = displayCanvas.getContext('2d', { alpha: false });
    this.width = LOGICAL_WIDTH;
    this.height = LOGICAL_HEIGHT;

    this.sceneCanvas = document.createElement('canvas');
    this.sceneCanvas.width = this.width;
    this.sceneCanvas.height = this.height;
    this.sceneCtx = this.sceneCanvas.getContext('2d', { alpha: false });
    this.sceneCtx.imageSmoothingEnabled = false;

    this.flashColor = null;
    this.flashAlpha = 0;
    this.shakeTime = 0;
    this.shakeDuration = 0;
    this.shakeMagnitude = 0;
    this.shakeScale = 1.0;

    this.resize();
  }

  resize() {
    if (!this.displayCanvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = Math.max(320, Math.floor(window.innerWidth));
    const cssH = Math.max(180, Math.floor(window.innerHeight));
    const targetAspect = this.width / this.height;

    let viewW = cssW;
    let viewH = Math.round(viewW / targetAspect);
    if (viewH > cssH) {
      viewH = cssH;
      viewW = Math.round(viewH * targetAspect);
    }

    this.displayCanvas.style.width = `${viewW}px`;
    this.displayCanvas.style.height = `${viewH}px`;
    this.displayCanvas.width = Math.max(this.width, Math.round(viewW * dpr));
    this.displayCanvas.height = Math.max(this.height, Math.round(viewH * dpr));
    this.displayCtx.imageSmoothingEnabled = false;
  }

  addShake(magnitude, duration) {
    if (this.shakeScale <= 0) return;
    const scaled = magnitude * this.shakeScale;
    if (scaled >= this.shakeMagnitude || this.shakeTime <= 0) {
      this.shakeMagnitude = scaled;
      this.shakeDuration = Math.max(0.01, duration);
      this.shakeTime = this.shakeDuration;
    }
  }

  addFlash(color, alpha = 0.55) {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  updateEffects(dt) {
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
    }
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.8);
    }
  }

  getShakeOffset() {
    if (this.shakeTime <= 0) return { x: 0, y: 0 };
    const ratio = this.shakeTime / this.shakeDuration;
    const mag = this.shakeMagnitude * ratio;
    return {
      x: Math.round((Math.random() * 2 - 1) * mag),
      y: Math.round((Math.random() * 2 - 1) * mag)
    };
  }

  beginScene(clearColor = '#09060c') {
    const ctx = this.sceneCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = clearColor;
    ctx.fillRect(0, 0, this.width, this.height);
    return ctx;
  }

  present(lightingPass = null, enableLighting = true) {
    const sctx = this.sceneCtx;

    if (enableLighting && lightingPass) {
      lightingPass.compositeOnto(sctx);
    }

    if (this.flashAlpha > 0.01 && this.flashColor) {
      sctx.save();
      sctx.globalAlpha = Math.min(1, this.flashAlpha);
      sctx.fillStyle = this.flashColor;
      sctx.fillRect(0, 0, this.width, this.height);
      sctx.restore();
    }

    const dctx = this.displayCtx;
    dctx.setTransform(1, 0, 0, 1, 0, 0);
    dctx.imageSmoothingEnabled = false;
    dctx.clearRect(0, 0, this.displayCanvas.width, this.displayCanvas.height);
    dctx.drawImage(this.sceneCanvas, 0, 0, this.displayCanvas.width, this.displayCanvas.height);
  }
}
