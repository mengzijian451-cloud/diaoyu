const assert = require('node:assert/strict');
const { test } = require('node:test');

for (const file of ['world', 'waters', 'tackle', 'angler', 'ecology', 'simulation', 'career', 'after-action']) {
  require(`../${file}.js`);
}

const career = globalThis.FishingCareer;
const review = globalThis.FishingAfterAction;
const { Simulation } = globalThis.FishingSimulation;
const { FishingWaters: waters, FishingTackle: tackle } = globalThis;
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} differs from ${expected}`);

function fight(overrides = {}) {
  return { phase: 'fight', line: { tensionNewtons: 55, limitNewtons: 100, capacity: 750, slackLength: 0, ...overrides } };
}

function samples(target, line, seconds, dt = .025) {
  for (let step = 0; step < Math.round(seconds / dt); step++) target.sample(fight(line), dt);
}

function simulation() {
  return new Simulation(waters.createWorld('pond'), { mode: 'pond', requireSetup: true });
}

function drown(sim, { equipped = true, baited = true, dropped = false } = {}) {
  sim.state.phase = 'fallen';
  sim.state.outcome = { code: 'drowned' };
  sim.state.player.equipped = equipped;
  sim.state.baited = baited;
  sim.state.baitRemaining = baited ? .4 : 0;
  sim.state.droppedRod = dropped ? {} : null;
  return sim.state;
}

test('复盘按真实采样时长加权，并分别保留最大牛顿与最危险时的余量', () => {
  const tracker = review.create();
  tracker.sample(fight({ tensionNewtons: 63, limitNewtons: 100 }), 1);
  tracker.sample(fight({ tensionNewtons: 60, limitNewtons: 50 }), .25);
  tracker.sample({ ...fight(), phase: 'lost' }, .25, { tensionNewtons: 70, limitNewtons: 100, fightSeconds: 1.5 });
  const report = tracker.report();
  close(report.fightSeconds, 1.5);
  close(report.peakN, 70);
  close(report.peakLimitN, 100);
  close(report.peakRatio, 1.2);
  close(report.minMargin, -.2);
  close(report.minMarginN, -10);
  close(report.averageN, (63 + 15 + 17.5) / 1.5);
  close(report.safeShare, 1.25 / 1.5);
  assert.equal(review.create().report().averageN, null);
});

test('泄力和松线按连续事件计一次，鱼已经入网的松线不会记成失误', () => {
  const tracker = review.create();
  samples(tracker, { tensionNewtons: 85 }, 1.3);
  samples(tracker, { tensionNewtons: 64, payingOut: true }, .15);
  samples(tracker, { tensionNewtons: 70 }, .40);
  samples(tracker, { tensionNewtons: 65, reelMode: 'drag' }, .15);
  samples(tracker, { tensionNewtons: 66 }, .70);
  samples(tracker, { tensionNewtons: 62, reelMode: 'drag' }, .15);
  samples(tracker, { tensionNewtons: 0, slackLength: 3 }, .40);
  samples(tracker, { tensionNewtons: 19 }, .10);
  samples(tracker, { tensionNewtons: 0, slackLength: 3 }, .40);
  samples(tracker, { tensionNewtons: 32 }, .25);
  samples(tracker, { tensionNewtons: 0, slackLength: 3 }, .40);
  const beforeNet = tracker.report();
  for (let step = 0; step < 24; step++) {
    tracker.sample({ ...fight({ tensionNewtons: 0, slackLength: 3 }), netMotion: { capture: {} } }, 1 / 60);
  }
  const result = tracker.report();
  assert.equal(result.dragEpisodes, 2);
  assert.equal(result.dragReliefs, 1);
  assert.equal(result.slackEpisodes, 2);
  close(result.sampleSeconds, beforeNet.sampleSeconds);
});

test('正式失败复盘区分冲击、持续过载、磨损和松线，并保留早期漂相和刺鱼', () => {
  const { state } = simulation();
  const event = (type, time, extra = {}) => ({ type, time, text: type, ...extra });
  state.events = [event('cast', 20), event('tap', 22), event('bite', 24), event('hook', 24.2, { forceN: 24.5 }),
    ...Array.from({ length: 15 }, (_, index) => event('run', 25 + index)), event('lost', 40)];
  const evidence = { partName: '子线', limitNewtons: 53, requestedNewtons: 94, peakNewtons: 69,
    snappedOnShock: true, trigger: 'shock', seconds: 1 / 60 };
  state.outcome = { code: 'overload', next: '送竿卸力。', evidence };
  const shock = review.failureReport(state);
  assert.equal(shock.cause, 'shock');
  assert.deepEqual(shock.facts, [['失效部件', '子线'], ['瞬间拉力需求', '94.0 N'],
    ['当时钓组承载上限', '53.0 N'], ['本竿张力峰值', '69.0 N']]);
  assert.deepEqual(shock.timeline.slice(0, 3).map(row => row.type), ['cast', 'bite', 'hook']);
  assert.match(shock.timeline[2].text, /24\.5 N/);
  assert.equal(shock.timeline.at(-1).seconds, 20);
  assert.equal(shock.timeline.at(-1).type, 'lost');
  assert.ok(shock.timeline.length <= 11);

  Object.assign(evidence, { trigger: 'overload', snappedOnShock: false, tensionNewtons: 61, seconds: .42 });
  const overload = review.failureReport(state);
  assert.equal(overload.cause, 'overload');
  assert.ok(overload.facts.some(([label, value]) => label === '末段连续超限' && value === '0.4 秒'));

  state.outcome.code = 'abrasion';
  Object.assign(evidence, { trigger: 'wear', snappedOnShock: true, wear: 1, abrasionName: '倒木', abrasion: { pressureN: 22 } });
  const wear = review.failureReport(state);
  assert.equal(wear.cause, 'abrasion');
  assert.ok(wear.facts.some(([label, value]) => label === '末次磨线位置' && value === '倒木'));
  assert.ok(wear.facts.some(([label, value]) => label === '瞬间拉力需求' && value === '94.0 N'));

  state.outcome = { code: 'slack', next: '及时收紧松线。', evidence: { seconds: 3.1 } };
  const slack = review.failureReport(state);
  assert.equal(slack.cause, 'slack');
  assert.deepEqual(slack.facts, [['松线风险累计', '3.1 秒']]);
  state.outcome.evidence.jumped = true;
  assert.equal(review.failureReport(state).cause, 'jump');
  assert.match(review.failureReport(state).advice, /压低竿梢/);
});

test('历史最佳保持同模式同岸位，失败不覆写，速度和稳定度各自记成绩', () => {
  const data = career.load(null);
  const shore = 'training:pond:shore';
  assert.equal(career.fightBest(data, shore, { fightSeconds: 12, safeShare: .60 }, false).best, null);
  assert.ok(career.fightBest(data, shore, { fightSeconds: 15, safeShare: .60 }, true).first);
  const slower = career.fightBest(data, shore, { fightSeconds: 17, safeShare: .71 }, true);
  assert.equal(slower.improved, false);
  assert.equal(slower.stabilityImproved, true);
  assert.deepEqual(slower.best, { fightSeconds: 15, safeShare: .60, bestSafeShare: .71 });
  assert.ok(career.fightBest(data, shore, { fightSeconds: 14, safeShare: .55 }, true).improved);
  assert.ok(career.fightBest(data, 'comparison:pond:shore', { fightSeconds: 12, safeShare: .7 }, true).first);
  assert.ok(career.fightBest(data, 'training:pond:wade', { fightSeconds: 18, safeShare: .8 }, true).first);
  assert.deepEqual(data.fightBests[shore], { fightSeconds: 14, safeShare: .55, bestSafeShare: .71 });
});

test('正式局落水只结算一次本次饵料并在新钓场保持真实承力损耗，干岸可免费整备', () => {
  const data = career.load({ getItem: () => '{"coins":120,"xp":0}' });
  const sim = simulation();
  const initialLimit = sim.state.line.limitNewtons;
  const state = sim.state;
  state.player.stamina = 12;
  assert.ok(sim.equip());
  assert.ok(sim.baitHook());
  const bearing = state.rod.yaw;
  for (let tick = 0; tick < 12 * 60 && state.phase !== 'fallen'; tick++) {
    sim.step({ moveX: Math.cos(bearing), moveY: Math.sin(bearing) }, 1 / 60);
  }
  assert.equal(state.outcome?.code, 'drowned');
  assert.equal(state.outcome.evidence.drownCause, 'stamina');
  assert.ok(state.outcome.evidence.depthAfter > 1);
  const recap = review.failureReport(state);
  assert.equal(recap.cause, 'stamina');
  assert.equal(recap.timeline[0].type, 'swim-enter');
  assert.equal(recap.timeline.at(-1).type, 'fallen');
  assert.ok(recap.facts.some(([name, value]) => name === '结算位置水深' && value.endsWith(' m')));
  const impact = career.settleDrowning(data, state);
  assert.deepEqual(impact, { baitLost: true, gearAffected: true, usedSpare: false, wear: .12, mainWear: .05, knotWear: .16 });
  assert.equal(state.baitRemaining, 0);
  assert.equal(career.settleDrowning(data, state), impact);
  assert.deepEqual(career.getTackleService(data, sim), { wear: .12, mainWear: .05, knotWear: .16 });
  assert.equal(career.serviceTackle(data, sim), false);

  const restored = career.load({ getItem: () => JSON.stringify(data) });
  const next = simulation();
  assert.ok(career.applyServiceWear(restored, next));
  assert.ok(next.state.line.limitNewtons < initialLimit);
  assert.equal(career.applyServiceWear(restored, next), false);
  assert.equal(career.serviceTackle(restored, next), true);
  assert.equal(career.serviceTackle(restored, next), false);
  close(next.state.line.limitNewtons, initialLimit);
  assert.equal(restored.coins, 120);
  assert.equal(restored.xp, 0);
});

test('教学落水无损失，空手游水无装备损失，换件与备用路线可用', () => {
  const data = career.load(null);
  for (const mode of ['tutorial', 'comparison', 'drill']) {
    const state = drown(simulation());
    state.mode = mode;
    assert.equal(career.settleDrowning(data, state), null);
    assert.ok(state.baited);
  }
  const bare = drown(simulation(), { equipped: false, baited: false });
  assert.deepEqual(career.settleDrowning(data, bare), { baitLost: false, gearAffected: false, usedSpare: false, wear: 0, mainWear: 0, knotWear: 0 });
  const dropped = drown(simulation(), { equipped: false, baited: false, dropped: true });
  assert.equal(career.settleDrowning(data, dropped).usedSpare, true);
  const next = simulation();
  assert.ok(next.setRig({ ...tackle.DEFAULT_SETUP, leader: 'fine', reel: 'spin2000' }));
  assert.equal(career.applyServiceWear(data, next), false);
  assert.equal(career.serviceTackle(data, next), false);
  assert.ok(next.setRig(tackle.DEFAULT_SETUP));
  assert.ok(career.applyServiceWear(data, next));
  assert.match(career.waterRisk(next.state, { wet: true, depth: .49 }), /接近深水/);
  assert.equal(career.waterRisk({ ...next.state, mode: 'comparison' }, { wet: true, depth: .49 }), '');
});
