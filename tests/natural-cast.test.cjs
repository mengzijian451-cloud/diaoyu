const assert = require('node:assert/strict');
const { test } = require('node:test');

for (const file of ['world', 'waters', 'tackle', 'angler', 'ecology', 'line-contact', 'cast-flight', 'hook-set', 'simulation', 'pond-demo']) {
  require(`../${file}.js`);
}

const dt = 1 / 60;
const { Simulation } = FishingSimulation;

test('自然抛投由握竿位置起步，轮线随甩出增加，落点和水花只在触水时出现', () => {
  const world = FishingWaters.createWorld('pond');
  const cases = [
    { reel: 'fixed', target: world.suggestedCast.shore },
    { reel: 'spin2000', target: { x: 730, y: 436 } },
  ];
  const durations = [];
  for (const { reel, target } of cases) {
    const sim = new Simulation(world, { mode: 'pond' });
    sim.setRig({ ...sim.rig.setup, reel });
    const { state } = sim;
    const plan = sim.previewCast(target);
    const held = { ...state.rod.tip };
    assert.ok(plan.valid && sim.cast(target));
    assert.deepEqual(state.rod.tip, held);
    assert.equal(state.castMotion.point.z, held.z - 8.5);
    const initialLine = state.line.length;
    const uniqueStages = new Set();
    let previousLength = initialLine;
    let bent = false;
    const deadline = state.castMotion.flight.duration + 2 * dt;
    while (state.phase === 'casting' && state.elapsed <= deadline) {
      uniqueStages.add(state.castMotion.stage);
      assert.ok(!state.surfaceImpacts.some(impact => impact.kind === 'cast-entry'));
      assert.ok(state.line.length >= previousLength && state.line.length <= plan.lineOut);
      if (reel === 'fixed') assert.equal(state.line.length, initialLine);
      previousLength = state.line.length;
      bent ||= state.rod.bend > .05;
      sim.step({}, dt);
    }
    assert.deepEqual([...uniqueStages], ['load', 'send', 'flight']);
    assert.ok(bent);
    assert.equal(state.phase, 'waiting');
    assert.deepEqual([state.bobber.x, state.bobber.y, state.bobber.hookDepth], [target.x, target.y, 0]);
    assert.equal(state.line.length, plan.lineOut);
    if (reel !== 'fixed') assert.ok(previousLength > initialLine + 20);
    const touch = state.surfaceImpacts.find(impact => impact.kind === 'cast-entry');
    assert.deepEqual([touch.x, touch.y, touch.at], [target.x, target.y, state.bobber.landedAt]);
    assert.equal(touch.intensity, state.bobber.landingForce);
    assert.ok(state.bobber.castVelocity.z < 0);
    assert.deepEqual(state.events.find(event => event.type === 'cast').point, { x: target.x, y: target.y, z: 0 });
    for (let frame = 0; frame < 25; frame++) sim.step({}, dt);
    assert.equal(state.surfaceImpacts.filter(impact => impact.kind === 'cast-entry').length, 1);
    durations.push(touch.at);
  }
  assert.ok(durations[1] > durations[0] + .2);
});

test('抛投后退会用定长线缩短实际落点，出手前脚离底会保留钩饵并取消落水', () => {
  const world = FishingWaters.createWorld('pond');
  const sim = new Simulation(world, { mode: 'pond', requireSetup: true });
  const target = { x: 551, y: 423 };
  assert.ok(sim.equip() && sim.baitHook() && sim.cast(target));
  while (sim.state.phase === 'casting' && !sim.state.castMotion.launch) sim.step({}, dt);
  for (let frame = 0; frame < 90 && sim.state.phase === 'casting'; frame++) sim.step({ moveX: -1 }, dt);
  const { bobber, surfaceImpacts, rod, line } = sim.state;
  assert.ok(bobber && bobber.x < target.x - 8);
  assert.ok(world.sample(bobber.x, bobber.y).wet);
  const touch = surfaceImpacts.find(impact => impact.kind === 'cast-entry');
  assert.deepEqual([touch.x, touch.y], [bobber.x, bobber.y]);
  assert.ok(Math.hypot(bobber.x - rod.tip.x, bobber.y - rod.tip.y, rod.tip.z) <= line.length + 1e-8);

  sim.reset();
  assert.ok(sim.equip() && sim.baitHook() && sim.cast(target));
  const { player } = sim.state;
  Object.assign(player, world.suggestedCast.shore);
  FishingAngler.syncWater(player, world);
  assert.ok(FishingAngler.isSwimming(player));
  sim.step({}, dt);
  assert.equal(sim.state.phase, 'ready');
  assert.equal(sim.state.castMotion, null);
  assert.equal(sim.state.baited, true);
  assert.equal(sim.state.surfaceImpacts.some(impact => impact.kind === 'cast-entry'), false);
});
