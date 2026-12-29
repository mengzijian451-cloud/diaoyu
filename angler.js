(() => {
  'use strict';

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const mix = (a, b, t) => a + (b - a) * t;
  const maximumRank = 4;
  const strideLength = 13.5;
  const tracks = ['strength', 'endurance'];
  const bodyRadius = 4;
  const adult = Object.freeze({ massKg: 75, gravity: 9.80665, forceUnitN: globalThis.FishingTackle?.NEWTONS_PER_LOAD ?? 95, unitsPerMeter: 25,
    gripHeightM: 1.15, controlPullN: 105, controlMomentNm: 145 });
  const water = Object.freeze({ swimDepth: 1.15, standDepth: 0.92, slipDepth: 0.65, standingEyeM: 1.68,
    surfaceEyeM: 0.19, eyeClearanceM: 0.12, drownEyeM: -0.24, drownSeconds: 1.9 });
  const breathing = Object.freeze({ capacity: 15, eyeToAirwayM: 0.04, openClearanceM: 0.018, closeClearanceM: 0.004,
    refillPerSecond: 4.3, reserveToDive: 3.2, breathlessGrace: 3.5 });
  const swimGrip = Object.freeze({
    free: { propulsion: 1, effort: 1 },
    held: { propulsion: 0.83, effort: 1.16 },
    fight: { propulsion: 0.74, effort: 1.26 },
  });

  function unloadedForce() {
    return { horizontalN: 0, verticalN: 0, footingLimitN: 0, stanceLimitN: 0, supportN: 0,
      normalN: 0, buoyancyN: 0, rodMomentNm: 0, effortRatio: 0 };
  }

  function normalizeProfile(profile = {}) {
    const result = { track: tracks.includes(profile.track) ? profile.track : 'none' };
    for (const track of tracks) {
      result[track] = clamp(Math.floor(Number(profile[track]) || 0), 0, maximumRank);
      result[`${track}Effort`] = clamp(Number(profile[`${track}Effort`]) || 0, 0, 40);
    }
    return result;
  }

  function create(point, profile, previous) {
    const staminaMax = 100 + profile.endurance * 6;
    return {
      ...point, staminaMax, stamina: Math.min(staminaMax, previous?.stamina ?? staminaMax),
      massKg: previous?.massKg ?? adult.massKg, force: unloadedForce(),
      strength: 1 + profile.strength * 0.06, balance: 1, bracing: false, braceLevel: 0,
      slipping: false, wet: false, resting: false, walkSpeed: 0,
      stepDistance: 0, footfall: null, bankEdge: false,
      footX: 0, footY: 0, slipX: 0, slipY: 0, support: 0, horizontalLoad: 0,
      waterMode: 'land', waterDepth: 0, eyeOffsetM: water.standingEyeM, submerged: false, drowned: false,
      swimVX: 0, swimVY: 0, swimVZ: 0, waterEntryDepth: 0, risingFromWater: false,
      swimGrip: 'free', swimStroke: 0,
      sinkingSeconds: 0, submergedExhaustedSeconds: 0,
      breathMax: breathing.capacity, breathSeconds: breathing.capacity, canBreathe: true,
      breathEmergency: false, diveReleaseRequired: false, submergedBreathlessSeconds: 0, drownCause: null,
      training: { track: profile.track, effort: 0 },
    };
  }

  function blocked(world, x, y) {
    return world.obstacles3D?.some(obstacle => Math.abs(x - obstacle.x) < obstacle.halfX + bodyRadius &&
      Math.abs(y - obstacle.y) < obstacle.halfY + bodyRadius);
  }

  function byDeck(world, x, y, ground) {
    if (ground.terrain === 'deck') return true;
    return !ground.wet && world.platforms?.some(deck => Math.abs(x - deck.x) <= deck.width / 2 + 0.85
      && Math.abs(y - deck.y) <= deck.height / 2 + 0.85);
  }

  function canEnter(world, x, y, deckMotion) {
    if (blocked(world, x, y)) return false;
    if (!deckMotion) return true;
    const ground = world.sample(x, y);
    if (deckMotion === 'swimming') return !byDeck(world, x, y, ground);
    return !ground.wet || ground.depth < water.swimDepth;
  }

  function moveHorizontal(player, world, dx, dy, deckMotion) {
    let x = clamp(player.x + dx, 16, world.width - 16);
    let y = clamp(player.y + dy, 16, world.height - 16);
    if (!canEnter(world, x, y, deckMotion)) {
      if (canEnter(world, x, player.y, deckMotion)) y = player.y;
      else if (canEnter(world, player.x, y, deckMotion)) x = player.x;
      else return;
    }
    player.x = x;
    player.y = y;
  }

  function isSwimming(player) {
    return player.waterMode === 'swim' || player.waterMode === 'dive' || player.waterMode === 'sinking';
  }

  function syncAirway(player) {
    player.submerged = player.eyeOffsetM < 0;
    const airwayClearance = player.eyeOffsetM - breathing.eyeToAirwayM;
    const threshold = player.canBreathe ? breathing.closeClearanceM : breathing.openClearanceM;
    player.canBreathe = airwayClearance >= threshold;
  }

  function stepBreath(player, movement, diveHeld, dt) {
    if (!diveHeld) player.diveReleaseRequired = false;
    if (player.canBreathe) {
      player.breathSeconds = Math.min(player.breathMax, player.breathSeconds + breathing.refillPerSecond * dt);
      player.submergedBreathlessSeconds = 0;
      if (!player.diveReleaseRequired && player.breathSeconds >= breathing.reserveToDive) player.breathEmergency = false;
      return;
    }
    const expenditure = 0.92 + 0.2 * movement * swimGrip[player.swimGrip].effort;
    const remaining = player.breathSeconds - expenditure * dt;
    player.breathSeconds = Math.max(0, remaining);
    if (remaining > 0) return;
    if (!player.breathEmergency) player.diveReleaseRequired = Boolean(diveHeld);
    player.breathEmergency = true;
    player.submergedBreathlessSeconds += -remaining / expenditure;
    if (player.submergedBreathlessSeconds >= breathing.breathlessGrace) {
      player.drownCause = 'breath';
      player.drowned = true;
    }
  }

  function syncWater(player, world, ground = world.sample(player.x, player.y)) {
    const wasSwimming = isSwimming(player);
    const depth = ground.wet ? ground.depth : 0;
    player.wet = ground.wet;
    player.waterDepth = depth;
    player.bankEdge = ground.wet && depth >= water.slipDepth;
    if (player.drowned) return ground;

    if (!wasSwimming) {
      const slippedPastShelf = player.slipping && depth >= water.slipDepth;
      if (depth >= water.swimDepth || slippedPastShelf) {
        player.waterMode = player.stamina > 0 ? 'swim' : 'sinking';
        player.waterEntryDepth = depth;
        player.risingFromWater = false;
        player.swimVX = (player.footX + player.slipX) * 0.72;
        player.swimVY = (player.footY + player.slipY) * 0.72;
        player.swimVZ = slippedPastShelf ? -0.36 : -0.14;
        player.eyeOffsetM = water.standingEyeM - depth;
        player.footX = player.footY = player.slipX = player.slipY = 0;
        player.walkSpeed = 0;
        player.slipping = false;
        player.bracing = false;
        player.braceLevel = 0;
        player.resting = false;
      } else {
        player.waterMode = ground.wet ? 'wade' : 'land';
        if (!player.risingFromWater) player.eyeOffsetM = water.standingEyeM - depth;
      }
    } else {
      const movingShallower = depth + 0.04 < player.waterEntryDepth;
      const slowsOnEntryShelf = depth <= player.waterEntryDepth + 0.005 && player.eyeOffsetM < 0.36
        && Math.hypot(player.swimVX, player.swimVY) < 15;
      const load = player.force;
      const stable = slowsOnEntryShelf && load.horizontalN <= supportAt(player, ground, 0, load.horizontalN, load.verticalN).supportN;
      const canPlantFeet = movingShallower || stable;
      const settledOnShelf = depth <= water.standDepth && player.waterMode !== 'dive' && player.eyeOffsetM > 0.04 && canPlantFeet;
      if (!ground.wet || depth <= water.slipDepth - 0.06 || settledOnShelf) {
        player.waterMode = ground.wet ? 'wade' : 'land';
        player.footX = player.swimVX;
        player.footY = player.swimVY;
        player.swimVX = player.swimVY = player.swimVZ = 0;
        player.sinkingSeconds = player.submergedExhaustedSeconds = 0;
        player.risingFromWater = true;
        player.balance = Math.max(0.48, player.balance);
      }
    }
    syncAirway(player);
    return ground;
  }

  function stepSwim(player, world, ground, input, dt) {
    const x = input.moveX || 0;
    const y = input.moveY || 0;
    const movement = Math.min(1, Math.hypot(x, y));
    player.bracing = false;
    player.braceLevel = 0;
    player.walkSpeed = 0;

    if (player.stamina > 0) {
      const canDive = !player.breathEmergency && player.breathSeconds > 0 && player.waterDepth >= water.standDepth;
      const dive = Boolean(input.dive) && canDive;
      const expenditure = dive ? 3.2 + 2.6 * movement : 2 + 2.8 * movement;
      player.waterMode = dive ? 'dive' : 'swim';
      player.stamina = clamp(player.stamina - expenditure * swimGrip[player.swimGrip].effort * dt, 0, player.staminaMax);
    }
    if (player.stamina <= 0) {
      player.waterMode = 'sinking';
      player.sinkingSeconds += dt;
    }

    const sinking = player.waterMode === 'sinking';
    const diving = player.waterMode === 'dive';
    // Momentum can carry a spent swimmer onto a nearby shelf before breathing is lost.
    const reserve = sinking ? Math.max(0, 0.24 * (1 - player.sinkingSeconds / 0.85))
      : 0.52 + 0.48 * player.stamina / player.staminaMax;
    const propulsion = reserve * swimGrip[player.swimGrip].propulsion;
    const speed = adult.unitsPerMeter * (diving ? 0.69 : 0.98) * propulsion;
    const scale = speed / Math.max(1, Math.hypot(x, y));
    player.swimStroke = movement * propulsion;
    const whileSwimming = 1 - Math.exp(-1.6 * dt);
    player.swimVX = mix(player.swimVX, x * scale + (ground.current?.x ?? 0), whileSwimming);
    player.swimVY = mix(player.swimVY, y * scale + (ground.current?.y ?? 0), whileSwimming);
    const oldX = player.x;
    const oldY = player.y;
    moveHorizontal(player, world, player.swimVX * dt, player.swimVY * dt, 'swimming');
    if (player.x === oldX) player.swimVX = 0;
    if (player.y === oldY) player.swimVY = 0;

    const next = world.sample(player.x, player.y);
    const bottom = Math.min(-0.06, -next.depth + water.eyeClearanceM);
    const target = sinking || diving ? bottom : water.surfaceEyeM;
    const speedMps = sinking ? 0.78 : diving ? 0.87 : player.breathEmergency ? 1.13 : 0.91;
    const targetVelocity = clamp((target - player.eyeOffsetM) * 2.8, -speedMps, speedMps);
    player.swimVZ = mix(player.swimVZ, targetVelocity, 1 - Math.exp(-4.6 * dt));
    player.eyeOffsetM = Math.max(bottom, player.eyeOffsetM + player.swimVZ * dt);
    if (player.eyeOffsetM === bottom) player.swimVZ = Math.max(0, player.swimVZ);
    syncWater(player, world, next);
    stepBreath(player, movement, input.dive, dt);
    if (player.waterMode === 'sinking' && player.eyeOffsetM <= water.drownEyeM) {
      player.submergedExhaustedSeconds += dt;
      if (!player.drowned && player.submergedExhaustedSeconds >= water.drownSeconds) {
        player.drownCause = 'stamina';
        player.drowned = true;
      }
    } else player.submergedExhaustedSeconds = 0;
  }

  function markFootfall(player, world, dx, dy, span) {
    const lastIndex = Math.floor(player.stepDistance / strideLength);
    player.stepDistance += span;
    const index = Math.floor(player.stepDistance / strideLength);
    if (lastIndex === index) return;
    const dxUnit = dx / span;
    const dyUnit = dy / span;
    const side = index % 2 === 0 ? 2.6 : -2.6;
    let x = player.x - dyUnit * side;
    let y = player.y + dxUnit * side;
    let ground = world.sample(x, y);
    if (ground.wet && ground.depth >= water.swimDepth) {
      x = player.x;
      y = player.y;
      ground = world.sample(x, y);
    }
    player.footfall = { x, y, dx: dxUnit, dy: dyUnit, wet: ground.wet, terrain: ground.terrain, index };
  }

  function stepFeet(player, world, input, dt) {
    player.swimGrip = Object.hasOwn(swimGrip, input.swimGrip) ? input.swimGrip : 'free';
    player.swimStroke = 0;
    const alreadySwimming = isSwimming(player);
    const footing = syncWater(player, world);
    if (player.drowned) return { enteredWater: false, drowned: true };
    if (isSwimming(player)) {
      stepSwim(player, world, footing, input, dt);
      return { enteredWater: !alreadySwimming && isSwimming(player), drowned: player.drowned };
    }
    const x = input.moveX || 0;
    const y = input.moveY || 0;
    const magnitude = Math.hypot(x, y);
    if (magnitude > 0.1 || input.brace || input.rodX || input.rodY) player.resting = false;
    player.bracing = Boolean(input.brace);
    player.braceLevel = clamp(player.braceLevel + (player.bracing ? 4.5 : -9) * dt, 0, 1);
    if (player.bracing || player.resting) {
      player.footX = 0;
      player.footY = 0;
    } else {
      const speed = (68 + 35 * player.stamina / player.staminaMax)
        * (footing.wet ? Math.max(0.47, 0.86 - footing.depth * 0.46) : 1)
        * (footing.terrain === 'reed-bed' ? 0.82 : 1);
      const scale = speed / Math.max(1, magnitude);
      const response = Math.min(1, dt * (magnitude > 0.05 ? 13 : 22));
      player.footX = mix(player.footX, x * scale, response);
      player.footY = mix(player.footY, y * scale, response);
      if (Math.abs(player.footX) < 0.15) player.footX = 0;
      if (Math.abs(player.footY) < 0.15) player.footY = 0;
    }
    const previousX = player.x;
    const previousY = player.y;
    const deckMotion = byDeck(world, player.x, player.y, footing) ? 'deck' : null;
    moveHorizontal(player, world, player.footX * dt, player.footY * dt, deckMotion);
    const dx = player.x - previousX;
    const dy = player.y - previousY;
    const span = Math.hypot(dx, dy);
    player.walkSpeed = dt > 0 ? span / dt : 0;
    syncWater(player, world);
    if (player.risingFromWater && !isSwimming(player)) {
      const standing = water.standingEyeM - player.waterDepth;
      player.eyeOffsetM = mix(player.eyeOffsetM, standing, 1 - Math.exp(-7.5 * dt));
      if (Math.abs(player.eyeOffsetM - standing) < 0.015) {
        player.eyeOffsetM = standing;
        player.risingFromWater = false;
      }
      syncAirway(player);
    }
    if (span > 0 && !isSwimming(player)) markFootfall(player, world, dx, dy, span);
    if (player.waterMode === 'wade' && player.walkSpeed > 5) {
      const wadingCost = 0.65 + 2.0 * player.waterDepth;
      player.stamina = clamp(player.stamina - wadingCost * dt, 0, player.staminaMax);
    }
    stepBreath(player, 0, input.dive, dt);
    return { enteredWater: !alreadySwimming && isSwimming(player), drowned: player.drowned };
  }

  function supportAt(player, ground, grade, horizontalN, verticalN) {
    const mass = player.massKg;
    const weightN = mass * adult.gravity;
    const slopeLength = Math.hypot(1, grade);
    const buoyancyN = ground.wet ? Math.min(0.022, ground.depth * 0.026) * 1000 * adult.gravity : 0;
    const normalN = Math.max(0, (weightN - buoyancyN - verticalN - horizontalN * grade) / slopeLength);
    // Effective contact values for this game's surfaces, including when soft mud yields.
    const friction = ground.wet ? 0.042 + ground.grip * 0.17 : 0.28 + ground.grip * 0.34;
    const footingLimitN = friction * normalN;
    const reachM = ground.wet ? 0.021 + ground.grip * 0.08 : 0.04 + ground.grip * 0.082;
    const braceReachM = ground.wet ? 0.024 + ground.grip * 0.015 : 0.031 + ground.grip * 0.013;
    const reserves = 0.65 + 0.35 * player.stamina / player.staminaMax;
    const stanceMomentNm = normalN * (reachM + player.braceLevel * braceReachM) * player.strength * reserves;
    const stanceLimitN = stanceMomentNm / adult.gripHeightM;
    const supportN = Math.min(footingLimitN, stanceLimitN) * (0.75 + 0.25 * player.balance);
    return { footingLimitN, stanceLimitN, supportN, normalN, buoyancyN };
  }

  function stepLoad(player, world, pull, load, dt, force = {}) {
    const alreadySwimming = isSwimming(player);
    const ground = syncWater(player, world);
    const horizontalN = Number.isFinite(force.horizontalNewtons) ? Math.max(0, force.horizontalNewtons) : Math.max(0, load * adult.forceUnitN);
    const verticalN = Number.isFinite(force.verticalNewtons) ? force.verticalNewtons : 0;
    const rodMomentNm = Number.isFinite(force.rodMomentNm) ? Math.abs(force.rodMomentNm) : 0;
    const effortRatio = Math.hypot(Math.hypot(horizontalN, verticalN) / (adult.controlPullN * player.strength),
      rodMomentNm / (adult.controlMomentNm * player.strength) * 0.55);
    if (isSwimming(player)) {
      const impulse = horizontalN / player.massKg * adult.unitsPerMeter * dt;
      player.swimVX += pull.x * impulse;
      player.swimVY += pull.y * impulse;
      player.swimVZ = clamp(player.swimVZ + verticalN / player.massKg * dt, -1.7, 1.7);
      player.force = { ...unloadedForce(), horizontalN, verticalN, buoyancyN: player.massKg * adult.gravity, rodMomentNm, effortRatio };
      player.horizontalLoad = horizontalN / adult.forceUnitN;
      player.support = 0;
      player.stamina = clamp(player.stamina - Math.pow(effortRatio, 1.12) * 4.6 * dt, 0, player.staminaMax);
      return { beganSlip: false, enteredWater: !alreadySwimming, drowned: player.drowned };
    }

    const probe = 2;
    const grade = ground.wet ? clamp((world.sample(player.x + pull.x * probe, player.y + pull.y * probe).depth -
      world.sample(player.x - pull.x * probe, player.y - pull.y * probe).depth) * adult.unitsPerMeter / (probe * 2), -0.35, 0.35) : 0;
    const support = supportAt(player, ground, grade, horizontalN, verticalN);
    const excessN = Math.max(0, horizontalN - support.supportN);
    player.force = { horizontalN, verticalN, ...support, rodMomentNm, effortRatio };
    player.support = support.supportN / adult.forceUnitN;
    player.horizontalLoad = horizontalN / adult.forceUnitN;
    player.balance = clamp(player.balance + (excessN > 0 ? -1.65 * excessN / adult.forceUnitN : 0.42) * dt, 0, 1);
    // Once a stance gives way, the downhill component of gravity carries the slide.
    const downhill = excessN > 0 ? adult.gravity * Math.max(0, grade) / Math.hypot(1, grade) * (1 - player.balance * 0.45) : 0;
    const acceleration = (excessN / player.massKg + downhill) * adult.unitsPerMeter;
    const resistance = excessN > 0 ? (ground.wet ? 1.35 : 6) : 11;
    player.slipX += (pull.x * acceleration - player.slipX * resistance) * dt;
    player.slipY += (pull.y * acceleration - player.slipY * resistance) * dt;
    const wasSlipping = player.slipping;

    const x = clamp(player.x + player.slipX * dt, 16, world.width - 16);
    const y = clamp(player.y + player.slipY * dt, 16, world.height - 16);
    if (!blocked(world, x, player.y)) player.x = x;
    else player.slipX = 0;
    if (!blocked(world, player.x, y)) player.y = y;
    else player.slipY = 0;
    player.slipping = Math.hypot(player.slipX, player.slipY) > (wasSlipping ? 5 : 8);
    const beganSlip = player.slipping && !wasSlipping;
    syncWater(player, world);
    const exertion = Math.pow(effortRatio, 1.12) * (5.9 + 4.5 * player.braceLevel) + player.walkSpeed * 0.009;
    player.stamina = clamp(player.stamina - (exertion - 0.7) * dt, 0, player.staminaMax);
    return { beganSlip, enteredWater: !alreadySwimming && isSwimming(player), drowned: player.drowned };
  }

  function recover(player, dt) {
    const recovery = isSwimming(player) ? 0 : player.waterMode === 'wade' ? (player.walkSpeed > 5 ? 0 : 1.8)
      : player.resting ? 10 : player.walkSpeed > 5 ? 0.75 : 4;
    player.stamina = clamp(player.stamina + recovery * dt, 0, player.staminaMax);
    if (!isSwimming(player)) player.balance = clamp(player.balance + 0.7 * dt, 0, 1);
    player.horizontalLoad = 0;
    player.support = 0;
    if (player.force.horizontalN || player.force.verticalN || player.force.supportN) player.force = unloadedForce();
  }

  function toggleRest(player, world, allowed) {
    if (player.resting) {
      player.resting = false;
      return true;
    }
    if (!allowed || world.sample(player.x, player.y).wet) return false;
    player.bracing = false;
    player.resting = true;
    return true;
  }

  function train(player, load, dt) {
    const { track } = player.training;
    if (track === 'none' || player.slipping || load < 0.10 || load > 0.85) return;
    if (track === 'strength' && player.braceLevel < 0.62) return;
    player.training.effort += dt * (track === 'strength' ? 0.95 + load : 0.95);
  }

  function goal(profile, track) {
    return (track === 'strength' ? 4 : 5) + profile[track] * 2.5;
  }

  function settleTraining(player, profile) {
    const { track, effort } = player.training;
    player.training.effort = 0;
    if (!tracks.includes(track) || profile[track] >= maximumRank || effort < 0.6) return '';
    const key = `${track}Effort`;
    const target = goal(profile, track);
    profile[key] += Math.min(effort, target);
    if (profile[key] < target) return '本竿有效负荷已记入训练。';
    profile[key] -= target;
    profile[track] += 1;
    player.strength = 1 + profile.strength * 0.06;
    player.staminaMax = 100 + profile.endurance * 6;
    return track === 'strength' ? '力量提高了一档。' : '耐力上限提高了一档。';
  }

  globalThis.FishingAngler = { adult, water, normalizeProfile, create, isSwimming, syncWater, stepFeet, stepLoad, recover,
    toggleRest, train, settleTraining, goal, maximumRank, strideLength };
})();
