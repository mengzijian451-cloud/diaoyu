const assert = require('node:assert/strict');
const { test } = require('node:test');

require('../view-motion.js');
require('../world.js');
require('../angler.js');

const { focusPoint, stepView } = globalThis.FishingViewMotion;
const world = globalThis.FishingWorld;
const angler = globalThis.FishingAngler;
const dt = 1 / 60;
const observer = { x: 300, y: 300 };
const fishCue = { x: 325, y: 430 };
const eyeHeight = 43;
const forward = { moveX: 0, moveY: -1, lookX: 0, lookY: 0, track: true };
const moveAngle = input => Math.atan2(input.moveY, input.moveX);

function follow(camera, frames, controls = forward) {
  let movement;
  for (let i = 0; i < frames; i++) {
    movement = stepView(camera, controls, observer, fishCue, eyeHeight, dt);
  }
  return movement;
}

test('同时走位、追视和控竿时，镜头跟鱼而迈步方向不被带偏', () => {
  const camera = { yaw: 0, pitch: -0.2 };
  const input = { ...forward, moveX: 0.6, moveY: -0.8, rodX: 0.026, rodY: -0.034 };
  const result = follow(camera, 36, input);

  assert.ok(camera.tracking && camera.yaw > Math.PI / 9, '追视在半秒量级显著转头');
  assert.ok(Math.abs(moveAngle(result) - Math.atan2(0.6, 0.8)) < Math.PI / 36, '沿原方向继续迈步');
  assert.ok(Math.abs(Math.hypot(result.moveX, result.moveY) - 1) < 0.001, '旋转不改变斜走输入强度');
  assert.equal(result.rodX, input.rodX);
  assert.equal(result.rodY, input.rodY);
  assert.equal(result.track, true);
});

test('按住追视时，手动转头仍立即接管镜头和走位转向', () => {
  const camera = { yaw: 0, pitch: -0.2 };
  follow(camera, 12);
  const previousYaw = camera.yaw;
  const previousPitch = camera.pitch;
  const manualTurn = -0.22;
  const result = follow(camera, 1, { ...forward, lookX: manualTurn, lookY: 0.10 });

  assert.equal(camera.tracking, false);
  assert.ok(Math.abs(camera.yaw - (previousYaw + manualTurn)) < 0.004);
  assert.ok(camera.pitch > previousPitch + 0.08);
  assert.ok(Math.abs(moveAngle(result) - manualTurn) < 0.004);

  const manualYaw = camera.yaw;
  follow(camera, 3);
  assert.ok(Math.abs(camera.yaw - manualYaw) < 0.004, '手动输入停下后短暂停追，避免镜头打架');
});

test('松开追视保留当前视角，连续迈步保留基准，停步后接当前视线', () => {
  const camera = { yaw: 0, pitch: -0.2 };
  follow(camera, 36);
  const aimedYaw = camera.yaw;
  const aimedPitch = camera.pitch;

  const sameStride = follow(camera, 12, { ...forward, track: false });
  assert.equal(camera.tracking, false);
  assert.ok(Math.abs(camera.yaw - aimedYaw) < 0.004);
  assert.ok(Math.abs(camera.pitch - aimedPitch) < 0.004);
  assert.ok(Math.abs(moveAngle(sameStride)) < 0.004);

  follow(camera, 1, { ...forward, moveY: 0, track: false });
  const nextStride = follow(camera, 1, { ...forward, track: false });
  assert.ok(Math.abs(moveAngle(nextStride) - aimedYaw) < 0.004);
});

test('追视用浮漂、入水点和近浅水面的鱼，结束后清空目标', () => {
  const bobber = { x: 335, y: 360 };
  const waterPoint = { x: 370, y: 390, z: 0 };
  const fish = { x: 403, y: 409, depth: 1.2 };
  const fight = { phase: 'fight', fish, line: { waterPoint } };
  assert.equal(focusPoint({ phase: 'waiting', bobber }), bobber);
  assert.equal(focusPoint({ phase: 'bite', bobber }), bobber);
  assert.equal(focusPoint(fight), waterPoint);
  assert.equal(focusPoint({ ...fight, line: { waterPoint: null } }), fish);
  assert.deepEqual(focusPoint({ ...fight, player: { submerged: true } }), { ...fish, z: -23 * fish.depth });
  assert.equal(focusPoint({ ...fight, canNet: true }), fish);

  const surfaceFish = { ...fish, depth: 0.14 };
  assert.equal(focusPoint({ ...fight, fish: surfaceFish }), surfaceFish);
  for (const phase of ['ready', 'caught', 'fallen', 'lost']) {
    assert.equal(focusPoint({ ...fight, phase, bobber }), null);
  }
});

test('追视悬起的鱼时使用实际高度，接网时仍保留鱼和网口之间的视线', () => {
  const fish = { x: 321, y: 271, depth: 0, air: 16, hanging: true };
  const player = { x: 283, y: 270 };
  const fight = { phase: 'fight', player, fish, line: { waterPoint: { x: 298, y: 285, z: 0 } } };
  assert.equal(focusPoint(fight).z, 16);
  const hoop = { kind: 'air', x: 305, y: 270, z: 7 };
  const focus = focusPoint({ ...fight, netMotion: hoop });
  assert.ok(focus.z > hoop.z && focus.z < fish.air);
  assert.ok(focus.x > hoop.x && focus.x < fish.x);
});

test('出线后张力缩小视角，靠近边界时越转越慢，转回可原速操作', () => {
  const active = { phase: 'fight', rod: { yaw: 0, pitch: .64 }, line: { ratio: 1 } };
  const slack = { ...active, line: { ratio: 0 } };
  const steady = { ...forward, track: false, lookX: .024, lookY: .016 };
  const tightCamera = { yaw: 0, pitch: -.21 };
  const slackCamera = { ...tightCamera };
  for (let i = 0; i < 160; i++) {
    stepView(tightCamera, steady, observer, fishCue, eyeHeight, dt, active);
    stepView(slackCamera, steady, observer, fishCue, eyeHeight, dt, slack);
  }
  assert.ok(tightCamera.yaw > 0.9 && tightCamera.yaw < 1.13);
  assert.ok(slackCamera.yaw > 1.95 && slackCamera.yaw < 2.23);
  assert.ok(tightCamera.pitch < slackCamera.pitch - 0.2);
  const yaw = tightCamera.yaw;
  const pitch = tightCamera.pitch;
  const edge = stepView(tightCamera, steady, observer, fishCue, eyeHeight, dt, active);
  assert.ok(tightCamera.yaw - yaw < 0.005);
  assert.ok(Math.abs(moveAngle(edge) - tightCamera.yaw) < 1e-6, '转向未超过视角时，脚步仍使用实际接受的转头量');
  const boundary = tightCamera.yaw;
  stepView(tightCamera, { ...steady, lookX: -.21, lookY: -.09 }, observer, fishCue, eyeHeight, dt, active);
  assert.ok(Math.abs(tightCamera.yaw - (boundary - .21)) < 1e-6);
  assert.ok(Math.abs(tightCamera.pitch - (pitch - .09)) < 0.004);
});

test('左键控竿不吃镜头输入，约束随杆转动而平顺移动但不会拖走静止镜头', () => {
  const camera = { yaw: 0.34, pitch: -.18 };
  const active = { phase: 'fight', rod: { yaw: .5, pitch: .51 }, line: { ratio: .22 } };
  const input = { ...forward, track: false, lookX: 0, lookY: 0, rodX: .07, rodY: -.04, rodManipulating: true };
  const result = stepView(camera, input, observer, fishCue, eyeHeight, dt, active);
  assert.ok(Math.abs(camera.yaw - .34) < 1e-6 && Math.abs(camera.pitch - (-.18)) < 1e-6);
  assert.ok(Math.abs(moveAngle(result) - .34) < 1e-6);
  assert.equal(result.rodX, .07);
  assert.equal(result.rodY, -.04);
  const anchor = camera.lineView.yaw;
  const range = camera.lineView.yawLimit;
  const loaded = { ...active, rod: { yaw: 1.2, pitch: .9 }, line: { ratio: 1 } };
  stepView(camera, input, observer, fishCue, eyeHeight, dt, loaded);
  assert.ok(camera.lineView.yaw > anchor && camera.lineView.yaw < .8);
  assert.ok(camera.lineView.yawLimit < range && camera.lineView.yawLimit > 1.2);
  assert.ok(Math.abs(camera.yaw - .34) < 1e-6 && Math.abs(camera.pitch - (-.18)) < 1e-6);
  stepView(camera, { ...input, lookX: .06 }, observer, fishCue, eyeHeight, dt, loaded);
  assert.ok(Math.abs(camera.yaw - .40) < 1e-6, '键盘与鼠标走不同输入通道时，两种操作可以并用');
});

test('追视和脚步共享实际受限方向，放下竿后恢复裸视角', () => {
  const camera = { yaw: 3.03, pitch: -.14 };
  const active = { phase: 'fight', rod: { yaw: -3.11, pitch: .5 }, line: { ratio: .96 } };
  const offset = yaw => Math.atan2(Math.sin(yaw - active.rod.yaw), Math.cos(yaw - active.rod.yaw));
  const target = { x: 353, y: 400 };
  const direction = Math.atan2(target.y - observer.y, target.x - observer.x);
  for (let i = 0; i < 240; i++) stepView(camera, forward, observer, target, eyeHeight, dt, active);
  assert.ok(camera.tracking && Math.abs(offset(camera.yaw)) < camera.lineView.yawLimit);
  assert.ok(Math.abs(offset(direction)) - Math.abs(offset(camera.yaw)) > .7);
  const before = camera.yaw;
  stepView(camera, { ...forward, lookX: -.26, track: false }, observer, target, eyeHeight, dt, { ...active, phase: 'ready' });
  assert.equal(camera.lineView, null);
  assert.ok(Math.abs(offset(camera.yaw) - offset(before) + .26) < 1e-6);
});

test('深浅交界不改变主动前进方向，强拉会在失去立足点后带动游泳', () => {
  const nearDrop = { x: 450.5, y: 335 };
  assert.ok(world.sample(nearDrop.x, nearDrop.y).shelf);
  assert.ok(world.sample(nearDrop.x + 2, nearDrop.y).deep);

  const walking = angler.create(nearDrop, angler.normalizeProfile());
  for (let step = 0; step < 30; step++) angler.stepFeet(walking, world, { moveX: 1 }, dt);
  assert.equal(walking.y, nearDrop.y);
  assert.ok(walking.x > nearDrop.x + 8);
  assert.ok(walking.footfall?.wet);
  assert.ok(world.sample(walking.x, walking.y).deep);

  const intoDrop = angler.create(nearDrop, angler.normalizeProfile());
  let load;
  for (let step = 0; step < 80 && !load?.enteredWater; step++) {
    angler.stepFeet(intoDrop, world, { brace: true }, dt);
    load = angler.stepLoad(intoDrop, world, { x: 1, y: 0 }, 0.95, dt);
  }
  assert.ok(load?.enteredWater);
  assert.equal(load.drowned, false);
  assert.ok(world.sample(intoDrop.x, intoDrop.y).deep);
  assert.equal(intoDrop.footfall, null, '拖滑不会合成主动脚步');
});
