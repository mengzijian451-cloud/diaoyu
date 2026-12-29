(function () {
  'use strict';

  const HORIZONTAL_UNITS_PER_METER = 25;
  const VERTICAL_UNITS_PER_METER = 23;
  const GRAVITY = 9.81 * VERTICAL_UNITS_PER_METER;
  const HANG_LENGTH = 8.5;
  const FINISH_PITCH = .42;
  const MIN_REEL_OUT = 25;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const blend = (a, b, fraction) => a + (b - a) * fraction;
  const smooth = t => t * t * (3 - 2 * t);
  const numberOr = (value, fallback) => Number.isFinite(value) ? value : fallback;

  function point(value, fallback) {
    return { x: numberOr(value?.x, fallback.x), y: numberOr(value?.y, fallback.y), z: numberOr(value?.z, fallback.z) };
  }

  function plan({ heldTip, origin, to, yaw, pitch, rodLength, lineLength, spinning, action } = {}) {
    const start = Object.freeze(point(heldTip, { x: 0, y: 0, z: 13 }));
    const target = Object.freeze(point(to, { x: start.x, y: start.y, z: 0 }));
    const startPitch = numberOr(pitch, FINISH_PITCH);
    const length = Math.max(1, numberOr(rodLength, 90));
    const castYaw = numberOr(yaw, Math.atan2(target.y - start.y, target.x - start.x));
    const axisX = Math.cos(castYaw);
    const axisY = Math.sin(castYaw);
    const initialReach = length * Math.cos(startPitch);
    const pivot = point(origin, { x: start.x - axisX * initialReach, y: start.y - axisY * initialReach, z: start.z - length * Math.sin(startPitch) });
    const forwardRange = (target.x - pivot.x) * axisX + (target.y - pivot.y) * axisY;
    // Close drops need the tip stood up enough to send the rig forward, even inside the shaft's normal reach.
    const clearancePitch = Math.acos(clamp((forwardRange - 10) / length, .16, 1));
    const releasePitch = Math.max(spinning ? .5 : .46, clearancePitch);
    const releaseReach = Math.cos(releasePitch) * length;
    const flyMeters = Math.hypot(target.x - pivot.x - releaseReach * axisX, target.y - pivot.y - releaseReach * axisY) / HORIZONTAL_UNITS_PER_METER;
    const stiffness = clamp(numberOr(action, .5), 0, 1);
    const windup = (spinning ? .095 : .085) + Math.min(.05, flyMeters * .006) + (1 - stiffness) * .028;
    const loadPitch = Math.max(startPitch, releasePitch, clamp(Math.max(startPitch + .19, releasePitch + .25), .84, 1.42));
    const swing = Math.max((spinning ? .078 : .065) + (1 - stiffness) * .022, (loadPitch - releasePitch) * 1.55 / 8.8);
    const releaseAt = windup + swing;
    const followPitch = spinning ? .24 : .28;
    const releaseRate = (releasePitch - loadPitch) * 1.55 / swing;
    const releaseSwing = spinning ? .57 : .43;
    const rangeTime = (spinning ? .32 + .083 * Math.sqrt(flyMeters) + .024 * flyMeters
      : .29 + .078 * Math.sqrt(flyMeters) + .015 * flyMeters);
    // Close casts can start higher than long ones. Allow time to drop instead of forcing a sharp downward throw.
    const drop = Math.max(0, pivot.z + length * Math.sin(releasePitch) - HANG_LENGTH * Math.cos(releaseSwing) - target.z);
    const maxDown = 2.8 * VERTICAL_UNITS_PER_METER;
    const dropTime = (Math.sqrt(maxDown * maxDown + 2 * GRAVITY * drop) - maxDown) / GRAVITY;
    const flightSeconds = Math.max(rangeTime, dropTime);
    const followSeconds = clamp((releasePitch - followPitch) * 1.45 / Math.max(1, -releaseRate), .055, .16);
    return Object.freeze({
      heldTip: start, to: target, yaw: castYaw, axisX, axisY, startPitch, rodLength: length,
      lineLength: Math.max(.25, numberOr(lineLength, MIN_REEL_OUT)),
      spinning: Boolean(spinning), windup, releaseAt, releasePitch, loadPitch, followPitch, releaseRate,
      followSeconds, finishPitch: FINISH_PITCH, releaseSwing, flightSeconds, duration: releaseAt + flightSeconds,
    });
  }

  function poseAt(plan, elapsed) {
    const time = clamp(numberOr(elapsed, 0), 0, plan.duration);
    if (time <= plan.windup) {
      const lift = smooth(time / plan.windup);
      return { pitch: blend(plan.startPitch, plan.loadPitch, lift), load: lift, follow: 0 };
    }
    if (time <= plan.releaseAt) {
      const part = (time - plan.windup) / (plan.releaseAt - plan.windup);
      // Accelerate to release, then carry the same angular velocity into the follow-through.
      const eased = part * part * (1.45 - .45 * part);
      return { pitch: blend(plan.loadPitch, plan.releasePitch, eased), load: 1 - smooth(part), follow: 0 };
    }
    const airTime = time - plan.releaseAt;
    if (airTime <= plan.followSeconds) {
      const part = airTime / plan.followSeconds;
      const startSlope = clamp(plan.releaseRate * plan.followSeconds / (plan.followPitch - plan.releasePitch), 0, 2.9);
      const eased = part * (startSlope + part * (3 - 2 * startSlope + part * (startSlope - 2)));
      return { pitch: blend(plan.releasePitch, plan.followPitch, eased), load: 0, follow: smooth(part) };
    }
    const settle = smooth(clamp((airTime - plan.followSeconds) / (plan.flightSeconds - plan.followSeconds), 0, 1));
    return { pitch: blend(plan.followPitch, plan.finishPitch, settle), load: 0, follow: 1 - settle };
  }

  function readyPoint(tip) {
    return { x: tip.x, y: tip.y, z: tip.z - HANG_LENGTH };
  }

  function hangAt(plan, elapsed, tip = plan.heldTip) {
    const part = clamp(numberOr(elapsed, 0) / plan.releaseAt, 0, 1);
    const swing = -.22 * Math.sin(Math.PI * part) + plan.releaseSwing * part ** 3;
    const ahead = HANG_LENGTH * Math.sin(swing);
    return { x: tip.x + plan.axisX * ahead, y: tip.y + plan.axisY * ahead, z: tip.z - HANG_LENGTH * Math.cos(swing) };
  }

  function launch(plan, releaseTip = plan.heldTip) {
    const from = Object.freeze(hangAt(plan, plan.releaseAt, releaseTip));
    const initialRise = (plan.to.z - from.z) / plan.flightSeconds + .5 * GRAVITY * plan.flightSeconds;
    return Object.freeze({ from, initialRise, drag: plan.spinning ? .10 : .045 });
  }

  function hangVelocity(plan, time, tip, position) {
    if (time <= 0) return { x: 0, y: 0, z: 0 };
    const step = Math.min(time, 1 / 240);
    const now = poseAt(plan, time).pitch;
    const before = poseAt(plan, time - step).pitch;
    const reachChange = plan.rodLength * (Math.cos(before) - Math.cos(now));
    const priorTip = { x: tip.x + plan.axisX * reachChange, y: tip.y + plan.axisY * reachChange,
      z: tip.z + plan.rodLength * (Math.sin(before) - Math.sin(now)) };
    const prior = hangAt(plan, time - step, priorTip);
    return { x: (position.x - prior.x) / step, y: (position.y - prior.y) / step, z: (position.z - prior.z) / step };
  }

  function boundToLine(position, tip, length) {
    const z = clamp(position.z, tip.z - length, tip.z + length);
    const dz = z - tip.z;
    const dx = position.x - tip.x;
    const dy = position.y - tip.y;
    const reach = Math.hypot(dx, dy);
    const maxReach = Math.sqrt(Math.max(0, (length - dz) * (length + dz)));
    if (reach <= maxReach + 1e-9 && position.z === z) return { ...position, limited: false };
    const fraction = Math.min(1, maxReach / Math.max(reach, 1e-9));
    return { x: tip.x + dx * fraction, y: tip.y + dy * fraction, z, limited: true };
  }

  function sample(plan, flight, elapsed, currentTip = plan.heldTip) {
    const time = clamp(numberOr(elapsed, 0), 0, plan.duration);
    const progress = time / plan.duration;
    const tip = point(currentTip, plan.heldTip);
    const initialOut = plan.spinning ? Math.min(MIN_REEL_OUT, plan.lineLength) : plan.lineLength;
    if (time < plan.releaseAt || !flight) {
      const hanging = hangAt(plan, time, tip);
      const position = boundToLine(hanging, tip, plan.lineLength);
      return { ...position, progress, flightProgress: 0, launched: false, velocity: hangVelocity(plan, time, tip, hanging),
        lineOut: Math.max(initialOut, Math.min(plan.lineLength, Math.hypot(position.x - tip.x, position.y - tip.y, position.z - tip.z))) };
    }

    const airTime = time - plan.releaseAt;
    const t = time >= plan.duration ? 1 : clamp(airTime / plan.flightSeconds, 0, 1);
    const { from, drag, initialRise } = flight;
    const travel = t * (1 + drag * (1 - t));
    const airborne = {
      x: blend(from.x, plan.to.x, travel),
      y: blend(from.y, plan.to.y, travel),
      z: blend(from.z, plan.to.z, t) + .5 * GRAVITY * plan.flightSeconds ** 2 * t * (1 - t),
    };
    const position = boundToLine(t === 1 ? plan.to : airborne, tip, plan.lineLength);
    const span = Math.hypot(position.x - tip.x, position.y - tip.y, position.z - tip.z);
    const lineOut = Math.min(plan.lineLength, Math.max(span, blend(initialOut, plan.lineLength, travel)));
    const speedScale = (1 + drag * (1 - 2 * t)) / plan.flightSeconds;
    return { ...position, progress, flightProgress: t, launched: true, lineOut, velocity: {
      x: (plan.to.x - from.x) * speedScale,
      y: (plan.to.y - from.y) * speedScale,
      z: initialRise - GRAVITY * airTime,
    } };
  }

  globalThis.FishingCastFlight = { plan, poseAt, readyPoint, hangAt, launch, sample };
})();
