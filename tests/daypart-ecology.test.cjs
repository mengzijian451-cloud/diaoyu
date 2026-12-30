const assert = require('node:assert/strict');
const { test } = require('node:test');

for (const file of ['world', 'waters', 'tackle', 'angler', 'ecology', 'line-contact', 'cast-flight', 'hook-set', 'net-sweep', 'simulation']) require(`../${file}.js`);

const { createWorld } = FishingWaters;
const { PondEcology, BAITS } = FishingEcology;
const { Simulation } = FishingSimulation;
const frame = 1 / 60;

function population(daypart, condition = 'clear') {
  const world = createWorld('pond', { daypart, condition });
  return { world, fish: new PondEcology(world, 731).visibleFish() };
}

test('同一批鱼在正午向下避光，草缘和细雨削弱变深，傍晚回到更浅水层', () => {
  const dawn = population('dawn');
  const noon = population('noon');
  const dusk = population('dusk');
  const rainyDawn = population('dawn', 'drizzle');
  const rainyNoon = population('noon', 'drizzle');
  const identity = school => school.fish.map(({ id, species, weight, x, y }) => ({ id, species, weight, x, y }));
  for (const school of [noon, dusk, rainyDawn, rainyNoon]) assert.deepEqual(identity(school), identity(dawn));

  const open = dawn.fish.findIndex(fish => {
    const ground = dawn.world.sample(fish.x, fish.y);
    return fish.species === 'crucian' && ground.cover < 0.08 && ground.depth - fish.depth > 0.26;
  });
  const sheltered = dawn.fish.findIndex(fish => {
    const ground = dawn.world.sample(fish.x, fish.y);
    return fish.species === 'crucian' && ground.cover > 0.50 && ground.depth - fish.depth > 0.19;
  });
  const difference = (first, second, index) => second.fish[index].depth - first.fish[index].depth;
  assert.ok(open >= 0 && sheltered >= 0);
  assert.ok(difference(dawn, noon, open) > 0.20);
  assert.ok(difference(dawn, noon, open) > difference(dawn, noon, sheltered) + 0.08);
  assert.ok(difference(rainyDawn, rainyNoon, open) < difference(dawn, noon, open));
  assert.ok(difference(dawn, dusk, open) < -0.08);

  const legacyWorld = { ...dawn.world, daypart: undefined };
  assert.deepEqual(new PondEcology(legacyWorld, 731).visibleFish(), dawn.fish);
});

test('晴静和细雨的清晨、正午、傍晚都可在草湾提竿抄起浅层鲫鱼', () => {
  for (const condition of ['clear', 'drizzle']) {
    for (const daypart of ['dawn', 'noon', 'dusk']) {
      const label = `${condition}/${daypart}`;
      const world = createWorld('pond', { condition, daypart });
      const simulation = new Simulation(world, { mode: 'pond', seed: 731 });
      simulation.reset('reed');
      assert.ok(simulation.setRig(FishingTackle.PRESETS.light.setup, BAITS.dough), label);
      assert.ok(simulation.cast(world.suggestedCast.reed), label);
      const { state } = simulation;
      for (let i = 0; i < 60 * 18 && state.phase !== 'bite'; i++) simulation.step({}, frame);
      assert.equal(state.phase, 'bite', label);
      const fishId = simulation.candidate.id;
      assert.equal(simulation.candidate.species, 'crucian', label);
      assert.ok(simulation.strike(), label);
      for (let i = 0; i < 60 && state.phase !== 'fight'; i++) simulation.step({}, frame);
      assert.equal(state.fish.id, fishId, label);
      const start = { x: state.player.x, y: state.player.y };
      const lineOut = state.line.length;
      for (let i = 0; i < 60 * 18 && state.phase === 'fight'; i++) {
        const dx = state.fish.x - state.player.x;
        const dy = state.fish.y - state.player.y;
        const distance = Math.hypot(dx, dy);
        const pitch = state.fish.mode === 'run' && distance > 150 ? 0.73 : 1.40;
        const rodY = Math.max(-0.025, Math.min(0.025, pitch - state.rod.pitch));
        const walked = Math.hypot(state.player.x - start.x, state.player.y - start.y);
        const canStep = state.fish.mode !== 'run' && !state.netMotion && !state.canNet
          && distance > 65 && walked < 30 && state.player.waterDepth < .16;
        const towardFish = canStep ? .2 / distance : 0;
        simulation.step({ brace: !canStep, rodY, moveX: dx * towardFish, moveY: dy * towardFish }, frame);
        assert.equal(state.line.length, lineOut, label);
        if (state.canNet) simulation.net();
      }
      assert.equal(state.phase, 'caught', label);
      assert.equal(state.fish.id, fishId, label);
      assert.equal(state.netFinish.kind, 'air', label);
    }
  }
});
