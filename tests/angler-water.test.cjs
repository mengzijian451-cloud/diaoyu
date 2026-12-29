const assert = require('node:assert/strict');
const { test } = require('node:test');

require('../angler.js');
require('../world.js');
require('../waters.js');

const angler = globalThis.FishingAngler;
const dt = 1 / 60;
const ramp = {
  width: 1000,
  height: 800,
  sample(x) {
    const depth = Math.max(0, (x - 100) / 80);
    return { wet: depth > 0, deep: depth > 0.65, depth, grip: depth > 0 ? 0.25 : 0.85, terrain: 'gravel' };
  },
};

function playerAt(x, stamina = 100) {
  return angler.create({ x, y: 250 }, angler.normalizeProfile(), { stamina });
}

function step(player, frames, input) {
  for (let frame = 0; frame < frames; frame++) angler.stepFeet(player, ramp, input, dt);
}

function atSurface(x) {
  const player = playerAt(x);
  angler.syncWater(player, ramp);
  for (let frame = 0; frame < 420 && (player.eyeOffsetM <= 0.15 || player.breathSeconds < player.breathMax); frame++) {
    step(player, 1, {});
  }
  assert.ok(player.canBreathe && player.eyeOffsetM > 0.15);
  assert.equal(player.breathSeconds, player.breathMax);
  return player;
}

test('走过旧深水标记后继续涉水，达到胸深能游泳，也能转身回浅滩', () => {
  const player = playerAt(70);
  const modes = new Set();
  let wadedPastMarker = false;
  let entered = false;
  for (let frame = 0; frame < 230; frame++) {
    const result = angler.stepFeet(player, ramp, { moveX: 1 }, dt);
    assert.equal(result.drowned, false);
    entered ||= result.enteredWater;
    modes.add(player.waterMode);
    wadedPastMarker ||= player.waterMode === 'wade' && player.waterDepth > 0.65;
  }
  assert.deepEqual([...modes], ['land', 'wade', 'swim']);
  assert.ok(entered && wadedPastMarker && player.waterDepth >= angler.water.swimDepth);
  step(player, 360, { moveX: -1 });
  assert.equal(player.waterMode, 'land');
  assert.ok(player.eyeOffsetM > 1.5);
});

test('涉水、游动和下潜逐档增加消耗，松手会主动浮回水面', () => {
  const wader = playerAt(152);
  const swimmer = playerAt(240);
  const diver = playerAt(240);
  step(wader, 60, { moveY: 1, dive: true });
  step(swimmer, 60, { moveY: 1 });
  step(diver, 60, { moveY: 1, dive: true });
  assert.equal(wader.waterMode, 'wade');
  assert.equal(swimmer.waterMode, 'swim');
  assert.equal(diver.waterMode, 'dive');
  assert.ok(wader.stamina < 100 && wader.stamina > swimmer.stamina && swimmer.stamina > diver.stamina);
  assert.ok(diver.submerged && diver.eyeOffsetM < -0.3);
  step(diver, 180, {});
  assert.equal(diver.waterMode, 'swim');
  assert.equal(diver.submerged, false);
  assert.ok(diver.eyeOffsetM > 0.12);
});

test('水中拉力仍可改变任意方向的速度，反向划水能减小被带走的距离', () => {
  const free = playerAt(340);
  const resisting = playerAt(340);
  for (let frame = 0; frame < 120; frame++) {
    angler.stepFeet(free, ramp, {}, dt);
    angler.stepFeet(resisting, ramp, { moveX: -1 }, dt);
    for (const player of [free, resisting]) {
      angler.stepLoad(player, ramp, { x: 0.8, y: 0.6 }, 0, dt, { horizontalNewtons: 72, verticalNewtons: -30 });
    }
  }
  assert.ok(free.x > 350 && free.y > 257);
  assert.ok(resisting.x < 340 && resisting.y > 257);
  assert.ok(free.force.horizontalN === 72 && free.force.supportN === 0);
  assert.ok(free.eyeOffsetM < angler.water.surfaceEyeM);
});

test('从湿泥坎滑入水后，向更深的水面漂停时不会反复自动站起', () => {
  const player = playerAt(152.3);
  player.slipping = true;
  player.slipX = 16;
  angler.syncWater(player, ramp);
  assert.equal(player.waterMode, 'swim');
  const entryDepth = player.waterDepth;
  step(player, 30, { moveX: 1 });
  step(player, 156, {});
  assert.ok(player.waterDepth > entryDepth + 0.05 && player.waterDepth < angler.water.standDepth);
  assert.equal(player.waterMode, 'swim');
  step(player, 120, { moveX: -1 });
  assert.ok(player.waterMode === 'wade' || player.waterMode === 'land');
});

test('耗尽耐力会逐渐沉下，持续没过头后才溺水，游动时不能靠站立恢复', () => {
  const player = playerAt(340, 0.2);
  const first = angler.stepFeet(player, ramp, { moveX: 1, dive: true }, 0.05);
  assert.equal(first.drowned, false);
  assert.equal(player.waterMode, 'sinking');
  assert.equal(player.stamina, 0);
  const eyeAtExhaustion = player.eyeOffsetM;
  for (let frame = 0; frame < 60; frame++) {
    angler.stepFeet(player, ramp, {}, dt);
    angler.recover(player, dt);
    assert.equal(player.drowned, false);
  }
  assert.ok(player.eyeOffsetM < eyeAtExhaustion && player.submerged);
  assert.equal(player.stamina, 0);
  step(player, 180, {});
  assert.ok(player.drowned);
  assert.equal(player.drownCause, 'stamina');
  assert.ok(player.breathSeconds > 0);
  assert.ok(player.submergedExhaustedSeconds >= angler.water.drownSeconds);
});

test('头和气道实际浮出水后才补气，松开下潜到真正出水仍在耗气', () => {
  const player = atSurface(240);
  step(player, 150, { dive: true });
  assert.ok(player.submerged && !player.canBreathe && player.breathSeconds < player.breathMax);
  const airBeforeRelease = player.breathSeconds;
  step(player, 9, {});
  assert.equal(player.waterMode, 'swim');
  assert.ok(player.eyeOffsetM < 0 && player.breathSeconds < airBeforeRelease);
  let eyesSurfacedFirst = false;
  for (let frame = 0; frame < 240 && !player.canBreathe; frame++) {
    eyesSurfacedFirst ||= !player.submerged;
    step(player, 1, {});
  }
  assert.ok(eyesSurfacedFirst && player.canBreathe && player.eyeOffsetM > 0.04);
  const firstBreath = player.breathSeconds;
  step(player, 15, {});
  assert.ok(player.breathSeconds > firstBreath && player.breathSeconds < player.breathMax);
  step(player, 240, {});
  assert.equal(player.breathSeconds, player.breathMax);
});

test('持续划水消耗独立气量，气尽强制上浮，按住下潜也会先恢复呼吸', () => {
  const player = atSurface(240);
  const input = { moveY: 1, dive: true };
  let underwaterSeconds = 0;
  for (let frame = 0; frame < 960 && player.breathSeconds > 0; frame++) {
    step(player, 1, input);
    if (!player.canBreathe) underwaterSeconds += dt;
  }
  assert.equal(player.breathSeconds, 0);
  assert.ok(underwaterSeconds >= 12 && underwaterSeconds <= 16);
  assert.ok(player.stamina > 0 && !player.drowned);
  step(player, 1, input);
  assert.equal(player.waterMode, 'swim');
  for (let frame = 0; frame < 180 && !player.canBreathe; frame++) step(player, 1, input);
  assert.ok(player.canBreathe && !player.drowned && player.eyeOffsetM > 0.04);
  step(player, 15, input);
  assert.equal(player.waterMode, 'swim');
  assert.ok(player.breathSeconds > 0 && player.breathSeconds < 3.2);
  step(player, 90, { dive: true });
  assert.equal(player.waterMode, 'swim');
  assert.ok(player.canBreathe && player.breathSeconds > 3.2);
  step(player, 1, {});
  step(player, 1, input);
  assert.equal(player.waterMode, 'dive');
});

test('深水气尽后仍能上浮一段，但无气过久会溺水，耐力仍有余量', () => {
  const player = atSurface(580);
  for (let frame = 0; frame < 1200 && player.breathSeconds > 0; frame++) step(player, 1, { dive: true });
  assert.ok(player.eyeOffsetM < -5 && player.stamina > 10 && !player.drowned);
  const depthWhenBreathless = player.eyeOffsetM;
  step(player, 120, { dive: true });
  assert.ok(player.eyeOffsetM > depthWhenBreathless + 1 && !player.drowned);
  step(player, 120, { dive: true });
  assert.ok(player.drowned && !player.canBreathe && player.stamina > 0);
  assert.equal(player.drownCause, 'breath');
});

test('持竿与控鱼降低游动效率，松手延续原有速度、耐力和气量', () => {
  const free = atSurface(240);
  const held = atSurface(240);
  const fighting = atSurface(240);
  for (const [player, swimGrip] of [[free, 'free'], [held, 'held'], [fighting, 'fight']]) {
    step(player, 120, { moveY: 1, dive: true, swimGrip });
    assert.equal(player.swimGrip, swimGrip);
  }
  assert.ok(free.y > held.y && held.y > fighting.y);
  assert.ok(free.stamina > held.stamina && held.stamina > fighting.stamina);
  assert.ok(free.swimStroke > held.swimStroke && held.swimStroke > fighting.swimStroke);
  const before = { ...fighting };
  step(fighting, 1, { moveY: 1, dive: true, swimGrip: 'free' });
  assert.equal(fighting.swimGrip, 'free');
  assert.ok(fighting.swimVY > before.swimVY && fighting.swimVY - before.swimVY < 1);
  assert.ok(fighting.y > before.y && fighting.y - before.y < 1);
  assert.ok(fighting.stamina < before.stamina && before.stamina - fighting.stamina < 0.2);
  assert.ok(fighting.breathSeconds < before.breathSeconds && before.breathSeconds - fighting.breathSeconds < 0.04);
});

test('船栏挡主动迈步，外力仍可拉离甲板，游水不可从船体侧面直接站上去', () => {
  const sea = globalThis.FishingWaters.createWorld('sea');
  const start = sea.starts.shore;
  const walker = angler.create(start, angler.normalizeProfile());
  for (let frame = 0; frame < 160; frame++) angler.stepFeet(walker, sea, { moveX: 1 }, dt);
  assert.ok(walker.x > start.x + 20 && !walker.wet);
  let enteredByPull = false;
  for (let frame = 0; frame < 90 && !enteredByPull; frame++) {
    const result = angler.stepLoad(walker, sea, { x: 1, y: 0 }, 0, dt, { horizontalNewtons: 285 });
    enteredByPull = result.enteredWater;
  }
  assert.ok(enteredByPull && walker.waterMode === 'swim' && !walker.drowned);
  const swimmer = angler.create({ x: 540, y: start.y }, angler.normalizeProfile());
  for (let frame = 0; frame < 180; frame++) angler.stepFeet(swimmer, sea, { moveX: -1 }, dt);
  assert.ok(swimmer.x < 534 && swimmer.waterMode === 'swim');
  assert.ok(sea.sample(swimmer.x, swimmer.y).wet);
});
