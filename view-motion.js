(() => {
  'use strict';

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
  const mix = (a, b, weight) => a + (b - a) * weight;
  const lowerPitch = -1.10;
  const upperPitch = 0.88;
  const deployedPhases = new Set(['casting', 'waiting', 'bite', 'fight']);

  function focusPoint(state) {
    if (state.phase === 'waiting' || state.phase === 'bite') return state.bobber;
    if (state.phase === 'releasing') return state.releaseMotion?.point ?? null;
    if (state.phase !== 'fight' || !state.fish) return null;
    if (state.netMotion?.capture) return { ...state.netMotion, z: state.netMotion.z - 3.4 };
    if (state.fish.hanging) {
      const { fish, netMotion } = state;
      const height = fish.air ?? 0;
      if (netMotion?.kind === 'air') return {
        x: fish.x + (netMotion.x - fish.x) * 0.23,
        y: fish.y + (netMotion.y - fish.y) * 0.23,
        z: height + ((netMotion.z ?? height) - height) * 0.33,
      };
      return { ...fish, z: height };
    }
    if (state.netMotion) return state.netMotion;
    if (state.fish.air > 0.12) return { ...state.fish, z: state.fish.air };
    if (state.player?.submerged) return { ...state.fish, z: -23 * state.fish.depth };
    if (state.canNet || state.fish.depth < 0.22) return state.fish;
    return state.line.waterPoint ?? state.fish;
  }

  function releaseCrouch(state) {
    if (state.phase !== 'releasing' || !state.releaseMotion) return 0;
    const { startedAt, endsAt, mode } = state.releaseMotion;
    const bend = clamp(Math.min((state.elapsed - startedAt) / .45, (endsAt - state.elapsed) / .46), 0, 1);
    return (mode === 'hands' ? 8 : 5) * bend * bend * (3 - 2 * bend);
  }

  function assistedTurn(error, radiansPerSecond, dt) {
    const outsideDeadZone = Math.sign(error) * Math.max(0, Math.abs(error) - 0.037);
    const limit = radiansPerSecond * dt;
    return clamp(outsideDeadZone * Math.min(1, dt * 5), -limit, limit);
  }

  function updateLineView(camera, player, heldLine, dt) {
    const { rod, line, phase, bobber } = heldLine ?? {};
    if (!line || !Number.isFinite(rod?.yaw) || !deployedPhases.has(phase)) {
      camera.lineView = null;
      return null;
    }
    const tensionRatio = line.limitNewtons > 0 ? (line.tensionNewtons ?? 0) / line.limitNewtons : line.tension ?? 0;
    const load = clamp(Math.max(line.ratio ?? tensionRatio, (bobber?.lineTautness ?? 0) * 0.42), 0, 1);
    const water = line.waterPoint;
    let direction = rod.yaw;
    if (water && Math.hypot(water.x - player.x, water.y - player.y) > 2) {
      const pull = Math.atan2(water.y - player.y, water.x - player.x);
      direction = wrap(direction + clamp(wrap(pull - direction), -0.56, 0.56) * load * 0.25);
    }
    const elevation = clamp((rod.pitch ?? 0) * 0.34 - 0.23, -0.42, 0.38);
    const view = camera.lineView ?? { yaw: direction, pitch: elevation, load };
    const follow = 1 - Math.exp(-dt * 16);
    view.yaw = wrap(view.yaw + wrap(direction - view.yaw) * follow);
    view.pitch = mix(view.pitch, elevation, follow);
    view.load = mix(view.load, load, 1 - Math.exp(-dt * (load > view.load ? 9 : 5)));
    view.yawLimit = mix(2.22, 1.12, view.load);
    view.pitchMin = Math.max(lowerPitch, view.pitch - mix(1.10, 0.79, view.load));
    view.pitchMax = Math.min(upperPitch, view.pitch + mix(1.00, 0.52, view.load));
    camera.lineView = view;
    return view;
  }

  function restrictAway(offset, delta, minimum, maximum, load) {
    if (delta === 0) return 0;
    const sign = Math.sign(delta);
    const position = offset * sign;
    const limit = sign < 0 ? -minimum : maximum;
    if (position >= limit) return 0;
    const requested = Math.abs(delta);
    const spring = limit * mix(0.31, 0.54, load);
    const free = Math.min(requested, Math.max(0, limit - spring - position));
    const elastic = Math.max(0, limit - position - free) * -Math.expm1(-(requested - free) / spring);
    return (free + elastic) * sign;
  }

  function constrainedTurn(camera, guide, yaw, pitch) {
    if (!guide) return { yaw, pitch };
    return {
      yaw: restrictAway(wrap(camera.yaw - guide.yaw), yaw, -guide.yawLimit, guide.yawLimit, guide.load),
      pitch: restrictAway(camera.pitch - guide.pitch, pitch, guide.pitchMin - guide.pitch, guide.pitchMax - guide.pitch, guide.load),
    };
  }

  function stepView(camera, controls, player, target, eye, dt, heldLine) {
    const held = Boolean(controls.holdCamera);
    const lookX = held ? 0 : controls.lookX ?? 0;
    const lookY = held ? 0 : controls.lookY ?? 0;
    const guide = updateLineView(camera, player, heldLine, dt);
    const turn = constrainedTurn(camera, guide, lookX, lookY);
    const moving = Math.hypot(controls.moveX, controls.moveY) > 0.035;
    if (moving) {
      const bearing = camera.strideYaw ?? camera.yaw;
      camera.strideYaw = turn.yaw === 0 ? bearing : wrap(bearing + turn.yaw);
    } else camera.strideYaw = null;

    if (turn.yaw !== 0) camera.yaw = wrap(camera.yaw + turn.yaw);
    camera.pitch += turn.pitch;
    const manual = Math.abs(lookX) + Math.abs(lookY) > 0.0001;
    const lookSwing = camera.lookSwing ?? { x: 0, y: 0 };
    const settle = Math.exp(-dt * 13);
    lookSwing.x = clamp(lookSwing.x * settle + turn.yaw * 0.62, -0.22, 0.22);
    lookSwing.y = clamp(lookSwing.y * settle + turn.pitch * 0.62, -0.22, 0.22);
    camera.lookSwing = lookSwing;
    camera.manualPause = held ? 0.12 : manual ? 0.20 : Math.max(0, (camera.manualPause ?? 0) - dt);
    camera.tracking = Boolean(!held && (controls.track || controls.focusCast) && target && !camera.manualPause);

    if (camera.tracking) {
      const dx = target.x - player.x;
      const dy = target.y - player.y;
      const range = Math.hypot(dx, dy);
      if (range > 4) {
        const yawError = wrap(Math.atan2(dy, dx) - camera.yaw);
        const pitchError = Math.atan2((target.z ?? 0) - eye, Math.max(31, range)) - camera.pitch;
        const follow = constrainedTurn(camera, guide, assistedTurn(yawError, 1.85, dt), assistedTurn(pitchError, 1.20, dt));
        if (follow.yaw !== 0) camera.yaw = wrap(camera.yaw + follow.yaw);
        camera.pitch += follow.pitch;
      }
    }

    if (!held) camera.pitch = clamp(camera.pitch, lowerPitch, upperPitch);
    const bearing = camera.strideYaw ?? camera.yaw;
    const east = Math.cos(bearing);
    const south = Math.sin(bearing);
    const { moveX, moveY } = controls;
    return { ...controls, moveX: -moveY * east - moveX * south, moveY: -moveY * south + moveX * east };
  }

  globalThis.FishingViewMotion = { focusPoint, releaseCrouch, stepView };
})();
