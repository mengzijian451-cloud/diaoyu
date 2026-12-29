const assert = require('node:assert/strict');
const { test } = require('node:test');

require('../cast-flight.js');

const cast = globalThis.FishingCastFlight;
const span = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

function setup({ distance = 157, spinning = false, lineLength = 123, startPitch = .33 } = {}) {
  const origin = { x: 81, y: 25, z: 13 };
  const yaw = .31;
  const rodLength = 90;
  const tipAt = pitch => ({
    x: origin.x + Math.cos(yaw) * Math.cos(pitch) * rodLength,
    y: origin.y + Math.sin(yaw) * Math.cos(pitch) * rodLength,
    z: origin.z + Math.sin(pitch) * rodLength,
  });
  const heldTip = tipAt(startPitch);
  const to = { x: origin.x + Math.cos(yaw) * distance, y: origin.y + Math.sin(yaw) * distance, z: 0 };
  const plan = cast.plan({ heldTip, origin, to, lineLength, yaw, pitch: startPitch, rodLength, spinning, action: .48 });
  const tip = at => tipAt(cast.poseAt(plan, at).pitch);
  const flight = cast.launch(plan, tip(plan.releaseAt));
  const sample = at => cast.sample(plan, flight, at, tip(at));
  return { plan, flight, to, tip, sample, origin, heldTip };
}

test('自然抛投从待抛握竿和悬垂漂开始，经蓄竿送出时保持空间连续', () => {
  const { plan, sample, flight, tip, heldTip } = setup();
  assert.ok(Object.isFrozen(plan) && Object.isFrozen(plan.to));
  const first = sample(0);
  assert.deepEqual({ x: first.x, y: first.y, z: first.z }, cast.readyPoint(heldTip));
  assert.equal(cast.poseAt(plan, 0).pitch, plan.startPitch);
  assert.ok(cast.poseAt(plan, plan.windup).pitch > plan.releasePitch);
  assert.ok(Math.abs(cast.poseAt(plan, plan.releaseAt).pitch - plan.releasePitch) < 1e-12);
  const before = sample(plan.releaseAt - 1e-6);
  const at = sample(plan.releaseAt);
  assert.equal(before.launched, false);
  assert.equal(at.launched, true);
  assert.ok(span(at, before) < .001);
  assert.deepEqual({ x: at.x, y: at.y, z: at.z }, flight.from);
  assert.deepEqual(flight.from, cast.hangAt(plan, plan.releaseAt, tip(plan.releaseAt)));
  assert.ok(cast.poseAt(plan, plan.releaseAt + plan.followSeconds).pitch < plan.releasePitch);
  assert.equal(cast.poseAt(plan, plan.duration).pitch, plan.finishPitch);
});

test('短投与远投飞行时间按距离区分，水面终点和向下速度可预测', () => {
  const short = setup({ distance: 56 });
  const medium = setup();
  const long = setup({ distance: 400, spinning: true, lineLength: 350 });
  assert.ok(short.plan.duration < long.plan.duration);
  assert.ok(long.plan.duration > medium.plan.duration);
  assert.ok(short.flight.initialRise >= -2.8 * 23 - 1e-8);
  const direction = { x: Math.cos(short.plan.yaw), y: Math.sin(short.plan.yaw) };
  assert.ok((short.to.x - short.flight.from.x) * direction.x + (short.to.y - short.flight.from.y) * direction.y > 4);
  for (const scenario of [short, medium, long]) {
    const { sample, plan, to } = scenario;
    const before = sample(plan.duration - 1e-6);
    const landed = sample(plan.duration);
    assert.deepEqual({ x: landed.x, y: landed.y, z: landed.z }, to);
    assert.ok(before.z > 0 && before.z < .001);
    assert.ok(landed.velocity.z < 0);
    assert.ok(Math.abs((landed.z - before.z) / 1e-6 - landed.velocity.z) < .001);
  }
});

test('无轮手竿保留定长线，纺车轮出线随飞行增加并在落水时达到预计线长', () => {
  const fixed = setup({ distance: 196 });
  const reel = setup({ distance: 415, spinning: true, lineLength: 365 });
  for (const { plan, sample, tip } of [fixed, reel]) {
    let previousOut = 0;
    for (let frame = 0; frame <= 160; frame++) {
      const time = plan.duration * frame / 160;
      const point = sample(time);
      assert.ok(span(point, tip(time)) <= plan.lineLength + 1e-8);
      assert.ok(point.lineOut + 1e-8 >= previousOut);
      assert.ok(point.lineOut <= plan.lineLength);
      previousOut = point.lineOut;
    }
    assert.equal(sample(0).lineOut, plan.spinning ? 25 : plan.lineLength);
    assert.equal(sample(plan.duration).lineOut, plan.lineLength);
  }
});

test('玩家在飞行中跨步超过定长线时，浮漂仍在线长范围内选取真实水面落点', () => {
  const { plan, flight, tip, to } = setup({ distance: 196 });
  const settledTip = tip(plan.duration);
  const backward = { ...settledTip, x: settledTip.x - 78 };
  const sample = cast.sample(plan, flight, plan.duration, backward);
  assert.equal(sample.limited, true);
  assert.equal(sample.z, 0);
  assert.ok(span(sample, to) > 25);
  assert.ok(Math.abs(span(sample, backward) - plan.lineLength) < 1e-8);
  const previous = cast.sample(plan, flight, plan.duration - 1e-6, backward);
  assert.ok(span(sample, previous) < .001);
});
