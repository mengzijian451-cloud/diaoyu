(() => {
  'use strict';

  const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));
  const swipeLimits = { look: { x: .25, y: .22 }, rod: { x: .22, y: .10 } };
  const maxSwipeBacklog = 2.4;
  const reelDragSlop = 8;

  class TouchControls {
    constructor(root, { onAction, options, onReveal }) {
      this.root = root;
      this.stage = root.closest('#play');
      this.onAction = onAction;
      this.options = options;
      this.onReveal = onReveal;
      this.active = false;
      this.usedTouch = false;
      this.firstPerson = true;
      this.layoutWidth = window.innerWidth;
      this.landscape = window.innerWidth > window.innerHeight;
      this.swipes = {
        look: { active: null, queued: { x: 0, y: 0 } },
        rod: { active: null, queued: { x: 0, y: 0 } },
      };
      this.heldCommands = new Map();
      this.queuedReel = 0;
      this.releases = [];
      this.coarse = matchMedia('(pointer: coarse)');
      this.controls = Object.fromEntries([...root.querySelectorAll('[id^="touch-"]')]
        .map(element => [element.id.slice(6), element]));

      const c = this.controls;
      for (const [button, action] of [[c.bait, 'cycle-bait'], [c.hook, 'bait'], [c.cast, 'cast'], [c.net, 'net']]) {
        this.bindTap(button, () => this.onAction(action));
      }
      this.bindTap(c.gear, () => this.onAction('equipment', { stow: this.compared && this.equipped }));
      this.bindTap(c.stop, () => {
        if (this.stowing) this.onAction('equipment', { stow: true });
        else this.onAction('retrieve');
      });
      this.bindTap(c.track, () => this.setTracking(!this.tracking));
      this.bindTap(c['drag-toggle'], () => this.setDragPanel(!this.dragPanel));
      this.bindTap(c['drag-loose'], () => this.onAction('drag', { amount: -.05 }));
      this.bindTap(c['drag-tight'], () => this.onAction('drag', { amount: .05 }));
      this.bindGesture(c.move, {
        start: event => { this.moveBounds = c.move.getBoundingClientRect(); this.moveStick(event); },
        move: event => this.moveStick(event),
        end: () => {
          this.movement = null;
          c.knob.style.transform = '';
        },
      });
      this.releaseLook = this.bindDrag(c.drag, 'look', () => this.firstPerson);
      this.releaseRod = this.bindDrag(c['rod-drag'], 'rod', () => this.canRod);
      const canvas = this.stage.querySelector('#pond');
      this.releaseCanvasLook = this.bindDrag(canvas, 'look', event => {
        const { left, width } = canvas.getBoundingClientRect();
        return this.firstPerson && event.pointerType === 'touch' && event.clientX >= left + width / 2;
      });
      this.releaseReels = [
        this.bindReel(c['retrieve-line'], -1),
        this.bindReel(c['feed-line'], 1),
      ];
      this.releaseStance = this.bindStance(c.stance);

      window.addEventListener('pointerdown', event => {
        if (event.pointerType !== 'touch' || this.usedTouch) return;
        this.usedTouch = true;
        this.syncVisibility();
      }, { capture: true });
      this.coarse.addEventListener?.('change', () => this.syncVisibility());
      for (const event of ['blur', 'pagehide']) window.addEventListener(event, () => this.clear());
      window.addEventListener('resize', () => {
        const width = window.innerWidth;
        const landscape = width > window.innerHeight;
        if (width !== this.layoutWidth || landscape !== this.landscape) this.clear();
        this.layoutWidth = width;
        this.landscape = landscape;
      });
      document.addEventListener('visibilitychange', () => { if (document.hidden) this.clear(); });
      this.syncVisibility();
    }

    get visible() { return !this.root.hidden; }
    get rodActive() { return Boolean(this.swipes.rod.active); }

    setActive(active) {
      if (!active) this.clear();
      this.active = active;
      this.syncVisibility();
    }

    syncVisibility() {
      const mobile = this.usedTouch || this.coarse.matches;
      this.stage.dataset.touchPlay = String(mobile);
      if (this.visible && !mobile) this.clear();
      if (this.root.hidden && this.active && mobile) this.onReveal?.();
      this.root.hidden = !this.active || !mobile;
    }

    bindGesture(element, { canStart, start, move, end, mouse = false }) {
      let pointerId = null;
      const release = (event) => {
        if (pointerId === null) return;
        const id = pointerId;
        const completed = event?.type === 'pointerup';
        if (completed) move?.(event);
        pointerId = null;
        if (element.hasPointerCapture(id)) element.releasePointerCapture(id);
        delete element.dataset.held;
        end?.(id, completed, event);
      };
      this.releases.push(release);
      element.addEventListener('pointerdown', event => {
        const allowed = event.pointerType === 'touch' || event.pointerType === 'pen'
          || (mouse && event.pointerType === 'mouse' && event.button === 0);
        if (!this.visible || element.disabled || pointerId !== null || !allowed
          || (canStart && !canStart(event))) return;
        pointerId = event.pointerId;
        element.setPointerCapture(pointerId);
        element.dataset.held = 'true';
        event.preventDefault();
        start?.(event);
      });
      element.addEventListener('pointermove', event => {
        if (pointerId === event.pointerId) move?.(event);
      });
      for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        element.addEventListener(name, event => { if (pointerId === event.pointerId) release(event); });
      }
      return release;
    }

    bindTap(button, action) {
      this.bindGesture(button, {
        mouse: true,
        end: (_id, completed, event) => {
          if (!completed || button.disabled || button.hidden) return;
          const { left, top, right, bottom } = button.getBoundingClientRect();
          if (event.clientX >= left && event.clientX <= right && event.clientY >= top && event.clientY <= bottom) action();
        },
      });
      // Keyboard and assistive technology activate the button without a pointer gesture.
      button.addEventListener('click', event => {
        if (event.detail === 0 && !button.disabled && !button.hidden) action();
      });
    }

    bindStance(element) {
      return this.bindGesture(element, {
        start: () => {
          const name = this.swimming ? 'dive' : 'brace';
          if (name === 'brace' && this.options().toggleBrace) {
            this.braceLatched = !this.braceLatched;
            return;
          }
          this.heldCommands.set(element, { name, value: true });
        },
        end: () => { this.heldCommands.delete(element); },
      });
    }

    bindReel(element, value) {
      let origin;
      return this.bindGesture(element, {
        start: event => {
          origin = { x: event.clientX, y: event.clientY };
          this.queuedReel = 0;
          this.heldCommands.set(element, { name: 'reel', value });
        },
        move: event => {
          if (!this.canRod) return;
          if (!this.swipes.rod.active) {
            const x = event.clientX - origin.x;
            const y = event.clientY - origin.y;
            const distance = Math.hypot(x, y);
            if (distance <= reelDragSlop) return;
            this.startDrag('rod', event.pointerId,
              origin.x + x * reelDragSlop / distance, origin.y + y * reelDragSlop / distance);
          }
          this.moveDrag('rod', event, .70);
        },
        end: (id, completed) => {
          const command = this.heldCommands.get(element);
          if (completed && command && !command.consumed) this.queuedReel = value;
          this.heldCommands.delete(element);
          this.endDrag('rod', id, completed);
        },
      });
    }

    moveStick(event) {
      const box = this.moveBounds;
      const reach = Math.min(box.width, box.height) * .34;
      if (reach <= 0) return;
      const x = (event.clientX - box.left - box.width / 2) / reach;
      const y = (event.clientY - box.top - box.height / 2) / reach;
      const length = Math.hypot(x, y);
      const travel = Math.max(0, Math.min(1, (length - .12) / .88));
      const scale = length ? travel / length : 0;
      this.movement = { moveX: x * scale, moveY: y * scale };
      this.controls.knob.style.transform = `translate(${x * reach * scale}px, ${y * reach * scale}px)`;
    }

    bindDrag(element, mode, enabled) {
      return this.bindGesture(element, {
        canStart: event => enabled(event) && !this.swipes[mode].active,
        start: event => this.startDrag(mode, event.pointerId, event.clientX, event.clientY),
        move: event => this.moveDrag(mode, event),
        end: (id, completed) => this.endDrag(mode, id, completed),
      });
    }

    startDrag(mode, id, x, y) {
      this.swipes[mode].active = { id, x, y, delta: { x: 0, y: 0 } };
    }

    moveDrag(mode, event, scale = 1) {
      const drag = this.swipes[mode].active;
      if (drag?.id !== event.pointerId) return;
      const options = this.options();
      const gain = (mode === 'rod' ? .008 : .0063) * scale * options.sensitivity;
      const vertical = mode === 'rod' && options.invertY ? -gain : gain;
      drag.delta.x = clamp(drag.delta.x + (event.clientX - drag.x) * gain, maxSwipeBacklog);
      drag.delta.y = clamp(drag.delta.y + (drag.y - event.clientY) * vertical, maxSwipeBacklog);
      drag.x = event.clientX;
      drag.y = event.clientY;
    }

    endDrag(mode, id, completed) {
      const swipe = this.swipes[mode];
      if (swipe.active?.id !== id) return;
      if (completed) {
        swipe.queued.x = clamp(swipe.queued.x + swipe.active.delta.x, maxSwipeBacklog);
        swipe.queued.y = clamp(swipe.queued.y + swipe.active.delta.y, maxSwipeBacklog);
      }
      swipe.active = null;
    }

    readSwipe(mode, axis) {
      const { active, queued } = this.swipes[mode];
      const limit = swipeLimits[mode][axis];
      const released = clamp(queued[axis], limit);
      queued[axis] -= released;
      if (!active) return released;
      const live = Math.max(-limit - released, Math.min(limit - released, active.delta[axis]));
      active.delta[axis] -= live;
      return released + live;
    }

    setTracking(on) {
      if (on === Boolean(this.tracking)) return;
      this.tracking = on;
      this.controls.track.setAttribute('aria-pressed', String(on));
    }

    setDragPanel(open) {
      this.dragPanel = open;
      this.controls['drag-actions'].hidden = !open;
      this.controls['drag-toggle'].setAttribute('aria-expanded', String(open));
    }

    setScene({ phase, prepared, equipped, stock, rodDropped, canPickUp, swimming, canDive, surveying, map,
      compared, reeling, netBusy, netReady = phase === 'fight', allowEarlyStrike, showStrike = true }) {
      if (!this.visible) return;
      if (this.swimming !== swimming) this.releaseStance();
      this.swimming = swimming;
      const c = this.controls;
      const ready = phase === 'ready';
      const fishing = phase === 'waiting' || phase === 'bite' || phase === 'fight';
      const canGear = ready && !surveying && (!swimming || canPickUp);
      const canCast = !surveying && !swimming && (ready ? equipped && prepared : showStrike && (phase === 'bite' || allowEarlyStrike));
      const canNet = phase === 'fight' && netReady && !netBusy && !swimming;
      Object.assign(this, { compared, equipped, stowing: ready && equipped && !swimming && !compared });
      const set = (element, label, enabled) => {
        if (element.textContent !== label) element.textContent = label;
        if (Boolean(element.disabled) === Boolean(enabled)) element.disabled = !enabled;
      };
      set(c.gear, rodDropped ? '捞回竿' : equipped ? (compared ? '收起竿' : '换竿') : '取竿', canGear);
      set(c.bait, '换饵', canGear && !compared && !swimming);
      set(c.hook, prepared ? '已挂饵' : '挂饵', canGear && equipped && !prepared && !swimming);
      set(c.cast, ready ? '抛竿' : '提竿', canCast);
      c.cast.classList.toggle('primary', Boolean(canCast && (ready || phase === 'bite')));
      set(c.net, '抄网', canNet);
      c.net.classList.toggle('primary', canNet);
      set(c.stop, swimming ? '松竿' : this.stowing ? '收起竿' : '收竿', !surveying && (swimming ? equipped : fishing || phase === 'casting' || this.stowing));
      const canStance = swimming ? canDive : phase === 'fight';
      if (!canStance) this.releaseStance();
      set(c.stance, swimming ? '潜水' : '顶住', canStance);
      if (swimming || phase !== 'fight' || !this.options().toggleBrace) this.braceLatched = false;
      const bracePressed = String(Boolean(this.braceLatched));
      if (c.stance.getAttribute('aria-pressed') !== bracePressed) c.stance.setAttribute('aria-pressed', bracePressed);
      this.firstPerson = !map;
      const canRod = !map && equipped && (ready || fishing);
      if (this.canRod !== canRod) {
        if (!canRod) {
          this.releaseRod();
          this.swipes.rod.active = null;
          this.swipes.rod.queued = { x: 0, y: 0 };
        }
        c['rod-drag'].setAttribute('aria-disabled', String(!canRod));
        this.canRod = canRod;
      }
      if (map) {
        this.releaseLook();
        this.releaseCanvasLook();
        this.swipes.look.queued.x = this.swipes.look.queued.y = 0;
      }
      c.drag.hidden = map;
      c['rod-drag'].hidden = !canRod;
      c.track.hidden = !fishing || map || surveying;
      if (c.track.hidden) this.setTracking(false);
      c.reel.hidden = surveying || !stock || !reeling;
      c['drag-toggle'].hidden = c.reel.hidden || phase !== 'fight';
      if (c['drag-toggle'].hidden && this.dragPanel) this.setDragPanel(false);
      if (!reeling || c.reel.hidden) {
        for (const release of this.releaseReels) release();
        this.queuedReel = 0;
      }
      c['retrieve-line'].disabled = !reeling;
      c['feed-line'].disabled = !reeling;
      c.cast.hidden = !canCast;
      c.net.hidden = !canNet;
      c.catch.hidden = !canCast && !canNet;
      c.gear.hidden = !canGear;
      c.bait.hidden = c.bait.disabled;
      c.hook.hidden = c.hook.disabled;
      c['gear-row'].hidden = c.gear.hidden && c.bait.hidden && c.hook.hidden;
      c.stance.hidden = c.stance.disabled;
      c.stop.hidden = c.stop.disabled;
    }

    clear() {
      for (const release of this.releases) release();
      for (const swipe of Object.values(this.swipes)) swipe.queued = { x: 0, y: 0 };
      this.queuedReel = 0;
      this.setTracking(false);
      this.setDragPanel(false);
      this.braceLatched = false;
    }

    consume() {
      const frame = { ...this.movement };
      const lookX = this.readSwipe('look', 'x');
      const lookY = this.readSwipe('look', 'y');
      const rodX = this.readSwipe('rod', 'x');
      const rodY = this.readSwipe('rod', 'y');
      if (lookX || lookY) Object.assign(frame, { lookX, lookY });
      if (rodX || rodY) Object.assign(frame, { rodX, rodY, rodManipulating: true });
      if (this.tracking && !this.swipes.look.active) frame.track = true;
      if (this.braceLatched) frame.brace = true;
      for (const command of this.heldCommands.values()) {
        const { name, value } = command;
        if (name === 'reel') {
          frame.reel = clamp((frame.reel ?? 0) + value, 1);
          command.consumed = true;
        } else frame[name] = value;
      }
      if (frame.reel === undefined && this.queuedReel) frame.reel = this.queuedReel;
      this.queuedReel = 0;
      return frame;
    }
  }

  globalThis.FishingTouchControls = { TouchControls };
})();
