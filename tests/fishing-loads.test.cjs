const assert = require('node:assert/strict');
const { test } = require('node:test');

for (const file of ['world', 'waters', 'tackle', 'angler', 'ecology', 'line-contact', 'cast-flight', 'hook-set', 'net-sweep', 'simulation', 'pond-demo']) {
  require(`../${file}.js`);
}

const { Simulation } = FishingSimulation;
const dt = 1 / 60;

function open(station = 'shore', options = {}) {
  const sim = new Simulation(FishingPondDemo.createWorld(), { mode: 'comparison', ...options });
  sim.reset(station);
  return sim;
}

function advance(sim, phase, seconds = 15) {
  for (let frame = 0; frame < 60 * seconds && sim.state.phase !== phase; frame++) sim.step({}, dt);
  assert.equal(sim.state.phase, phase, sim.state.reason || sim.state.message);
}

function hook(sim) {
  assert.equal(sim.cast(sim.world.suggestedCast[sim.state.scenario]), true);
  advance(sim, 'bite');
  assert.equal(sim.strike(), true);
  advance(sim, 'fight', 0.6);
}

test('空手和未挂饵时仿真拒绝抛投，换钩清除挂饵而收线保留持竿', () => {
  const sim = open('shore', { requireSetup: true });
  const target = sim.world.suggestedCast.shore;
  assert.equal(sim.state.player.equipped, false);
  assert.equal(sim.previewCast(target).code, 'equip-required');
  assert.equal(sim.baitHook(), false);
  assert.equal(sim.cast(target), false);
  assert.ok(sim.equip());
  assert.equal(sim.previewCast(target).code, 'bait-required');
  sim.step({}, dt);
  assert.ok(sim.baitHook());
  assert.equal(sim.state.baitMountedAt, sim.state.elapsed);
  assert.ok(sim.previewCast(target).valid);
  assert.ok(sim.setRig({ ...sim.rig.setup, hook: 'wide' }, FishingEcology.BAITS.worm));
  assert.equal(sim.state.baitMountedAt, null);
  assert.equal(sim.cast(target), false);
  assert.ok(sim.baitHook());
  assert.ok(sim.cast(target));
  assert.equal(sim.state.baited, false);
  assert.equal(sim.equip(), false);
  assert.equal(sim.baitHook(), false);
  assert.equal(sim.setRig(FishingTackle.DEFAULT_SETUP), false);
  sim.reset('shore', { keepPosition: true });
  assert.equal(sim.state.player.equipped, true);
  assert.equal(sim.state.baited, false);
  assert.ok(sim.baitHook());
  assert.ok(sim.equip(false));
  assert.equal(sim.state.baited, false);
  assert.equal(sim.state.player.equipped, false);
});

test('正常站位下拉力分解回同一条线的张力，竿柄和脚下也可追溯受力', () => {
  const sim = open();
  hook(sim);
  sim.step({}, dt);
  const { line, player, fish } = sim.state;
  assert.ok(line.tensionNewtons > 0);
  assert.equal(line.tensionNewtons, line.tension * FishingTackle.NEWTONS_PER_LOAD);
  assert.equal(line.limitNewtons, line.limit * FishingTackle.NEWTONS_PER_LOAD);
  assert.ok(line.rodMomentNm > 0);
  assert.equal(player.force.rodMomentNm, line.rodMomentNm);
  assert.ok(player.force.verticalN < 0);
  assert.ok(Math.abs(Math.hypot(player.force.horizontalN, player.force.verticalN) - line.tensionNewtons) < 1e-6);
  assert.equal(fish.force.lineNewtons, line.tensionNewtons);
  assert.ok(fish.force.inertiaKg > fish.force.massKg);

  const wet = open('wade');
  hook(wet);
  for (let frame = 0; frame < 180 && !FishingAngler.isSwimming(wet.state.player); frame++) wet.step({}, dt);
  assert.equal(wet.state.phase, 'fight');
  assert.ok(FishingAngler.isSwimming(wet.state.player));
  assert.ok(wet.state.player.waterDepth > 0.65);
  assert.ok(wet.state.line.tensionNewtons > 0 && wet.state.line.peakNewtons >= wet.state.line.tensionNewtons);
  assert.ok(wet.state.line.rodMomentNm > 0);
  wet.step({}, dt);
  assert.equal(wet.state.player.force.supportN, 0);
  assert.ok(wet.state.player.force.horizontalN > 0);
});

test('横向线力使真实竿尖随受力侧翻转，柔竿在相同线力下变形更大', () => {
  function underLoad(model, side) {
    const sim = open();
    assert.ok(sim.setRig({ ...sim.rig.setup, rod: model }));
    hook(sim);
    const { rod, player, fish, line } = sim.state;
    sim.obstacles = [];
    const left = { x: -Math.sin(rod.yaw), y: Math.cos(rod.yaw) };
    const straight = Math.cos(rod.pitch) * sim.rig.rod.length;
    const unloadedX = () => player.x + Math.cos(rod.yaw) * straight;
    const unloadedY = () => player.y + Math.sin(rod.yaw) * straight;
    fish.x = unloadedX() + side * left.x * 75;
    fish.y = unloadedY() + side * left.y * 75;
    const span = Math.hypot(fish.x - rod.tip.x, fish.y - rod.tip.y, fish.depth * 23 + rod.tip.z);
    line.length = span - 13;
    sim.step({}, dt);
    assert.ok(line.tensionNewtons > 0);
    assert.ok(Math.abs(rod.tip.x - unloadedX() - rod.flex.x) < 1e-9);
    assert.ok(Math.abs(rod.tip.y - unloadedY() - rod.flex.y) < 1e-9);
    assert.ok(Math.abs(rod.tip.z - rod.tip.gripZ - Math.sin(rod.pitch) * sim.rig.rod.length - rod.flex.z) < 1e-9);
    return (left.x * rod.flex.x + left.y * rod.flex.y) / line.tensionNewtons;
  }

  const soft = underLoad('soft36', 1);
  const opposite = underLoad('soft36', -1);
  const firm = underLoad('firm45', 1);
  assert.ok(soft > 0 && opposite < 0 && firm > 0);
  assert.ok(soft > firm * 1.35);
});

test('渔轮按牛顿泄力和有限线杯出线，更换饵料不会重置同一渔轮的泄力', () => {
  const sim = open();
  assert.ok(sim.setRig({ ...sim.rig.setup, reel: 'spin2000' }));
  assert.ok(sim.adjustDrag(-0.43));
  const startDrag = sim.state.line.dragNewtons;
  assert.ok(sim.setRig(sim.rig.setup, FishingEcology.BAITS.dough));
  assert.equal(sim.state.line.dragNewtons, startDrag);
  hook(sim);
  const length = sim.state.line.length;
  let paidOut = false;
  for (let frame = 0; frame < 30 && sim.state.phase === 'fight'; frame++) {
    sim.step({ brace: true }, dt);
    paidOut ||= sim.state.line.payingOut;
  }
  assert.ok(paidOut);
  assert.ok(sim.state.line.length > length && sim.state.line.length <= sim.state.line.capacity);
});

function hookNatural(station, setup, bait) {
  const sim = new Simulation(FishingWaters.createWorld('pond'), { mode: 'pond', requireSetup: true });
  sim.reset(station);
  assert.ok(sim.setRig(setup, bait));
  assert.ok(sim.equip());
  assert.ok(sim.baitHook());
  hook(sim);
  return sim;
}

test('持续收放线沿用线杯边界与实际速度，固定线手竿不能收放', () => {
  const spinning = new Simulation(FishingWaters.createWorld('pond'), { mode: 'pond' });
  assert.ok(spinning.setRig(FishingTackle.PRESETS.reelLight.setup));
  assert.ok(spinning.cast(spinning.world.suggestedCast.shore));
  advance(spinning, 'waiting', 1);
  const { line } = spinning.state;
  const { rod, bobber } = spinning.state;
  const floatPath = Math.hypot(rod.tip.x - bobber.x, rod.tip.y - bobber.y, rod.tip.z);
  const wetPath = Math.hypot(bobber.hookX - bobber.x, bobber.hookY - bobber.y, bobber.hookDepth * 25);
  assert.ok(Math.abs(line.slackLength - Math.max(0, line.length - floatPath - wetPath)) < 1e-9);
  const slack = line.slackLength;
  assert.ok(spinning.feedLine(20));
  assert.ok(Math.abs(line.slackLength - slack - 20) < 1e-9);
  const length = line.length;
  spinning.step({ reel: -1 }, dt);
  assert.ok(Math.abs(line.length - length + spinning.rig.reel.rate * dt) < 1e-9);
  assert.equal(line.reelMode, 'retrieve');
  assert.ok(spinning.feedLine(line.capacity - line.length - .1));
  spinning.step({ reel: 1 }, dt);
  assert.equal(line.length, line.capacity);
  assert.ok(Math.abs(line.reelRate * dt * 25 - .1) < 1e-9);
  spinning.step({ reel: 1 }, dt);
  assert.equal(line.reelMode, 'blocked');
  assert.equal(line.reelRate, 0);

  const fixed = open();
  assert.ok(fixed.cast(fixed.world.suggestedCast.shore));
  advance(fixed, 'waiting', 1);
  fixed.step({ reel: -1 }, dt);
  assert.equal(fixed.state.line.length, fixed.rig.lineLength);
  assert.equal(fixed.state.line.reelRate, 0);
});

function bringLightFishOverNet() {
  const { PRESETS } = FishingTackle;
  const sim = hookNatural('reed', PRESETS.reelLight.setup, FishingEcology.BAITS.dough);
  const { state } = sim;
  const { player, fish, rod } = state;
  assert.equal(fish.species, 'crucian');
  assert.ok(fish.weight < .40);
  assert.equal(sim.net(), false);
  const start = state.elapsed;
  const target = sim.world.suggestedCast.reed;
  for (let frame = 0; frame < 60 * 6 && !state.canNet && state.phase === 'fight'; frame++) {
    const distance = Math.hypot(fish.x - player.x, fish.y - player.y);
    const nearTarget = Math.hypot(target.x - player.x, target.y - player.y) < 90;
    const step = distance > 60 && !nearTarget && player.waterDepth < .38 ? .24 : 0;
    const pitch = !fish.hanging && distance > 95 ? .55 : 1.02;
    const reel = fish.air > 30 ? .6 : fish.air > 19 ? 0 : -1;
    sim.step({ reel, rodY: Math.max(-.03, Math.min(.03, pitch - rod.pitch)),
      moveX: step * (fish.x - player.x) / distance, moveY: step * (fish.y - player.y) / distance }, dt);
  }
  assert.equal(state.phase, 'fight');
  assert.ok(state.canNet && fish.hanging && fish.air > 12 && fish.air < 33);
  const lift = state.events.find(({ type }) => type === 'fish-lift');
  assert.ok(lift.time - start < 3);
  assert.ok(fish.stamina > 34, 'a supported light fish can be netted before it tires');
  assert.ok(fish.force.weightNewtons > 0 && fish.force.liftNewtons > 0);
  return sim;
}

test('持续卷线把自然小鱼提离水面，伸网时必须等网口实际接住鱼', () => {
  const sim = bringLightFishOverNet();
  const { state } = sim;
  assert.ok(sim.net());
  assert.equal(state.netMotion.kind, 'air');
  assert.equal(state.phase, 'fight');
  assert.equal(sim.feedLine(5), false, 'the left hand is holding the net');
  for (let frame = 0; frame < 12; frame++) {
    sim.step({ reel: -1 }, dt);
    assert.notEqual(state.line.reelMode, 'retrieve');
  }
  assert.equal(state.phase, 'fight');
  assert.ok(state.netMotion.progress < 1);
  advance(sim, 'caught', 1);
  assert.equal(state.netFinish.kind, 'air');
  assert.equal(state.netFinish.capture.fishId, state.fish.id);
  assert.ok(state.netFinish.capture.z > 0);
  assert.ok(state.netFinish.endedAt - state.netFinish.capture.at >= .16);
  assert.ok(Math.abs(state.netFinish.z - state.fish.air) < 6);
  assert.equal(state.line.reelMode, 'idle');
});

test('悬鱼重新潜水时空网，提示高度变化并保留同一尾中钩鱼', () => {
  const sim = bringLightFishOverNet();
  const { state } = sim;
  const fish = state.fish;
  assert.ok(sim.net());
  assert.equal(state.netMotion.kind, 'air');
  // Exercise the sweep with a fish that dives before the hoop can pass its body.
  Object.assign(fish, { air: 0, depth: .36, hanging: false });
  sim.fishVelocity = { x: 78, y: 0 };
  for (let frame = 0; frame < 42 && state.netMotion; frame++) {
    state.elapsed += dt;
    sim.moveNet(dt);
  }
  assert.equal(state.netFinish.outcome, 'miss');
  assert.match(state.netFinish.reason, /落回了水下/);
  assert.equal(state.phase, 'fight');
  assert.equal(state.fish, fish);
  assert.equal(sim.ecology.population.find(entry => entry.id === fish.id).status, 'hooked');
});

test('悬起的小鱼在持续放线后靠重力回水，松线期间钩鱼状态仍保持', () => {
  const sim = bringLightFishOverNet();
  const { state } = sim;
  const fish = state.fish;
  const length = state.line.length;
  assert.equal(state.surfaceImpacts.filter(({ kind }) => kind === 'fish-exit').length, 1);
  assert.equal(state.surfaceImpacts.some(({ kind }) => kind === 'fish-entry'), false);
  for (let frame = 0; frame < 60 && fish.hanging; frame++) sim.step({ reel: 1 }, dt);
  assert.equal(state.phase, 'fight');
  assert.equal(state.fish, fish);
  assert.equal(fish.hanging, false);
  assert.equal(fish.air, 0);
  assert.ok(state.line.length > length + 12);
  assert.ok(state.events.some(({ type }) => type === 'fish-splashdown'));
  const fishImpacts = state.surfaceImpacts.filter(({ kind }) => kind.startsWith('fish-'));
  assert.deepEqual(fishImpacts.map(({ kind }) => kind), ['fish-exit', 'fish-entry']);
  assert.ok(fishImpacts[1].at > fishImpacts[0].at && fishImpacts[1].intensity > fishImpacts[0].intensity);
});

test('固定线的轻鱼可用竿角提离水面再抄网，线长不会改变', () => {
  const sim = hookNatural('reed', FishingTackle.PRESETS.light.setup, FishingEcology.BAITS.dough);
  const { state } = sim;
  const length = state.line.length;
  for (let frame = 0; frame < 60 * 10 && state.phase === 'fight'; frame++) {
    const distance = Math.hypot(state.fish.x - state.player.x, state.fish.y - state.player.y);
    const pitch = state.fish.mode === 'run' && distance > 150 ? .73 : 1.40;
    sim.step({ brace: true, rodY: Math.max(-.025, Math.min(.025, pitch - state.rod.pitch)) }, dt);
    assert.equal(state.line.length, length);
    if (state.fish.hanging && state.canNet) sim.net();
  }
  assert.equal(state.phase, 'caught');
  assert.equal(state.netFinish.kind, 'air');
  assert.ok(state.events.some(({ type }) => type === 'fish-lift'));
});

test('重鱼冲刺时持续放线降张力，已有松线时可持续收回，遇到泄力继续出线', () => {
  const openHeavy = () => hookNatural('shore', { ...FishingTackle.DEFAULT_SETUP, depth: 'bottom', reel: 'spin2000' }, FishingEcology.BAITS.corn);
  const control = openHeavy();
  const active = openHeavy();
  for (const sim of [control, active]) {
    const warnedAt = sim.state.events.find(event => event.type === 'fish-charge')?.time;
    assert.ok(Number.isFinite(warnedAt));
    for (let frame = 0; frame < 48 && sim.state.fish.mode === 'charge'; frame++) {
      sim.step({ brace: true }, dt);
    }
    assert.equal(sim.state.fish.mode, 'run');
    assert.ok(sim.state.elapsed - warnedAt >= .60);
    for (let frame = 0; frame < 45; frame++) {
      sim.step({ reel: -1, brace: true, rodY: Math.min(.03, .77 - sim.state.rod.pitch) }, dt);
    }
    assert.ok(sim.state.fish.weight > 2);
    assert.equal(sim.state.line.reelMode, 'drag');
    assert.ok(sim.state.line.reelRate > 0);
  }
  for (let frame = 0; frame < 24; frame++) {
    control.step({ brace: true }, dt);
    active.step({ reel: 1, brace: true }, dt);
  }
  const { state } = active;
  const length = state.line.length;
  assert.equal(state.line.reelMode, 'feed');
  assert.ok(state.line.tensionNewtons < control.state.line.tensionNewtons - 7);
  assert.ok(length > control.state.line.length);
  for (let frame = 0; frame < 18; frame++) {
    const attack = Math.max(-.028, Math.min(.028, .51 - state.rod.pitch));
    active.step({ reel: -1, brace: true, rodY: attack }, dt);
    assert.ok(state.line.reelRate < 0 && state.line.reelRate >= -active.rig.reel.rate / 25 - 1e-10);
  }
  assert.ok(state.line.length < length - 5);
  assert.equal(state.phase, 'fight');
  assert.equal(state.fish.hanging, false);
  assert.ok(state.fish.depth > .48 && state.fish.air === 0);
});

test('高竿角使竿梢先于粗子线成为限制，磨损后的子线承载又会下降', () => {
  const rig = FishingTackle.buildRig({ leader: 'tough', hook: 'wide' });
  const upright = FishingTackle.weakPoint(rig, { pitch: 1.45 });
  const normal = FishingTackle.weakPoint(rig, { pitch: 0.55 });
  const damaged = FishingTackle.weakPoint(rig, { pitch: 0.55, wear: 0.95 });
  assert.equal(upright.id, 'tip');
  assert.equal(damaged.id, 'leader');
  assert.ok(normal.limitNewtons > upright.limitNewtons);
  assert.ok(normal.limitNewtons > damaged.limitNewtons);
});

test('等游姿下大鱼推进和惯性更高，同一条鱼休息或迎流时横向运动会变化', () => {
  function sample(weight, stamina, waterVelocity) {
    const base = FishingWaters.createWorld('pond');
    let flow = 0;
    const world = { ...base, sample(x, y) {
      const sample = base.sample(x, y);
      return { ...sample, current: { x: flow, y: 0 } };
    } };
    const sim = new Simulation(world, { mode: 'pond' });
    hook(sim);
    flow = waterVelocity;
    sim.state.fish = { ...sim.state.fish, mode: 'run', weight, stamina };
    sim.fishVelocity = { x: 45, y: 0 };
    sim.swim({ x:1, y:0 }, 0.3, dt);
    return { ...sim.state.fish.force, forward: sim.fishVelocity.x };
  }

  const small = sample(0.6, 100, 0);
  const large = sample(4.8, 100, 0);
  const tired = sample(4.8, 35, 0);
  const upstream = sample(4.8, 100, -8);
  assert.ok(large.inertiaKg > small.inertiaKg && large.effortNewtons > small.effortNewtons);
  assert.ok(tired.effortNewtons < large.effortNewtons);
  assert.ok(upstream.waterDragNewtons > large.waterDragNewtons && upstream.forward < large.forward);
  assert.equal(large.horizontalLineNewtons, small.horizontalLineNewtons);
});
