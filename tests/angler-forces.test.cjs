const assert = require('node:assert/strict');
const { test } = require('node:test');

for (const file of ['world', 'waters', 'pond-demo', 'angler']) require('../' + file + '.js');

const angler = globalThis.FishingAngler;
const pond = globalThis.FishingPondDemo.createWorld();
const dt = 1 / 60;
const east = { x: 1, y: 0 };

function adultAt(station) {
  return angler.create(pond.starts[station], angler.normalizeProfile());
}

function advance(player, frames, force) {
  let result;
  for (let frame = 0; frame < frames && !result?.enteredWater; frame++) result = angler.stepLoad(player, pond, east, 0, dt, force);
  return result;
}

test('同一组牛顿数，75 公斤的测试人物在碎石站稳，在湿泥持续受拉才越坎', () => {
  const dry = adultAt('shore');
  const wet = adultAt('wade');
  const transient = adultAt('wade');
  const pull = { horizontalNewtons: 44, verticalNewtons: -18, rodMomentNm: 45 };
  assert.equal(dry.massKg, 75);
  assert.equal(advance(dry, 90, pull).enteredWater, false);
  assert.equal(dry.x, pond.starts.shore.x);
  assert.ok(dry.force.supportN > pull.horizontalNewtons);
  assert.equal(advance(transient, 6, pull).enteredWater, false);
  assert.equal(advance(transient, 90, {}).enteredWater, false);
  assert.ok(transient.x < pond.starts.wade.x + 10);
  assert.equal(advance(wet, 150, pull).enteredWater, true);
  assert.equal(wet.waterMode, 'swim');
  assert.equal(wet.drowned, false);
  assert.ok(wet.force.supportN < pull.horizontalNewtons);
  assert.ok(wet.force.buoyancyN > 0 && wet.force.normalN < dry.force.normalN);
});

test('竿线向上拉会减小脚下正压力，站姿顶住提高支撑但仍受地面摩擦限制', () => {
  const shallow = adultAt('wade');
  const relaxed = adultAt('wade');
  const down = adultAt('wade');
  shallow.braceLevel = 1;
  advance(shallow, 1, { horizontalNewtons: 13, verticalNewtons: 20 });
  advance(relaxed, 1, { horizontalNewtons: 13, verticalNewtons: 20 });
  advance(down, 1, { horizontalNewtons: 13, verticalNewtons: -20 });
  assert.ok(down.force.normalN > relaxed.force.normalN);
  assert.ok(shallow.force.supportN > relaxed.force.supportN);
  assert.ok(shallow.force.supportN <= shallow.force.footingLimitN);
  assert.ok(shallow.force.supportN <= shallow.force.stanceLimitN);
  assert.equal(shallow.force.verticalN, 20);
});

test('同一线力下较大的竿柄力矩更耗力，卸力和坐歇分开恢复', () => {
  const shortLever = adultAt('shore');
  const longLever = adultAt('shore');
  const pull = { horizontalNewtons: 40, verticalNewtons: -18 };
  advance(shortLever, 150, { ...pull, rodMomentNm: 18 });
  advance(longLever, 150, { ...pull, rodMomentNm: 115 });
  assert.equal(longLever.force.horizontalN, 40);
  assert.ok(shortLever.stamina > longLever.stamina);
  assert.ok(longLever.force.effortRatio > shortLever.force.effortRatio);
  const tired = longLever.stamina;
  angler.recover(longLever, dt);
  const standing = longLever.stamina - tired;
  assert.ok(standing > 0);
  assert.equal(longLever.force.rodMomentNm, 0);
  assert.ok(angler.toggleRest(longLever, pond, true));
  const beforeSitting = longLever.stamina;
  angler.recover(longLever, dt);
  assert.ok(longLever.stamina - beforeSitting > standing);
});
