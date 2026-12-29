const assert = require('node:assert/strict');
const { test } = require('node:test');

for (const file of ['world', 'waters', 'tackle', 'angler', 'ecology', 'hook-set', 'simulation']) require(`../${file}.js`);

const { Simulation } = FishingSimulation;
const dt = 1 / 60;

test('涉水的涟漪和底泥来自真实交替落脚，进入泳姿只记录一次接触', () => {
  const world = FishingWaters.createWorld('pond');
  const wadePath = station => {
    const sim = new Simulation(world, { mode: 'pond' });
    const { player, surfaceImpacts } = sim.reset(station);
    for (let frame = 0; frame < 60; frame++) sim.step();
    assert.deepEqual(surfaceImpacts, []);

    let lastId = 0;
    for (let frame = 0; frame < 180 && !FishingAngler.isSwimming(player); frame++) {
      const state = sim.step({ moveX: 1 });
      const impact = surfaceImpacts.at(-1);
      if (!impact || impact.id === lastId) continue;
      assert.ok(impact.id > lastId && impact.at === state.elapsed);
      assert.ok(world.sample(impact.x, impact.y).wet);
      assert.ok(Math.abs(Math.hypot(impact.dx, impact.dy) - 1) < 1e-10);
      if (impact.kind === 'wade') {
        assert.deepEqual([impact.x, impact.y, impact.dx, impact.dy],
          [player.footfall.x, player.footfall.y, player.footfall.dx, player.footfall.dy]);
      }
      lastId = impact.id;
    }
    assert.ok(FishingAngler.isSwimming(player));
    for (let frame = 0; frame < 35; frame++) sim.step();
    assert.deepEqual(surfaceImpacts.filter(({ kind }) => kind === 'swim-entry').map(({ id }) => id), [lastId]);
    const footfalls = surfaceImpacts.filter(({ kind }) => kind === 'wade');
    assert.ok(footfalls.length >= 3);
    assert.ok(footfalls[0].y < player.y && footfalls[1].y > player.y);
    assert.ok(surfaceImpacts.at(-1).at - footfalls.at(-1).at > .12);
    assert.equal(surfaceImpacts.at(-1).sediment, 0);
    return { sim, footfalls, lastId };
  };

  const mud = wadePath('wade');
  const gravel = wadePath('shore');
  assert.equal(world.sample(mud.footfalls[0].x, mud.footfalls[0].y).bottom, 'silt');
  assert.equal(world.sample(gravel.footfalls[0].x, gravel.footfalls[0].y).bottom, 'gravel');
  assert.ok(mud.footfalls[0].sediment > 8 * gravel.footfalls[0].sediment);

  const retaining = mud.sim.reset('wade', { keepPosition: true });
  assert.equal(retaining.surfaceImpacts.at(-1).id, mud.lastId);
  for (let frame = 0; frame < 60 * 6; frame++) mud.sim.step();
  assert.deepEqual(retaining.surfaceImpacts, []);
  const reset = mud.sim.reset('wade');
  assert.deepEqual(reset.surfaceImpacts, []);
  for (let frame = 0; frame < 28; frame++) mud.sim.step({ moveX: 1 });
  assert.ok(reset.surfaceImpacts[0].id > mud.lastId);
});

test('真实跃鱼产生一次出水和一次落水接触，留在深处的鱼没有水花', () => {
  function fishAt(station) {
    const world = FishingWaters.createWorld('lake');
    const sim = new Simulation(world, { mode: 'pond' });
    const state = sim.reset(station);
    assert.ok(sim.setRig({ ...world.info.recommended.setup, depth: 'mid' }, FishingEcology.BAITS.worm));
    assert.ok(sim.cast(world.suggestedCast[station]));
    for (let frame = 0; frame < 60 * 18 && state.phase !== 'bite'; frame++) sim.step();
    assert.ok(sim.strike());
    for (let frame = 0; frame < 44 && state.phase !== 'fight'; frame++) sim.step();
    assert.equal(state.phase, 'fight');
    return sim;
  }

  const jumping = fishAt('reed');
  const { state } = jumping;
  assert.equal(state.fish.species, 'topmouth');
  const seen = new Set();
  let apex = 0;
  for (let frame = 0; frame < 60 * 4; frame++) {
    const { fish, rod } = state;
    const before = { x: fish.x, y: fish.y, air: fish.air };
    const pitch = fish.mode === 'run' ? 1.02 : .65;
    jumping.step({ brace: true, rodY: Math.max(-.02, Math.min(.02, pitch - rod.pitch)) });
    apex = Math.max(apex, fish.air);
    const impact = state.surfaceImpacts.at(-1);
    if (!impact || seen.has(impact.id)) continue;
    seen.add(impact.id);
    assert.ok(impact.at >= state.elapsed - dt && impact.at <= state.elapsed);
    assert.equal(impact.kind, before.air > .001 ? 'fish-entry' : 'fish-exit');
    assert.notEqual(fish.air > .001, before.air > .001);
    assert.ok(jumping.world.sample(impact.x, impact.y).wet);
    assert.ok(Math.hypot(impact.x - before.x, impact.y - before.y) <= Math.hypot(fish.x - before.x, fish.y - before.y) + 1e-9);
  }
  assert.equal(seen.size, 2);
  assert.deepEqual(state.surfaceImpacts.map(({ kind }) => kind), ['fish-exit', 'fish-entry']);
  const [exit, entry] = state.surfaceImpacts;
  assert.ok(entry.at - exit.at > .6 && entry.at - exit.at < .75);
  assert.ok(apex > 7 && Math.hypot(entry.x - exit.x, entry.y - exit.y) > .3 * FishingTackle.UNITS_PER_METER);
  assert.ok(entry.intensity > exit.intensity);

  const remainingUnderwater = fishAt('wade');
  const underwater = remainingUnderwater.state;
  assert.equal(underwater.fish.species, 'mandarin');
  for (let frame = 0; frame < 60 * 6; frame++) {
    remainingUnderwater.step({ brace: true, rodY: Math.max(-.02, Math.min(.02, .65 - underwater.rod.pitch)) });
    assert.equal(underwater.fish.air, 0);
  }
  assert.equal(underwater.phase, 'fight');
  assert.ok(underwater.events.some(({ type }) => type === 'hold'));
  assert.deepEqual(underwater.surfaceImpacts, []);
});
