const assert = require('node:assert/strict');
const { test } = require('node:test');

for (const module of ['world', 'waters', 'tackle', 'angler', 'ecology', 'line-contact', 'cast-flight', 'hook-set', 'net-sweep', 'simulation', 'career']) {
  require(`../${module}.js`);
}

const { catalog, createWorld, pondConditions } = globalThis.FishingWaters;
const { Simulation } = globalThis.FishingSimulation;
const { BAITS } = globalThis.FishingEcology;
const { FishingAngler: angler, FishingCareer: career } = globalThis;
const dt = 1 / 60;

function prepare(info) {
  const world = createWorld(info.id);
  const sim = new Simulation(world, { mode: 'pond' });
  assert.ok(sim.setRig(info.recommended.setup, BAITS[info.recommended.bait]));
  return sim;
}

function advance(sim, phase, seconds) {
  for (let frame = 0; frame < seconds * 60 && sim.state.phase !== phase; frame++) sim.step({}, dt);
  assert.equal(sim.state.phase, phase, `${sim.world.info.name} ${sim.state.reason || sim.state.message}`);
}

test('野塘风雨保持底形与底流，表层流向随风变，草湾和短风程水域受到遮蔽', () => {
  assert.deepEqual(pondConditions.map(({ id }) => id), ['clear', 'breeze', 'drizzle']);
  const unchanged = createWorld('pond');
  const clear = createWorld('pond', { condition: 'clear' });
  const breeze = createWorld('pond', { condition: 'breeze' });
  const rain = createWorld('pond', { condition: 'drizzle' });
  const shore = clear.suggestedCast.shore;
  assert.deepEqual(unchanged.sample(shore.x, shore.y), clear.sample(shore.x, shore.y));
  assert.deepEqual(createWorld('pond', { condition: 'invalid' }).condition, clear.condition);
  assert.equal(createWorld('sea', { condition: 'drizzle' }).condition, undefined);
  const dryFlow = breeze.sample(363, 419);
  assert.deepEqual(dryFlow.surfaceCurrent, { x: 0, y: 0 });
  assert.equal(dryFlow.windExposure, 0);
  assert.deepEqual(clear.sample(shore.x, shore.y).surfaceCurrent, clear.sample(shore.x, shore.y).current);
  for (const world of [breeze, rain]) {
    const { condition } = world;
    assert.ok(Math.abs(Math.hypot(condition.windX, condition.windY) - condition.windStrength) < 1e-12);
    assert.deepEqual(world.starts, clear.starts);
    assert.deepEqual(world.suggestedCast, clear.suggestedCast);
    const exposed = world.sample(765, 394);
    const shaded = world.sample(560, 273);
    const reference = clear.sample(765, 394);
    assert.ok(exposed.windExposure > .80 && shaded.windExposure < .40);
    assert.equal(exposed.depth, reference.depth);
    assert.deepEqual(exposed.current, reference.current);
    assert.ok((exposed.surfaceCurrent.x - exposed.current.x) * condition.windX > 0);
    assert.ok((exposed.surfaceCurrent.y - exposed.current.y) * condition.windY > 0);
  }
  assert.ok(breeze.sample(1080, 490).windExposure + .55 < breeze.sample(513, 435).windExposure);
});

test('野塘时段与风雨分别选择，旧档和无效时段按清晨开局', () => {
  const make = daypart => createWorld('pond', { condition: 'breeze', daypart });
  const [dawn, noon, dusk] = ['dawn', 'noon', 'dusk'].map(make);
  assert.deepEqual([dawn.daypart.clock, noon.daypart.clock, dusk.daypart.clock], ['06:20', '12:30', '17:40']);
  assert.equal(dawn.condition, noon.condition);
  assert.equal(dusk.condition, noon.condition);
  assert.deepEqual([dawn.info.temperature, noon.info.temperature, dusk.info.temperature], [21, 23, 22]);
  assert.deepEqual(noon.starts, dawn.starts);
  assert.deepEqual(dusk.suggestedCast, dawn.suggestedCast);
  const target = dawn.suggestedCast.shore;
  assert.deepEqual(noon.sample(target.x, target.y), dawn.sample(target.x, target.y));
  assert.deepEqual(dusk.sample(target.x, target.y), dawn.sample(target.x, target.y));
  assert.equal(make('invalid').daypart.id, 'dawn');
  assert.equal(createWorld('lake', { daypart: 'dusk' }).daypart, undefined);
  assert.equal(career.load({ getItem: () => '{"pondCondition":"breeze"}' }).pondDaypart, 'dawn');
});

test('同一野塘同一落点和鱼群下，风雨会改变走漂方向、钓层和自然巡游深度', () => {
  const meanDepth = (fish, species) => {
    const school = fish.filter(candidate => candidate.species === species);
    return school.reduce((total, candidate) => total + candidate.depth, 0) / school.length;
  };
  const sample = condition => {
    const world = createWorld('pond', { condition });
    const sim = new Simulation(world, { mode: 'pond', seed: 731 });
    const fish = sim.ecology.visibleFish();
    const target = world.suggestedCast.shore;
    assert.ok(sim.cast(target));
    advance(sim, 'waiting', 1);
    const { bobber } = sim.state;
    assert.deepEqual([bobber.x, bobber.y], [target.x, target.y]);
    for (let frame = 0; frame < 171; frame++) sim.step({}, dt);
    assert.equal(sim.state.phase, 'waiting');
    return { fish, target, bobber };
  };
  const [clear, breeze, rain] = pondConditions.map(({ id }) => sample(id));
  const fishIdentity = school => school.fish.map(({ id, species, weight, x, y }) => ({ id, species, weight, x, y }));
  assert.deepEqual(fishIdentity(clear), fishIdentity(breeze));
  assert.deepEqual(fishIdentity(clear), fishIdentity(rain));
  assert.ok(breeze.bobber.x < clear.bobber.x - 7 && breeze.bobber.y < clear.bobber.y - 3);
  assert.ok(rain.bobber.x > clear.bobber.x + 2 && rain.bobber.y > clear.bobber.y + .5);
  assert.ok(breeze.bobber.hookDepth < clear.bobber.hookDepth - .08);
  assert.ok(rain.bobber.hookDepth < clear.bobber.hookDepth - .03);
  assert.ok(meanDepth(breeze.fish, 'crucian') > meanDepth(clear.fish, 'crucian') + .07);
  assert.ok(meanDepth(rain.fish, 'carp') < meanDepth(clear.fish, 'carp') - .20);
});

test('四张地图的建议站位可站立并抛投，默认点能钓上本地鱼种', () => {
  assert.deepEqual(catalog.map(info => info.minLevel), [1, 1, 5, 12]);
  for (const info of catalog) {
    const sim = prepare(info);
    const { world } = sim;
    for (const [id, point] of Object.entries(world.starts)) {
      sim.reset(id);
      assert.equal(world.sample(point.x, point.y).deep, false, `${info.id} ${id}`);
      assert.ok(sim.previewCast(world.suggestedCast[id]).valid, `${info.id} ${id}`);
    }
    sim.reset('shore');
    const plan = sim.previewCast(world.suggestedCast.shore);
    assert.ok(plan.depthLimit >= plan.rigDepth - .03, info.name);
    assert.ok(sim.cast(world.suggestedCast.shore));
    advance(sim, 'bite', 40);
    const hookDepth = sim.state.bobber.hookDepth;
    assert.ok(Math.abs(hookDepth - plan.rigDepth) < .20, info.name);
    assert.ok(sim.strike());
    advance(sim, 'fight', 1);
    assert.ok(info.guideSpecies.includes(sim.state.fish.name));
    assert.ok(Math.abs(sim.state.fish.depth - hookDepth) < .26, info.name);
  }
});

test('深水抛投放够空中和水下线长，收线把饵提浅，再放线时以真实速率重新下沉', () => {
  const sim = prepare(catalog.find(info => info.id === 'sea'));
  const target = sim.world.suggestedCast.shore;
  const plan = sim.previewCast(target);
  assert.ok(plan.lineOut > 370 && plan.depthLimit > 12.5);
  assert.ok(sim.cast(target));
  advance(sim, 'waiting', 1);
  const { bobber, line } = sim.state;
  assert.equal(line.length, plan.lineOut);
  assert.equal(bobber.hookDepth, 0);
  for (let frame = 0; frame < 180; frame++) sim.step({}, dt);
  assert.ok(bobber.hookDepth > 2.1 && bobber.hookDepth < 2.5);
  assert.ok(sim.feedLine(123 - line.length));
  sim.step({}, dt);
  const liftedDepth = bobber.hookDepth;
  assert.ok(liftedDepth < 1.45 && Math.abs(liftedDepth - bobber.depthLimit) < .001);
  assert.ok(sim.feedLine(plan.lineOut - line.length));
  sim.step({}, dt);
  assert.ok(bobber.depthLimit > 12 && bobber.sinking);
  assert.ok(bobber.hookDepth > liftedDepth && bobber.hookDepth < liftedDepth + .018);
});

test('溪流使钩饵偏离浮漂，下沉和快速收线都把实际钩位交给鱼群', () => {
  const sim = prepare(catalog.find(info => info.id === 'creek'));
  assert.ok(sim.setRig({ ...sim.rig.setup, reel: 'spin2000' }, BAITS.dough));
  assert.ok(sim.cast(sim.world.suggestedCast.shore));
  advance(sim, 'waiting', 1);
  let presented;
  const observe = sim.ecology.step.bind(sim.ecology);
  sim.ecology.step = (dt, hook) => {
    if (hook) presented = hook;
    return observe(dt, hook);
  };
  for (let frame = 0; frame < 122; frame++) sim.step({}, dt);
  const { bobber, line, rod } = sim.state;
  const point = sim.world.sample(bobber.hookX, bobber.hookY);
  const dx = bobber.hookX - bobber.x;
  const dy = bobber.hookY - bobber.y;
  assert.ok(point.wet && bobber.hookDepth < point.depth);
  assert.ok(dx * point.current.x + dy * point.current.y > 1);
  assert.deepEqual([presented.x, presented.y, presented.depth], [bobber.hookX, bobber.hookY, bobber.hookDepth]);

  const originalDepth = bobber.hookDepth;
  const dryLength = Math.hypot(rod.tip.x - bobber.x, rod.tip.y - bobber.y, rod.tip.z);
  assert.ok(sim.feedLine(dryLength + 4 - line.length));
  sim.step({}, dt);
  assert.ok(bobber.hookDepth < originalDepth - .15);
  assert.ok(bobber.hookMotion > .38);
  assert.deepEqual([presented.x, presented.y, presented.depth, presented.motion],
    [bobber.hookX, bobber.hookY, bobber.hookDepth, bobber.hookMotion]);
});

test('卷线器仅在放线阶段工作，线量有上限，改好的泄力随下一竿保留', () => {
  const sim = prepare(catalog.find(info => info.id === 'sea'));
  const { state } = sim;
  assert.equal(state.line.capacity, 3000);
  assert.equal(sim.feedLine(50), false);
  assert.ok(sim.adjustDrag(-0.34));
  const drag = state.line.drag;
  assert.ok(sim.cast(sim.world.suggestedCast.shore));
  advance(sim, 'waiting', 1);
  const before = state.line.length;
  assert.ok(sim.feedLine(-8));
  assert.equal(state.line.length, before - 8);
  assert.ok(sim.feedLine(10_000));
  assert.equal(state.line.length, state.line.capacity);
  sim.reset();
  assert.equal(sim.state.line.drag, drag);
  assert.equal(sim.state.line.payingOut, false);
});

test('主线、线杯共同限制实放线，旧设置仍按线杯容量，手竿不因此加长钓线', () => {
  const { buildRig, DEFAULT_SETUP, UNITS_PER_METER } = FishingTackle;
  const oldKit = buildRig({ rod: 'firm45', reel: 'surf4000' });
  assert.equal(oldKit.setup.mainLine, 'main120');
  assert.equal(oldKit.reel.capacity / UNITS_PER_METER, 120);
  for (const [reel, mainLine, cap] of [['spin2000', 'main30', 30], ['spin2000', 'main120', 60],
    ['surf4000', 'main60', 60], ['surf4000', 'main30', 30], ['surf4000', 'main120', 120]]) {
    const rig = buildRig({ reel, mainLine });
    assert.equal(rig.setup.mainLine, mainLine);
    assert.equal(rig.reel.capacity / UNITS_PER_METER, cap);
  }
  assert.equal(buildRig({ ...DEFAULT_SETUP, mainLine: 'main30' }).lineLength, buildRig(DEFAULT_SETUP).lineLength);

  const sim = prepare(catalog.find(info => info.id === 'sea'));
  sim.state.line.mainWear = .73;
  sim.state.line.knotWear = .39;
  sim.state.line.wear = .14;
  assert.ok(sim.setRig({ ...sim.rig.setup, mainLine: 'main30' }));
  assert.equal(sim.state.line.mainWear, 0);
  assert.equal(sim.state.line.knotWear, 0);
  assert.equal(sim.state.line.wear, .14);
  const target = { x: 830, y: 390 };
  const preview = sim.previewCast(target);
  assert.ok(preview.valid);
  assert.ok(preview.depthLimit < preview.rigDepth - 2);
  assert.ok(sim.cast(target));
  const castDuration = sim.state.castMotion.flight.duration;
  assert.ok(castDuration > 1);
  advance(sim, 'waiting', castDuration + 2 * dt);
  const { line } = sim.state;
  assert.equal(line.length, 30 * UNITS_PER_METER);
  sim.step({ reel: 1 }, dt);
  assert.equal(line.length, line.capacity);
  assert.equal(line.reelRate, 0);
  assert.ok(sim.feedLine(100_000));
  assert.equal(line.length, line.capacity);
  sim.reset();
  assert.equal(sim.state.rig.setup.mainLine, 'main30');
});

test('放流恢复原鱼个体，保持同一水域的种群和短时警觉', () => {
  const sim = prepare(catalog.find(info => info.id === 'pond'));
  assert.ok(sim.cast(sim.world.suggestedCast.shore));
  advance(sim, 'bite', 30);
  assert.ok(sim.strike());
  advance(sim, 'fight', 1);
  const { fish } = sim.state;
  const before = sim.ecology.population.length;
  assert.ok(sim.ecology.land(fish.id));
  assert.equal(sim.ecology.population.length, before - 1);
  assert.ok(sim.ecology.releaseCaught(fish.id, fish));
  assert.equal(sim.ecology.population.length, before);
  const released = sim.ecology.population.find(candidate => candidate.id === fish.id);
  assert.equal(released.status, 'free');
  assert.ok(released.coolUntil > sim.ecology.time);
  assert.equal(sim.ecology.releaseCaught(fish.id, fish), false);
});

test('野塘浅滩有真实巡游的鲫鱼，画面插值来自同一个鱼群并排除被钩个体', () => {
  const sim = prepare(catalog.find(info => info.id === 'pond'));
  const { player } = sim.state;
  const first = sim.ecology.visibleFish();
  const near = first.find(fish => fish.species === 'crucian' && fish.depth < 0.65 &&
    Math.hypot(fish.x - player.x, fish.y - player.y) < 120);
  assert.ok(near);
  assert.ok(sim.world.sample(near.x, near.y).wet);
  for (let frame = 0; frame < 20; frame++) sim.step({}, dt);
  const next = sim.ecology.visibleFish().find(fish => fish.id === near.id);
  assert.ok(Math.hypot(next.x - near.x, next.y - near.y) > 0.1);
  assert.ok(next.depth < sim.world.sample(next.x, next.y).depth);

  assert.ok(sim.cast(sim.world.suggestedCast.shore));
  advance(sim, 'bite', 30);
  assert.ok(sim.strike());
  advance(sim, 'fight', 1);
  assert.equal(sim.ecology.visibleFish().some(fish => fish.id === sim.state.fish.id), false);
});

test('陆上实体阻止穿行但允许贴边走，船缘阻止主动走进深水', () => {
  const yard = {
    width: 300, height: 300,
    obstacles3D: [{ x: 120, y: 120, halfX: 10, halfY: 25 }],
    sample: () => ({ wet: false, deep: false, depth: 0 }),
  };
  const player = angler.create({ x: 100, y: 120 }, angler.normalizeProfile());
  for (let frame = 0; frame < 30; frame++) angler.stepFeet(player, yard, { moveX: 1 }, dt);
  assert.ok(player.x <= 106);
  for (let frame = 0; frame < 90; frame++) angler.stepFeet(player, yard, { moveX: 0.6, moveY: -0.8 }, dt);
  assert.ok(player.x > 134 && player.y < 90);

  const sea = createWorld('sea');
  const deck = sea.starts.shore;
  const walker = angler.create(deck, angler.normalizeProfile());
  assert.equal(sea.sample(deck.x, deck.y).terrain, 'deck');
  for (let frame = 0; frame < 240; frame++) angler.stepFeet(walker, sea, { moveX: 1 }, dt);
  assert.ok(walker.x > deck.x);
  assert.equal(sea.sample(walker.x, walker.y).deep, false);
  assert.equal(sea.sample(walker.x + 3, walker.y).deep, true);
});

test('正式钓场检查等级和许可，放流也记渔获但只在入护时给金币', () => {
  const progress = career.load(null);
  assert.equal(career.permit(progress, 'pond'), true);
  assert.equal(career.permit(progress, 'lake'), false);
  const report = career.report({ species: 'carp', name: '鲤鱼', weight: 2.5 }, 25, 0.82);
  career.settle(progress, report, false);
  assert.equal(progress.catches, 1);
  assert.equal(progress.records.carp, report);
  assert.equal(progress.coins, 120);
  assert.equal(progress.kept.length, 0);
  career.settle(progress, report, true);
  assert.equal(progress.coins, 120 + report.coins);
  assert.equal(progress.kept.length, 1);
  progress.level = 5;
  assert.ok(career.permit(progress, 'lake'));
  assert.equal(progress.coins, 120 + report.coins - 140);
  assert.ok(career.permit(progress, 'lake'));
  assert.equal(progress.coins, 120 + report.coins - 140);
  assert.equal(career.permit(progress, 'sea'), false);
});
