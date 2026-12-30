(() => {
  'use strict';

  const tau = 2 * Math.PI;
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const mix = (from, to, offset) => from + (to - from) * offset;
  const smooth = (t) => {
    const p = clamp(t, 0, 1);
    return p * p * (3 - 2 * p);
  };
  const pointBetween = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: mix(a.z, b.z, t) });
  const usesPhysicalRig = state => state.mode === 'tutorial' || (state.mode === 'pond' && !state.comparison);

  const nearDepth = 6.02;

  function cameraDepth(camera, point) {
    const ahead = (point.x - camera.x) * camera.forwardX + (point.y - camera.y) * camera.forwardY;
    return ahead * camera.cosPitch + (point.z - camera.z) * camera.sinPitch;
  }

  function unproject(view, point, depth) {
    const { camera } = view;
    const across = (point.x - camera.cx) / camera.focal * depth;
    const up = (camera.cy - point.y) / camera.focal * depth;
    const forward = depth * camera.cosPitch - up * camera.sinPitch;
    return {
      x: camera.x + camera.forwardX * forward - camera.forwardY * across,
      y: camera.y + camera.forwardY * forward + camera.forwardX * across,
      z: camera.z + depth * camera.sinPitch + up * camera.cosPitch,
    };
  }

  function projectPath(view, points) {
    const result = [];
    let previous = null;
    let previousDepth;
    for (const point of points) {
      if (!point) {
        result.push(null);
        previous = null;
        continue;
      }
      const depth = cameraDepth(view.camera, point);
      if (previous && (previousDepth < nearDepth) !== (depth < nearDepth)) {
        const clipped = pointBetween(previous, point, (nearDepth - previousDepth) / (depth - previousDepth));
        result.push(view.project(clipped.x, clipped.y, clipped.z));
      }
      if (depth >= nearDepth) result.push(view.project(point.x, point.y, point.z));
      else if (previousDepth >= nearDepth) result.push(null);
      previous = point;
      previousDepth = depth;
    }
    return result;
  }

  function line(context, points, color, width) {
    context.beginPath();
    let started = false;
    for (const point of points) {
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
        started = false;
      } else if (started) {
        context.lineTo(point.x, point.y);
      } else {
        context.moveTo(point.x, point.y);
        started = true;
      }
    }
    context.strokeStyle = color;
    context.lineWidth = width;
    context.stroke();
  }

  function oval(context, x, y, width, height, color) {
    context.beginPath();
    context.ellipse(x, y, width, height, 0, 0, tau);
    context.fillStyle = color;
    context.fill();
  }

  function visible(point, width, height, margin = 0) {
    return point && point.x > margin && point.x < width - margin && point.y > margin && point.y < height - margin;
  }

  function ripple(context, project, target, radius, alpha, color = '230,245,222') {
    if (alpha < 0.025) return;
    const points = [];
    for (let i = 0; i <= 24; i += 1) {
      const angle = i / 24 * tau;
      points.push(project(target.x + radius * Math.cos(angle), target.y + radius * Math.sin(angle), 0.35));
    }
    line(context, points, `rgba(${color},${alpha})`, 1.15);
  }

  function heldTip(tip, view) {
    const { width, height, project, camera } = view;
    const screen = project(tip.x, tip.y, tip.z);
    const x = clamp(screen?.x ?? width * .55, width * .12, width * .87);
    const y = clamp(screen?.y ?? height * .40, height * .12, height * .71);
    if (screen && screen.x === x && screen.y === y) return tip;
    return unproject(view, { x, y }, Math.max(27, cameraDepth(camera, tip)));
  }

  function visibleTip(state, view, floating = Number(Boolean(view.afloat))) {
    const { tip } = state.rod;
    if (state.phase === 'ready') {
      if (floating === 1) return tip;
      const held = heldTip(tip, view);
      return floating > 0 ? pointBetween(held, tip, floating) : held;
    }
    if (!state.rod.flex && ['waiting', 'bite'].includes(state.phase) && state.bobber?.immersion != null) {
      const load = state.bobber.immersion * (state.bobber.lineTautness ?? 0);
      return { ...tip, z: tip.z - load * 1.75 };
    }
    const motion = state.castMotion;
    const held = motion?.heldTip;
    if (motion?.flight) {
      if (!held || motion.stage === 'flight') return tip;
      const correction = 1 - smooth(motion.progress / .17);
      if (!correction) return tip;
      const start = heldTip(held, view);
      return {
        x: tip.x + (start.x - held.x) * correction,
        y: tip.y + (start.y - held.y) * correction,
        z: tip.z + (start.z - held.z) * correction,
      };
    }
    const blendUntil = state.castMotion?.demo ? .16 : .34;
    if (!held || state.castMotion.progress >= blendUntil) return tip;
    return pointBetween(heldTip(held, view), tip, smooth(state.castMotion.progress / blendUntil));
  }

  function hangingTackle(view, tip) {
    const { camera, reducedMotion, time } = view;
    const swing = reducedMotion ? 0 : Math.sin(time * 3.2) * .72 - (view.lookSwing?.x ?? 0) * 8;
    return { x: tip.x - camera.forwardY * swing, y: tip.y + camera.forwardX * swing, z: tip.z - 15 };
  }

  function flightPoint(motion, hanging) {
    const release = 0.22;
    if (motion.demo && globalThis.FishingSimulation?.demoFlightPoint) {
      return motion.progress < release ? hanging : globalThis.FishingSimulation.demoFlightPoint(motion);
    }
    const t = Math.max(0, (motion.progress - release) / (1 - release));
    const from = pointBetween(hanging, { ...motion.from, z: motion.from.z - 6 }, smooth(t * 4.2));
    return {
      x: mix(from.x, motion.to.x, t), y: mix(from.y, motion.to.y, t),
      z: from.z * (1 - t) + 30 * Math.sin(Math.PI * t),
    };
  }

  function naturalCastRig(state, view, tip, hanging) {
    const motion = state.castMotion;
    if (!motion?.flight && (!usesPhysicalRig(state) || state.phase !== 'ready')) return null;
    const readyFloat = globalThis.FishingCastFlight?.readyPoint?.(tip) ?? { ...tip, z: tip.z - 8.5 };
    const heldHook = hanging ?? hangingTackle(view, tip);
    if (!motion?.point) {
      const float = { ...readyFloat, x: readyFloat.x + heldHook.x - tip.x, y: readyFloat.y + heldHook.y - tip.y };
      return { float, hook: heldHook, slack: 0 };
    }
    const airborne = motion.stage === 'flight';
    const { point } = motion;
    const heldSway = airborne ? 0 : 1 - smooth(motion.progress / .18);
    const float = airborne ? { x: point.x, y: point.y, z: point.z } : {
      x: point.x + tip.x - state.rod.tip.x + (heldHook.x - tip.x) * heldSway,
      y: point.y + tip.y - state.rod.tip.y + (heldHook.y - tip.y) * heldSway,
      z: point.z + tip.z - state.rod.tip.z,
    };
    const swing = airborne
      ? smooth(motion.flightProgress / .18) : smooth((motion.progress - .08) / .24) * .45;
    const settling = airborne ? smooth((motion.flightProgress - .76) / .24) : 0;
    const forward = point.velocity ?? { x: motion.to.x - float.x, y: motion.to.y - float.y };
    const speed = Math.hypot(forward.x, forward.y);
    const lead = view.reducedMotion ? 0 : swing * (1 - settling) * clamp(speed / 92, .15, 1);
    const dx = forward.x / Math.max(1, speed);
    const dy = forward.y / Math.max(1, speed);
    float.tiltX = dx * -.88 * lead;
    float.tiltY = dy * -.88 * lead;
    const drop = Math.max(1.1, 15 + readyFloat.z - tip.z);
    const hook = {
      x: float.x + dx * (drop - .6) * lead,
      y: float.y + dy * (drop - .6) * lead,
      z: float.z - mix(drop * (1 - .41 * lead), 0, settling),
    };
    const slack = airborne ? (state.rig?.reel?.capacity ? 1.4 : .65) * (1 - settling) : 0;
    return { float, hook, slack };
  }

  function naturalCastCable(tip, rig, view) {
    const eye = floatPoint(rig.float, -2.76);
    const visibleSpan = cableSpan(tip, eye, rig.slack, view.world);
    // At contact the trailing rig meets the water where the float does.
    visibleSpan.push(rig.hook);
    return visibleSpan;
  }

  function drawTerminalTackle(context, view, terminal, bait, eye) {
    const point = view.project(terminal.x, terminal.y, terminal.z);
    if (!visible(point, view.width, view.height, -9)) return;
    const scale = clamp(95 / point.depth, 0.7, 1.8);
    const tether = eye && view.project(eye.x, eye.y, eye.z);
    const angle = tether ? clamp(Math.atan2(tether.x - point.x, point.y - tether.y), -1.26, 1.26) : 0;
    if (angle) {
      context.save();
      context.translate(point.x, point.y);
      context.rotate(angle);
      context.translate(-point.x, -point.y);
    }
    oval(context, point.x, point.y - .8 * scale, 1.35 * scale, 2.0 * scale, '#51433b');
    const hook = [];
    for (let i = 0; i <= 8; i++) {
      const angle = .13 + i / 8 * Math.PI * 1.12;
      hook.push({ x: point.x + 1.65 * scale * Math.cos(angle), y: point.y + 2 * scale + 1.75 * scale * Math.sin(angle) });
    }
    line(context, hook, '#c8c2a7c9', Math.max(0.75, scale * .62));
    if (bait) {
      const color = bait.id === 'corn' || bait.cornFraction > .5 ? '#ecbb66' : bait.animalFraction > .5 ? '#b8796e' : '#e2d4b8';
      oval(context, point.x + .43 * scale, point.y + 2.1 * scale, 1.4 * scale, 1.5 * scale, color);
    }
    if (angle) context.restore();
  }

  const floatBands = [
    [-2.85, -1.05, '#394148', 0.71], [-1.2, 0.42, '#785842', 1.98],
    [0.32, 1.05, '#2b3630', 1.16], [1.04, 2.35, '#e5d9a8', 0.92],
    [2.34, 3.63, '#ed7f3e', 0.88], [3.62, 4.37, '#e9dfb4', 0.84], [4.36, 5.82, '#f68d44', 0.89],
  ];

  function floatPoint(bobber, alongStem) {
    const tiltX = bobber.tiltX ?? 0;
    const tiltY = bobber.tiltY ?? 0;
    const stem = alongStem / Math.hypot(tiltX, tiltY, 1);
    return { x: bobber.x + stem * tiltX, y: bobber.y + stem * tiltY,
      z: (bobber.z ?? 0) + stem - (bobber.immersion ?? bobber.signal ?? 0) * 5.82 };
  }

  function floatLineEntry(bobber, tip) {
    if (bobber.immersion == null || tip.z <= 0.04) return { x: bobber.x, y: bobber.y, z: .36 };
    const eye = bobber.guideEye ?? floatPoint(bobber, -2.76);
    return pointBetween(tip, eye, clamp((tip.z - 0.04) / (tip.z - eye.z), 0, 1));
  }

  function drawFloatStem(context, bobber, view, submerged, natural = false) {
    const point = view.project(bobber.x, bobber.y, bobber.z ?? 0.04);
    if (!visible(point, view.width, view.height, -26)) return;
    const size = clamp(view.camera.focal / point.depth * 0.64, natural ? 1.56 : 1.25, 3.1);
    context.save();
    if (submerged) context.globalAlpha = (view.clarity ?? 0.83) * 0.66;
    for (const [from, to, color, width] of floatBands) {
      let a = floatPoint(bobber, from);
      let b = floatPoint(bobber, to);
      const topWater = 0.04;
      if (submerged ? a.z >= topWater : b.z <= topWater) continue;
      if (a.z < topWater && b.z > topWater) {
        const waterline = pointBetween(a, b, (topWater - a.z) / (b.z - a.z));
        if (submerged) b = waterline;
        else a = waterline;
      }
      const span = projectPath(view, [a, b]);
      if (span.length < 2) continue;
      if (natural && submerged) {
        context.globalAlpha = (view.clarity ?? .83) * .66 * Math.exp(Math.min(0, (a.z + b.z) * .047));
      }
      line(context, span, '#29362dd9', size * width + 1.35);
      line(context, span, color, size * width);
      if (natural && !submerged && from >= 1.04) {
        line(context, span.map(point => point && { x: point.x - size * .16, y: point.y }), '#fff1c79c', .51);
      }
    }
    context.restore();
  }

  function floatSurfacePath(view, points, openWater) {
    const { world } = view;
    return points.map(({ x, y }) => {
      const wet = openWater || (world?.signedBankDistance
        ? world.signedBankDistance(x, y) > 0 : world?.sample?.(x, y)?.wet !== false);
      return wet ? view.project(x, y, .04) : null;
    });
  }

  function floatSurfaceArc(context, view, center, radius, start, sweep, color, width) {
    const points = [];
    for (let index = 0; index <= 12; index++) {
      const angle = start + sweep * index / 12;
      points.push({ x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) });
    }
    const openWater = view.world?.signedBankDistance?.(center.x, center.y) > radius;
    line(context, floatSurfacePath(view, points, openWater), color, width);
  }

  function drawFloatPulse(context, view, pulse, elapsed) {
    if (!pulse) return;
    const rise = pulse.kind === 'rise';
    const pull = pulse.kind === 'pull';
    const duration = pull ? .54 : rise ? .43 : .32;
    const progress = (elapsed - pulse.at) / duration;
    if (progress < 0 || progress >= 1 || !visible(view.project(pulse.x, pulse.y, .04), view.width, view.height, -40)) return;
    const energy = clamp(pulse.strength, 0, 1);
    const expansion = view.reducedMotion ? .35 : Math.sqrt(progress);
    const radius = .51 + expansion * ((pull ? 4.7 : rise ? 3.6 : 2.8) + energy * 1.45);
    const opacity = (1 - progress) ** 1.4 * (.13 + energy * .43);
    const angle = view.camera.yaw;
    floatSurfaceArc(context, view, pulse, radius, angle - 1.22, 2.44,
      `rgba(223,240,220,${opacity * .65})`, .74);
    floatSurfaceArc(context, view, pulse, radius, angle + 1.79, pull ? 2.72 : 2.35,
      `rgba(229,245,226,${opacity})`, .88);
  }

  function drawNaturalFloat(context, bobber, state, view) {
    drawFloatPulse(context, view, bobber.surfacePulse, state.elapsed);
    const bottom = floatPoint(bobber, -2.85);
    const top = floatPoint(bobber, 5.82);
    if (bottom.z < .04 && top.z > .04) {
      const contact = pointBetween(bottom, top, (.04 - bottom.z) / (top.z - bottom.z));
      if (visible(view.project(contact.x, contact.y, .04), view.width, view.height, -24)
          && view.world?.sample?.(contact.x, contact.y)?.wet !== false) {
        const angle = view.camera.yaw;
        const radius = .75 + Math.hypot(bobber.tiltX ?? 0, bobber.tiltY ?? 0) * .85;
        floatSurfaceArc(context, view, contact, radius, angle - 1.17, 2.34, '#1e3c3649', .88);
        floatSurfaceArc(context, view, contact, radius, angle + 1.97, 2.34, '#d5e8cd49', .70);
        const driftX = bobber.driftX ?? 0;
        const driftY = bobber.driftY ?? 0;
        const speed = Math.hypot(driftX, driftY);
        if (speed > .22) {
          const dx = driftX / speed;
          const dy = driftY / speed;
          const length = 2.1 + Math.min(7, speed * 1.45);
          const wakeStrength = clamp((speed - .22) * .15, 0, .46);
          const point = (rear, wing) => ({ x: contact.x - dx * rear - dy * wing, y: contact.y - dy * rear + dx * wing });
          const openWater = view.world?.signedBankDistance?.(contact.x, contact.y) > length * 1.10;
          for (const side of [-1, 1]) {
            const points = [point(.35, side * radius * .53), point(length * .48, side * length * .21), point(length, side * length * .42)];
            const fade = side > 0 ? .72 : 1;
            line(context, floatSurfacePath(view, points, openWater), `rgba(222,244,223,${wakeStrength * fade})`, .83);
          }
        }
      }
    }
    drawFloatStem(context, bobber, view, false, true);
  }

  function drawFloat(context, bobber, state, view) {
    if (usesPhysicalRig(state)) {
      drawNaturalFloat(context, bobber, state, view);
      return;
    }
    const { project, time, reducedMotion } = view;
    const surface = floatPoint(bobber, 5.82 * (bobber.immersion ?? bobber.signal ?? 0));
    const strength = clamp((bobber.immersion ?? 0) * 0.63 + (bobber.lineTautness ?? 0) * 0.16, 0, 1);
    const age = state.elapsed - (bobber.landedAt ?? state.elapsed);
    if (!Number.isFinite(bobber.landingForce) && age > 0 && age < .78) {
      const fade = 1 - age / .78;
      ripple(context, project, bobber, 2.5 + age * 19, fade * 0.66);
      ripple(context, project, bobber, .9 + age * 11, fade * 0.26);
    }
    const wave = reducedMotion ? 0.36 : (time * (0.78 + strength * 1.8)) % 1;
    ripple(context, project, surface, 1.2 + wave * (5.6 + strength * 8.2), (1 - wave) * (0.17 + strength * 0.49));
    const driftX = bobber.driftX ?? 0;
    const driftY = bobber.driftY ?? 0;
    const speed = Math.hypot(driftX, driftY);
    if (speed > .18) {
      const dx = driftX / speed;
      const dy = driftY / speed;
      const wake = 3.1 + Math.min(9, speed * 0.6);
      const wing = 0.7 + wake * .32;
      const wakePoint = (along, aside) => project(bobber.x + dx * along - dy * aside, bobber.y + dy * along + dx * aside, .06);
      line(context, [wakePoint(-wake, -wing), wakePoint(-wake * .42, -.37), wakePoint(0, 0),
        wakePoint(-wake * .42, .37), wakePoint(-wake, wing)], `rgba(222,244,223,${clamp(speed * .096, 0, .54)})`, .98);
    }
    drawFloatStem(context, bobber, view, false);
  }

  function liftedPresentation(fish, state, view, net) {
    if (fish && net?.natural && net.capture) {
      const { capture, captureBlend: settle } = net;
      const start = { ...fish, ...capture };
      const posture = capture.hanging ? globalThis.FishingFishMesh?.hangingPose?.(start, view) ?? { pitch: 1.42, roll: 0 }
        : { pitch: capture.air > .2 ? Math.min(.5, capture.air / 19) : start.swim?.pitch ?? 0, roll: 0 };
      const center = pointBetween(start, { ...net, z: net.z - net.drop * .64 }, settle);
      const acrossHoop = net.yaw + Math.PI * .44;
      const turn = Math.atan2(Math.sin(acrossHoop - start.angle), Math.cos(acrossHoop - start.angle));
      const nearestSide = turn - (Math.abs(turn) > Math.PI / 2 ? Math.sign(turn) * Math.PI : 0);
      const placed = { ...fish, ...center, angle: start.angle + nearestSide * settle, depth: Math.max(0, -center.z / 23),
        air: Math.max(0, center.z), hanging: capture.hanging && settle < 1 };
      return { fish: placed, z: center.z, contained: true,
        posture: { pitch: mix(posture.pitch, -.10, settle), roll: mix(posture.roll, .56, settle) } };
    }
    const caught = state.phase === 'caught' && net?.kind === 'air';
    if (!fish || (!fish.hanging && !caught)) return null;
    const posture = globalThis.FishingFishMesh?.hangingPose?.(fish, view) ?? { pitch: 1.42, roll: 0 };
    const z = Math.max(0.02, fish.air ?? 0);
    if (!caught) return { fish, z, posture };
    const settle = net.captureBlend;
    const center = pointBetween({ ...fish, z }, { ...net, z: net.z - 2.75 }, settle);
    const heading = fish.angle ?? 0;
    const acrossHoop = net.yaw + Math.PI * 0.44;
    const clockwise = Math.atan2(Math.sin(acrossHoop - heading), Math.cos(acrossHoop - heading));
    const turning = clockwise - (Math.abs(clockwise) > Math.PI / 2 ? Math.sign(clockwise) * Math.PI : 0);
    const placed = { ...fish, ...center, angle: heading + turning * settle };
    return { fish: placed, z: center.z, posture: { pitch: mix(posture.pitch, -0.11, settle), roll: mix(posture.roll, 0.67, settle) } };
  }

  function drawLiftedDrips(context, lifted, view) {
    if (view.reducedMotion || lifted.z < 1.7) return;
    const { fish, z } = lifted;
    const turn = fish.angle ?? 0;
    const size = clamp(Math.cbrt(fish.weight ?? 0.3), 0.35, 1);
    for (let strand = 0; strand < 5; strand++) {
      const age = (view.time * (1.8 + size * 0.28) + strand * 0.32) % 1;
      const tip = z - size * 5.1 - age * age * (8.8 + strand * 1.45);
      if (tip <= 0) continue;
      const across = Math.sin(strand * 3.43) * (0.25 + age * 0.63);
      const x = fish.x - Math.cos(turn) * 0.94 - Math.sin(turn) * across;
      const y = fish.y - Math.sin(turn) * 0.94 + Math.cos(turn) * across;
      const point = view.project(x, y, tip);
      if (!point || point.y > view.height || point.x > view.width || point.x < 0) continue;
      const width = clamp(view.camera.focal / point.depth * 0.10, 0.52, 1.9);
      oval(context, point.x, point.y, width, width * (1.5 + age), `rgba(222,243,228,${0.49 * (1 - age * 0.75)})`);
    }
  }

  function drawFishWake(context, fish, state, view) {
    const depth = fish.depth ?? 0;
    const fast = ['run', 'reeds', 'return'].includes(fish.mode);
    const surfacing = clamp(1 - depth / 0.29, 0, 1);
    if (fast && surfacing > 0.04) {
      const heading = fish.angle ?? 0;
      const dx = Math.cos(heading), dy = Math.sin(heading);
      const length = 5.5 + surfacing * 9;
      const wing = 1.4 + surfacing * 2.4;
      const point = (rearward, side) => {
        const x = fish.x - dx * rearward - dy * side;
        const y = fish.y - dy * rearward + dx * side;
        return view.world?.sample?.(x, y)?.wet === false ? null : view.project(x, y, .07);
      };
      const center = point(0, 0);
      if (center) line(context, [point(length, -wing), point(length * .39, -wing * .25), center,
        point(length * .39, wing * .25), point(length, wing)], `rgba(225,240,219,${surfacing * .46})`, 0.95);
      return;
    }
    const entry = state.line.waterPoint;
    const tension = clamp(state.line.ratio ?? state.line.tension ?? 0, 0, 1);
    if (!entry || tension < 0.12) return;
    const span = Math.hypot(fish.x - entry.x, fish.y - entry.y);
    if (span < 0.3) return;
    const dx = (fish.x - entry.x) / span, dy = (fish.y - entry.y) / span;
    const point = (along, side) => view.project(entry.x + dx * along - dy * side, entry.y + dy * along + dx * side, .10);
    line(context, [point(-2, -1), point(0, 0), point(-2, 1)], `rgba(219,238,223,${tension * .42})`, .85);
  }

  function drawFightFish(context, fish, state, view, net, lifted) {
    const { project } = view;
    const landed = state.phase === 'caught';
    if (lifted) {
      if (view.submerged) return;
      globalThis.FishingFishMesh?.draw(context, lifted.fish, view, { z: lifted.z, ...lifted.posture });
      if (!landed) drawLiftedDrips(context, lifted, view);
      return;
    }
    const fishDepth = fish.depth ?? 0;
    const air = landed ? 0 : Math.max(0, fish.air ?? 0);
    const jumping = air > 0.12;
    if (view.submerged) {
      if (jumping || landed || view.sceneOwnsFightFish) return;
      const z = -fishDepth * 23;
      const center = project(fish.x, fish.y, z);
      if (center && !view.occluded?.(fish.x, fish.y, z)) {
        globalThis.FishingFishMesh?.draw(context, fish, view, { z, center, clarity: view.clarity, transmission: view.transmission });
      }
      return;
    }
    if (!landed && !jumping) drawFishWake(context, fish, state, view);
    if (state.canNet && !state.netMotion && view.showGuide !== false) ripple(context, project, fish, 13, 0.73, '247,226,157');

    if (jumping) globalThis.FishingFishMesh?.draw(context, fish, view, { z: air });
    else if (landed) {
      const start = { ...fish, z: -fishDepth * 23 };
      const body = net ? pointBetween(start, { ...net, z: net.z - 2.7 }, net.captureBlend) : { ...start, z: 1.5 };
      globalThis.FishingFishMesh?.draw(context, { ...fish, ...body }, view, { z: body.z, pitch: -0.11, roll: 0.63 });
    }
  }

  function fishMouth(fish, z, pose) {
    return globalThis.FishingFishMesh?.mouth(fish, z, pose) ?? { x: fish.x, y: fish.y, z };
  }

  function immersedPoint(view, x, y, z) {
    if (z >= 0) return null;
    const bottom = view.world?.sample?.(x, y);
    if (bottom && (!bottom.wet || -z > bottom.depth * 23)) return null;
    if (view.occluded?.(x, y, z)) return null;
    return view.project(x, y, z);
  }

  function drawImmersedHook(context, state, view, hook, strength) {
    const point = immersedPoint(view, hook.x, hook.y, hook.z);
    if (!visible(point, view.width, view.height)) return;
    const size = clamp(view.camera.focal / point.depth * 0.35, 0.8, 3.6);
    const bait = state.bait;
    const portion = state.bite === 'spent' ? 0 : clamp(state.baitRemaining ?? 1, 0, 1);
    if (portion > .035) {
      const form = Math.sqrt(portion);
      const color = bait?.id === 'corn' || bait?.cornFraction > .52 ? '220,184,105'
        : bait?.animalFraction > .53 ? '181,136,121' : '221,207,173';
      const bulk = size * (0.73 + (bait?.grain ?? .26) * 0.32) * form;
      oval(context, point.x + .20 * size, point.y, bulk, bulk * .7, `rgba(${color},${strength * 0.78})`);
    }
    context.beginPath();
    context.moveTo(point.x, point.y - size * .9);
    context.quadraticCurveTo(point.x - size * .42, point.y + size * .80, point.x + size * .52, point.y + size * .55);
    context.lineWidth = clamp(size * .31, .43, .88);
    context.strokeStyle = `rgba(173,192,175,${strength * .43})`;
    context.stroke();
  }

  const baitHazeSprites = new WeakMap();

  function baitHazeSprite(document) {
    let sprite = baitHazeSprites.get(document);
    if (sprite) return sprite;
    sprite = document.createElement('canvas');
    sprite.width = sprite.height = 32;
    const context = sprite.getContext('2d');
    const diffuse = context.createRadialGradient(16, 16, 1, 16, 16, 16);
    diffuse.addColorStop(0, 'rgba(215,201,161,.63)');
    diffuse.addColorStop(.41, 'rgba(213,201,168,.32)');
    diffuse.addColorStop(1, 'rgba(205,196,167,0)');
    context.fillStyle = diffuse;
    context.fillRect(0, 0, 32, 32);
    baitHazeSprites.set(document, sprite);
    return sprite;
  }

  function drawBaitCloud(context, { baitCloud }, view) {
    if (!baitCloud?.length) return;
    const { width, height, camera, submerged } = view;
    const sightLimit = submerged ? 155 : 210;
    context.save();
    for (let packet = Math.max(0, baitCloud.length - 24); packet < baitCloud.length; packet++) {
      const { id, x, y, depth, radius, density, age } = baitCloud[packet];
      if (!(depth > .025 && density > .035 && radius > 0)) continue;
      const z = -depth * 23;
      const projected = view.project(x, y, z);
      if (!projected || projected.depth >= sightLimit) continue;
      const zoom = camera.focal / projected.depth;
      const spread = clamp(zoom * radius, 1, 42);
      if (!visible(projected, width, height, -spread)) continue;
      const relativeDepth = submerged ? Math.abs(camera.z - z) / 23 : depth;
      const clear = (view.clarity ?? .83) * Math.exp(-relativeDepth * (submerged ? .33 : 1.14));
      const amount = clear * density * clamp((sightLimit - projected.depth) / 108, 0, 1);
      if (amount < .012) continue;
      // The visual grain stays attached to its original packet as the water carries it.
      const phase = (id ?? (x * .13 + y * .09 + (age ?? 0) * .025)) * 2.40;
      const count = Math.min(6, Math.ceil(density * 7));
      if (density > .32 && amount > .055 && immersedPoint(view, x, y, z)) {
        const veil = Math.min(25, spread);
        const surface = view.project(x, y, 0);
        const bottom = view.world?.sample?.(x, y);
        const bed = bottom && view.project(x, y, -bottom.depth * 23);
        const halfHeight = Math.min(veil * .43, surface ? (projected.y - surface.y) * .9 : 0,
          bed ? (bed.y - projected.y) * .9 : Infinity);
        if (halfHeight > .65) {
          const haze = baitHazeSprite(context.canvas.ownerDocument);
          context.globalAlpha = amount * .17;
          context.drawImage(haze, projected.x - veil, projected.y - halfHeight, veil * 2, halfHeight * 2);
          context.globalAlpha = 1;
        }
      }
      for (let index = 0; index < count; index++) {
        const angle = phase + index * 2.39;
        const scatter = radius * Math.sqrt((index + .45) / 6);
        const grain = immersedPoint(view, x + Math.cos(angle) * scatter, y + Math.sin(angle) * scatter,
          z + radius * Math.sin(phase + index * 3.56) * .21);
        if (!visible(grain, width, height)) continue;
        const size = clamp(camera.focal / grain.depth * (.14 + .033 * (index % 3)), .48, 1.48);
        oval(context, grain.x, grain.y, size, size * .64, `rgba(229,214,173,${amount * .76})`);
      }
    }
    context.restore();
  }

  function drawSubsurfaceLine(context, state, view) {
    if (state.phase === 'releasing' && state.releaseMotion) {
      if (!view.submerged) drawRelease(context, state, view, true);
      return;
    }
    if (!state.rod?.tip) return;
    const net = view.afloat ? null : netFrame(state, view);
    state = netRodPose(state, net);
    const bobber = ['waiting', 'bite'].includes(state.phase) ? state.bobber : null;
    const fish = state.phase === 'fight' && !state.fish?.hanging ? state.fish : null;
    const hanging = state.phase === 'fight' && usesPhysicalRig(state) && state.fish?.hanging ? state.fish : null;
    const tip = visibleTip(state, view);
    const castRig = state.castMotion?.flight ? naturalCastRig(state, view, tip) : null;
    const captured = net?.natural && net.capture ? state.fish : null;
    const lifted = liftedPresentation(captured ?? hanging, state, view, net);
    const fightingRig = naturalFightingRig(state, view, tip, captured ?? fish ?? hanging, lifted);
    const cable = castRig ? naturalCastCable(tip, castRig, view)
      : fightingRig?.cable ?? fishingLine(state, view, tip, null, bobber, captured ?? fish, captured ? lifted : null);
    if (net?.natural) {
      const surfaceView = view.surfaceView ?? view;
      const pose = referencePose(state, surfaceView, net, visibleTip(state, surfaceView));
      drawNetHandle(context, view, net, pose, true);
      drawNetBag(context, view, net, true, lifted?.contained && lifted.z < 0
        ? () => drawContainedFish(context, view, lifted) : null);
    }
    const hook = cable.at(-1);
    const float = castRig?.float ?? bobber ?? fightingRig?.float;
    if (float && (float.z ?? 0) < 3) drawFloatStem(context, float, view, true, usesPhysicalRig(state));
    if (!hook) return;
    const wetLine = clipCable(cable, waterLevel(bobber ?? fightingRig?.float), true);
    if (wetLine.length < 2) return;
    const maxDepth = view.submerged ? Math.abs(hook.z - view.camera.z) / 23 : Math.abs(hook.z) / 23;
    const strength = (view.clarity ?? 0.83) * Math.exp(-maxDepth * (view.submerged ? 0.4 : 1.75));
    if (strength < 0.075) return;
    context.save();
    const opacity = view.submerged && state.phase === 'fight' ? .69 : .52;
    line(context, loadedLine(projectCable(view, wetLine), state, view, .43), `rgba(196,225,212,${strength * opacity})`, 0.9);
    if (fish && state.line.contact?.z < 0) drawContactReflection(context, view, wetLine, state.line.contact, strength);
    if (bobber || castRig) drawImmersedHook(context, state, view, hook, strength);
    context.restore();
  }

  function waterLevel(bobber) {
    return bobber ? (bobber.immersion == null ? .36 : .04) : 0;
  }

  function clipCable(points, level, underwater) {
    const section = [];
    let run = [];
    const inside = point => underwater ? point.z <= level : point.z >= level;
    const append = point => {
      const previous = run.at(-1);
      if (!previous || spanLength(previous, point) > .0001) run.push(point);
    };
    const finish = () => {
      if (run.length > 1) {
        if (section.length) section.push(null);
        section.push(...run);
      }
      run = [];
    };
    for (let i = 0; i < points.length; i += 1) {
      const point = points[i];
      const previous = points[i - 1];
      const included = inside(point);
      if (previous && inside(previous) !== included) {
        const fraction = (level - previous.z) / (point.z - previous.z);
        append({ ...pointBetween(previous, point, fraction), z: level });
        if (!included) finish();
      }
      if (included) append(point);
    }
    finish();
    return section;
  }

  function spanLength(a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }

  function sagForSlack(length, slack) {
    if (length <= .01 || slack <= .01) return 0;
    // The length of a parabolic span rises monotonically with its midpoint sag.
    const ratio = 1 + slack / length;
    let min = 0;
    let max = Math.min(2.6, 4 * Math.sqrt(slack * (length + slack)) / length);
    for (let step = 0; step < 9; step += 1) {
      const slope = (min + max) * .5;
      const arc = (Math.hypot(1, slope) + Math.asinh(slope) / slope) * .5;
      if (arc > ratio) max = slope;
      else min = slope;
    }
    return (min + max) * length / 8;
  }

  function cableSpan(a, b, slack, world, drift) {
    const points = [a];
    const length = spanLength(a, b);
    const horizontal = Math.hypot(b.x - a.x, b.y - a.y);
    const slope = (b.z - a.z) / Math.max(length, .01);
    const sag = sagForSlack(length, slack) * clamp(horizontal / Math.max(length * .13, .01), 0, 1);
    const downX = (b.x - a.x) / Math.max(horizontal, .01) * slope;
    const downY = (b.y - a.y) / Math.max(horizontal, .01) * slope;
    const downZ = horizontal / Math.max(length, .01);
    const crossflow = Math.min(sag * .23, 3.1);
    for (let index = 1; index < 13; index += 1) {
      const t = index / 13;
      const point = pointBetween(a, b, t);
      if (sag > .01) {
        const weight = 4 * t * (1 - t);
        point.x += weight * (downX * sag + clamp(drift?.driftX ?? 0, -1, 1) * crossflow);
        point.y += weight * (downY * sag + clamp(drift?.driftY ?? 0, -1, 1) * crossflow);
        point.z -= weight * downZ * sag;
        if (point.z < 0 && world?.sample) {
          const ground = world.sample(point.x, point.y);
          point.z = Math.max(point.z, ground.wet ? .08 - ground.depth * 23 : .08);
        }
      }
      points.push(point);
    }
    points.push(b);
    return points;
  }

  function projectCable(view, path) {
    return projectPath(view, view.submerged && view.occluded
      ? path.map(point => point && view.occluded(point.x, point.y, point.z) ? null : point) : path);
  }

  function loadedLine(points, state, view, scale = 1) {
    if (!state || !usesPhysicalRig(state) || state.phase !== 'fight' || view.reducedMotion) return points;
    const load = clamp(((state.line.ratio ?? state.line.tension ?? 0) - .72) / .28, 0, 1);
    if (!(load > 0)) return points;
    const amplitude = 1.17 * load ** 1.3 * scale;
    const time = view.time ?? 0;
    const tremor = [];
    for (let index = 0; index < points.length; index++) {
      const b = points[index];
      const a = points[index - 1];
      if (a && b) {
        const dx = b.x - a.x, dy = b.y - a.y;
        const length = Math.hypot(dx, dy);
        const samples = Math.min(7, Math.ceil(length / 9));
        for (let sample = 1; sample < samples; sample++) {
          const t = sample / samples;
          const offset = amplitude * Math.sin(Math.PI * t) ** 2 * Math.sin(time * 31 + index * 1.52 + t * 5);
          tremor.push({ x: a.x + t * dx - offset * dy / length, y: a.y + t * dy + offset * dx / length });
        }
      }
      tremor.push(b);
    }
    return tremor;
  }

  function drawWorldLine(context, view, path, tension, state) {
    const visiblePath = loadedLine(projectCable(view, path), state, view);
    const warning = tension > .78 && view.showGuide !== false;
    line(context, visiblePath, warning ? '#523b2daf' : '#283e3ea9', 2.35);
    line(context, visiblePath, view.submerged ? '#c6eee1ad' : warning ? '#f7ba81' : '#eee8c9d9', 1);
  }

  const contactTint = { reed: '194,222,177', log: '237,204,166', rock: '220,234,229' };

  function drawContactReflection(context, view, path, contact, clarity = 1) {
    if (!(contact?.pressureN > .8) || view.occluded?.(contact.x, contact.y, contact.z)) return;
    if (contact.z < 0) {
      const ground = view.world?.sample?.(contact.x, contact.y);
      if (ground && (!ground.wet || contact.z < -ground.depth * 23)) return;
    }
    const center = view.project(contact.x, contact.y, contact.z);
    if (!visible(center, view.width, view.height)) return;
    const index = path.findIndex(point => point && (point === contact || spanLength(point, contact) < .0001));
    if (index < 0) return;

    const bearing = clamp(contact.pressureN / 32, 0, 1);
    const slip = clamp(Math.abs(contact.slideMps ?? 0) / 1.6, 0, 1);
    const glint = view.reducedMotion ? 1 : 1 - slip * (.12 + Math.sin((view.time ?? 0) * (6 + slip * 7)) * .11);
    const length = Math.min(1.2 + bearing * .85, 9 * center.depth / view.camera.focal);
    const end = point => point && pointBetween(contact, point, Math.min(1, length / Math.max(.01, spanLength(contact, point))));
    const points = projectCable(view, [end(path[index - 1]), contact, end(path[index + 1])]);
    const opacity = (.26 + bearing * .47 + slip * .08) * glint * clarity;
    line(context, points, `rgba(${contactTint[contact.kind] ?? contactTint.rock},${opacity})`, 1.12 + bearing * .52);
  }

  function drawSleeve(context, grip, size, width, height, side) {
    context.save();
    context.translate(grip.x, grip.y);
    context.scale(size * side, size);
    const sleeveEdge = side === 1 ? width * 0.96 : width * 0.26;
    const endX = Math.max(50, side * (sleeveEdge - grip.x) / size + 35);
    const endY = (height - grip.y) / size + 49;
    const wool = context.createLinearGradient(15, -4, 48, 72);
    wool.addColorStop(0, '#7a6f4f');
    wool.addColorStop(0.30, '#5b583c');
    wool.addColorStop(0.62, '#393b2d');
    wool.addColorStop(1, '#202724');
    context.beginPath();
    context.moveTo(10, 12);
    context.bezierCurveTo(35, 12, 50, 43, endX, endY - 71);
    context.lineTo(endX, endY);
    context.lineTo(endX - 99, endY);
    context.bezierCurveTo(40, 92, 26, 51, 1, 24);
    context.closePath();
    context.fillStyle = wool;
    context.shadowColor = '#152a264a';
    context.shadowBlur = 18;
    context.shadowOffsetY = 8;
    context.fill();
    context.shadowBlur = 0;
    context.shadowOffsetY = 0;
    context.save();
    context.clip();
    context.strokeStyle = '#d1c29c12';
    context.lineWidth = 0.7;
    for (let strand = 0; strand < 46; strand++) {
      const x = 11 + strand * 3.1;
      const y = 24 + (strand * 19 % 87);
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + 14, y + 25);
      context.stroke();
    }
    context.restore();
    context.beginPath();
    context.moveTo(12, 15);
    context.bezierCurveTo(37, 19, 48, 42, 85, 62);
    context.strokeStyle = '#a2976f84';
    context.lineWidth = 1.5;
    context.stroke();
    context.beginPath();
    context.moveTo(13, 25);
    context.lineTo(23, 16);
    context.lineTo(30, 25);
    context.lineTo(18, 38);
    context.closePath();
    context.fillStyle = '#3b3e31';
    context.fill();
    line(context, [{ x: 18, y: 35 }, { x: 28, y: 24 }], '#a2a68c', 0.9);
    context.restore();
  }

  function drawHand(context, grip, size, side, angle) {
    context.save();
    context.translate(grip.x, grip.y);
    context.scale(size * side, size);
    context.rotate(angle * side);
    const skin = context.createLinearGradient(-6, -16, 12, 16);
    skin.addColorStop(0, '#676452');
    skin.addColorStop(0.35, '#4c4c3c');
    skin.addColorStop(0.70, '#313530');
    skin.addColorStop(1, '#191f1e');
    context.beginPath();
    context.moveTo(22, 20);
    context.bezierCurveTo(13, 23, 4, 15, -2, 13);
    context.bezierCurveTo(-8, 12, -14, 8, -13, 3);
    context.bezierCurveTo(-17, -1, -15, -7, -11, -8);
    context.bezierCurveTo(-12, -14, -7, -16, -3, -14);
    context.bezierCurveTo(8, -18, 14, -8, 17, -3);
    context.bezierCurveTo(21, 1, 22, 11, 26, 13);
    context.closePath();
    context.fillStyle = skin;
    context.fill();
    context.strokeStyle = '#2c2b21b2';
    context.lineWidth = 1.15;
    context.stroke();
    context.save();
    context.clip();
    for (let seam = 0; seam < 12; seam++) {
      const x = -11 + 2.7 * seam;
      line(context, [{ x, y: 12 }, { x: x + 19, y: -11 }], '#d1c29622', 0.55);
    }
    context.restore();
    for (let i = 0; i < 3; i += 1) {
      context.beginPath();
      context.moveTo(-13 + i * 1.3, -8 + i * 5.9);
      context.quadraticCurveTo(-10, -6 + i * 6, -4 + i * 1.6, -4 + i * 6);
      context.strokeStyle = i < 2 ? '#bd9071e0' : '#9c7458e0';
      context.lineWidth = 2.7;
      context.stroke();
    }
    context.beginPath();
    context.moveTo(-2, -13);
    context.bezierCurveTo(3, -22, 5, -19, 13, -10);
    context.quadraticCurveTo(17, -8, 18, -1);
    context.quadraticCurveTo(12, 2, 9, -1);
    context.quadraticCurveTo(6, -7, -2, -8);
    context.closePath();
    const thumb = context.createLinearGradient(4, -18, 10, -3);
    thumb.addColorStop(0, '#e5b391');
    thumb.addColorStop(0.43, '#be896a');
    thumb.addColorStop(0.46, '#535043');
    thumb.addColorStop(1, '#37392e');
    context.fillStyle = thumb;
    context.fill();
    line(context, [{ x: 2, y: -14 }, { x: 7, y: -12 }], '#f3d5a9', 0.8);
    context.restore();
  }

  function drawPaddleHand(context, hand, size, side, angle, open = 1) {
    context.save();
    context.translate(hand.x, hand.y);
    context.scale(size * side, size);
    context.rotate(angle * side);
    const cloth = context.createLinearGradient(-17, -16, 15, 14);
    cloth.addColorStop(0, '#696b54');
    cloth.addColorStop(0.47, '#4d5445');
    cloth.addColorStop(1, '#292f2c');
    context.beginPath();
    context.moveTo(16, 23);
    context.bezierCurveTo(5, 22, -8, 14, -13, 4);
    context.bezierCurveTo(-15, -2, -14, -8, -8, -11);
    context.bezierCurveTo(1, -15, 10, -8, 12, -1);
    context.bezierCurveTo(14, 6, 17, 13, 22, 19);
    context.closePath();
    context.fillStyle = cloth;
    context.fill();
    for (let finger = 0; finger < 4; finger++) {
      const x = -12 + finger * 6;
      const length = (finger === 1 || finger === 2 ? 17 : 13) * open;
      const end = x - 7 + finger * 0.65;
      context.beginPath();
      context.moveTo(x + 2, 2 - finger * 1.1);
      context.quadraticCurveTo(x - 3, -8, end, -10 - length);
      context.strokeStyle = '#393d32';
      context.lineWidth = 6.0;
      context.stroke();
      context.beginPath();
      context.moveTo(x - 1, -3 - length * 0.42);
      context.quadraticCurveTo(x - 4, -8 - length * 0.66, end, -10 - length);
      context.strokeStyle = finger === 0 ? '#b28b6e' : '#cca384';
      context.lineWidth = 3.75;
      context.stroke();
    }
    context.beginPath();
    context.moveTo(8, 4);
    context.quadraticCurveTo(16, -1, 20 + open * 3, -5 - open * 6);
    context.strokeStyle = '#4d5242';
    context.lineWidth = 6.3;
    context.stroke();
    line(context, [{ x: 18, y: -5 }, { x: 20 + open * 3, y: -5 - open * 6 }], '#cfa282', 3.8);
    line(context, [{ x: -7, y: 8 }, { x: 6, y: 11 }, { x: 14, y: 16 }], '#7c7d5a9c', 0.9);
    context.restore();
  }

  function grippedView(view, grip, tip, gripWeight = 1) {
    if (!view.projectHeld || !view.afloat || view.submerged || gripWeight <= 0) return view;
    const blendDistance = Math.max(1, Math.hypot(tip.x - grip.x, tip.y - grip.y, tip.z - grip.z) * 0.72);
    return { ...view, project: (x, y, z) => {
      const underwater = view.project(x, y, z);
      const near = view.projectHeld(x, y, z);
      if (!near || !underwater) return underwater ?? near;
      const span = Math.hypot(x - grip.x, y - grip.y, z - grip.z);
      const blend = 1 - (1 - smooth(span / blendDistance)) * gripWeight;
      return { x: mix(near.x, underwater.x, blend), y: mix(near.y, underwater.y, blend), depth: near.depth };
    } };
  }

  function rodPoints(state, view, grip, tip) {
    const { flex, action = 0.42 } = state.rod;
    const start = unproject(view, grip, 17);
    const load = flex ?? { x: 0, y: 0, z: 0 };
    const neutralTip = { x: tip.x - load.x, y: tip.y - load.y, z: tip.z - load.z };
    const tipAction = clamp((action - .32) / .44, 0, 1);
    const shaft = [start];
    for (let i = 1; i <= 38; i += 1) {
      const t = i / 38;
      const shape = mix(t * t * (3 - t) * .5, t ** 4 * (1.6 - .6 * t), tipAction);
      const point = pointBetween(start, neutralTip, t);
      point.x += shape * load.x;
      point.y += shape * load.y;
      point.z += shape * load.z;
      shaft.push(point);
    }
    return projectPath(grippedView(view, start, tip), shaft).filter(Boolean);
  }

  function drawShaft(context, curve, size, darkRod) {
    const last = curve.length - 1;
    const backs = [];
    const fronts = [];
    const shine = [];
    for (let i = 0; i <= last; i += 1) {
      const point = curve[i];
      const previous = curve[Math.max(0, i - 1)];
      const next = curve[Math.min(last, i + 1)];
      const length = Math.hypot(next.x - previous.x, next.y - previous.y) || 1;
      const nx = (next.y - previous.y) / length;
      const ny = -(next.x - previous.x) / length;
      const radius = (4.5 * (1 - i / last) ** 1.2 + 0.48) * size;
      fronts.push({ x: point.x + nx * radius, y: point.y + ny * radius });
      backs.push({ x: point.x - nx * radius, y: point.y - ny * radius });
      shine.push({ x: point.x + nx * radius * 0.45, y: point.y + ny * radius * 0.45 });
    }
    const base = curve[0];
    const tip = curve[last];
    const color = context.createLinearGradient(base.x, base.y, tip.x, tip.y);
    color.addColorStop(0, darkRod ? '#313c36' : '#4a473e');
    color.addColorStop(0.22, darkRod ? '#657068' : '#777367');
    color.addColorStop(0.59, darkRod ? '#343b32' : '#49483c');
    color.addColorStop(0.87, darkRod ? '#697569' : '#b9a287');
    color.addColorStop(1, '#373b31');
    const outline = [...fronts, ...backs.reverse()];
    context.beginPath();
    context.moveTo(outline[0].x, outline[0].y);
    for (const point of outline.slice(1)) context.lineTo(point.x, point.y);
    context.closePath();
    context.fillStyle = color;
    context.fill();
    context.lineWidth = 0.94 * size;
    context.strokeStyle = '#26322a';
    context.stroke();
    line(context, shine, darkRod ? '#9aab9fba' : '#eedaafbb', 0.85 * size);
  }

  function reelAnimation(state, view) {
    const rate = state.line?.reelRate ?? (state.line?.payingOut ? 0.7 : 0);
    const retrieving = rate < -0.01 && (!state.line?.reelMode || state.line.reelMode === 'retrieve');
    const payingOut = rate > 0.01;
    const poweredRate = retrieving || payingOut ? clamp(Math.abs(rate), 0, 3.1) : 0;
    const elapsed = state.elapsed ?? view.time;
    const visual = view.tackleVisual;
    const offset = elapsed * poweredRate * 7.8;
    const crank = visual ? visual.reel?.crank ?? 2.41 : retrieving && !view.reducedMotion ? 2.41 + offset : 2.41;
    const spool = visual ? visual.reel?.spool ?? 0 : view.reducedMotion ? 0 : payingOut ? -offset : offset;
    const prior = visual?.reel?.elapsed;
    const dt = !view.reducedMotion && Number.isFinite(prior) ? clamp(elapsed - prior, 0, 0.11) : 0;
    const motion = { elapsed, retrieving, payingOut, rate: poweredRate,
      crank: (crank + (retrieving ? poweredRate * dt * 7.8 : 0)) % tau,
      spool: (spool + (payingOut ? -10.6 : 12.2) * poweredRate * dt) % tau, };
    if (visual) visual.reel = motion;
    return motion;
  }

  function crankPoint(motion) {
    const angle = motion?.crank ?? 2.41;
    return { x: -25 + Math.cos(angle) * 26, y: 10 + Math.sin(angle) * 24 };
  }

  function reelScreenPoint(grip, rail, size, local) {
    const angle = Math.atan2(rail.y - grip.y, rail.x - grip.x) + Math.PI / 2;
    return { x: grip.x + (local.x * Math.cos(angle) - local.y * Math.sin(angle)) * size,
      y: grip.y + (local.x * Math.sin(angle) + local.y * Math.cos(angle)) * size, z: 0 };
  }

  function referencePose(state, view, net, tip, swim) {
    const { width, height, time, reducedMotion } = view;
    const { player } = state;
    const size = clamp(Math.min(width / 870, height / 430), 0.48, 1.7);
    const floating = swim?.floating ?? Number(Boolean(view.afloat));
    const walk = reducedMotion ? 0 : clamp((player.walkSpeed ?? 0) / 72, 0, 1) * (1 - floating);
    const gait = (player.stepDistance ?? time * 30) * tau / 28;
    const stepSide = Math.sin(gait) * walk * (player.wet ? 3.6 : 5);
    const stepHeight = Math.cos(gait * 2) * walk * 3;
    const brace = player.braceLevel ?? Number(Boolean(player.bracing));
    const motion = state.castMotion;
    const cast = motion?.progress ?? 1;
    const sideCast = motion?.demo && motion.style === 'side';
    const loading = motion?.flight ? (motion.load ?? 0) : smooth(cast / 0.18) * (1 - smooth((cast - 0.18) / 0.21));
    const follow = motion?.flight ? (motion.follow ?? 0) : smooth((cast - 0.17) / 0.28) * (1 - smooth((cast - 0.48) / 0.52));
    const strike = state.events?.findLast(event => event.type === 'hook');
    const natural = state.mode === 'pond' && !state.comparison;
    const hookSet = natural ? state.hookSet : null;
    const strokeEnd = hookSet?.seatedAt ?? hookSet?.endedAt;
    const release = Number.isFinite(strokeEnd) ? 1 - smooth((state.elapsed - strokeEnd) / .36) : 1;
    const load = hookSet ? smooth((hookSet.loadN ?? 0) / 19) * release : 0;
    const raise = natural ? (hookSet ? smooth((hookSet.tipTravelM ?? 0) / .45) * release + load * .18 : 0)
      : strike && state.phase === 'fight' ? 1 - smooth((state.elapsed - strike.time) / 0.27) : 0;
    const singleHanded = net?.weight ?? 0;
    const turnX = reducedMotion ? 0 : clamp((view.lookSwing?.x ?? 0) * 64, -12, 12);
    const turnY = reducedMotion ? 0 : clamp((view.lookSwing?.y ?? 0) * 44, -8, 8);
    const effort = (view.swimEffort ?? 0) * floating * (swim?.strength ?? 1);
    const linePull = floating > 0 && state.phase === 'fight' ? clamp(state.line.ratio ?? 0, 0, 1.2) : 0;
    const wetStroke = reducedMotion ? 0 : Math.sin((view.swimStroke ?? 0) * tau) * effort;
    const rodBearing = Math.sin((state.rod.yaw ?? view.camera.yaw) - view.camera.yaw);
    const carryX = (0.035 + rodBearing * (0.025 + linePull * 0.019)) * floating;
    const carryY = 0.91 - linePull * 0.051 + (1 - (swim?.strength ?? 1)) * 0.045;
    const grip = {
      x: width * (0.70 + carryX) + (stepSide + turnX + wetStroke * 7 + loading * (sideCast ? 40 : 31)
        - follow * (sideCast ? 52 : 36) + brace * 9 + load * 5 + singleHanded * 9) * size,
      y: height * mix(0.81, carryY, floating) + (stepHeight - turnY + wetStroke * 5 + loading * (sideCast ? 6 : 17)
        - follow * (sideCast ? 7 : 34) + brace * 12 - raise * 17 - singleHanded * 6) * size,
    };
    const curve = rodPoints(state, view, grip, tip);
    const support = curve[Math.min(curve.length - 1, 6)] ?? grip;
    const rail = curve[Math.min(curve.length - 1, 3)] ?? grip;
    const tucked = { x: width * 0.24, y: height + 46 * size, z: 0 };
    const nearRod = { x: support.x, y: support.y, z: 0 };
    const reel = state.rig?.reel?.capacity > 0 ? reelAnimation(state, view) : null;
    const reelHand = { x: grip.x - 45 * size, y: grip.y + 16 * size, z: 0 };
    const leftIdle = reel ? pointBetween(tucked, reelHand, 0.94) : tucked;
    const supportAmount = Math.max(brace, loading * 0.68, load * .26);
    const braceGrip = reel?.retrieving && !view.afloat ? reelScreenPoint(grip, rail, size, crankPoint(reel))
      : pointBetween(leftIdle, nearRod, supportAmount);

    const netBearing = net?.natural ? Math.sin(net.yaw - view.camera.yaw) : 0;
    const readyNet = { x: width * 0.29 + 18 * size * (net?.extension ?? 0) + netBearing * 24 * size,
      y: height * 0.88 - 31 * size * (net?.extension ?? 0) - (net?.natural ? 22 * net.haul * size : 0), z: 0 };
    const left = pointBetween(braceGrip, readyNet, singleHanded);
    const angle = clamp(Math.atan2(rail.x - grip.x, grip.y - rail.y) * 0.46, -0.4, 0.4);
    return { size, grip, curve, left, angle, tip, reel };
  }

  function drawReel(context, state, grip, rail, size, motion) {
    if (!state.rig?.reel?.capacity) return;
    const angle = Math.atan2(rail.y - grip.y, rail.x - grip.x);
    context.save();
    context.translate(grip.x, grip.y);
    context.rotate(angle + Math.PI / 2);
    context.scale(size, size);
    const body = context.createLinearGradient(-37, -30, -5, 23);
    body.addColorStop(0, '#1a2322');
    body.addColorStop(0.41, '#788278');
    body.addColorStop(0.58, '#334241');
    body.addColorStop(1, '#101a1b');
    context.beginPath();
    context.moveTo(-2, -18);
    context.lineTo(-13, -8);
    context.bezierCurveTo(-38, 1, -34, 11, -39, 20);
    context.lineTo(-25, 28);
    context.bezierCurveTo(-16, 20, -10, 10, -4, 5);
    context.lineTo(6, -8);
    context.closePath();
    context.fillStyle = body;
    context.fill();
    context.strokeStyle = '#0d171a';
    context.lineWidth = 1.7;
    context.stroke();
    const spool = context.createLinearGradient(-44, 0, -20, 0);
    spool.addColorStop(0, '#82908b');
    spool.addColorStop(0.27, '#d0c7a5');
    spool.addColorStop(0.55, '#66796f');
    spool.addColorStop(1, '#1c2d30');
    const stroke = motion?.retrieving ? Math.sin(motion.spool) * 1.2 : 0;
    oval(context, -31, -15 + stroke, 12.5, 18, '#1b2422');
    oval(context, -34, -14 + stroke, 9.8, 16.2, spool);
    oval(context, -37, -17 + stroke, 6.5, 12.6, '#263c35');
    for (let wind = 0; wind < 7; wind++) {
      const t = Math.sin((motion?.spool ?? 0) + wind * 0.72) * (motion?.payingOut ? 1.7 : motion?.retrieving ? 1.0 : 0);
      line(context, [{ x: -43 + wind * 1.44 + t, y: -25 + stroke }, { x: -43 + wind * 1.56 + t, y: -8 + stroke }], '#d8dec08c', 0.63);
    }
    const cast = state.castMotion?.flight ? state.castMotion : null;
    const bailOpen = cast ? smooth(cast.progress / .17) * (1 - smooth((cast.flightProgress - .79) / .21)) : 0;
    context.beginPath();
    context.moveTo(-20, -25);
    context.bezierCurveTo(-54 + bailOpen * 5, -40 - bailOpen * 19, -58 - bailOpen * 5, -7 - bailOpen * 15, -36, -3);
    context.strokeStyle = '#b6b8a3';
    context.lineWidth = 1.4;
    context.stroke();
    const knob = crankPoint(motion);
    line(context, [{ x: -25, y: 10 }, { x: mix(-25, knob.x, 0.72), y: mix(10, knob.y, 0.72) - 3 }, knob], '#c6c2a8', 2.15);
    oval(context, knob.x, knob.y, 6.6, 4.5, '#1f2b31');
    context.restore();
  }

  function drawRod(context, state, view, pose) {
    const { width, height } = view;
    const { size, grip, curve, angle } = pose;
    const point = curve[Math.min(curve.length - 1, 3)] ?? { x: grip.x - 55, y: grip.y - 65 };
    const length = Math.hypot(grip.x - point.x, grip.y - point.y) || 1;
    const tail = {
      x: grip.x + (grip.x - point.x) / length * 83 * size,
      y: grip.y + (grip.y - point.y) / length * 83 * size,
    };
    drawSleeve(context, grip, size, width, height, 1);

    line(context, [tail, grip], '#172824', 15 * size);
    line(context, [tail, grip], '#333a36', 11.2 * size);
    line(context, [tail, grip], '#7c7962', 2 * size);
    drawReel(context, state, grip, point, size, pose.reel);
    if (curve.length > 1) {
      const tipVisible = cameraDepth(view.camera, pose.tip) >= nearDepth;
      drawShaft(context, curve, size, state.rig?.rod?.id === 'firm45');
      for (const position of [0.18, 0.34, 0.52, 0.7, 0.87, 1]) {
        const i = Math.round(position * 38);
        if (i >= curve.length || (i === curve.length - 1 && !tipVisible)) break;
        const point = curve[i];
        const previous = curve[i - 1];
        const dx = point.x - previous.x;
        const dy = point.y - previous.y;
        const normal = Math.max(1, Math.hypot(dx, dy));
        const ring = (4.8 * (1 - position) + 1.0) * size;
        line(context, [{ x: point.x - dy / normal * ring, y: point.y + dx / normal * ring },
          { x: point.x + dy / normal * ring, y: point.y - dx / normal * ring }], '#423d30', (1.6 - position * 0.4) * size);
        if (state.rig?.reel?.capacity && position < 0.95) {
          context.beginPath();
          context.ellipse(point.x - dy / normal * ring * 1.68, point.y + dx / normal * ring * 1.68,
            ring * 0.78, ring * 0.52, Math.atan2(dy, dx), 0, tau);
          context.strokeStyle = '#b4b8aa';
          context.lineWidth = 0.8 * size;
          context.stroke();
        }
      }
    }
    drawHand(context, grip, size, 1, angle);
  }

  function naturalNetFrame(state, view, motion) {
    const recovery = !state.netMotion;
    const landed = motion.outcome === 'caught';
    const age = recovery ? Math.max(0, state.elapsed - motion.endedAt) : 0;
    const drawIn = smooth(age / (landed ? .58 : .48));
    if (recovery && !landed && drawIn >= 1) return null;
    const progress = motion.progress ?? 1;
    const extend = smooth(progress / .42);
    const weight = smooth(progress / .23) * (landed ? 1 : 1 - drawIn);
    const haul = landed ? smooth(age / .46) : 0;
    const back = drawIn * (landed ? .34 : .78);
    const x = mix(motion.x, state.player.x, back);
    const y = mix(motion.y, state.player.y, back);
    const z = motion.z + drawIn * (landed ? motion.kind === 'air' ? 10 : 20 : 13);
    const ground = view?.world?.sample?.(x, y);
    const hangingDrop = mix(7, 11, smooth((z + 3) / 14)) + (motion.capture ? 2.9 : 0);
    const drop = ground?.wet ? Math.min(hangingDrop, Math.max(1, z + ground.depth * 23 - .25)) : hangingDrop;
    return { ...motion, x, y, z, natural: true, weight, haul, drop, extension: extend * (1 - drawIn * (landed ? .62 : 1)),
      tilt: (motion.tilt ?? .08) + (landed ? haul * .16 : drawIn * .09),
      captureBlend: motion.capture ? smooth((state.elapsed - motion.capture.at) / .20) : 0 };
  }

  function netFrame(state, view) {
    const { netMotion, netFinish, player, fish } = state;
    const head = netMotion ?? netFinish ?? (state.phase === 'caught' ? fish : null);
    if (!head) return null;
    if (usesPhysicalRig(state) && (netMotion ?? netFinish)) return naturalNetFrame(state, view, head);
    const yaw = head.yaw ?? Math.atan2(head.y - player.y, head.x - player.x);
    const frame = { ...head, z: head.z ?? 1.4, yaw, radiusX: head.radiusX ?? 13, radiusY: head.radiusY ?? 10 };
    if (netMotion) {
      const extension = smooth(netMotion.progress / 0.42);
      return { ...frame, extension, weight: smooth(netMotion.progress / 0.22), captureBlend: 0 };
    }
    const landed = state.phase === 'caught' || netFinish?.outcome === 'caught';
    const elapsed = state.elapsed - (netFinish?.endedAt ?? state.elapsed);
    const drawIn = smooth(elapsed / (landed ? 0.56 : 0.50));
    if (!landed && drawIn >= 1) return null;
    const back = landed ? 0.27 : 0.77;
    return {
      ...frame, x: mix(frame.x, player.x, drawIn * back), y: mix(frame.y, player.y, drawIn * back),
      z: frame.z + drawIn * (frame.kind === 'air' ? landed ? 10 : 3 : landed ? 19 : 12), extension: 1 - drawIn,
      weight: landed ? 1 : 1 - drawIn, captureBlend: landed ? smooth(elapsed / 0.20) : 0,
    };
  }

  function netRodPose(state, net) {
    if (state.phase !== 'caught' || !net?.natural || !net.releaseRod) return state;
    const amount = smooth((state.elapsed - net.endedAt) / .22);
    if (amount >= 1) return state;
    const { releaseRod } = net;
    const { rod } = state;
    return { ...state, rod: { ...rod,
      tip: { ...rod.tip, ...pointBetween(releaseRod.tip, rod.tip, amount) },
      flex: pointBetween(releaseRod.flex, rod.flex, amount), bend: mix(releaseRod.bend, rod.bend, amount) } };
  }

  function netPoint(net, ahead, side, depth = 0) {
    const x = Math.cos(net.yaw);
    const y = Math.sin(net.yaw);
    const hang = ahead - depth * net.radiusX * .13;
    return { x: net.x + x * hang - y * side, y: net.y + y * hang + x * side,
      z: net.z + ahead * net.tilt - depth * net.drop };
  }

  function drawNetBag(context, view, net, wet, drawCatch) {
    const opacity = net.weight * (wet ? .64 : 1);
    if (opacity <= .03) {
      drawCatch?.();
      return;
    }
    const behind = { rim: [], mesh: [] };
    const foreground = { rim: [], mesh: [] };
    const center = cameraDepth(view.camera, net);
    const stripe = (points, part) => {
      const clipped = clipCable(points, .04, wet);
      for (let index = 1; index < clipped.length; index++) {
        const a = clipped[index - 1], b = clipped[index];
        if (!a || !b) continue;
        const side = cameraDepth(view.camera, a) + cameraDepth(view.camera, b) >= center * 2 ? behind : foreground;
        side[part].push(a, b, null);
      }
    };
    const levels = [{ down: 0, width: 1 }, { down: .27, width: .84 }, { down: .53, width: .63 },
      { down: .78, width: .38 }, { down: 1, width: .13 }];
    const knot = (level, angle) => netPoint(net, Math.cos(angle) * net.radiusX * level.width,
      Math.sin(angle) * net.radiusY * level.width, level.down);
    for (const level of levels) {
      const segments = level.down === 0 ? 30 : 18;
      stripe(Array.from({ length: segments + 1 }, (_, i) => knot(level, i / segments * tau)), level.down === 0 ? 'rim' : 'mesh');
    }
    for (let strand = 0; strand < 14; strand++) {
      stripe(levels.map(level => knot(level, strand / 14 * tau - level.down * .13)), 'mesh');
    }
    const paint = (side, near) => {
      const rim = projectPath(view, side.rim);
      const mesh = projectPath(view, side.mesh);
      if (mesh.length) line(context, mesh, wet ? '#7eaaa3' : near ? '#acbeaa' : '#506c62', near ? .92 : .76);
      if (rim.length) {
        line(context, rim, wet ? '#263e3c' : '#263735', wet ? 2.9 : 3.7);
        line(context, rim, wet ? '#87a798' : '#c4ae80', wet ? 1.3 : 2.0);
      }
    };
    context.save();
    const baseAlpha = context.globalAlpha;
    context.globalAlpha = baseAlpha * opacity;
    paint(behind, false);
    context.globalAlpha = baseAlpha;
    drawCatch?.();
    context.globalAlpha = baseAlpha * opacity;
    paint(foreground, true);
    context.restore();
  }

  function drawContainedFish(context, view, lifted) {
    globalThis.FishingFishMesh?.draw(context, lifted.fish, view, { z: lifted.z, ...lifted.posture, clarity: view.clarity });
  }

  function drawNetHandle(context, view, net, pose, wet) {
    const { left, size } = pose;
    const grip = unproject(view, left, 18);
    const fork = netPoint(net, -net.radiusX * 1.11, 0);
    const branches = [netPoint(net, -net.radiusX * .92, -net.radiusY * .39), fork,
      netPoint(net, -net.radiusX * .92, net.radiusY * .39)];
    context.save();
    context.globalAlpha *= net.weight * (wet ? .73 : 1);
    for (const segment of [[grip, fork], branches]) {
      const shaft = projectPath(view, clipCable(segment, .04, wet));
      line(context, shaft, wet ? '#314b44' : '#253833', (wet ? 5.4 : 7.1) * size);
      line(context, shaft, wet ? '#86a998' : '#a79368', (wet ? 3.4 : 4.4) * size);
      if (!wet) line(context, shaft, '#ded0a4', 1.1 * size);
    }
    context.restore();
  }

  function drawNaturalNet(context, state, view, net, pose, drawCatch) {
    const { left, size } = pose;
    drawNetHandle(context, view, net, pose, false);
    drawNetBag(context, view, net, false, drawCatch);
    if (left.y < view.height + 22 * size) drawHand(context, left, size * .75, -1, .51 + .12 * net.extension);

    if (view.reducedMotion || net.kind !== 'water' || !net.haul || net.haul >= .98) return;
    const age = Math.max(0, state.elapsed - net.endedAt);
    for (let index = 0; index < 5; index++) {
      const fall = age - (.08 + index * .052);
      if (fall <= 0 || fall > .25) continue;
      const source = netPoint(net, -1, (index - 2) * net.radiusY * .22, .88);
      const z = source.z - 108 * fall ** 2;
      const p = z > .04 ? view.project(source.x, source.y, z) : null;
      if (!p) continue;
      const width = clamp(view.camera.focal / p.depth * .15, .55, 1.4);
      oval(context, p.x, p.y, width, width * 1.9, `rgba(222,244,225,${.55 * (1 - fall / .25)})`);
    }
  }

  function drawNet(context, state, view, net, pose, drawCatch) {
    const { player, netMotion } = state;
    const { width, height } = view;
    const { left, size } = pose;
    const armVisible = left.y < height + 22 * size;
    if (armVisible) drawSleeve(context, left, size * 0.80, width, height, -1);
    if (!net) {
      if (armVisible) drawHand(context, left, size * 0.75, -1, pose.reel?.retrieving ? 0.41 + Math.sin(pose.reel.crank) * 0.25 : 0.51);
      return;
    }
    if (net.natural) {
      drawNaturalNet(context, state, view, net, pose, drawCatch);
      return;
    }

    const aheadX = Math.cos(net.yaw);
    const aheadY = Math.sin(net.yaw);
    const tilt = net.kind === 'air' ? 0.035 + 0.11 * (1 - net.extension) : 0.08 + 0.12 * (1 - net.extension);
    const model = (u, v, z = 0) => ({ x: net.x + aheadX * u - aheadY * v,
      y: net.y + aheadY * u + aheadX * v, z: net.z + u * tilt + z });
    const hoop = [];
    for (let i = 0; i <= 30; i += 1) {
      const t = i / 30 * tau;
      hoop.push(model(Math.cos(t) * net.radiusX, Math.sin(t) * net.radiusY));
    }
    context.save();
    context.globalAlpha = clamp(net.weight * 1.7, 0, 1);
    const fork = model(-net.radiusX, 0);
    const handle = projectPath(view, [unproject(view, left, 18), fork]);
    line(context, handle, '#263938', 7.2 * size);
    line(context, handle, '#aa9770', 4.5 * size);
    line(context, handle, '#e0d2a4', 1.3 * size);
    for (let offset = -0.8; offset < 0.9; offset += 0.21) {
      const edge = Math.sqrt(1 - offset * offset);
      const u = net.radiusX * offset;
      const v = net.radiusY * offset;
      const dip = -4.3 * edge;
      line(context, projectPath(view, [model(-net.radiusX * edge, v), model(0, v, dip), model(net.radiusX * edge, v)]), '#48594ecf', 0.88);
      line(context, projectPath(view, [model(u, -net.radiusY * edge), model(u, 0, dip), model(u, net.radiusY * edge)]), '#d0d0aeb1', 0.75);
    }
    const rim = (points) => {
      line(context, points, '#253b34d2', 3.5);
      line(context, points, '#c6ae79', 2);
    };
    if (drawCatch) {
      const behind = [], foreground = [];
      const centerDepth = cameraDepth(view.camera, net);
      for (let index = 1; index < hoop.length; index++) {
        const a = hoop[index - 1], b = hoop[index];
        const farSide = cameraDepth(view.camera, a) + cameraDepth(view.camera, b) >= centerDepth * 2;
        (farSide ? behind : foreground).push(...projectPath(view, [a, b]), null);
      }
      rim(behind);
      drawCatch();
      rim(foreground);
    } else rim(projectPath(view, hoop));
    context.restore();
    if (armVisible) drawHand(context, left, size * 0.75, -1, 0.51 + 0.12 * net.extension);
    if (netMotion && net.kind !== 'air' && net.z < 3 && Math.hypot(net.x - player.x, net.y - player.y) > net.radiusX) {
      ripple(context, view.project, net, 6 + netMotion.progress * 11, 0.25);
    }
  }

  function drawAim(context, view) {
    const { width, height, preview, rodControl, tracking } = view;
    const manual = preview?.manualAim === true;
    const landing = manual && Number.isFinite(preview.x) && Number.isFinite(preview.y)
      ? view.project(preview.x, preview.y, 0) : null;
    const landingVisible = visible(landing, width, height);
    const lost = manual && !landingVisible;
    const x = landingVisible ? landing.x : width / 2;
    const y = landingVisible ? landing.y : height / 2;
    if (view.showGuide === false) {
      oval(context, x, y, 1.15, 1.15, lost ? '#d9dfd050' : '#e4eee294');
      return;
    }
    const shade = lost ? '#d9dfd061' : preview?.valid ? '#fce8ab' : tracking ? '#c9ebc5' : '#e8ebe0cf';
    const marks = [{ x: x - 11, y }, { x: x - 5, y }, null, { x: x + 5, y }, { x: x + 11, y },
      null, { x, y: y - 11 }, { x, y: y - 5 }, null, { x, y: y + 5 }, { x, y: y + 11 }];
    line(context, marks, lost ? '#233a324e' : '#233a32b5', 3.15);
    line(context, marks, shade, 1.15);
    oval(context, x, y, 1.4, 1.4, shade);
    if (rodControl) {
      context.beginPath();
      context.arc(x, y, 17, Math.PI * 0.77, Math.PI * 1.23);
      context.moveTo(x + 17 * Math.cos(-0.72), y + 17 * Math.sin(-0.72));
      context.arc(x, y, 17, -0.72, 0.72);
      context.strokeStyle = '#e7ca89b0';
      context.lineWidth = 1;
      context.stroke();
    }
    if (tracking) {
      line(context, [{ x: x - 6, y: y + 24 }, { x, y: y + 28 }, { x: x + 6, y: y + 24 }], '#cee5bfc8', 1.2);
    }
  }

  function drawBearing(context, target, view) {
    if (view.showGuide === false) return;
    const { project, camera, width, height } = view;
    const screen = project(target.x, target.y, target.z ?? 0.25);
    if (visible(screen, width, height, 25)) return;
    const bearing = Math.atan2(target.y - camera.y, target.x - camera.x) - camera.yaw;
    const sign = Math.sin(bearing) < 0 ? -1 : 1;
    const x = screen ? clamp(screen.x, 28, width - 28) : sign < 0 ? 28 : width - 28;
    const y = screen ? clamp(screen.y, 60, height - 68) : height * 0.54;
    const angle = screen ? Math.atan2(screen.y - height / 2, screen.x - width / 2) : sign < 0 ? Math.PI : 0;
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    oval(context, 0, 0, 12, 12, '#273e38a8');
    line(context, [{ x: -4, y: -4.5 }, { x: 1, y: 0 }, { x: -4, y: 4.5 }], '#f7e2a5', 1.6);
    context.restore();
  }

  function drawWaterOverlay(context, state, view) {
    const { width, height, reducedMotion } = view;
    const event = state.events?.at(-1);
    const age = state.elapsed - (event?.time ?? state.elapsed);
    if (event?.type !== 'fallen' || age > 1.8) return;
    const surge = reducedMotion ? 0.45 : clamp(age * 3.3, 0, 1);
    const lower = height * (1 - surge * 0.74);
    const wash = context.createLinearGradient(0, lower, 0, height);
    wash.addColorStop(0, '#2d666300');
    wash.addColorStop(0.4, '#77a49a59');
    wash.addColorStop(1, '#234e4acc');
    context.fillStyle = wash;
    context.fillRect(0, lower, width, height - lower);
    if (reducedMotion) return;
    const opacity = clamp(0.85 - age, 0, 1);
    for (let i = 0; i < 24; i += 1) {
      const offset = (i * 0.61803398875) % 1;
      const peak = Math.sin(Math.min(1, age * (1.2 + offset)) * Math.PI);
      const x = width / 2 + (offset - 0.5) * width * (0.7 + age);
      const y = height * (0.94 - peak * (0.17 + 0.6 * ((i * 0.38) % 1)));
      oval(context, x, y, 1.6 + offset * 2.4, 2.2 + offset * 6.2, `rgba(231,246,237,${opacity * 0.65})`);
    }
  }

  function fishingLine(state, view, tip, terminal, bobber, fish, lifted) {
    if (terminal) return cableSpan(tip, terminal, 0);
    if (bobber) {
      const entry = tip.z > waterLevel(bobber) ? floatLineEntry(bobber, tip) : tip;
      const eye = bobber.guideEye ?? floatPoint(bobber, -2.76);
      const mouth = usesPhysicalRig(state) ? bobber.biteAction?.mouth : null;
      const hook = mouth ?? { x: bobber.hookX ?? bobber.x, y: bobber.hookY ?? bobber.y, z: -(bobber.hookDepth ?? 0) * 23 };
      const measured = state.line.slackLength;
      const settle = Number.isFinite(bobber.landingForce) && Number.isFinite(bobber.landedAt)
        ? smooth((state.elapsed - bobber.landedAt) / .32) : 1;
      const slack = (Number.isFinite(measured) ? measured : (1 - (bobber.lineTautness ?? 0)) * 2.6) * settle;
      const path = entry !== tip ? cableSpan(tip, entry, slack, view.world, bobber) : [tip];
      if (eye.z > hook.z || bobber.guideEye) path.push(eye);
      path.push(hook);
      return path;
    }
    if (!fish || (!lifted && state.phase !== 'fight')) return [];

    const z = (fish.air ?? 0) > .12 ? fish.air : -(fish.depth ?? 0) * 23;
    const end = lifted ? fishMouth(lifted.fish, lifted.z, lifted.posture) : fishMouth(fish, z);
    const contact = state.phase === 'fight' ? state.line.contact : null;
    const anchors = contact ? [tip, contact, end] : [tip, end];
    const entry = !lifted ? state.line.waterPoint : null;
    if (entry) {
      const leg = anchors.findIndex((point, index) => index > 0 && (anchors[index - 1].z > 0) !== (point.z > 0));
      if (leg > 0) anchors.splice(leg, 0, entry);
    }
    const slack = lifted?.contained ? Math.max(0, (state.line.length ?? 0) - spanLength(tip, end))
      : lifted ? 0 : Math.max(0, state.line.slackLength ?? 0);
    const legs = anchors.slice(1);
    const lengths = legs.map((point, index) => spanLength(anchors[index], point));
    const total = lengths.reduce((sum, length) => sum + length, 0);
    return legs.flatMap((point, index) => {
      const span = cableSpan(anchors[index], point, slack * lengths[index] / Math.max(total, .01), view.world);
      if (index < legs.length - 1) span.pop();
      return span;
    });
  }

  function splitCableAtFloat(cable, distance) {
    let remaining = distance;
    for (let index = cable.length - 1; index > 0; index--) {
      const a = cable[index - 1];
      const b = cable[index];
      const length = spanLength(a, b);
      if (remaining <= length || index === 1) {
        const eye = pointBetween(b, a, clamp(remaining / Math.max(length, .001), 0, 1));
        return { eye, head: [...cable.slice(0, index), eye], tail: [eye, ...cable.slice(index)] };
      }
      remaining -= length;
    }
    return null;
  }

  function blendCableLeg(from, to, progress) {
    const points = [];
    const segments = Math.max(from.length, to.length) - 1;
    const sample = (leg, fraction) => {
      const index = fraction * (leg.length - 1);
      return pointBetween(leg[Math.floor(index)], leg[Math.ceil(index)], index % 1);
    };
    for (let index = 0; index <= segments; index++) {
      const fraction = index / segments;
      points.push(pointBetween(sample(from, fraction), sample(to, fraction), progress));
    }
    return points;
  }

  function releasedFloatEye(hookSet, elapsed, tip, fish, mountedEye, guideSeconds) {
    if (!hookSet?.mount) return null;
    const progress = (elapsed - hookSet.seatedAt - guideSeconds) / .12;
    if (!(progress >= 0 && progress < 1)) return null;
    const body = { x: fish.x, y: fish.y, z: fish.air > 0 ? fish.air : -(fish.depth ?? 0) * 23 };
    const along = clamp(hookSet.mount.spacing / Math.max(1, spanLength(body, tip)), 0, .95);
    const releaseEye = pointBetween(body, tip, along);
    return pointBetween(releaseEye, mountedEye, smooth(progress));
  }

  function naturalFightingRig(state, view, tip, fish, lifted) {
    if (!usesPhysicalRig(state) || !(state.phase === 'fight' || lifted?.contained) || !state.bobber || !fish) return null;
    const { bobber, hookSet, line } = state;
    const oldEye = hookSet?.mount?.eye ?? floatPoint(bobber, -2.76);
    const oldMouth = bobber.biteAction?.mouth;
    if (!oldMouth) return null;
    const fight = fishingLine(state, view, tip, null, null, fish, lifted);
    const mounted = splitCableAtFloat(fight, hookSet?.mount?.spacing ?? spanLength(oldEye, oldMouth));
    if (!mounted) return null;
    const seatedAt = hookSet?.seatedAt ?? state.events?.findLast(event => event.type === 'hook')?.time;
    const guideSeconds = hookSet?.floatGuideSeconds ?? .20;
    const progress = lifted || line.contact || !Number.isFinite(seatedAt) ? 1
      : smooth((state.elapsed - seatedAt) / guideSeconds);
    const guide = lifted || line.contact ? null
      : hookSet?.floatGuide ?? releasedFloatEye(hookSet, state.elapsed, tip, fish, mounted.eye, guideSeconds);
    const seatSlack = hookSet?.seatSlackM != null ? hookSet.seatSlackM * 25
      : Math.max(0, (line.length ?? 0) - spanLength(tip, oldEye) - spanLength(oldEye, oldMouth));
    let cable = [...mounted.head, ...mounted.tail.slice(1)];
    let eye = guide ?? mounted.eye;
    if (!guide && progress < 1 && oldEye.z > oldMouth.z) {
      const handoff = { ...state, line: { ...line, slackLength: seatSlack } };
      const old = fishingLine(handoff, view, tip, null, bobber, null, null);
      const beforeEye = old.slice(0, -1);
      const blendedHead = blendCableLeg(beforeEye, mounted.head, progress);
      const blendedTail = blendCableLeg([oldEye, fight.at(-1)], mounted.tail, progress);
      cable = [...blendedHead, ...blendedTail.slice(1)];
      eye = blendedHead.at(-1);
    }
    const upstream = mounted.head.at(-2);
    const lean = .38 / Math.max(3, spanLength(upstream, mounted.eye));
    const tiltX = mix(bobber.tiltX ?? 0, (upstream.x - mounted.eye.x) * lean, progress);
    const tiltY = mix(bobber.tiltY ?? 0, (upstream.y - mounted.eye.y) * lean, progress);
    const stem = -2.76 / Math.hypot(tiltX, tiltY, 1);
    const float = { ...bobber, x: eye.x - stem * tiltX, y: eye.y - stem * tiltY, z: eye.z - stem,
      tiltX, tiltY, immersion: 0, driftX: (bobber.driftX ?? 0) * (1 - progress), driftY: (bobber.driftY ?? 0) * (1 - progress) };
    if (guide) {
      const routedFloat = { ...float, guideEye: guide, biteAction: { mouth: fight.at(-1) } };
      const guided = progress === 0 ? { ...state, line: { ...line, slackLength: seatSlack } } : state;
      cable = fishingLine(guided, view, tip, null, routedFloat, null, null);
    }
    return { cable, float };
  }

  function drawDroppedRod(context, state, view) {
    const drop = state.droppedRod;
    if (!drop || !Number.isFinite(drop.releasedAt)) return null;
    const age = state.elapsed - drop.releasedAt;
    if (age < 0) return null;
    const visual = view.tackleVisual;
    if (visual && visual.releaseAt !== drop.releasedAt) {
      visual.releaseAt = drop.releasedAt;
      const gap = drop.releasedAt - (visual.heldGrip?.elapsed ?? -Infinity);
      visual.releaseGrip = gap >= 0 && gap < 0.25 ? visual.heldGrip : null;
    }
    const oldGrip = visual?.releaseGrip;
    const anchor = { x: drop.x, y: drop.y, z: drop.z };
    const original = oldGrip?.world ?? anchor;
    const sourceTip = drop.tip ?? { ...anchor, z: anchor.z + 10 };
    const length = Number.isFinite(drop.length) ? drop.length : Math.max(31, Math.hypot(sourceTip.x - anchor.x, sourceTip.y - anchor.y));
    const settling = view.reducedMotion ? 1 : smooth(age / clamp(0.39 + Math.abs(drop.z) * 0.013, 0.39, 0.61));
    const floatZ = 0.08 + (view.reducedMotion ? 0 : Math.sin(view.time * 2.8 + drop.x * 0.09) * 0.26);
    const yaw = (drop.yaw ?? 0) + settling * 0.11 + (view.reducedMotion ? 0 : Math.sin(view.time * 0.95) * settling * 0.045);
    const direction = { x: Math.cos(yaw), y: Math.sin(yaw) };
    const grip = pointBetween(original, { x: anchor.x, y: anchor.y, z: floatZ - 0.25 }, settling);
    const tip = pointBetween(sourceTip, { x: anchor.x + direction.x * length, y: anchor.y + direction.y * length, z: floatZ + 0.52 }, settling);
    const tail = { x: grip.x - direction.x * 7.6, y: grip.y - direction.y * 7.6, z: grip.z - 0.22 };
    const releaseView = grippedView(view, grip, tip, 1 - settling);
    const shaft = projectPath(releaseView, [grip, pointBetween(grip, tip, 0.43), pointBetween(grip, tip, 0.74), tip]).filter(Boolean);
    const closest = shaft[0];
    if (shaft.length >= 2 && !view.occluded?.(grip.x, grip.y, grip.z)) {
      const size = clamp(view.camera.focal / closest.depth * 0.035, 0.36, 1.44);
      const handle = projectPath(releaseView, [tail, grip]);
      line(context, handle, '#26322f', 11 * size);
      line(context, handle, '#6d6149', 6 * size);
      line(context, handle, '#b6a683', 1.0 * size);
      const mount = releaseView.project(grip.x, grip.y, grip.z);
      if (mount) drawReel(context, state, mount, shaft[1], size * 0.66);
      drawShaft(context, shaft, size, state.rig?.rod?.id === 'firm45');
      if (drop.lineEnd && age < 1.18) {
        const slack = pointBetween(tip, drop.lineEnd, 0.57);
        slack.z -= Math.min(6, age * 5);
        context.save();
        context.globalAlpha = 1 - smooth((age - 0.35) / 0.83);
        drawWorldLine(context, view, [tip, slack, drop.lineEnd], 0.23);
        context.restore();
      }
    }
    if (!view.submerged && age >= 0.21 && age <= 0.94) {
      const splash = (age - 0.21) / 0.73;
      ripple(context, view.project, { x: anchor.x + direction.x * 11, y: anchor.y + direction.y * 11 },
        1.6 + 11 * splash, (1 - splash) * 0.74, '231,247,230');
    }
    return { age, oldGrip };
  }

  function swimmingPose(player, view) {
    const target = Number(Boolean(view.afloat));
    const propulsion = Number(player.waterMode !== 'sinking');
    const visual = view.tackleVisual;
    const last = visual?.swim;
    const time = view.poseTime ?? view.time ?? 0;
    const dt = last ? time - last.time : Infinity;
    const transition = !view.reducedMotion && Number.isFinite(dt) && dt >= 0;
    const step = Math.min(dt, .045);
    const result = {
      time,
      floating: transition ? mix(last.floating, target, 1 - Math.exp(-step * 10)) : target,
      strength: transition ? mix(last.strength, propulsion, 1 - Math.exp(-step * 6.5)) : propulsion,
      immersion: smooth((2 - view.camera.z) / 12),
      pitch: view.reducedMotion ? 0 : clamp((player.swimVZ ?? 0) / 1.25, -1, 1),
    };
    if (Math.abs(result.floating - target) < .002) result.floating = target;
    if (Math.abs(result.strength - propulsion) < .002) result.strength = propulsion;
    if (visual) visual.swim = result;
    return result;
  }

  function drawSwimmingHands(context, state, view, carried, release, swim) {
    const { width, height, time, reducedMotion } = view;
    const { floating, strength, immersion, pitch } = swim;
    if (strength <= .002 && !release) return;
    const effort = view.swimEffort ?? clamp(Math.hypot(state.player.swimVX ?? 0, state.player.swimVY ?? 0) / 43, 0, 1);
    const strokeSize = clamp(Math.min(width / 970, height / 480), 0.47, 1.35);
    const standingSize = clamp(width / 1050, .40, 1.18);
    const size = mix(standingSize, strokeSize, floating);
    const cycle = view.swimStroke ?? (time * 1.25) % 1;
    const stride = reducedMotion || carried ? 0 : clamp((state.player.walkSpeed ?? 0) / 75, 0, 1);
    const swing = Math.sin((state.player.stepDistance ?? 0) * .23);
    for (const side of carried ? [-1] : [-1, 1]) {
      const phase = reducedMotion ? 0.14 : (cycle + (side > 0 ? 0.5 : 0)) % 1;
      const reach = smooth(phase / 0.26) * (1 - smooth((phase - 0.26) / 0.43));
      const sweep = smooth((phase - 0.21) / 0.34) * (1 - smooth((phase - 0.55) / 0.38));
      const force = (0.49 + effort * 0.51) * strength * (reducedMotion ? 0.63 : 1);
      const standing = { x: width * (.5 + side * .22), y: height + 18 - Math.max(0, swing * side) * stride * 54, z: 0 };
      const paddling = {
        x: width * (0.5 + side * (0.24 - reach * (0.067 + immersion * .025) + sweep * (0.078 + immersion * .016))),
        y: height + 17 * size - (reach * (99 + immersion * 25 + pitch * 18) + sweep * 36) * force * size,
        z: 0,
      };
      let hand = pointBetween(standing, paddling, floating);
      let angle = side * mix(.40, .37 - reach * (.48 + immersion * .16 + pitch * .23) + sweep * .40, floating);
      let open = mix(.31, .68 + reach * .32, floating);
      if (side > 0 && release && release.age < 0.27 && !reducedMotion) {
        const { oldGrip, age } = release;
        const releaseHand = { x: width * (oldGrip?.u ?? 0.74) + age * 32, y: height * (oldGrip?.v ?? 0.88) + age * 48, z: 0 };
        const away = smooth(age / 0.27);
        hand = pointBetween(releaseHand, hand, away);
        angle = mix(-0.55, angle, away);
        open = mix(.32 + .68 * smooth(age / .12), open, away);
      }
      if (hand.y >= height + 6 * size) continue;
      drawSleeve(context, hand, size, width, height, side);
      drawPaddleHand(context, hand, size * 0.96, side, angle, open);
    }
  }

  function releaseBody(motion) {
    if (!motion.ownsFish || !motion.fish) return null;
    const { point, fish } = motion;
    return { ...fish, ...point, angle: motion.yaw, hanging: false, air: Math.max(0, point.z),
      depth: Math.max(0, -point.z / 23),
      swim: { phase: motion.swimPhase ?? 0, pitch: motion.pitch ?? 0, speed: 0, effort: .18 } };
  }

  function drawReleaseBody(context, view, motion, fish, wet) {
    if (!fish || wet && view.occluded?.(fish.x, fish.y, fish.z)) return;
    globalThis.FishingFishMesh?.draw(context, fish, view, { z: fish.z, roll: 0, clarity: view.clarity,
      pitch: motion.pitch ?? 0, plane: { z: .04, wet },
      alpha: wet ? clamp(.57 + (view.clarity ?? .82) * .27 - fish.depth * .17, .38, .80) : 1 });
  }

  function releaseHandsPose(view, motion, point, age) {
    const open = smooth(age / .17);
    const retract = smooth((age - .13) / .51);
    const yaw = motion.yaw;
    const size = clamp(Math.min(view.width / 840, view.height / 465), .50, 1.24);
    const halfLength = globalThis.FishingFishMesh?.mouth({ ...motion.fish, x: 0, y: 0, angle: 0 }, 0,
      { pitch: 0, roll: 0 }).x ?? 4;
    const center = view.project(point.x, point.y, point.z);
    if (!center) return [];
    return [-1, 1].flatMap(side => {
      const along = side * halfLength * .36 - retract * 3.8;
      const across = side * (1.05 + halfLength * .11 + open * 2.3);
      const x = point.x + Math.cos(yaw) * along - view.camera.forwardY * across;
      const y = point.y + Math.sin(yaw) * along + view.camera.forwardX * across;
      const z = point.z - halfLength * .16 - .26 + open * 2.6 + retract * 3.7;
      const base = view.project(x, y, z);
      if (!base) return [];
      const hand = { x: mix(base.x, view.width * (.5 + side * .25), retract),
        y: mix(base.y, view.height + size * 30, retract) };
      const above = view.project(x, y, .04)?.y ?? view.height;
      const surface = mix(above, view.height, retract);
      const angle = clamp(Math.atan2(center.x - base.x, Math.max(2, base.y - center.y)), -.84, .84);
      return [{ hand, side, surface, size, angle: mix(angle, side * .41, open), openness: mix(.48, 1, open),
        cuffWetness: clamp(-z / 3.4, 0, 1) }];
    });
  }

  function drawReleaseSleeve(context, view, { hand, side, size, angle, cuffWetness }) {
    // Join the sleeve to the glove's rotated wrist before shaping it back to the shoulder.
    const gloveAngle = angle * side;
    const cuffX = hand.x + side * size * (13 * Math.cos(gloveAngle) - 16 * Math.sin(gloveAngle));
    const cuffY = hand.y + size * (13 * Math.sin(gloveAngle) + 16 * Math.cos(gloveAngle));
    const shoulderX = view.width * (.5 + side * .35);
    const upper = Math.min(view.width * .115, view.height * .105);
    const shoulderY = view.height + upper + 11;
    const length = Math.hypot(shoulderX - cuffX, shoulderY - cuffY);
    if (cuffY >= view.height + 12 || length < 24) return;
    const wrist = 14 * size;
    const turn = side * upper * .24;
    context.save();
    context.translate(cuffX, cuffY);
    context.rotate(Math.atan2(cuffX - shoulderX, shoulderY - cuffY));

    const wool = context.createLinearGradient(-upper * .9, 0, upper * .95, 0);
    wool.addColorStop(0, '#30372d');
    wool.addColorStop(.35, '#5c6046');
    wool.addColorStop(.63, '#4a503b');
    wool.addColorStop(1, '#25302b');
    context.beginPath();
    context.moveTo(-wrist, -4 * size);
    context.quadraticCurveTo(0, -8 * size, wrist, -3 * size);
    context.bezierCurveTo(wrist + turn, length * .24, upper * .83 + turn, length * .61, upper, length);
    context.lineTo(-upper, length);
    context.bezierCurveTo(-upper * .68 + turn, length * .60, -wrist + turn, length * .25, -wrist, -4 * size);
    context.closePath();
    context.fillStyle = wool;
    context.fill();
    context.clip();

    const cuff = context.createLinearGradient(0, -4 * size, 0, 18 * size);
    cuff.addColorStop(0, `rgba(32,45,40,${.34 + cuffWetness * .38})`);
    cuff.addColorStop(.62, `rgba(39,51,43,${.18 + cuffWetness * .31})`);
    cuff.addColorStop(1, 'rgba(39,51,43,0)');
    context.fillStyle = cuff;
    context.fillRect(-upper, -6 * size, 2 * upper, 25 * size);
    context.beginPath();
    context.moveTo(-wrist, 8 * size);
    context.quadraticCurveTo(0, 11 * size, wrist + turn * .1, 7 * size);
    context.strokeStyle = '#aaa27a73';
    context.lineWidth = Math.max(.65, 1.15 * size);
    context.stroke();

    context.beginPath();
    context.moveTo(-wrist * .48, 11 * size);
    context.bezierCurveTo(-wrist * .42 + turn, length * .35, upper * .13 + turn, length * .71, upper * .24, length);
    context.strokeStyle = '#b0a27b39';
    context.lineWidth = Math.max(.75, 1.55 * size);
    context.stroke();
    context.restore();
  }

  function drawReleaseHands(context, view, motion, drawBody, age, wet) {
    const anchor = motion.ownsFish ? motion.point : motion.target;
    const hands = releaseHandsPose(view, motion, anchor, age);
    const opacity = 1 - smooth((age - .43) / .23);
    if (!wet && opacity > 0) {
      context.save();
      context.globalAlpha *= opacity;
      for (const hand of hands) drawReleaseSleeve(context, view, hand);
      context.restore();
    }
    drawBody();
    if (opacity <= 0) return;
    for (const { hand, side, surface, size, angle, openness } of hands) {
      context.save();
      context.globalAlpha *= opacity * (wet ? .79 : 1);
      context.beginPath();
      const boundary = clamp(surface, 0, view.height);
      if (wet) context.rect(0, boundary, view.width, view.height - boundary);
      else context.rect(0, 0, view.width, boundary);
      context.clip();
      drawPaddleHand(context, hand, size, side, angle, openness);
      context.restore();
      if (wet || view.reducedMotion || age < .09 || age > .47) continue;
      for (let drop = 0; drop < 3; drop++) {
        const fall = age - .10 - drop * .055;
        const y = hand.y + 13 * size + fall * fall * 88;
        if (fall > 0 && fall < .23 && y < surface) oval(context, hand.x + side * (4 + drop * 3) * size, y,
          1.05 * size, 1.8 * size, `rgba(217,241,227,${.56 * (1 - fall / .23)})`);
      }
    }
  }

  function releaseNetFrame(state, view, motion, age) {
    const { player, netFinish } = state;
    const anchor = motion.ownsFish ? motion.point : motion.target;
    const radiusX = netFinish?.radiusX ?? 19;
    const radiusY = netFinish?.radiusY ?? 15;
    const drawIn = smooth(age / .63);
    const lower = (state.elapsed - motion.startedAt) / Math.max(.01, motion.contactAt - motion.startedAt);
    const mouthOpen = smooth((lower - .44) / .56);
    const offset = mix(1.4, radiusX * .42, mouthOpen);
    const x = mix(anchor.x - Math.cos(motion.yaw) * offset, player.x, drawIn * .49);
    const y = mix(anchor.y - Math.sin(motion.yaw) * offset, player.y, drawIn * .49);
    const z = anchor.z + mix(5.8, 1.4, mouthOpen) + drawIn * 12;
    const depth = view.world?.sample?.(x, y)?.depth;
    const drop = Number.isFinite(depth) ? clamp(z + depth * 23 - .35, 1, 11) : 9.5;
    return { x, y, z, yaw: motion.yaw, radiusX, radiusY, drop, kind: 'water', natural: true,
      tilt: mix(mix(.09, -.38, mouthOpen), .12, drawIn), weight: 1 - smooth((age - .36) / .32),
      extension: 1 - drawIn, haul: drawIn, endedAt: motion.contactAt };
  }

  function drawRelease(context, state, view, wet) {
    const { releaseMotion: motion, elapsed } = state;
    const age = motion.ownsFish ? 0 : Math.max(0, elapsed - (motion.contactAt ?? elapsed));
    const fish = releaseBody(motion);
    const drawBody = () => drawReleaseBody(context, view, motion, fish, wet);
    if (motion.mode !== 'net') {
      drawReleaseHands(context, view, motion, drawBody, age, wet);
      return;
    }
    const net = releaseNetFrame(state, view, motion, age);
    if (net.weight <= .03) return;
    const size = clamp(Math.min(view.width / 870, view.height / 430), .48, 1.7);
    const left = { x: view.width * .29 + 18 * size * net.extension,
      y: mix(view.height * .87 - 23 * size, view.height + 25 * size, net.haul) };
    const pose = { size, left };
    if (wet) {
      drawNetHandle(context, view, net, pose, true);
      drawNetBag(context, view, net, true, drawBody);
    } else drawNet(context, state, view, net, pose, drawBody);
  }

  function draw(context, state, view) {
    const { project } = view;
    if (!state.player || !project) return;
    context.save();
    context.lineCap = 'round';
    context.lineJoin = 'round';

    if (state.phase === 'releasing' && state.releaseMotion) {
      drawRelease(context, state, view, Boolean(view.submerged));
      context.restore();
      return;
    }

    const release = drawDroppedRod(context, state, view);
    const swim = swimmingPose(state.player, view);
    const active = ['casting', 'waiting', 'bite', 'fight'].includes(state.phase);
    const carried = state.player.equipped !== false && (state.player.swimGrip
      ? state.player.swimGrip !== 'free' : state.player.equipped === true || active);
    if (swim.floating > 0) drawSwimmingHands(context, state, view, carried, release, swim);
    if (view.afloat && !carried) {
      context.restore();
      return;
    }
    if (!state.rod?.tip) {
      context.restore();
      return;
    }

    if (state.player.equipped === false) {
      const { width, height, reducedMotion } = view;
      const stride = clamp((state.player.walkSpeed ?? 0) / 75, 0, 1);
      if (!swim.floating && stride > .07 && !reducedMotion) {
        const swing = Math.sin((state.player.stepDistance ?? 0) * .23);
        const side = swing > 0 ? 1 : -1;
        const hand = { x: width * (.5 + side * .22), y: height + 18 - Math.abs(swing) * stride * 54 };
        const size = clamp(width / 1050, .40, 1.18);
        drawSleeve(context, hand, size, width, height, side);
        drawHand(context, hand, size * .87, side, side * .40);
      }
      drawAim(context, view);
      context.restore();
      return;
    }

    const net = view.afloat ? null : netFrame(state, view);
    state = netRodPose(state, net);
    const tip = visibleTip(state, view, swim.floating);
    const readyTackle = state.phase === 'ready' ? 1 - smooth(swim.floating) : 1;
    let hanging = state.castMotion || state.phase === 'ready' && readyTackle > .01 ? hangingTackle(view, tip) : null;
    const baitAge = state.baitMountedAt == null ? Infinity : state.elapsed - state.baitMountedAt;
    const reach = !view.reducedMotion && !state.castMotion && hanging && baitAge >= 0 && baitAge < .60
      ? smooth(baitAge / .20) * (1 - smooth((baitAge - .36) / .24)) : 0;
    if (reach) {
      const handTarget = unproject(view, {x:view.width * .53,y:view.height * .75}, 34);
      hanging = pointBetween(hanging, handTarget, reach);
    }
    const castRig = hanging ? naturalCastRig(state, view, tip, hanging) : null;
    const flight = state.castMotion ? (castRig?.hook ?? flightPoint(state.castMotion, hanging)) : null;
    const terminal = castRig?.hook ?? flight ?? hanging;
    const bobber = ['waiting', 'bite'].includes(state.phase) ? state.bobber : null;
    const fish = ['fight', 'caught'].includes(state.phase) ? state.fish : null;
    const lifted = liftedPresentation(fish, state, view, net);
    const fightingRig = naturalFightingRig(state, view, tip, fish, lifted);
    const cable = castRig ? naturalCastCable(tip, castRig, view)
      : fightingRig?.cable ?? fishingLine(state, view, tip, terminal, bobber, fish, lifted);
    const float = bobber ?? fightingRig?.float;
    const submergedFallback = view.submerged && !view.sceneOwnsWetLine;
    const path = submergedFallback ? (float || castRig ? [] : cable) : clipCable(cable, waterLevel(float), false);
    const surfaceCue = fish && state.phase === 'fight'
      ? lifted ? { ...lifted.fish, z: lifted.z } : (fish.air ?? 0) > 0.12 ? { ...fish, z: fish.air } : path.at(-1) ?? state.line.waterPoint : null;
    const contained = Boolean(lifted?.contained);
    const airCatch = lifted && !contained && state.phase === 'caught' && net?.kind === 'air';
    const lineFade = airCatch ? 1 - smooth((state.elapsed - (state.netFinish?.endedAt ?? state.elapsed) - 0.07) / 0.42) : readyTackle;
    const clipAir = view.clipAboveWaterline;
    const airView = clipAir && view.submerged ? { ...view, submerged: false, occluded: undefined } : view;
    if (clipAir) {
      context.save();
      clipAir(context);
    }
    if (path.length > 1 && lineFade > 0.01) {
      context.save();
      context.globalAlpha = lineFade;
      const tension = flight ? 0.34 : Math.max(lifted && !airCatch && !contained ? 0.36 : 0, state.line.ratio ?? state.line.tension ?? 0);
      drawWorldLine(context, airView, path, tension, state);
      if (state.phase === 'fight') drawContactReflection(context, airView, path, state.line.contact);
      context.restore();
    }
    if (terminal && (!clipAir || terminal.z >= 0) && (!castRig || (!airView.submerged && terminal.z >= 0))) {
      const bait = (flight || state.baited !== false && (baitAge >= .23 || view.reducedMotion)) ? state.bait ?? {} : null;
      context.save();
      context.globalAlpha *= readyTackle;
      drawTerminalTackle(context, airView, terminal, bait, castRig && floatPoint(castRig.float, -2.76));
      context.restore();
    }
    if (castRig && !airView.submerged) drawFloatStem(context, castRig.float, airView, false, true);
    if (float && !airView.submerged) drawFloat(context, float, state, airView);
    if (fish && !airCatch && !contained) drawFightFish(context, fish, state, airView, net, lifted);
    if (clipAir) context.restore();
    if (state.phase === 'fallen' && !view.submerged) drawWaterOverlay(context, state, view);
    else {
      const pose = referencePose(state, view, net, tip, swim);
      if (view.tackleVisual) {
        view.tackleVisual.heldGrip = { world: unproject(view, pose.grip, 17), u: pose.grip.x / view.width,
          v: pose.grip.y / view.height, elapsed: state.elapsed };
      }
      drawRod(context, state, view, pose);
      const catchBody = contained && lifted.z >= 0 ? () => drawContainedFish(context, view, lifted)
        : airCatch ? () => drawFightFish(context, fish, state, view, net, lifted) : null;
      if (!view.afloat) drawNet(context, state, view, net, pose, catchBody);
      if (reach) {
        const hook = project(hanging.x, hanging.y, hanging.z);
        if (hook) {
          const hand = { x:hook.x - 7 * pose.size, y:hook.y + 8 * pose.size + (1 - reach) * view.height * .27 };
          drawSleeve(context, hand, pose.size * .76, view.width, view.height, -1);
          drawHand(context, hand, pose.size * .70, -1, .32);
        }
      }
    }
    if (!view.afloat && (state.phase === 'ready' || view.showGuide !== false && ['waiting', 'bite', 'fight'].includes(state.phase))) drawAim(context, view);
    const tracked = lifted ? surfaceCue : state.canNet ? fish : surfaceCue;
    if (!view.submerged && state.phase === 'fight' && tracked) drawBearing(context, tracked, view);
    else if (!view.submerged && bobber) drawBearing(context, bobber, view);
    context.restore();
  }

  globalThis.FishingFirstPersonTackle = { draw, drawSubsurfaceLine, drawBaitCloud };
})();
