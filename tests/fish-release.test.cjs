const assert = require('node:assert/strict');
const { test } = require('node:test');

require('../ecology.js');

function prepare(sample) {
  const home = { x: 17, y: 64 };
  const ecology = new FishingEcology.PondEcology({
    id: 'creek', width: 200, height: 128, suggestedCast: { shore: home },
    fishStock: [{ species: 'chub', center: home, count: 1 }], sample,
  }, 143);
  const fish = ecology.population[0];
  fish.status = 'hooked';
  assert.ok(ecology.land(fish.id));
  return { ecology, fish };
}

const handoff = { yaw: 0, depth: .08, speed: 9, pitch: -.11, phase: 2.23 };
const water = x => ({ wet: true, depth: .22 + x * .008 });

test('放流交接保留同一尾鱼的水下位置、头向和尾拍，再向前下潜', () => {
  const { ecology, fish } = prepare(water);
  const position = { x: 45, y: 61 };
  assert.equal(ecology.visibleFishById(fish.id), null);
  assert.ok(ecology.releaseCaught(fish.id, position, handoff));
  assert.equal(ecology.releaseCaught(fish.id, position, handoff), false);
  assert.equal(ecology.population[0], fish);
  assert.equal(ecology.visibleFish().length, 1);
  assert.ok(fish.coolUntil >= ecology.time + 7);

  const first = ecology.visibleFishById(fish.id);
  assert.deepEqual([first.x, first.y, first.depth, first.angle], [position.x, position.y, handoff.depth, handoff.yaw]);
  assert.deepEqual([first.swim.speed, first.swim.pitch, first.swim.phase], [handoff.speed, handoff.pitch, handoff.phase]);
  for (let frame = 0; frame < 48; frame++) ecology.step(1 / 60, null);
  const glide = ecology.visibleFishById(fish.id);
  assert.ok(glide.x > position.x + 7);
  assert.equal(glide.y, position.y);
  assert.ok(glide.depth > handoff.depth + .15);
  assert.ok(glide.swim.phase > handoff.phase);
  for (let frame = 0; frame < 40; frame++) ecology.step(1 / 60, null);
  assert.equal(ecology.visibleFishById(fish.id).swim, undefined);
  assert.equal(ecology.population[0], fish);
});

test('放流游鱼检查整段出路，不越过浅脊和成片的水草', () => {
  const waterway = (x, y) => {
    if (x >= 30 && x <= 35) return { wet: false, depth: 0 };
    return { wet: true, depth: x > 35 ? .85 : .51, reeds: y < 50 };
  };
  const { ecology, fish } = prepare(waterway);
  assert.ok(ecology.releaseCaught(fish.id, { x: 23, y: 60 }, handoff));
  for (let frame = 0; frame < 66; frame++) {
    ecology.step(1 / 60, null);
    const pose = ecology.visibleFishById(fish.id);
    const ground = waterway(pose.x, pose.y);
    assert.ok(ground.wet && !ground.reeds && pose.depth >= 0 && pose.depth <= ground.depth);
    assert.ok(pose.x < 30);
  }
});

test('干地放流点沿用安全回水方式，旧调用不会触发初始游动交接', () => {
  const terrain = x => x > 105 ? { wet: false, depth: 0 } : water(x);
  const old = prepare(terrain);
  const dry = prepare(terrain);
  const position = { x: 125, y: 60 };
  assert.ok(old.ecology.releaseCaught(old.fish.id, position));
  assert.ok(dry.ecology.releaseCaught(dry.fish.id, position, handoff));
  assert.deepEqual(old.ecology.visibleFish(), dry.ecology.visibleFish());
  assert.equal(dry.ecology.releaseCaught(undefined), false);
});
