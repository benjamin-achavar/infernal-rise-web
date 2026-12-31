export const DEFAULT_BINDINGS = {
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  jump: ['Space'],
  attack: ['KeyJ', 'KeyZ'],
  dash: ['ShiftLeft', 'ShiftRight', 'KeyK'],
  backdash: ['ControlLeft', 'ControlRight', 'KeyV'],
  parry: ['KeyL', 'KeyC'],
  arcane: ['KeyU', 'KeyX'],
  weaponArt: ['KeyG'],
  heal: ['KeyQ', 'KeyH'],
  interact: ['KeyE', 'KeyF'],
  swapWeapon: ['Tab', 'KeyR'],
  swapSubweapon: ['KeyT', 'BracketRight'],
  journal: ['KeyM'],
  map: ['KeyN'],
  pause: ['Escape', 'KeyP']
};

const BUFFERED_ACTIONS = ['jump', 'attack', 'dash', 'backdash', 'parry', 'arcane', 'weaponArt', 'heal', 'interact', 'swapWeapon', 'swapSubweapon'];

/**
 * Entrada unificada (teclado, ratón, mando Gamepad y botones táctiles) con buffer de comandos.
 */
export class InputManager {
  constructor(initialBindings = null) {
    this.bindings = this.cloneBindings(initialBindings || DEFAULT_BINDINGS);
    this.downCodes = new Set();
    this.pressedSincePoll = new Set();
    this.mouseButtons = new Set();
    this.mousePressedSincePoll = new Set();
    this.actionState = new Map();
    this.actionBuffers = new Map();
    this.touchState = new Map();
    this.gamepadIndex = null;
    this.lastDevice = 'keyboard';
    this.captureCallback = null;
    this.attached = false;

    for (const action of Object.keys(this.bindings)) {
      this.actionState.set(action, { held: false, justPressed: false, justReleased: false });
      this.actionBuffers.set(action, 0);
    }

    this._onKeyDown = (e) => this.handleKeyDown(e);
    this._onKeyUp = (e) => this.handleKeyUp(e);
    this._onMouseDown = (e) => this.handleMouseDown(e);
    this._onMouseUp = (e) => this.handleMouseUp(e);
    this._onContextMenu = (e) => e.preventDefault();
    this._onBlur = () => this.resetAll();
    this._onGamepadConnect = (e) => {
      this.gamepadIndex = e.gamepad.index;
      this.lastDevice = 'gamepad';
    };
  }

  cloneBindings(src) {
    const out = {};
    for (const [k, v] of Object.entries(DEFAULT_BINDINGS)) {
      out[k] = Array.isArray(src?.[k]) && src[k].length > 0 ? [...src[k]] : [...v];
    }
    return out;
  }

  attach(targetWindow = window, canvas = null) {
    if (this.attached || typeof targetWindow === 'undefined') return;
    this.attached = true;
    targetWindow.addEventListener('keydown', this._onKeyDown);
    targetWindow.addEventListener('keyup', this._onKeyUp);
    targetWindow.addEventListener('blur', this._onBlur);
    targetWindow.addEventListener('gamepadconnected', this._onGamepadConnect);
    if (canvas) {
      canvas.addEventListener('mousedown', this._onMouseDown);
      canvas.addEventListener('contextmenu', this._onContextMenu);
      targetWindow.addEventListener('mouseup', this._onMouseUp);
    }
  }

  detach(targetWindow = window, canvas = null) {
    if (!this.attached || typeof targetWindow === 'undefined') return;
    this.attached = false;
    targetWindow.removeEventListener('keydown', this._onKeyDown);
    targetWindow.removeEventListener('keyup', this._onKeyUp);
    targetWindow.removeEventListener('blur', this._onBlur);
    targetWindow.removeEventListener('gamepadconnected', this._onGamepadConnect);
    targetWindow.removeEventListener('mouseup', this._onMouseUp);
    if (canvas) {
      canvas.removeEventListener('mousedown', this._onMouseDown);
      canvas.removeEventListener('contextmenu', this._onContextMenu);
    }
  }

  resetAll() {
    this.downCodes.clear();
    this.pressedSincePoll.clear();
    this.mouseButtons.clear();
    this.mousePressedSincePoll.clear();
    this.touchState.clear();
    for (const st of this.actionState.values()) {
      st.held = false;
      st.justPressed = false;
      st.justReleased = false;
    }
    for (const k of this.actionBuffers.keys()) {
      this.actionBuffers.set(k, 0);
    }
  }

  waitForNextKey(callback) {
    this.captureCallback = callback;
  }

  cancelCapture() {
    this.captureCallback = null;
  }

  handleKeyDown(e) {
    if (this.captureCallback) {
      e.preventDefault();
      const cb = this.captureCallback;
      this.captureCallback = null;
      if (e.code !== 'Escape') cb(e.code);
      else cb(null);
      return;
    }
    this.lastDevice = 'keyboard';
    const tag = e.target?.tagName;
    const isFormControl = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (!isFormControl && ['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    this.downCodes.add(e.code);
    this.pressedSincePoll.add(e.code);
  }

  handleKeyUp(e) {
    this.downCodes.delete(e.code);
  }

  handleMouseDown(e) {
    if (e.button === 0) {
      this.mouseButtons.add('attack');
      this.mousePressedSincePoll.add('attack');
    }
    if (e.button === 2) {
      this.mouseButtons.add('arcane');
      this.mousePressedSincePoll.add('arcane');
    }
  }

  handleMouseUp(e) {
    if (e.button === 0) this.mouseButtons.delete('attack');
    if (e.button === 2) this.mouseButtons.delete('arcane');
  }

  setVirtualButton(action, isDown) {
    this.touchState.set(action, !!isDown);
  }

  /** Actualiza estados justPressed/held/justReleased y decae el buffer de acciones. */
  poll(dt) {
    const gp = this.readGamepad();
    for (const action of Object.keys(this.bindings)) {
      const prev = this.actionState.get(action);
      const codes = this.bindings[action] || [];
      let rawHeld = false;
      for (let i = 0; i < codes.length; i++) {
        if (this.downCodes.has(codes[i]) || this.pressedSincePoll.has(codes[i])) {
          rawHeld = true;
          break;
        }
      }
      if (!rawHeld && (this.mouseButtons.has(action) || this.mousePressedSincePoll.has(action))) rawHeld = true;
      if (!rawHeld && this.touchState.get(action)) rawHeld = true;
      if (!rawHeld && gp[action]) rawHeld = true;

      const justPressed = rawHeld && !prev.held;
      const justReleased = !rawHeld && prev.held;
      prev.held = rawHeld;
      prev.justPressed = justPressed;
      prev.justReleased = justReleased;

      let buf = this.actionBuffers.get(action) || 0;
      if (justPressed && BUFFERED_ACTIONS.includes(action)) {
        buf = 0.14; // 140 ms de buffer táctil
      } else if (buf > 0) {
        buf = Math.max(0, buf - dt);
      }
      this.actionBuffers.set(action, buf);
    }
    this.pressedSincePoll.clear();
    this.mousePressedSincePoll.clear();
  }

  readGamepad() {
    const out = {};
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return out;
    const pads = navigator.getGamepads();
    const gp = (this.gamepadIndex !== null ? pads[this.gamepadIndex] : pads[0]) || null;
    if (!gp || !gp.connected) return out;

    const axX = gp.axes[0] || 0;
    const axY = gp.axes[1] || 0;
    out.left = axX < -0.35 || gp.buttons[14]?.pressed;
    out.right = axX > 0.35 || gp.buttons[15]?.pressed;
    out.up = axY < -0.5 || gp.buttons[12]?.pressed;
    out.down = axY > 0.5 || gp.buttons[13]?.pressed;
    out.jump = !!gp.buttons[0]?.pressed;       // A / Cruz
    out.backdash = !!gp.buttons[1]?.pressed;   // B / Círculo
    out.attack = !!gp.buttons[2]?.pressed;     // X / Cuadrado
    out.interact = !!gp.buttons[3]?.pressed;   // Y / Triángulo (sin colisionar con Curar o Arriba)
    out.heal = !!gp.buttons[4]?.pressed;       // LB / L1
    out.dash = !!gp.buttons[5]?.pressed;       // RB / R1
    out.parry = !!gp.buttons[6]?.pressed;      // LT / L2
    out.arcane = !!gp.buttons[7]?.pressed;     // RT / R2
    out.map = !!gp.buttons[8]?.pressed;        // Select / Vista
    out.pause = !!gp.buttons[9]?.pressed;      // Start / Menú
    out.journal = !!gp.buttons[10]?.pressed;   // L3
    out.weaponArt = !!gp.buttons[11]?.pressed; // R3
    if (Object.values(out).some(Boolean)) this.lastDevice = 'gamepad';
    return out;
  }

  held(action) {
    return !!this.actionState.get(action)?.held;
  }

  justPressed(action) {
    return !!this.actionState.get(action)?.justPressed;
  }

  justReleased(action) {
    return !!this.actionState.get(action)?.justReleased;
  }

  hasBuffer(action) {
    return (this.actionBuffers.get(action) || 0) > 0;
  }

  consumeBuffer(action) {
    if ((this.actionBuffers.get(action) || 0) > 0) {
      this.actionBuffers.set(action, 0);
      return true;
    }
    return false;
  }

  getAxisX() {
    return (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0);
  }

  getAxisY() {
    return (this.held('down') ? 1 : 0) - (this.held('up') ? 1 : 0);
  }
}
