const assert = require('node:assert/strict');
const { test } = require('node:test');

require('../world.js');
require('../tackle.js');
require('../angler.js');
require('../ecology.js');
require('../line-contact.js');
require('../cast-flight.js');
require('../hook-set.js');
require('../net-sweep.js');
require('../simulation.js');

const world = globalThis.FishingWorld;
const { Simulation } = globalThis.FishingSimulation;
const { BAITS } = globalThis.FishingEcology;
const { DEFAULT_SETUP, PRESETS } = globalThis.FishingTackle;
const stepSeconds = 1 / 60;

function startAt(scenario, options) {
  const simulation = new Simulation(world, options);
  simulation.reset(scenario);
  return simulation;
}

function advanceUntil(simulation, matches, maxSeconds, inputs = () => ({})) {
  for (let tick = 0; tick < maxSeconds / stepSeconds && !matches(simulation.state); tick++) {
    simulation.step(inputs(simulation.state), stepSeconds);
  }
  assert.ok(matches(simulation.state), simulation.state.reason || simulation.state.message);
}

function waitForBite(simulation, onStep = () => {}) {
  const target = world.suggestedCast[simulation.state.scenario];
  assert.equal(simulation.previewCast(target).valid, true);
  assert.equal(simulation.cast(target), true);
  assert.equal(simulation.state.phase, 'casting');
  assert.equal(simulation.state.bobber, null);
  advanceUntil(simulation, (state) => state.phase === 'waiting', 1, () => {
    onStep();
    return {};
  });
  assert.deepEqual([simulation.state.bobber.x, simulation.state.bobber.y], [target.x, target.y]);
  advanceUntil(simulation, (state) => state.phase === 'bite', 24, () => {
    onStep();
    return {};
  });
}

function hookFish(simulation) {
  waitForBite(simulation);
  assert.equal(simulation.strike(), true);
  assert.equal(simulation.state.phase, 'bite', 'the strike first lifts the rod');
  advanceUntil(simulation, (state) => state.phase === 'fight', 0.3);
}

function shoreInputs(state, stepNorth) {
  const pitchGoals = { run: 0.42, return: 0.72, reeds: 1.03, tiring: 1.26 };
  const mode = state.fish.mode;
  const rise = pitchGoals[mode] - state.rod.pitch;
  const rodSpeed = 2.8 * stepSeconds;
  return {
    brace: mode === 'run',
    moveY: mode === 'reeds' && state.player.y > world.starts.shore.y - stepNorth ? -1 : 0,
    rodY: Math.max(-rodSpeed, Math.min(rodSpeed, rise)),
  };
}

test('固定线手竿经历外冲、回游和钻草，鱼到网口后才能抄起', () => {
  const simulation = startAt('shore');
  assert.ok(simulation.setTraining('endurance'));
  const fixedLength = simulation.state.line.length;
  assert.ok(fixedLength > 0);
  assert.equal(simulation.net(), false);

  const checkFixedLength = () => assert.equal(simulation.state.line.length, fixedLength);
  waitForBite(simulation, checkFixedLength);
  assert.equal(simulation.strike(), true);
  assert.equal(simulation.state.phase, 'bite');
  advanceUntil(simulation, (state) => state.phase === 'fight', 0.3);
  assert.equal(simulation.state.canNet, false);
  assert.equal(simulation.net(), false);
  assert.equal(simulation.state.line.waterPoint.z, 0);

  let tensionSeen = false;
  let slackOnReturn = false;
  let sweptNet = false;
  for (let tick = 0; tick < 1800 && simulation.state.phase === 'fight'; tick++) {
    const state = simulation.step(shoreInputs(simulation.state, 55), stepSeconds);
    checkFixedLength();
    tensionSeen ||= state.line.tension > 0;
    slackOnReturn ||= state.fish.mode === 'return' && state.line.tension === 0;
    if (!state.canNet || state.netMotion || state.phase !== 'fight') continue;
    assert.equal(simulation.net(), true);
    assert.equal(state.phase, 'fight', 'the attempt must not catch instantly');
    assert.ok(state.netMotion);
    sweptNet = true;
  }

  assert.equal(simulation.state.phase, 'caught', simulation.state.reason);
  assert.equal(simulation.state.netFinish.outcome, 'caught');
  assert.ok(simulation.state.netFinish.z < 0);
  assert.ok(tensionSeen);
  assert.ok(slackOnReturn);
  assert.ok(sweptNet);
  assert.deepEqual(
    simulation.state.events.filter(({ type }) => ['run', 'return', 'reeds', 'tiring', 'caught'].includes(type)).map(({ type }) => type),
    ['run', 'return', 'reeds', 'tiring', 'caught'],
  );
  checkFixedLength();
  assert.ok(simulation.profile.endurance > 0 || simulation.profile.enduranceEffort > 0);
  const profile = { ...simulation.profile };
  simulation.reset();
  assert.deepEqual(simulation.profile, profile, 'training progress survives resetting a cast');
});

test('鱼偏出实际网口时收回空网，可以继续遛鱼', () => {
  const simulation = startAt('shore');
  hookFish(simulation);
  advanceUntil(simulation, (state) => state.canNet, 18, (state) => shoreInputs(state, 55));
  assert.ok(simulation.net());
  const sweepStart = simulation.state.elapsed;
  advanceUntil(simulation, (state) => state.netFinish !== null, 0.8,
    () => ({ moveX: -1, moveY: 0, rodY: -0.11, rodX: -0.1 }));

  const { netFinish, events } = simulation.state;
  assert.equal(simulation.state.phase, 'fight');
  assert.equal(netFinish.outcome, 'miss');
  assert.ok(netFinish.endedAt - sweepStart > 0.4);
  assert.ok(events.some(({ type }) => type === 'net-miss'));
  assert.equal(simulation.net(), false, 'the left hand is still retracting the empty net');

  advanceUntil(simulation, (state) => state.netFinish === null, 0.9);
  assert.equal(simulation.state.phase, 'fight');
});

test('湿泥浅滩顶住时，鱼线仍会逐步拖动人物越坎并进入游泳', () => {
  const simulation = startAt('wade');
  const start = { ...simulation.state.player };
  const initialGround = world.sample(start.x, start.y);
  assert.ok(initialGround.wet && !initialGround.deep);

  const braceAndStepBack = { brace: true, moveX: -1 };
  for (let tick = 0; tick < 30; tick++) simulation.step(braceAndStepBack, stepSeconds);
  assert.equal(simulation.state.player.bracing, true);
  assert.equal(simulation.state.player.x, start.x);
  assert.equal(simulation.state.player.y, start.y);

  hookFish(simulation);
  let sawSlidingInShallows = false;
  for (let tick = 0; tick < 180 && !FishingAngler.isSwimming(simulation.state.player); tick++) {
    simulation.step(braceAndStepBack, stepSeconds);
    const player = simulation.state.player;
    sawSlidingInShallows ||= player.slipping && !world.sample(player.x, player.y).deep;
  }

  const { player, phase, events } = simulation.state;
  assert.ok(sawSlidingInShallows);
  assert.equal(phase, 'fight');
  assert.ok(player.x > start.x, 'fish pulls into the pond even when the braced movement input points toward the shore');
  assert.ok(world.sample(player.x, player.y).deep);
  const slip = events.find(({ type }) => type === 'slip');
  const entered = events.find(({ type }) => type === 'swim-enter');
  assert.ok(entered.time - slip.time > 0.2);
  assert.equal(player.bracing, false);
});

test('湿泥浅滩向岸上撤步并送竿，可以避开第一波拉拽', () => {
  const simulation = startAt('wade');
  hookFish(simulation);
  const diagonal = Math.SQRT1_2;
  advanceUntil(
    simulation,
    ({ player }) => world.sample(player.x, player.y).bank < -34,
    1.9,
    () => ({ moveX: -diagonal, moveY: diagonal, rodY: -0.025 }),
  );
  assert.equal(simulation.state.phase, 'fight');
  advanceUntil(simulation, (state) => state.fish.mode === 'return', 3.2, () => ({ brace: true }));
  assert.equal(simulation.state.phase, 'fight');
  assert.ok(!simulation.state.player.slipping);
  assert.ok(!simulation.state.events.some(({ type }) => type === 'fallen'));
});

test('走过旧深坎仍能涉水，水更深时可划水、下潜和上浮', () => {
  const simulation = startAt('wade');
  const { player } = simulation.state;
  const y = player.y;
  const walk = () => ({ moveX: 1 });
  advanceUntil(simulation, () => player.waterDepth > 0.7, 3, walk);
  assert.equal(player.waterMode, 'wade');
  advanceUntil(simulation, () => player.waterMode === 'swim', 6, walk);
  const startedSwimmingAt = player.x;
  const reserve = player.stamina;
  advanceUntil(simulation, () => player.eyeOffsetM < -0.2, 3, () => ({ moveX: 1, dive: true }));
  assert.equal(player.waterMode, 'dive');
  assert.equal(player.y, y);
  assert.ok(player.x > startedSwimmingAt + 10);
  assert.ok(player.stamina < reserve);
  advanceUntil(simulation, () => player.eyeOffsetM > 0.05, 3);
  assert.equal(player.waterMode, 'swim');
  assert.equal(simulation.state.phase, 'ready');
  assert.equal(simulation.previewCast(world.suggestedCast.wade).code, 'swimming');
  advanceUntil(simulation, () => player.waterMode === 'land', 12, () => ({ moveX: -1 }));
});

test('主动游泳耗尽耐力后先下沉，眼睛保持入水一段时间才结算', () => {
  const simulation = startAt('wade');
  const { player } = simulation.state;
  advanceUntil(simulation, () => player.waterMode === 'swim', 7, () => ({ moveX: 1 }));
  player.stamina = 1;
  advanceUntil(simulation, () => player.waterMode === 'sinking', 1);
  const sinkStart = simulation.state.elapsed;
  const startingEye = player.eyeOffsetM;
  assert.equal(player.stamina, 0);
  assert.equal(simulation.state.phase, 'ready');
  advanceUntil(simulation, state => state.phase === 'fallen', 6);
  assert.ok(startingEye - player.eyeOffsetM > 0.3);
  assert.ok(simulation.state.elapsed - sinkStart > 1.9);
  assert.equal(simulation.state.outcome.code, 'drowned');
  assert.ok(simulation.state.outcome.evidence.submergedDepth > 0.24);
});

test('朝芦苇侧走会让鱼线碰草，持续摩擦使子线磨断', () => {
  const simulation = startAt('shore');
  hookFish(simulation);

  let touchedReeds = false;
  let previousWear = 0;
  const northLimit = world.starts.shore.y - 115;
  const rodSpeed = 2.8 * stepSeconds;
  for (let tick = 0; tick < 1800 && simulation.state.phase === 'fight'; tick++) {
    const { fish, player, rod } = simulation.state;
    const input = shoreInputs(simulation.state, 115);
    if (fish.mode === 'reeds') input.rodX = Math.max(-rodSpeed, Math.min(rodSpeed, -rod.yaw));
    if (fish.mode === 'tiring') {
      input.rodY = Math.max(-rodSpeed, Math.min(rodSpeed, 0.65 - rod.pitch));
      input.moveY = player.y > northLimit ? -1 : 0;
    }
    simulation.step(input, stepSeconds);
    const { line, fish: loadedFish, rod: loadedRod } = simulation.state;
    const { contact, wear, mainWear } = line;
    if (contact && simulation.state.phase === 'fight') {
      const { tip } = loadedRod;
      const span = Math.hypot(tip.x - contact.x, tip.y - contact.y, tip.z - contact.z);
      const tail = Math.hypot(loadedFish.x - contact.x, loadedFish.y - contact.y, (loadedFish.air || -loadedFish.depth * 23) - contact.z);
      assert.ok(Math.abs(contact.along - span) < 1e-9);
      assert.ok(Math.abs(line.slackLength - Math.max(0, line.length - span - tail)) < 1e-9);
    }
    touchedReeds ||= Boolean(contact);
    assert.ok(wear + mainWear >= previousWear);
    if (!touchedReeds) assert.equal(wear + mainWear, 0);
    previousWear = wear + mainWear;
  }

  assert.equal(touchedReeds, true);
  assert.ok(simulation.state.events.some(({ type }) => type === 'contact'));
  assert.equal(simulation.state.phase, 'lost', simulation.state.reason);
  assert.ok(simulation.state.line.wear > 0);
  assert.equal(simulation.state.line.failurePart, 'leader');
  assert.match(simulation.state.reason, /磨|摩擦/);
});

test('同一种群同一钓位，换饵和钓组会改变首口物种', () => {
  function fishAt(scenario, setup, bait) {
    const simulation = startAt(scenario, { mode: 'pond', seed: 731 });
    assert.ok(simulation.setRig(setup, bait));
    waitForBite(simulation);
    assert.ok(simulation.state.events.some(({ type }) => type === 'tap'));
    return simulation;
  }

  const light = fishAt('reed', PRESETS.light.setup, BAITS.dough);
  const heavy = fishAt('reed', PRESETS.abrasion.setup, BAITS.corn);
  const channel = fishAt('shore', { ...DEFAULT_SETUP, depth: 'bottom' }, BAITS.corn);
  assert.equal(light.candidate.species, 'crucian');
  assert.equal(heavy.candidate.species, 'carp');
  assert.equal(channel.candidate.species, 'carp');
  assert.ok(light.candidate.weight < heavy.candidate.weight);
  assert.ok(light.state.elapsed !== heavy.state.elapsed);

  const fishId = light.candidate.id;
  assert.ok(light.strike());
  advanceUntil(light, state => state.phase === 'fight', .4);
  assert.equal(light.state.fish.id, fishId);
  const population = light.ecology.population.map(({ id }) => id);
  light.reset('reed', { mode: 'pond' });
  assert.deepEqual(light.ecology.population.map(({ id }) => id), population);
  assert.equal(light.ecology.population.find(({ id }) => id === fishId).status, 'free');
});

test('自然塘默认贴底钓组能将碎石坡脚的鲤鱼真实抄起', () => {
  const simulation = startAt('shore', { mode: 'pond', seed: 731 });
  const castLength = simulation.state.line.length;
  hookFish(simulation);
  const { id, species } = simulation.state.fish;
  assert.equal(species, 'carp');
  assert.equal(simulation.ecology.population.find((fish) => fish.id === id).status, 'hooked');
  const startY = simulation.state.player.y;
  const pitchGoals = { run: 0.6, return: 0.76, reeds: 0.96, tiring: 1.29 };
  const rodSpeed = 2.8 * stepSeconds;
  const limit = (value, maximum) => Math.max(-maximum, Math.min(maximum, value));
  const netStages = new Set();
  let dippedBelowFish = false;

  advanceUntil(simulation, (state) => state.phase !== 'fight', 22, (state) => {
    const { fish, player, rod, canNet, netMotion } = state;
    const { mode } = fish;
    let moveX = 0;
    let moveY = ['return', 'reeds'].includes(mode) && Math.abs(player.y - startY) < 50 ? -1 : 0;
    if (mode === 'tiring' && Math.hypot(fish.x - player.x, fish.y - player.y) > 90) {
      moveX = limit((fish.x - player.x) / 125, 0.4);
      moveY = limit((fish.y - player.y) / 125, 0.45);
    }
    if (canNet && !netMotion) assert.ok(simulation.net());
    if (state.netMotion) {
      netStages.add(state.netMotion.stage);
      if (state.netMotion.stage === 'dip') {
        dippedBelowFish ||= FishingNetSweep.heightGap(state.netMotion, FishingNetSweep.body(fish)) > 1;
      }
    }
    assert.equal(state.line.length, castLength);
    const pitch = state.line.tensionNewtons > state.line.limitNewtons * .83
      ? Math.min(pitchGoals[mode], rod.pitch - .035) : pitchGoals[mode];
    return { brace: mode === 'run', moveX, moveY, rodY: limit(pitch - rod.pitch, rodSpeed) };
  });

  const { phase, events, reason, netFinish, surfaceImpacts } = simulation.state;
  assert.equal(phase, 'caught', reason);
  assert.ok(events.some((event) => event.type === 'return'));
  const attempt = events.find((event) => event.type === 'net');
  const secured = events.find(event => event.type === 'net-secured');
  const rimContact = surfaceImpacts.filter(impact => impact.kind === 'net-entry');
  assert.deepEqual([...netStages], ['reach', 'dip', 'scoop', 'secured']);
  assert.ok(dippedBelowFish);
  assert.equal(netFinish.kind, 'water');
  assert.equal(netFinish.capture.fishId, id);
  assert.equal(rimContact.length, 1);
  assert.ok(world.sample(rimContact[0].x, rimContact[0].y).wet);
  assert.ok(attempt.time < rimContact[0].at && rimContact[0].at < secured.time);
  assert.ok(netFinish.endedAt - netFinish.capture.at >= .16);
  assert.equal(simulation.ecology.population.some((fish) => fish.id === id), false);
});

test('自然鱼群使用实达钓层，远投线长不够时鱼收不到设定的贴底深度', () => {
  const sim = startAt('shore', { mode: 'pond', seed: 731 });
  const casts = [world.suggestedCast.shore, { x: 540, y: 395 }];
  const samples = [];
  const stepEcology = sim.ecology.step.bind(sim.ecology);
  sim.ecology.step = (dt, hook) => {
    if (hook) {
      const spot = sim.ecology.describeSpot(hook);
      assert.equal(spot.depth, sim.state.bobber.hookDepth);
      assert.equal(hook.depth, spot.depth);
      samples.push({ depth: spot.depth, sinking: hook.sinking });
    }
    return stepEcology(dt, hook);
  };
  for (const target of casts) {
    const plan = sim.previewCast(target);
    assert.ok(plan.valid);
    assert.ok(sim.cast(target));
    advanceUntil(sim, state => state.phase === 'waiting', 1);
    const { bobber, line } = sim.state;
    assert.equal(samples.at(-1).depth, 0);
    assert.equal(line.length, sim.rig.lineLength);
    sim.step({}, stepSeconds);
    assert.ok(samples.at(-1).sinking && samples.at(-1).depth < .016);
    advanceUntil(sim, () => !bobber.sinking, 3);
    assert.ok(Math.abs(bobber.hookDepth - plan.depthLimit) < .021);
    if (target === casts[0]) assert.ok(plan.depthLimit > 1.4 && plan.rigDepth === plan.depthLimit);
    else assert.ok(plan.rigDepth - bobber.hookDepth > 1.2);
    sim.reset('shore');
  }
});

test('换长竿会改变可抛范围，下钩后装备和固定线长不能改变', () => {
  const simulation = startAt('shore', { mode: 'pond' });
  const target = { x: world.starts.shore.x + 212, y: world.starts.shore.y };
  assert.equal(simulation.previewCast(target).valid, false);
  assert.ok(simulation.setRig({ ...DEFAULT_SETUP, rod: 'firm45' }));
  assert.equal(simulation.previewCast(target).valid, true);
  const length = simulation.state.line.length;
  assert.ok(simulation.cast(target));
  assert.equal(simulation.setRig(DEFAULT_SETUP), false);
  assert.equal(simulation.state.line.length, length);
});

test('收竿重来不回满耐力，干地坐歇比站立恢复快', () => {
  const simulation = startAt('shore');
  hookFish(simulation);
  advanceUntil(simulation, (state) => state.player.stamina < 92, 3, () => ({ brace: true }));
  const fatigued = simulation.state.player.stamina;
  simulation.reset('shore');
  assert.equal(simulation.state.player.stamina, fatigued);
  const elapsed = simulation.state.elapsed;
  advanceUntil(simulation, (state) => state.elapsed >= elapsed + 0.3, 0.5);
  const standing = simulation.state.player.stamina;
  assert.ok(standing > fatigued);
  assert.ok(simulation.rest());
  const restStart = simulation.state.elapsed;
  advanceUntil(simulation, (state) => state.elapsed >= restStart + 0.3, 0.5);
  assert.ok(simulation.state.player.stamina - standing > standing - fatigued);
  simulation.step({ moveY: -1 }, stepSeconds);
  assert.equal(simulation.state.player.resting, false);
});

test('转头同步空竿的真实竿尖，抛投保留抬手前的线端姿态', () => {
  const simulation = startAt('shore');
  const player = simulation.state.player;
  for (const yaw of [2.13, -1.68, 0.15]) {
    simulation.step({ viewYaw: yaw, viewPitch: -0.33 }, stepSeconds);
    const { rod } = simulation.state;
    assert.equal(rod.yaw, yaw);
    assert.ok(Math.abs(Math.atan2(rod.tip.y - player.y, rod.tip.x - player.x) - yaw) < 0.0001);
  }
  const heldTip = { ...simulation.state.rod.tip };
  assert.ok(simulation.cast(world.suggestedCast.shore));
  assert.deepEqual(simulation.state.castMotion.heldTip, heldTip);
});

test('手动控竿在准备阶段独立保持竿角，徒手或明确复位时回到镜头落点', () => {
  const sim = startAt('shore', { requireSetup: true });
  sim.step({ viewYaw: -.2, viewPitch: -.3, rodManipulating: true, rodX: .2, rodY: -.05 }, stepSeconds);
  assert.equal(sim.state.rod.manualAim, false);
  assert.equal(sim.state.rod.yaw, -.2);
  assert.ok(sim.equip());
  sim.step({ viewYaw: -.2, viewPitch: -.3, rodManipulating: true }, stepSeconds);
  assert.equal(sim.state.rod.manualAim, false);

  const input = { viewYaw: -.2, viewPitch: -.3, rodManipulating: true, rodX: .2, rodY: -.05 };
  sim.step(input, stepSeconds);
  const { rod } = sim.state;
  assert.equal(rod.manualAim, true);
  assert.ok(Math.abs(rod.yaw) < 1e-12);
  assert.ok(Math.abs(rod.pitch - .122) < 1e-12);
  const held = { ...rod.tip, yaw: rod.yaw, pitch: rod.pitch };
  sim.step({ viewYaw: .6, viewPitch: -.5 }, stepSeconds);
  assert.deepEqual({ ...rod.tip, yaw: rod.yaw, pitch: rod.pitch }, held);
  sim.centerAim();
  sim.step({ viewYaw: .6, viewPitch: -.5 }, stepSeconds);
  assert.equal(rod.manualAim, false);
  assert.equal(rod.yaw, .6);
  assert.ok(Math.abs(rod.pitch - .02) < 1e-12);

  sim.step(input, stepSeconds);
  assert.equal(rod.manualAim, true);
  const heldBeforeCast = { ...rod.tip };
  assert.ok(sim.baitHook());
  assert.ok(sim.cast(world.suggestedCast.shore));
  assert.equal(rod.manualAim, false);
  assert.deepEqual(sim.state.castMotion.heldTip, heldBeforeCast);
});

test('提竿前的左键转身能带动竿梢，但不会误刺鱼或重置浮漂落点', () => {
  const simulation = startAt('shore');
  waitForBite(simulation);
  const { bobber, rod } = simulation.state;
  const anchor = { x: bobber.x, y: bobber.y };
  const initialYaw = rod.yaw;
  for (let tick = 0; tick < 12; tick++) {
    simulation.step({ carryYaw: 0.012, carryPitch: 0.023 }, stepSeconds);
  }
  assert.ok(rod.yaw > initialYaw + 0.12);
  assert.equal(simulation.state.phase, 'bite');
  assert.equal(simulation.state.bobber, bobber);
  assert.ok(Math.hypot(bobber.x - anchor.x, bobber.y - anchor.y) < 5,
    'a taut line can drag the existing float, but turning cannot relocate it to the new aiming point');
  assert.ok(simulation.strike());
  advanceUntil(simulation, state => state.phase === 'fight', 0.4);
});
