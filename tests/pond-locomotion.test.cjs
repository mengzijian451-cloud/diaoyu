const assert = require('node:assert/strict');
const { test } = require('node:test');

for (const file of ['world', 'waters', 'ecology']) require(`../${file}.js`);

const { PondEcology } = FishingEcology;
const dt = 1 / 60;
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

function sampleTrack(world, frames, enabled = true) {
  const ecology = new PondEcology(world, 731);
  const track = [];
  for (let frame = 0; frame < frames; frame++) {
    ecology.step(dt, null, enabled);
    track.push(ecology.visibleFish());
  }
  return track;
}

test('野塘自由鱼持续摆尾、沿头向转弯，轨迹随种子复现', () => {
  const world = FishingWaters.createWorld('pond', { daypart: 'noon', condition: 'drizzle' });
  const track = sampleTrack(world, 330).slice(5);
  assert.deepEqual(track, sampleTrack(world, 330).slice(5));
  let checkedTurns = 0;
  for (let frame = 1; frame < track.length; frame++) {
    const previous = track[frame - 1];
    track[frame].forEach((fish, index) => {
      const last = previous[index];
      const spot = world.sample(fish.x, fish.y);
      assert.ok(spot.wet && fish.depth <= spot.depth);
      const { phase, effort, speed, turn } = fish.swim;
      assert.ok(phase > last.swim.phase);
      assert.ok(effort >= 0 && effort <= 1 && speed >= 0 && Math.abs(turn) < 4.25);
      const dx = fish.x - last.x, dy = fish.y - last.y;
      if (Math.hypot(dx, dy) < 0.055) return;
      assert.ok(Math.abs(wrap(fish.angle - Math.atan2(dy, dx))) < 0.23);
      if (Math.abs(turn) > 0.6) checkedTurns++;
    });
  }
  assert.ok(checkedTurns > 50);
  const creek = FishingWaters.createWorld('creek');
  assert.ok(sampleTrack(creek, 20).at(-1).every(fish => fish.swim === undefined));
  assert.ok(sampleTrack(world, 20, false).at(-1).every(fish => fish.swim === undefined));

  const late = new PondEcology(world, 731);
  const hooked = late.population[0];
  hooked.status = 'hooked';
  late.setPondLocomotion(true);
  assert.equal(late.release(hooked.id), true);
  late.step(0.1, null);
  assert.ok(Number.isFinite(late.visibleFish().find(fish => fish.id === hooked.id).swim.phase));
});

test('浅水边小扰动不会打断巡游，近处强扰动让同一尾鲫鱼加速并下潜', () => {
  const world = FishingWaters.createWorld('pond');
  const cruise = intensity => {
    const ecology = new PondEcology(world, 731);
    for (let frame = 0; frame < 72; frame++) ecology.step(dt, null, true);
    const fish = ecology.population.find(entry => entry.species === 'crucian'
      && entry.x < 540 && entry.y > 340 && entry.y < 440);
    assert.ok(fish);
    const { x, y } = fish;
    ecology.disturb(x - 5, y, intensity);
    let fastest = 0, deepest = fish.depth;
    for (let frame = 0; frame < 120; frame++) {
      ecology.step(dt, null, true);
      fastest = Math.max(fastest, fish.motion.speed);
      deepest = Math.max(deepest, fish.depth);
    }
    return { id: fish.id, fastest, deepest, x: fish.x, y: fish.y };
  };
  const quiet = cruise(0);
  const step = cruise(0.09);
  const splash = cruise(0.91);
  assert.deepEqual(step, quiet);
  assert.equal(splash.id, quiet.id);
  assert.ok(splash.fastest > quiet.fastest * 1.55);
  assert.ok(splash.deepest > quiet.deepest + 0.15);
});
