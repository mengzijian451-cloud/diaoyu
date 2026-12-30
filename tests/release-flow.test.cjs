const assert = require('node:assert/strict');
const { test } = require('node:test');

for (const file of ['world', 'waters', 'tackle', 'angler', 'fish-mesh', 'ecology', 'fish-release', 'simulation']) {
  require(`../${file}.js`);
}

const dt = 1 / 60;

function landedFish() {
  const world = FishingWaters.createWorld('pond');
  const simulation = new FishingSimulation.Simulation(world, { mode: 'pond', requireSetup: true, seed: 731 });
  const state = simulation.reset('shore');
  const fish = simulation.ecology.population.find(entry => entry.species === 'crucian');
  fish.status = 'hooked';
  assert.ok(simulation.ecology.land(fish.id));
  state.phase = 'caught';
  state.player.equipped = true;
  state.fish = { ...fish, x: state.player.x + 1, y: state.player.y, air: 12 };
  return { simulation, state, world, id: fish.id };
}

test('从岸上放流时靠湿水选点，超出手的范围改用抄网', () => {
  const terrain = edge => ({ sample: (x, y) => ({ wet: x > edge && Math.abs(y) < 34, depth: x > edge ? .48 : 0 }) });
  const player = { x: 0, y: 0 };
  const fish = { id: 8, species: 'crucian', x: 65, y: 0, weight: .28 };
  const close = FishingRelease.plan(terrain(18), player, fish, 13);
  const far = FishingRelease.plan(terrain(60), player, fish, 13);
  assert.equal(close.mode, 'hands');
  assert.equal(far.mode, 'net');
  assert.ok(close.target.x > 18 && far.target.x > 60);
  assert.ok(close.start.z > 0 && close.target.z < 0);
  assert.equal(FishingRelease.plan(terrain(500), player, fish, 13), null);
});

test('放流先到实际湿水点，再把同一尾鱼交接给鱼群并回到准备状态', () => {
  const { simulation, state, world, id } = landedFish();
  const bank = { x: state.player.x, y: state.player.y };
  assert.ok(simulation.startRelease());
  assert.equal(simulation.startRelease(), false);
  const motion = state.releaseMotion;
  assert.ok(world.sample(motion.target.x, motion.target.y).wet);
  assert.ok(motion.target.z < 0);
  const stages = new Set();
  let transfer;
  for (let frame = 0; frame < 120 && simulation.state.phase === 'releasing'; frame++) {
    const before = motion.ownsFish;
    if (before) assert.equal(simulation.ecology.visibleFishById(id), null);
    simulation.step({ moveX: 1, rodY: .03, reel: 1 }, dt);
    stages.add(motion.stage);
    if (before && !motion.ownsFish) transfer = simulation.ecology.visibleFishById(id);
  }
  assert.deepEqual([...stages], ['lower', 'glide', 'return']);
  assert.equal(simulation.state.phase, 'ready');
  assert.deepEqual({ x: state.player.x, y: state.player.y }, bank);
  assert.equal(transfer.id, id);
  assert.deepEqual([transfer.x, transfer.y], [motion.target.x, motion.target.y]);
  const releaseImpact = simulation.state.surfaceImpacts.filter(impact => impact.kind === 'fish-release');
  assert.equal(releaseImpact.length, 1);
  assert.ok(releaseImpact[0].at > motion.startedAt && releaseImpact[0].at < motion.contactAt);
  assert.ok(world.sample(releaseImpact[0].x, releaseImpact[0].y).wet);
  const away = simulation.ecology.visibleFish().filter(fish => fish.id === id);
  assert.equal(away.length, 1);
  assert.ok(Math.hypot(away[0].x - transfer.x, away[0].y - transfer.y) > 4);
  assert.equal(simulation.ecology.landedFish, null);
  assert.equal(simulation.state.baited, false);
  assert.equal(state.events.filter(event => event.type === 'release-swim').length, 1);
});

test('放流途中离开钓位会完成原鱼交接，省略尚未看到的入水动作', () => {
  const { simulation, state, id } = landedFish();
  assert.ok(simulation.startRelease());
  simulation.step({}, .05);
  const spot = state.releaseMotion.target;
  assert.equal(simulation.ecology.visibleFishById(id), null);
  simulation.reset(state.scenario, { keepPosition: true });
  const fish = simulation.ecology.visibleFishById(id);
  assert.deepEqual([fish.x, fish.y], [spot.x, spot.y]);
  assert.equal(simulation.ecology.releaseCaught(id, spot), false);
  assert.equal(simulation.ecology.visibleFish().filter(entry => entry.id === id).length, 1);
  assert.deepEqual(simulation.state.surfaceImpacts, []);
});
