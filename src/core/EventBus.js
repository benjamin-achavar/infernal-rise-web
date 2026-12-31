/**
 * Desacopla sistemas (combate, audio, VFX, HUD y progresión) sin dependencias circulares.
 */
export class EventBus {
  constructor() {
    /** @type {Map<string, Set<Function>>} */
    this.listeners = new Map();
  }

  /** @param {string} event @param {Function} handler @returns {() => void} */
  on(event, handler) {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler);
    return () => set.delete(handler);
  }

  /** @param {string} event @param {any} [payload] */
  emit(event, payload) {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;
    for (const handler of [...set]) {
      handler(payload);
    }
  }

  clear() {
    this.listeners.clear();
  }
}
