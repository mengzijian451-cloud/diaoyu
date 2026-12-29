const assert = require('node:assert/strict');
const { test } = require('node:test');

for (const file of ['world', 'waters', 'tackle', 'angler', 'ecology', 'hook-set', 'simulation', 'pond-demo']) {
  require(`../${file}.js`);
}

const { Simulation } = FishingSimulation;
const dt = 1 / 60;

test('自然塘浅层游鱼留下停在原处逐渐消散的尾纹，固定对照和深鱼不出现尾纹', () => {
  const world = FishingWaters.createWorld('pond', { daypart: 'dusk', condition: 'clear' });
  const sim = new Simulation(world, { mode: 'pond', seed: 731 });
  const trial = new Simulation(FishingPondDemo.createWorld(), { mode: 'comparison', seed: 731 });
  let visible = sim.ecology.visibleFish();
  assert.ok(visible.length > 0 && visible.every(fish => fish.swim));
  let first;
  let pose;
  for (let frame = 0; frame < 60 * 23; frame++) {
    sim.step({}, dt);
    trial.step({}, dt);
    if (frame < 12) {
      const next = sim.ecology.visibleFish();
      for (const [index, fish] of next.entries()) {
        const turn = fish.angle - visible[index].angle;
        assert.ok(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < .08);
      }
      visible = next;
    }
    if (!first && sim.state.fishWakes.length) {
      first = sim.state.fishWakes[0];
      pose = sim.ecology.visibleFish().find(fish => fish.id === first.id);
    }
    assert.ok(sim.state.fishWakes.length <= 32);
    for (const wake of sim.state.fishWakes) {
      assert.ok(wake.at <= sim.state.elapsed && wake.fadeAt > sim.state.elapsed);
      assert.ok(wake.depth < .6 && wake.swim.speed >= 6 && world.sample(wake.x, wake.y).wet);
    }
  }
  assert.ok(first && pose);
  assert.deepEqual([first.x, first.y, first.angle, first.swim.phase], [pose.x, pose.y, pose.angle, pose.swim.phase]);
  assert.ok(!sim.state.fishWakes.includes(first));
  assert.deepEqual(trial.state.fishWakes, []);
  assert.deepEqual(sim.state.surfaceImpacts, []);
});

test('自然塘持续划水会在人体当前位置惊鱼，停在岸上时保持安静', () => {
  const world = FishingWaters.createWorld('pond');
  const sim = new Simulation(world, { mode: 'pond', seed: 731 });
  const disturbances = [];
  const disturb = sim.ecology.disturb.bind(sim.ecology);
  sim.ecology.disturb = (x, y, intensity) => {
    disturbances.push({ x, y, intensity, elapsed: sim.state.elapsed, swimming: FishingAngler.isSwimming(sim.state.player) });
    return disturb(x, y, intensity);
  };
  for (let frame = 0; frame < 60; frame++) sim.step({}, dt);
  assert.deepEqual(disturbances, []);
  for (let frame = 0; frame < 170; frame++) sim.step({ moveX: 1 }, dt);
  const strokes = disturbances.filter(disturbance => disturbance.swimming && disturbance.intensity < .25);
  assert.ok(strokes.length >= 2);
  assert.ok(strokes.every(sound => world.sample(sound.x, sound.y).wet));
  for (let index = 1; index < strokes.length; index++) {
    assert.ok(strokes[index].elapsed - strokes[index - 1].elapsed >= .36);
  }
});
