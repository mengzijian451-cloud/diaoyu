(() => {
  'use strict';

  const actions = { KeyF: 'cast', KeyE: 'equipment', KeyH: 'bait', KeyR: 'cycle-bait', Home: 'reset',
    KeyQ: 'retrieve', KeyG: 'drop-rod', KeyC: 'rest', KeyM: 'view' };
  const trackKeys = ['ShiftLeft', 'ShiftRight'];
  const reelKeys = ['PageUp', 'PageDown'];
  const linePhases = new Set(['waiting', 'bite', 'fight']);
  const rodPhases = new Set(['ready', ...linePhases]);
  const controlKeys = new Set([
    'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyI', 'KeyJ', 'KeyK', 'KeyL', 'KeyZ',
    ...trackKeys, ...reelKeys,
    ...Object.keys(actions),
  ]);
  const gamepadActions = [[3, 'net'], [2, 'equipment'], [0, 'cast'], [1, 'retrieve'], [5, 'rest'], [8, 'view'], [11, 'bait']];
  const dragActions = [[14, -0.05], [15, 0.05]];
  const centered = { x: 0, y: 0 };
  const idleInput = { moveX: 0, moveY: 0, reel: 0, brace: false, dive: false, track: false, focusCast: false, holdCamera: false,
    rodX: 0, rodY: 0, lookX: 0, lookY: 0, rodManipulating: false };
  const idleGamepad = { move: centered, rod: centered, reel: 0, brace: false, dive: false, rodHeld: false, track: false };
  const stickDeadzone = 0.18;
  const rodRadiansPerSecond = 2.8;
  const mouseYawPerPixel = 0.0058;
  const mousePitchPerPixel = 0.0046;
  const mouseLookPerPixel = 0.0039;
  const lookRadiansPerSecond = 2.35;
  const aimUnitsPerSecond = 330;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function direction(left, right) {
    return Number(right) - Number(left);
  }

  function normalized(x, y) {
    const magnitude = Math.max(1, Math.hypot(x, y));
    return { x: x / magnitude, y: y / magnitude };
  }

  function stick(x = 0, y = 0) {
    const magnitude = Math.hypot(x, y);
    if (magnitude <= stickDeadzone) return centered;
    const scaled = (Math.min(1, magnitude) - stickDeadzone) / (1 - stickDeadzone);
    return { x: scaled * x / magnitude, y: scaled * y / magnitude };
  }

  function isActive(vector) {
    return vector.x !== 0 || vector.y !== 0;
  }

  class Input {
    constructor(canvas, { onAction, getPhase, world, getAimOrigin, screenToWorld, getView = () => 'map',
      canInteract = () => true, mouseSurface = canvas }) {
      this.canvas = canvas;
      this.world = world;
      this.onAction = onAction;
      this.getPhase = getPhase;
      this.getAimOrigin = getAimOrigin;
      this.screenToWorld = screenToWorld;
      this.getView = getView;
      this.canInteract = canInteract;
      this.worldAim = null;
      this.mouseAim = null;
      this.device = 'keyboard';
      this.keys = new Set();
      this.mouseAnchor = null;
      this.mouseRodX = 0;
      this.mouseRodY = 0;
      this.mouseLookX = 0;
      this.mouseLookY = 0;
      this.pointerButtons = 0;
      this.mouseCapture = null;
      this.pointerNeedsNeutral = false;
      this.gamepadCastAt = null;
      this.pointerRequested = false;
      this.pointerExitRequested = false;
      this.hadPointerLock = false;
      this.gamepadIndex = null;
      this.gamepadHeld = new Set();
      this.gamepadBraceHeld = false;
      this.gamepadRodHeld = false;
      this.gamepadNeedsNeutral = false;
      this.gamepadUnavailable = false;
      this.options = { sensitivity: 1, invertY: false, toggleBrace: false, vibration: true };
      this.actuator = null;
      this.lastRumbleAt = -Infinity;
      this.rumbleEndAt = -Infinity;
      this.feedbackMode = null;
      this.braceLatched = false;
      this.suspended = false;

      window.addEventListener('keydown', event => this.keyDown(event));
      window.addEventListener('keyup', event => this.keys.delete(event.code));
      window.addEventListener('blur', () => {
        this.suspended = true;
        this.releasePointer();
      });
      window.addEventListener('focus', () => this.resume());
      window.addEventListener('resize', () => { this.mouseAnchor = null; });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.releasePointer();
      });
      document.addEventListener('pointerlockchange', () => this.pointerLockChanged());
      document.addEventListener('pointerlockerror', () => { this.pointerRequested = false; });
      canvas.addEventListener('focusout', () => this.releasePointer());
      canvas.addEventListener('pointerenter', event => {
        if (event.pointerType !== 'touch' && this.enabled && !this.pointerNeedsNeutral) {
          this.mouseAnchor = this.pointerAnchor(event, this.canvas.getBoundingClientRect());
        }
      });
      canvas.addEventListener('pointerleave', () => {
        if (this.locked) return;
        this.aim = this.aim;
        this.mouseAnchor = null;
        this.pointerButtons = 0;
      });
      canvas.addEventListener('pointercancel', () => this.clearPointer());
      canvas.addEventListener('pointerdown', event => this.pointerDown(event));
      mouseSurface.addEventListener('mousedown', event => this.mouseDown(event));
      window.addEventListener('pointerup', event => this.pointerUp(event));
      window.addEventListener('mouseup', event => this.pointerUp(event));
      canvas.addEventListener('pointermove', event => this.pointerMove(event));
      canvas.addEventListener('wheel', event => this.wheel(event), { passive: false });
      mouseSurface.addEventListener('contextmenu', event => event.preventDefault());
    }

    get locked() {
      return document.pointerLockElement === this.canvas;
    }

    get enabled() {
      return !this.suspended && !document.hidden && this.canInteract();
    }

    get rodControl() {
      const phase = this.getPhase();
      return this.getView() === 'first' && rodPhases.has(phase)
        && (Boolean(this.pointerButtons & 1) || this.gamepadRodHeld
          || ['KeyI', 'KeyJ', 'KeyK', 'KeyL'].some(key => this.keys.has(key)));
    }

    pointerLockChanged() {
      this.pointerRequested = false;
      const locked = this.locked;
      const cancelled = this.pointerExitRequested;
      this.pointerExitRequested = false;
      if (locked && (cancelled || this.getView() !== 'first' || !this.enabled)) {
        this.releasePointer();
        return;
      }
      if (this.hadPointerLock && !locked) this.clear();
      else this.clearPointer();
      this.hadPointerLock = locked;
    }

    clearPointer() {
      const capture = this.mouseCapture;
      this.mouseCapture = null;
      if (capture !== null && this.canvas.hasPointerCapture?.(capture)) this.canvas.releasePointerCapture(capture);
      this.mouseAnchor = null;
      this.pointerButtons = 0;
      this.mouseRodX = 0;
      this.mouseRodY = 0;
      this.mouseLookX = 0;
      this.mouseLookY = 0;
    }

    releasePointer() {
      this.clear();
      if (this.pointerRequested) this.pointerExitRequested = true;
      if (this.locked) document.exitPointerLock?.();
    }

    pointerDown(event) {
      if (event.pointerType === 'touch' || !this.enabled) return;
      this.pointerNeedsNeutral = false;
      if (event.button === 0) {
        this.canvas.focus({ preventScroll: true });
        this.mouseLookX = 0;
        this.mouseLookY = 0;
        if (this.getView() === 'first' && !this.locked && event.isTrusted !== false && Number.isFinite(event.pointerId)
          && this.canvas.setPointerCapture) {
          this.canvas.setPointerCapture(event.pointerId);
          this.mouseCapture = event.pointerId;
        }
      }
      this.pointerButtons = event.buttons;
      this.device = 'keyboard';
      if (this.getView() !== 'first' || event.button !== 0) return;
      this.mouseAnchor = this.pointerAnchor(event, this.canvas.getBoundingClientRect());
    }

    togglePointerLock() {
      if (this.locked) {
        this.releasePointer();
        return;
      }
      if (this.getView() !== 'first' || !this.enabled || this.pointerRequested || !this.canvas.requestPointerLock) return;
      this.canvas.focus({ preventScroll: true });
      this.pointerRequested = true;
      this.pointerExitRequested = false;
      try {
        this.canvas.requestPointerLock()?.catch(() => { this.pointerRequested = false; });
      } catch {
        this.pointerRequested = false;
      }
    }

    pointerUp(event) {
      if (event.pointerType === 'touch' || !this.enabled || this.pointerNeedsNeutral) return;
      if (event.pointerId === this.mouseCapture) this.mouseCapture = null;
      const releasedRod = Boolean(this.pointerButtons & 1) && !(event.buttons & 1);
      this.pointerButtons = event.buttons;
      if (releasedRod && !this.locked && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
        this.mouseAnchor = this.pointerAnchor(event, this.canvas.getBoundingClientRect());
      }
    }

    mouseDown(event) {
      if (!this.enabled) return;
      if (this.getView() === 'first' && event.target === this.canvas && (event.button === 0 || event.button === 1)) {
        this.pointerButtons = event.buttons;
        this.mouseLookX = 0;
        this.mouseLookY = 0;
        if (!this.locked) this.mouseAnchor = this.pointerAnchor(event, this.canvas.getBoundingClientRect());
        if (event.button === 1) event.preventDefault();
      }
      if (event.button !== 2) return;
      event.preventDefault();
      this.device = 'keyboard';
      this.onAction('net');
    }

    wheel(event) {
      if (this.getView() !== 'first' || !this.enabled || event.ctrlKey || event.metaKey || event.altKey) return;
      const delta = event.deltaY || (event.shiftKey ? event.deltaX : 0);
      if (!Number.isFinite(delta) || delta === 0) return;
      const phase = this.getPhase();
      const canReel = linePhases.has(phase);
      const adjustDrag = event.shiftKey || trackKeys.some(key => this.keys.has(key));
      if (!canReel && (!adjustDrag || phase !== 'ready')) return;
      event.preventDefault();
      this.device = 'keyboard';
      const modeScale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1;
      const steps = clamp(Math.abs(delta) * modeScale / 100, 0.10, 2.4);
      if (adjustDrag) this.onAction('drag', { amount: Math.sign(delta) * 0.05 });
      else this.onAction('line', { amount: -Math.sign(delta) * steps * 8 });
    }

    get aim() {
      if (!this.mouseAim) return this.worldAim;
      return this.projectAim(this.mouseAim, this.canvas.getBoundingClientRect()) ?? this.worldAim;
    }

    set aim(point) {
      this.worldAim = point;
      this.mouseAim = null;
    }

    setOptions({ sensitivity, invertY, toggleBrace, vibration } = {}) {
      if (Number.isFinite(sensitivity)) this.options.sensitivity = clamp(sensitivity, 0.35, 2.2);
      if (typeof invertY === 'boolean') this.options.invertY = invertY;
      if (typeof toggleBrace === 'boolean' && toggleBrace !== this.options.toggleBrace) {
        this.options.toggleBrace = toggleBrace;
        this.braceLatched = false;
        this.keys.delete('Space');
        this.gamepadNeedsNeutral = this.gamepadIndex !== null;
      }
      if (typeof vibration === 'boolean') {
        this.options.vibration = vibration;
        if (!vibration) this.stopFeedback();
      }
    }

    pointerAnchor(event, bounds) {
      return { x: event.clientX, y: event.clientY, left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height };
    }

    projectAim(point, bounds) {
      if (bounds.width === 0 || bounds.height === 0) return null;
      const u = (point.x - bounds.left) / bounds.width;
      const v = (point.y - bounds.top) / bounds.height;
      if (u < 0 || v < 0 || u > 1 || v > 1) return null;
      return this.screenToWorld?.(u, v) ?? { x: u * this.world.width, y: v * this.world.height };
    }

    pointerMove(event) {
      if (event.pointerType === 'touch' || !this.enabled) return;
      if (this.pointerNeedsNeutral) {
        if (event.buttons) return;
        this.pointerNeedsNeutral = false;
        this.mouseAnchor = null;
      }
      const bounds = this.canvas.getBoundingClientRect();
      if (bounds.width === 0 || bounds.height === 0) return;
      const point = this.pointerAnchor(event, bounds);
      const previous = this.mouseAnchor;
      this.mouseAnchor = point;
      this.pointerButtons = event.buttons;

      const phase = this.getPhase();
      const continuous = previous && !['left', 'top', 'width', 'height'].some(key => Math.abs(point[key] - previous[key]) > 0.25);
      if (this.getView() === 'first') {
        const locked = this.locked;
        if (!locked && (!continuous || point.x < bounds.left || point.x > bounds.left + bounds.width
          || point.y < bounds.top || point.y > bounds.top + bounds.height)) return;
        const dx = locked ? event.movementX : point.x - previous.x;
        const dy = locked ? -event.movementY : previous.y - point.y;
        if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
        this.device = 'keyboard';
        if (event.buttons & 1) {
          if (rodPhases.has(phase)) {
            this.mouseRodX += dx * mouseYawPerPixel;
            this.mouseRodY += dy * mousePitchPerPixel;
          }
        } else if (!event.buttons) {
          this.mouseLookX += dx * mouseLookPerPixel;
          this.mouseLookY += dy * mouseLookPerPixel;
        }
        return;
      }

      this.device = 'keyboard';
      if (phase === 'ready') {
        this.mouseAim = point;
        this.worldAim = this.projectAim(point, bounds) ?? this.worldAim;
      }
      if (!continuous || (phase !== 'bite' && phase !== 'fight')) return;

      this.mouseRodX += (point.x - previous.x) * mouseYawPerPixel;
      this.mouseRodY += (previous.y - point.y) * mousePitchPerPixel;
    }

    keyDown(event) {
      if (event.code === 'Escape' && (this.locked || this.pointerRequested || this.gamepadCastAt !== null)) {
        event.preventDefault();
        this.releasePointer();
        return;
      }
      if (!controlKeys.has(event.code) || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (!this.enabled) return;
      if (reelKeys.includes(event.code) && this.getView() !== 'first') return;
      if (event.target !== this.canvas && event.target?.closest?.(
        'button, a[href], input, select, textarea, summary, [contenteditable], [role="button"], [role="slider"], [role="dialog"]',
      )) return;

      event.preventDefault();
      if (event.repeat) return;
      this.device = 'keyboard';
      this.keys.add(event.code);
      if (event.code === 'Space' && this.options.toggleBrace) this.braceLatched = !this.braceLatched;
      const action = actions[event.code];
      if (action === 'cast') this.gamepadCastAt = null;
      if (action === 'equipment') this.onAction(action, { stow: Boolean(event.shiftKey) });
      else if (action) this.onAction(action);
    }

    clear() {
      this.aim = this.aim;
      this.keys.clear();
      this.clearPointer();
      this.gamepadHeld.clear();
      this.gamepadBraceHeld = false;
      this.gamepadRodHeld = false;
      this.gamepadCastAt = null;
      this.gamepadNeedsNeutral = this.gamepadIndex !== null;
      this.braceLatched = false;
      this.stopFeedback();
    }

    requireNeutral() {
      this.pointerNeedsNeutral = true;
      this.gamepadNeedsNeutral = true;
    }

    resume() {
      this.suspended = false;
    }

    stopFeedback() {
      if (performance.now() < this.rumbleEndAt) {
        try { this.actuator?.reset?.()?.catch(() => {}); } catch { /* An inactive page can reject reset. */ }
      }
      this.lastRumbleAt = -Infinity;
      this.rumbleEndAt = -Infinity;
      this.feedbackMode = null;
    }

    feedback(state, enabled = true) {
      if (!enabled || !this.options.vibration || this.device !== 'gamepad' || !this.enabled
        || state.phase !== 'fight' || !this.actuator?.playEffect) {
        this.stopFeedback();
        return;
      }
      const mode = state.fish?.mode;
      const startedRun = mode === 'run' && this.feedbackMode !== mode;
      this.feedbackMode = mode;
      const ratio = clamp(state.line?.ratio ?? state.line?.tension ?? 0, 0, 1);
      if (!startedRun && ratio < .40) return;
      const danger = ratio >= .90;
      const now = performance.now();
      const interval = danger ? 118 : 220;
      if (!startedRun && now - this.lastRumbleAt < interval) return;
      const load = clamp((ratio - .40) / .60, 0, 1);
      const duration = startedRun ? 106 : danger ? 66 : 57;
      const strongMagnitude = startedRun ? .56 + load * .24 : .07 + load * (danger ? .30 : .26);
      const weakMagnitude = danger ? .70 + load * .24 : .06 + load * .40;
      this.lastRumbleAt = now;
      this.rumbleEndAt = now + duration;
      try {
        this.actuator.playEffect('dual-rumble', { duration, startDelay: 0, strongMagnitude, weakMagnitude })?.catch(() => {});
      } catch { /* An unsupported actuator leaves audio and visual cues in place. */ }
    }

    readGamepad() {
      if (this.gamepadUnavailable) return idleGamepad;
      let pads;
      try {
        pads = Array.from(navigator.getGamepads?.() ?? []);
      } catch (error) {
        if (error.name !== 'SecurityError') throw error;
        this.gamepadUnavailable = true;
        return idleGamepad;
      }
      const standardPads = pads.filter(pad => pad?.connected && pad.mapping === 'standard');
      const pad = standardPads.find(candidate => candidate.index === this.gamepadIndex) ?? standardPads[0];
      if (!pad) {
        if (this.gamepadIndex !== null && this.device === 'gamepad') this.braceLatched = false;
        this.stopFeedback();
        this.actuator = null;
        this.gamepadIndex = null;
        this.gamepadHeld.clear();
        this.gamepadBraceHeld = false;
        this.gamepadRodHeld = false;
        this.gamepadCastAt = null;
        this.gamepadNeedsNeutral = false;
        return idleGamepad;
      }
      if (pad.index !== this.gamepadIndex) {
        this.stopFeedback();
        this.gamepadHeld.clear();
        this.gamepadBraceHeld = false;
        this.gamepadRodHeld = false;
        this.gamepadCastAt = null;
      }
      this.gamepadIndex = pad.index;
      const actuator = pad.vibrationActuator;
      this.actuator = !actuator?.effects || actuator.effects.includes('dual-rumble') ? actuator : null;

      const move = stick(pad.axes[0], pad.axes[1]);
      const rod = stick(pad.axes[2], -(pad.axes[3] ?? 0));
      const leftBumper = pad.buttons[4];
      const leftTrigger = pad.buttons[6];
      const rightTrigger = pad.buttons[7];
      const track = leftBumper?.pressed === true || (leftBumper?.value ?? 0) >= 0.35;
      const dive = pad.buttons[10]?.pressed === true;
      const brace = leftTrigger?.pressed === true || (leftTrigger?.value ?? 0) >= 0.35;
      const rodHeld = rightTrigger?.pressed === true || (rightTrigger?.value ?? 0) >= 0.35;
      const reelUp = pad.buttons[12]?.pressed === true;
      const reelDown = pad.buttons[13]?.pressed === true;
      const reel = direction(reelUp, reelDown);
      const heldNow = new Set([...gamepadActions, ...dragActions]
        .filter(([index]) => pad.buttons[index]?.pressed)
        .map(([index]) => index));
      const active = isActive(move) || isActive(rod) || brace || dive || rodHeld || track || reelUp || reelDown || heldNow.size > 0;

      if (this.gamepadNeedsNeutral) {
        this.gamepadRodHeld = false;
        this.gamepadCastAt = null;
        if (!active) this.gamepadNeedsNeutral = false;
        return idleGamepad;
      }
      if (active) this.device = 'gamepad';
      if (this.options.toggleBrace && brace && !this.gamepadBraceHeld) this.braceLatched = !this.braceLatched;
      this.gamepadBraceHeld = brace;
      const triggerPressed = rodHeld && !this.gamepadRodHeld;
      const triggerReleased = !rodHeld && this.gamepadRodHeld;
      this.gamepadRodHeld = rodHeld;
      const command = gamepadActions.find(([index]) => heldNow.has(index) && !this.gamepadHeld.has(index));
      const drag = dragActions.find(([index]) => heldNow.has(index) && !this.gamepadHeld.has(index));
      this.gamepadHeld = heldNow;
      const firstPerson = this.getView() === 'first';
      const phase = this.getPhase();
      if (!firstPerson || phase !== 'ready' || command || rodHeld && isActive(rod)) this.gamepadCastAt = null;
      else if (triggerPressed) this.gamepadCastAt = performance.now();
      const charged = triggerReleased ? this.gamepadCastAt : null;
      if (charged !== null) this.gamepadCastAt = null;
      if (command) {
        if (command[1] === 'equipment') this.onAction(command[1], { stow: false });
        else this.onAction(command[1]);
      } else if (charged !== null) {
        this.onAction('cast', { hold: Math.max(0, performance.now() - charged) });
      } else if (firstPerson && drag && (phase === 'ready' || linePhases.has(phase))) {
        this.onAction('drag', { amount: drag[1] });
      }
      return this.gamepadNeedsNeutral ? idleGamepad : { move, rod, reel, brace, dive, rodHeld, track };
    }

    consume(dt) {
      if (!this.enabled) return { ...idleInput };
      if (this.hadPointerLock && !this.locked) {
        this.hadPointerLock = false;
        this.clear();
      }

      const gamepad = this.readGamepad();
      const keys = this.keys;
      const keyMove = normalized(
        direction(keys.has('ArrowLeft') || keys.has('KeyA'), keys.has('ArrowRight') || keys.has('KeyD')),
        direction(keys.has('ArrowUp') || keys.has('KeyW'), keys.has('ArrowDown') || keys.has('KeyS')),
      );
      const keyRod = normalized(
        direction(keys.has('KeyJ'), keys.has('KeyL')),
        direction(keys.has('KeyK'), keys.has('KeyI')),
      );

      const move = isActive(keyMove) ? keyMove : gamepad.move;
      const phase = this.getPhase();
      const firstPerson = this.getView() === 'first';
      const controllingRod = firstPerson ? rodPhases.has(phase) : phase === 'bite' || phase === 'fight';
      const keyAdjustingRod = isActive(keyRod) && (!firstPerson || controllingRod);
      const gamepadAdjustingRod = gamepad.rodHeld && controllingRod;
      const rod = keyAdjustingRod ? keyRod : !firstPerson || gamepadAdjustingRod ? gamepad.rod : centered;
      const look = firstPerson && !gamepadAdjustingRod && !(this.pointerButtons & 3) ? gamepad.rod : centered;
      if (!firstPerson && phase === 'ready' && isActive(rod)) {
        const origin = this.aim ?? this.getAimOrigin?.() ?? this.world.suggestedCast.shore;
        this.aim = {
          x: clamp(origin.x + rod.x * aimUnitsPerSecond * dt, 0, this.world.width),
          y: clamp(origin.y - rod.y * aimUnitsPerSecond * dt, 0, this.world.height),
        };
      }

      const sensitivity = this.options.sensitivity;
      const invert = this.options.invertY ? -1 : 1;
      const rodSpeed = rodRadiansPerSecond * dt * (keyAdjustingRod ? 1 : sensitivity);
      const lookSpeed = lookRadiansPerSecond * dt * sensitivity;
      const looking = firstPerson && !(this.pointerButtons & 1);
      const finishingRodDrag = Boolean((this.mouseRodX || this.mouseRodY) && !this.mouseLookX && !this.mouseLookY);
      const reeling = reelKeys.some(key => keys.has(key)) ? direction(keys.has('PageUp'), keys.has('PageDown')) : gamepad.reel;
      const result = {
        moveX: move.x,
        moveY: move.y,
        reel: firstPerson && linePhases.has(phase) ? reeling : 0,
        brace: this.options.toggleBrace ? this.braceLatched : keys.has('Space') || gamepad.brace,
        dive: keys.has('KeyZ') || gamepad.dive,
        track: firstPerson && (trackKeys.some(key => keys.has(key)) || gamepad.track),
        focusCast: firstPerson && Boolean(this.pointerButtons & 4),
        holdCamera: firstPerson && (Boolean(this.pointerButtons & 1) || gamepadAdjustingRod || finishingRodDrag),
        rodX: controllingRod ? rod.x * rodSpeed + this.mouseRodX * sensitivity : 0,
        rodY: controllingRod ? rod.y * rodSpeed * (keyAdjustingRod ? 1 : invert) + this.mouseRodY * sensitivity * invert : 0,
        lookX: looking ? look.x * lookSpeed + this.mouseLookX * sensitivity : 0,
        lookY: looking ? look.y * lookSpeed + this.mouseLookY * sensitivity : 0,
        rodManipulating: firstPerson && controllingRod && Boolean(this.rodControl || this.mouseRodX || this.mouseRodY),
      };
      this.mouseRodX = 0;
      this.mouseRodY = 0;
      this.mouseLookX = 0;
      this.mouseLookY = 0;
      return result;
    }
  }

  window.FishingInput = { Input };
})();
