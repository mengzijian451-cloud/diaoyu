const assert = require('node:assert/strict');
const { test } = require('node:test');

for (const file of ['world', 'waters', 'tackle', 'angler', 'ecology', 'simulation', 'pond-demo']) {
  require(`../${file}.js`);
}

const { Simulation, demoFlightPoint } = FishingSimulation;
const stepTime = 1 / 60;

function openStation(station) {
  const world = FishingPondDemo.createWorld();
  const simulation = new Simulation(world, { mode: 'comparison' });
  simulation.reset(station);
  return simulation;
}

function advance(simulation, predicate, seconds, controls = () => ({})) {
  const state = simulation.state;
  for (let tick = 0; tick < seconds * 60 && !predicate(state); tick++) simulation.step(controls(state), stepTime);
  assert.ok(predicate(state), state.reason || state.message);
}

function strikeComparisonFish(simulation, style) {
  const { target } = simulation.state.comparison;
  assert.ok(simulation.cast(target, { style }));
  assert.deepEqual(simulation.state.castMotion.to, target);
  advance(simulation, state => state.phase === 'waiting' && state.bite === 'tap', 3);
  assert.ok(simulation.state.bobber.signal < 0.58, 'a tap is distinguishable from taking the bait');
  advance(simulation, state => state.phase === 'bite', 3);
  assert.equal(simulation.state.bite, 'take');
  assert.ok(simulation.strike());
  advance(simulation, state => state.phase === 'fight', 0.5);
  assert.equal(simulation.state.comparison.swimmer, null);
}

function stonesControl(state, start) {
  const mode = state.fish.mode;
  const targetPitch = { run: 0.42, return: 0.72, reeds: 1.03, tiring: 1.26 }[mode];
  const stepPitch = 2.8 * stepTime;
  return {
    brace: mode === 'run',
    moveY: mode === 'reeds' && state.player.y > start.y - 55 ? -1 : 0,
    rodY: Math.max(-stepPitch, Math.min(stepPitch, targetPitch - state.rod.pitch)),
  };
}

function fishToNet(simulation, inputs) {
  for (let frame = 0; frame < 60 * 25 && simulation.state.phase === 'fight'; frame++) {
    simulation.step(inputs(simulation.state), stepTime);
    if (simulation.state.canNet && !simulation.state.netMotion) simulation.net();
  }
}

test('三岸固定钓组、鲤鱼和落点，低枝实体只拦高抛轨迹', () => {
  const trials = [['shore', 'overhead'], ['wade', 'overhead'], ['branch', 'side']].map(([station, style]) => {
    const sim = openStation(station);
    const { comparison, scenario } = sim.state;
    assert.equal(scenario, station);
    assert.deepEqual(sim.world.suggestedCast[station], comparison.target);
    assert.equal(sim.previewCast({ x: comparison.target.x + 20, y: comparison.target.y }).code, 'comparison-target');
    if (station === 'branch') {
      assert.equal(sim.previewCast(comparison.target).code, 'canopy');
      assert.equal(sim.cast(comparison.target), false);
      assert.equal(sim.state.phase, 'ready');
      assert.equal(comparison.castBlocks[0].style, 'overhead');
      assert.equal(sim.previewCast(comparison.target, { style: 'side' }).valid, true);
    }
    strikeComparisonFish(sim, style);
    return { fish: sim.state.fish, rig: sim.rig.setup, target: comparison.target, run: sim.runDirection };
  });
  assert.deepEqual(trials[0], trials[1]);
  assert.deepEqual(trials[0], trials[2]);
  assert.equal(trials[0].fish.tag, 'B-01');
  const side = openStation('branch');
  assert.ok(side.cast(side.world.comparison.target, { style: 'side' }));
  const flight = { ...side.state.castMotion, progress: 1 };
  assert.deepEqual(demoFlightPoint(flight), { ...side.world.comparison.target, z: 0 });
  assert.ok(demoFlightPoint({ ...flight, progress: 0.37 }).z < 33);
});

test('抢提会错过轻啄，等到浮漂连续下沉可重新提竿', () => {
  const sim = openStation('shore');
  assert.ok(sim.cast(sim.world.comparison.target));
  advance(sim, state => state.bite === 'tap', 3);
  assert.equal(sim.strike(), false);
  assert.ok(sim.state.events.some(event => event.type === 'early-strike'));
  advance(sim, state => state.phase === 'bite', 4);
  assert.equal(sim.state.fish, null);
  assert.ok(sim.strike());
  advance(sim, state => state.phase === 'fight', 0.5);
  assert.equal(sim.state.fish.tag, 'B-01');
});

test('浮漂在原落点受水流拖曳，试口回弹，实口没漂走线，吐饵后重新露出', () => {
  const sim = openStation('shore');
  const { target } = sim.world.comparison;
  assert.ok(sim.cast(target));
  advance(sim, state => state.phase === 'waiting', 1);
  const { bobber } = sim.state;
  assert.deepEqual([bobber.x, bobber.y], [target.x, target.y]);
  assert.equal(bobber.hookDepth, 0);

  for (let tick = 0; tick < 60; tick++) sim.step({}, stepTime);
  assert.ok(bobber.hookDepth > .45);
  const flow = sim.world.sample(bobber.x, bobber.y).current;
  assert.ok((bobber.x - target.x) * flow.x + (bobber.y - target.y) * flow.y > 0);
  assert.ok(bobber.tiltX * flow.x + bobber.tiltY * flow.y < 0);
  const tap = [];
  advance(sim, state => state.phase === 'bite', 3, state => {
    if (state.bite === 'tap') tap.push(state.bobber.immersion);
    return {};
  });
  const peak = Math.max(...tap);
  assert.ok(peak > .17 && peak < .55);
  assert.ok(tap.slice(tap.indexOf(peak) + 1).some(immersion => immersion < .09));

  const biteX = bobber.x;
  advance(sim, () => bobber.immersion > 1.02 && bobber.tiltX < -.10, 1);
  assert.ok(bobber.x > biteX && bobber.driftX > 0);
  assert.ok(bobber.tiltX < -.10 && bobber.lineTautness > .97);
  advance(sim, state => state.phase === 'waiting' && state.bite === 'search', 4);
  advance(sim, () => bobber.immersion < .10, .5);
  assert.ok(sim.state.events.some(({ type }) => type === 'miss'));
});

test('碎石岸按鱼的冲刺、回游、钻草各做应对，把同一条真鱼引入网口', () => {
  const sim = openStation('shore');
  strikeComparisonFish(sim, 'overhead');
  assert.equal(sim.net(), false);
  fishToNet(sim, state => stonesControl(state, sim.world.starts.shore));
  const { phase, outcome, events } = sim.state;
  assert.equal(phase, 'caught', sim.state.reason || sim.state.message);
  assert.equal(outcome.code, 'caught');
  assert.ok(outcome.evidence.netDistance > 0 && outcome.evidence.fishDepth < 0.62);
  const stages = ['cast', 'tap', 'bite', 'run', 'return', 'reeds', 'tiring', 'net', 'caught'];
  assert.deepEqual(events.filter(event => stages.includes(event.type)).map(event => event.type), stages);
});

test('湿泥先卸力侧撤和低枝侧抛后留稳地，都可以和碎石岸一样完成收网', () => {
  const wet = openStation('wade');
  strikeComparisonFish(wet, 'overhead');
  const start = wet.world.starts.wade;
  fishToNet(wet, state => {
    const { player, fish } = state;
    const retreat = fish.mode === 'run' && Math.hypot(player.x - start.x, player.y - start.y) < 38;
    const moveAlong = fish.mode === 'reeds' && Math.hypot(player.x - start.x, player.y - start.y) < 55;
    return { ...stonesControl(state, start), brace: fish.mode === 'run' && !retreat, moveX: retreat || moveAlong ? -1 : 0, moveY: 0 };
  });
  assert.equal(wet.state.phase, 'caught', wet.state.reason || wet.state.message);

  const branch = openStation('branch');
  strikeComparisonFish(branch, 'side');
  fishToNet(branch, state => ({ ...stonesControl(state, branch.world.starts.branch), moveY: 0 }));
  assert.equal(branch.state.phase, 'caught', branch.state.reason || branch.state.message);
  assert.equal(branch.state.outcome.evidence.castStyle, 'side');
});

test('湿泥滑进水中还能拉着鱼游，水中耐力耗尽后才结算，高举跑鱼保留物理数据', () => {
  const wet = openStation('wade');
  strikeComparisonFish(wet, 'overhead');
  advance(wet, state => FishingAngler.isSwimming(state.player), 3);
  const { player, fish } = wet.state;
  assert.equal(wet.state.phase, 'fight');
  const entered = { x: player.x, y: player.y };
  for (let i = 0; i < 20; i++) wet.step({}, stepTime);
  assert.equal(wet.state.fish, fish);
  assert.ok(Math.hypot(player.x - entered.x, player.y - entered.y) > 2);
  player.stamina = 1;
  advance(wet, state => state.phase === 'fallen', 6);
  const evidence = wet.state.outcome.evidence;
  assert.equal(wet.state.outcome.code, 'drowned');
  assert.equal(evidence.terrain, 'mud');
  assert.ok(evidence.load > evidence.support);
  assert.ok(evidence.depthBefore < 0.65 && evidence.depthAfter > 0.65);
  assert.ok(evidence.waterSeconds > 2);
  const slip = wet.state.events.find(event => event.type === 'slip');
  assert.ok(slip.time < wet.state.events.at(-1).time);

  const stone = openStation('shore');
  strikeComparisonFish(stone, 'overhead');
  advance(stone, state => state.phase === 'lost', 3, () => ({ brace: true, rodY: 0.032 }));
  assert.equal(stone.state.outcome.code, 'overload');
  const expectedPart = FishingTackle.weakPoint(stone.rig, { ...stone.state.line, pitch:stone.state.rod.pitch });
  assert.equal(stone.state.outcome.evidence.part, expectedPart.id);
  assert.equal(stone.state.outcome.evidence.snappedOnShock, true);
  assert.ok(stone.state.outcome.evidence.requestedNewtons >= stone.state.outcome.evidence.tensionNewtons);
  assert.ok(stone.state.outcome.evidence.tensionNewtons <= expectedPart.limitNewtons * 1.30 + 1e-6);
  assert.ok(stone.state.outcome.evidence.ratio > 1);
  assert.ok(stone.state.outcome.evidence.seconds > 0);
  assert.ok(stone.state.outcome.evidence.seconds <= stone.state.outcome.evidence.fightSeconds);

  const newRound = stone.reset('branch');
  assert.equal(newRound.player.stamina, 100);
  assert.equal(newRound.line.wear, 0);
  assert.equal(newRound.comparison.fish.tag, 'B-01');
  assert.equal(newRound.outcome, null);
});

test('游泳中收回钩线保留位置、游泳惯性和剩余耐力，可以继续回岸', () => {
  const wet = openStation('wade');
  strikeComparisonFish(wet, 'overhead');
  advance(wet, state => FishingAngler.isSwimming(state.player), 3);
  const { player } = wet.state;
  const { x, y, swimVX, swimVY, stamina, eyeOffsetM } = player;
  const ready = wet.reset('wade', { keepPosition: true });
  assert.equal(ready.player, player);
  assert.deepEqual([player.x, player.y, player.swimVX, player.swimVY, player.stamina, player.eyeOffsetM], [x, y, swimVX, swimVY, stamina, eyeOffsetM]);
  assert.equal(ready.fish, null);
  assert.equal(ready.line.tensionNewtons, 0);
  advance(wet, state => !state.player.wet, 12, () => ({ moveX: -1, moveY: 0.25 }));
});

test('鱼在水中脱钩后，仍可在失手状态下游回浅处', () => {
  const wet = openStation('wade');
  strikeComparisonFish(wet, 'overhead');
  advance(wet, state => FishingAngler.isSwimming(state.player), 3);
  wet.finishLost('鱼已脱钩。', 'slack');
  const { player } = wet.state;
  const { x, stamina } = player;
  advance(wet, state => !FishingAngler.isSwimming(state.player), 12, () => ({ moveX: -1, moveY: 0.25 }));
  assert.equal(wet.state.phase, 'lost');
  assert.ok(player.x < x && player.stamina < stamina);
  assert.ok(wet.state.events.some(event => event.type === 'footing-regained'));
});

test('松竿立即解除钓线，保留水中位置、推进惯性和两项体力，可以空手游回岸', () => {
  const wet = openStation('wade');
  strikeComparisonFish(wet, 'overhead');
  assert.equal(wet.dropRod(), false);
  advance(wet, state => FishingAngler.isSwimming(state.player), 3);
  const { player } = wet.state;
  assert.equal(player.swimGrip, 'fight');
  const pose = { x: player.x, y: player.y, swimVX: player.swimVX, swimVY: player.swimVY,
    stamina: player.stamina, breathSeconds: player.breathSeconds };
  assert.ok(wet.state.line.tensionNewtons > 1);
  assert.ok(wet.dropRod());
  assert.equal(wet.state.phase, 'ready');
  assert.equal(player.equipped, false);
  assert.equal(player.swimGrip, 'free');
  assert.equal(wet.state.fish, null);
  assert.equal(wet.state.line.tensionNewtons, 0);
  assert.equal(player.force.horizontalN, 0);
  assert.deepEqual(Object.fromEntries(Object.keys(pose).map(key => [key, player[key]])), pose);
  assert.equal(wet.state.droppedRod.x, pose.x);
  assert.equal(wet.equip(), false, '落水的鱼竿还未在水面稳定');
  advance(wet, state => !state.player.wet, 12, () => ({ moveX: -1, moveY: 0.25 }));
  assert.ok(player.stamina > 0);
  assert.equal(wet.state.phase, 'ready');
  assert.equal(wet.equip(), false, '回岸后未到漂竿位置，不能凭空取回这套钓组');
  assert.ok(wet.state.events.some(event => event.type === 'rod-drop'));
});

test('落水的钓组漂稳后，可在露出水面时就地捞回', () => {
  const wet = openStation('wade');
  strikeComparisonFish(wet, 'overhead');
  advance(wet, state => FishingAngler.isSwimming(state.player), 3);
  assert.ok(wet.dropRod());
  advance(wet, () => wet.canPickUpRod(), 2);
  const { x, y } = wet.state.player;
  assert.ok(wet.equip());
  assert.equal(wet.state.player.x, x);
  assert.equal(wet.state.player.y, y);
  assert.equal(wet.state.player.equipped, true);
  assert.equal(wet.state.droppedRod, null);
  assert.equal(wet.state.line.tensionNewtons, 0);
  assert.equal(wet.state.baited, false);
});

test('鱼下水后单手控竿比站立慢，但仍可边游边调整竿角', () => {
  const dry = openStation('shore');
  strikeComparisonFish(dry, 'overhead');
  const wet = openStation('wade');
  strikeComparisonFish(wet, 'overhead');
  advance(wet, state => FishingAngler.isSwimming(state.player), 3);
  const getRise = sim => {
    const initial = sim.state.rod.pitch;
    sim.step({ rodY: 0.05, moveX: -1 }, stepTime);
    return sim.state.rod.pitch - initial;
  };
  const land = getRise(dry);
  const swim = getRise(wet);
  assert.ok(swim > 0 && swim < land * 0.9);
  assert.equal(wet.state.player.swimGrip, 'fight');
});
