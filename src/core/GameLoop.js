/**
 * Bucle determinista a 60 Hz fijos para física/combate con renderizado fluido al refresco del monitor.
 * Incluye soporte nativo de hitstop (congelación de impacto) y cámara lenta breve para parries.
 */
export class GameLoop {
  /**
   * @param {(dt: number) => void} updateFn
   * @param {(alpha: number, realDt: number) => void} renderFn
   */
  constructor(updateFn, renderFn) {
    this.updateFn = updateFn;
    this.renderFn = renderFn;
    this.fixedDt = 1 / 60;
    this.maxFrameDt = 0.08;
    this.accumulator = 0;
    this.lastTime = 0;
    this.running = false;
    this.rafId = null;

    this.hitStopTimer = 0;
    this.timeScale = 1;
    this.timeScaleTimer = 0;
    this.elapsed = 0;
  }

  /** Congela brevemente la simulación manteniendo el render activo para sellar peso de impacto. */
  freeze(seconds) {
    this.hitStopTimer = Math.max(this.hitStopTimer, seconds);
  }

  /** Aplica dilatación temporal breve (ej. contraataque perfecto). */
  setSlowMo(scale, duration) {
    this.timeScale = scale;
    this.timeScaleTimer = Math.max(this.timeScaleTimer, duration);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    const tick = (now) => {
      if (!this.running) return;
      const realDt = Math.min(this.maxFrameDt, Math.max(0, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.step(realDt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  /** Permite ejecutar pasos manuales en pruebas headless. */
  step(realDt) {
    this.elapsed += realDt;

    if (this.timeScaleTimer > 0) {
      this.timeScaleTimer = Math.max(0, this.timeScaleTimer - realDt);
      if (this.timeScaleTimer === 0) this.timeScale = 1;
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - realDt);
      this.renderFn(0, realDt);
      return;
    }

    const scaledDt = realDt * this.timeScale;
    this.accumulator += scaledDt;
    let guard = 0;
    while (this.accumulator >= this.fixedDt && guard < 5) {
      this.updateFn(this.fixedDt);
      this.accumulator -= this.fixedDt;
      guard++;
    }
    this.renderFn(this.accumulator / this.fixedDt, realDt);
  }
}
