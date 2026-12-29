const assert = require('node:assert/strict');
const { test } = require('node:test');

require('../ecology.js');

const { PondEcology, BAITS } = FishingEcology;
const still = { x: 0, y: 0 };

function water({ current = still, surfaceCurrent = current, bank = Infinity } = {}) {
  return new PondEcology({
    id: 'creek', width: 400, height: 300, fishStock: [],
    suggestedCast: { shore: { x: 200, y: 150 } },
    sample(x) { return { wet: x < bank, depth: x < bank ? 2.6 : 0, current, surfaceCurrent }; },
  });
}

function hook(bait = BAITS.dough, depth = 0.56) {
  return { id: 1, x: 200, y: 150, depth, bait, hookSize: 1 };
}

function ticks(ecology, count, presentation) {
  let result;
  for (let frame = 0; frame < count; frame++) result = ecology.step(0.1, presentation);
  return result;
}

function fishAt(ecology, x) {
  const location = { x, y: 150 };
  const fish = { ...location, id: 1, species: 'chub', name: '马口', weight: 0.17, depth: 0.56, depthBias: 0.5,
    angle: 0, displayAngle: 0, status: 'free', hunger: 0.9, caution: 0.35, alert: 0, coolUntil: 0,
    home: location, target: location, nextPatrol: 0 };
  ecology.population.push(fish);
  // Hold the starting station fixed until the fish detects something, then resume ordinary swimming.
  const swim = ecology.swim.bind(ecology);
  ecology.swim = (actor, spot, behavior) => { if (spot) swim(actor, spot, behavior); };
  return fish;
}

test('饵云根据水层随流移动、扩散和衰减，靠岸时颗粒不会离开水面', () => {
  const flow = { current: { x: 2, y: -1 }, surfaceCurrent: { x: 10, y: 3 } };
  const shallow = water(flow);
  const deep = water(flow);
  const shallowHook = hook(BAITS.dough, 0.18);
  const deepHook = hook(BAITS.dough, 1.12);
  const released = shallow.step(0.1, shallowHook).baitCloud[0];
  assert.deepEqual([released.x, released.y, released.depth], [200, 150, 0.18]);

  const shallowMoved = ticks(shallow, 18, shallowHook).baitCloud.find(packet => packet.id === released.id);
  const deepMoved = ticks(deep, 19, deepHook).baitCloud[0];
  assert.ok(shallowMoved.x > deepMoved.x + 8);
  assert.ok(shallowMoved.y > 150 && deepMoved.y < 150);
  assert.ok(shallowMoved.radius > released.radius && shallowMoved.density < released.density);
  assert.ok(shallowMoved.depth >= released.depth);
  assert.ok(shallowMoved.density >= 0 && shallowMoved.density <= 1);

  const shoreline = water({ ...flow, bank: 208 });
  const packets = ticks(shoreline, 21, shallowHook).baitCloud;
  assert.ok(packets.length > 0 && packets.every(packet => packet.x < 208));
  assert.ok(packets[0].id > 1, 'the first packet crossed into the bank and left the water');
});

test('饵云顺流让同种鱼能更早发现同一饵，发现后自行靠近实际钩点', () => {
  const flow = { current: { x: 8, y: 0 } };
  const source = hook();
  const upstream = water(flow);
  const downstream = water(flow);
  fishAt(upstream, source.x - 52);
  const following = fishAt(downstream, source.x + 52);

  const upstreamResult = ticks(upstream, 29, source);
  const downstreamResult = ticks(downstream, 29, source);
  assert.equal(upstreamResult.phase, 'search');
  assert.equal(downstreamResult.phase, 'approach');
  assert.equal(downstreamResult.fish.id, following.id);
  assert.ok(downstreamResult.fish.x < source.x + 52);
  const close = ticks(downstream, 40, source);
  assert.ok(['tap', 'take'].includes(close.phase));
  assert.ok(Math.abs(close.fish.x - source.x) < 8);
});

test('细散软饵、整粒玉米和旧配方的饵云强度可辨，收钩后残余随水消失', () => {
  const flow = { current: { x: 4, y: 1 } };
  const dough = water(flow);
  const corn = water(flow);
  const legacy = { id: 'mix', name: '旧配方', grain: 0.3, scent: 1, life: 44 };
  const legacyPacket = water(flow).step(0.1, hook(legacy)).baitCloud[0];
  assert.ok(Number.isFinite(legacyPacket.density) && legacyPacket.density > 0);
  const doughPacket = dough.step(0.1, hook(BAITS.dough)).baitCloud[0];
  const cornPacket = corn.step(0.1, hook(BAITS.corn)).baitCloud[0];
  assert.ok(doughPacket.density > cornPacket.density * 3);
  const loose = water(flow).step(0.1, hook({ ...legacy, atomization: 0.9 })).baitCloud[0];
  const bound = water(flow).step(0.1, hook({ ...legacy, atomization: 0.1 })).baitCloud[0];
  assert.ok(loose.density > bound.density * 3);

  const after = ticks(dough, 22, null).baitCloud;
  assert.equal(after.length, 1);
  assert.equal(after[0].id, doughPacket.id);
  assert.ok(after[0].x > doughPacket.x && after[0].density < doughPacket.density);
  assert.deepEqual(ticks(dough, 90, null).baitCloud, []);
  const stocked = ticks(corn, 180, hook(BAITS.corn)).baitCloud;
  assert.ok(stocked.length > 1 && stocked.length <= 24);
});

test('鱼在试饵时快速收线会放弃试食，原位置的饵云仍在水中', () => {
  const ecology = water();
  const presented = hook();
  fishAt(ecology, 204);
  let reading;
  for (let frame = 0; frame < 60; frame++) {
    reading = ecology.step(0.1, presented);
    if (reading.phase === 'tap') break;
  }
  assert.equal(reading.phase, 'tap');
  const lingering = reading.baitCloud[0];
  const jerk = ecology.step(0.1, { ...presented, x: 203, motion: 1.2 });
  assert.equal(jerk.phase, 'search');
  assert.equal(jerk.signal, 0);
  assert.equal(jerk.fish, undefined);
  assert.equal(jerk.baitCloud.find(packet => packet.id === lingering.id).x, lingering.x);
});
