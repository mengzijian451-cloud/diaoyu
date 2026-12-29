const assert = require('node:assert/strict');
const { test } = require('node:test');

require('../fish-mesh.js');
require('../ecology.js');

const { PondEcology, BAITS } = FishingEcology;
const { mouth } = FishingFishMesh;
const frame = 1 / 60;
const still = { x: 0, y: 0 };

function setup(species, { depth = .46, ground = 1.5 } = {}) {
  const origin = { x: 192, y: 150 };
  const world = {
    id: 'pond', fishStock: [], width: 440, height: 300,
    suggestedCast: { shore: { x: 200, y: 150 } },
    sample: () => ({ wet: true, depth: ground, current: still }),
  };
  const ecology = new PondEcology(world, 3);
  const crucian = species === 'crucian';
  const fish = {
    ...origin, id: 1, species, name: crucian ? '鲫鱼' : '鲤鱼', weight: crucian ? .29 : 1.81,
    angle: 0, displayAngle: 0, depthBias: .5, home: origin, target: origin, nextPatrol: Infinity,
    hunger: 1, caution: .12, alert: 0, coolUntil: 0, status: 'free', escape: null,
    depth: Math.min(depth, ground - .07), previousPose: { ...origin, depth: Math.min(depth, ground - .07), angle: 0 },
  };
  ecology.population = [fish];
  const hook = { id: 1, x: 200, y: 150, depth, bait: crucian ? BAITS.dough : BAITS.corn, hookSize: crucian ? 1 : 2 };
  return { ecology, hook, fish };
}

function readUntil(ecology, hook, accept, seconds = 12) {
  let reading;
  for (let i = 0; i < Math.ceil(seconds / frame); i++) {
    reading = ecology.step(frame, hook, true);
    if (accept(reading)) return reading;
  }
  assert.fail(`经过 ${seconds} 秒仍处于 ${reading.phase}`);
}

test('探饵靠的是鱼嘴，试啄贴近后才带动浮漂，离钩的试探不会产生拉力', () => {
  const { ecology, hook } = setup('crucian');
  const peck = readUntil(ecology, hook, reading => reading.action?.contact && reading.action.vertical < -.10);
  assert.equal(peck.phase, 'tap');
  const pose = ecology.visibleFish()[0];
  const lips = mouth(pose);
  const gap = Math.hypot(lips.x - hook.x, lips.y - hook.y, lips.z + hook.depth * 23);
  assert.ok(gap < 1.8, `鱼嘴距饵 ${gap.toFixed(2)} 单位`);
  assert.ok(Math.hypot(pose.x - hook.x, pose.y - hook.y) > 2);

  const moved = { ...hook, x: hook.x + 4 };
  const reach = ecology.step(.1, moved, true);
  assert.equal(reach.phase, 'tap');
  assert.equal(reach.action.contact, false);
  assert.equal(reach.action.x, 0);
  assert.equal(reach.action.y, 0);
  assert.ok(reach.action.vertical === 0);
  assert.equal(reach.signal, 0);
});

test('同一条鱼在含饵时从真实嘴部带钩，鲫鱼向上托，鲤鱼带着饵横走', () => {
  for (const species of ['crucian', 'carp']) {
    const crucian = species === 'crucian';
    const { ecology, hook, fish } = setup(species, crucian ? {} : { depth: 1.0, ground: 1.13 });
    const first = readUntil(ecology, hook, reading => reading.phase === 'take');
    assert.equal(first.fish.id, fish.id);
    const activity = readUntil(ecology, hook, ({ action }) => !!action && (crucian
      ? action.kind === 'lift' && action.vertical > .4
      : action.kind === 'draw' && action.vertical < -.64 && Math.hypot(action.x, action.y) > .45), 1.5);
    const currentPose = ecology.visibleFish()[0];
    assert.deepEqual(activity.action.mouth, mouth(currentPose));
    assert.ok(Math.hypot(activity.action.mouth.x - first.action.mouth.x, activity.action.mouth.y - first.action.mouth.y) > .10);
    if (crucian) assert.ok(activity.action.mouth.z > first.action.mouth.z);
    assert.ok(currentPose.depth <= ecology.world.sample(currentPose.x, currentPose.y).depth - .07 + 1e-8);
    assert.equal(ecology.hook(fish.id).id, fish.id);
    assert.deepEqual(ecology.visibleFish(), []);
  }
});

test('试饵时提早抽钩只惊开正在试食的鱼，含饵后撤钩损耗更多饵料', () => {
  const run = phase => {
    const { ecology, hook, fish } = setup('crucian');
    assert.equal(ecology.withdrawBait(), false);
    const reading = readUntil(ecology, hook, result => result.phase === phase);
    const unrelated = { ...fish, id: 2, alert: 0 };
    ecology.population.push(unrelated);
    const seed = ecology.seed;
    assert.equal(ecology.withdrawBait(), true);
    assert.equal(ecology.withdrawBait(), false);
    assert.equal(ecology.seed, seed);
    assert.ok(fish.alert > .2 && fish.coolUntil > ecology.time);
    assert.equal(unrelated.alert, 0);
    const after = ecology.step(0, hook, true);
    assert.equal(after.phase, 'search');
    assert.equal(after.action, undefined);
    return reading.baitRemaining - after.baitRemaining;
  };
  assert.ok(run('take') > run('tap'));
});
