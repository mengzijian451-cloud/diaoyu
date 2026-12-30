const assert = require('node:assert/strict');
const { test } = require('node:test');

require('../fish-mesh.js');
require('../net-sweep.js');

const sweep = FishingNetSweep;
const rim = { x: 0, y: 0, z: 0, yaw: 0, radiusX: 19, radiusY: 15 };
const fish = { x: 0, y: 0, z: 0, angle: 0, length: 8, width: 1.4 };

test('鱼身沿对的方向穿过移动网口时，在两帧之间确定入网位置', () => {
  const result = sweep.crossing(rim, { ...rim, x: 12, z: 8 },
    { ...fish, x: -24, z: 6 }, { ...fish, x: 36, z: 2 });
  assert.ok(result);
  assert.ok(Math.abs(result.time - .5) < .001);
  assert.ok(Math.abs(result.x - 6) < .02);
  assert.ok(Math.abs(result.z - 4) < .01);
});

test('穿过网口平面时鱼还在圈外，事后游进投影也不会补判入网', () => {
  assert.equal(sweep.crossing(rim, rim, { ...fish, x: -27, z: 1 }, { ...fish, z: -9 }), null);
  assert.equal(sweep.crossing(rim, rim, { ...fish, z: -3 }, { ...fish, z: -4 }), null);
  assert.equal(sweep.crossing(rim, rim, { ...fish, z: -3 }, { ...fish, z: 3 }), null);
});

test('斜着伸网时，鱼在真正的斜网面穿越高度入网', () => {
  const tilted = { ...rim, tilt: .25 };
  const result = sweep.crossing(tilted, tilted, { ...fish, x: 8, z: 5 }, { ...fish, x: 8, z: 1 });
  assert.ok(result);
  assert.ok(Math.abs(result.time - .75) < .001);
  assert.ok(Math.abs(result.z - 2) < .01);
});

test('网口要容纳鱼头和躯干，悬起的鱼身使用竖直姿态的投影', () => {
  const farEdge = { ...fish, x: 17, length: 10 };
  assert.equal(sweep.inside(rim, farEdge), false);
  assert.equal(sweep.inside(rim, { ...farEdge, hanging: true }), true);
  const wide = { ...fish, x: 0, y: 14.8, width: 2 };
  assert.equal(sweep.inside(rim, wide), false);
  const crucian = sweep.body({ x: 5, y: 6, depth: .25, weight: .33, species: 'crucian' });
  assert.equal(crucian.z, -5.75);
  assert.ok(Math.abs(crucian.length - 9 * Math.cbrt(.33)) < 1e-9);
});
