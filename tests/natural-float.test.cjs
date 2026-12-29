const assert = require('node:assert/strict');
const { test } = require('node:test');

for (const file of ['world', 'waters', 'tackle', 'angler', 'fish-mesh', 'ecology', 'line-contact', 'cast-flight', 'hook-set', 'simulation']) {
  require(`../${file}.js`);
}

const dt = 1 / 60;

function castFor(species, reel = 'fixed') {
  const small = species === 'crucian';
  const world = FishingWaters.createWorld('pond', { daypart: small ? 'dusk' : 'dawn' });
  const sim = new FishingSimulation.Simulation(world, { mode: 'pond', seed: 731 });
  const state = sim.reset(small ? 'reed' : 'shore');
  const setup = small ? FishingTackle.PRESETS.light.setup : FishingTackle.DEFAULT_SETUP;
  assert.ok(sim.setRig({ ...setup, reel },
    small ? FishingEcology.BAITS.dough : FishingEcology.BAITS.corn));
  assert.ok(sim.cast(world.suggestedCast[state.scenario]));
  return { sim, state };
}

function advance(sim, until, seconds, input = {}) {
  for (let frame = 0; frame < seconds / dt && !until(sim.state); frame++) sim.step(input, dt);
  assert.ok(until(sim.state), sim.state.message);
}

test('鲫鱼显出抬漂后才可刺鱼，浮漂下的钩位跟着现有鱼嘴', () => {
  const { sim, state } = castFor('crucian');
  advance(sim, s => s.bobber?.biteCue === 'tap', 14);
  assert.equal(state.phase, 'waiting');
  assert.equal(state.bobber.surfacePulse.kind, 'tap');
  advance(sim, s => s.phase === 'bite', 7);
  const float = state.bobber;
  assert.equal(float.biteCue, 'lift');
  assert.ok(float.immersion < -.19 && float.surfacePulse.kind === 'rise');
  assert.equal(sim.candidate.species, 'crucian');
  const visible = sim.ecology.visibleFish().find(fish => fish.id === sim.candidate.id);
  const mouth = FishingFishMesh.mouth(visible);
  assert.deepEqual(float.biteAction.mouth, mouth);
  assert.ok(float.mouthDepth < float.hookDepth);
  assert.ok(sim.strike());
  advance(sim, s => s.phase === 'fight', .5);
  assert.equal(state.fish.id, visible.id);
  assert.ok(Math.hypot(state.fish.x - visible.x, state.fish.y - visible.y) < 3);
});

test('鲤鱼带漂横移并持续下顿，错过后吐饵、漂尾复位', () => {
  const { sim, state } = castFor('carp');
  advance(sim, s => s.phase === 'bite', 18);
  const float = state.bobber;
  assert.equal(sim.candidate.species, 'carp');
  assert.equal(float.biteCue, 'draw');
  assert.ok(float.immersion > .49 && float.surfacePulse.kind === 'pull');
  const fishId = sim.candidate.id;
  const atCue = { ...float };
  for (let frame = 0; frame < 36; frame++) sim.step({}, dt);
  assert.equal(state.phase, 'bite');
  assert.ok((float.x - atCue.x) * atCue.biteAction.x + (float.y - atCue.y) * atCue.biteAction.y > .12);
  advance(sim, s => s.events.at(-1)?.type === 'miss', 5);
  assert.equal(state.phase, 'waiting');
  assert.ok(state.baitRemaining < 1 && state.baitRemaining > 0);
  assert.equal(float.biteAction, null);
  assert.ok(sim.ecology.visibleFish().some(fish => fish.id === fishId));
  advance(sim, () => Math.abs(float.immersion) < .08, .6);
});

test('在试饵时按键提竿和快速手动扬竿都惊退同一候选鱼，慢抬没有误触', () => {
  for (const method of ['button', 'rod']) {
    const { sim, state } = castFor('crucian');
    advance(sim, s => s.bobber?.biteCue === 'tap', 14);
    const fishId = sim.candidate.id;
    for (let frame = 0; frame < 12; frame++) sim.step({ rodY: .003 }, dt);
    assert.equal(state.events.some(event => event.type === 'early-strike'), false);
    assert.equal(state.bite, 'tap');
    const startBait = state.baitRemaining;
    if (method === 'button') assert.equal(sim.strike(), false);
    else advance(sim, s => s.events.at(-1)?.type === 'early-strike', .2, { rodY: .054 });
    assert.equal(state.bite, 'search');
    for (let frame = 0; frame < 12; frame++) sim.step({}, dt);
    assert.equal(state.events.filter(event => event.type === 'early-strike').length, 1);
    assert.equal(state.phase, 'waiting');
    assert.notEqual(sim.candidate?.id, fishId);
    assert.ok(startBait - state.baitRemaining >= .025 && startBait - state.baitRemaining < .075);
    assert.ok(sim.ecology.visibleFish().some(fish => fish.id === fishId));
  }
});

test('固定线带紧后才刺中，浮漂眼在中鱼时仍连接受力钓线', () => {
  const { sim, state } = castFor('crucian');
  advance(sim, s => s.phase === 'bite', 18);
  const fishId = sim.candidate.id;
  const lineLength = state.line.length;
  assert.ok(state.line.slackLength > FishingTackle.UNITS_PER_METER);
  assert.ok(sim.strike());
  sim.step({}, dt);
  assert.equal(state.hookSet.phase, 'slack');
  assert.equal(state.line.tensionNewtons, 0);
  assert.equal(state.phase, 'bite');
  advance(sim, s => s.phase === 'fight', .33);
  assert.equal(state.fish.id, fishId);
  assert.equal(state.line.length, lineLength);
  assert.ok(state.hookSet.seatedAt - state.hookSet.startedAt >= .095);
  assert.ok(state.line.tensionNewtons > 0);
  const eye = state.hookSet.floatGuide;
  assert.ok(eye && eye.z < state.rod.tip.z && state.line.contact === null);
  sim.step({}, dt);
  assert.ok(state.line.tensionNewtons > 0 && state.hookSet.floatGuide);
  assert.equal(state.line.length, lineLength);
  advance(sim, s => !s.hookSet.floatGuide, .4);
  assert.equal(state.phase, 'fight');
});

test('过量放线使第一扬只带起松线，收线本身不会刺鱼，再扬钩住原鱼', () => {
  const { sim, state } = castFor('crucian', 'spin2000');
  advance(sim, s => s.phase === 'bite', 18);
  const fishId = sim.candidate.id;
  assert.ok(sim.feedLine(2.5 * FishingTackle.UNITS_PER_METER));
  assert.ok(sim.strike());
  for (let frame = 0; frame < 25 && state.events.at(-1)?.type !== 'strike-short'; frame++) {
    sim.step({}, dt);
    assert.equal(state.phase, 'bite');
    assert.equal(state.line.tensionNewtons, 0);
  }
  assert.equal(state.events.at(-1).type, 'strike-short');
  assert.ok(state.hookSet.slackM > .4);
  const looseLength = state.line.length;
  for (let frame = 0; frame < 31; frame++) sim.step({ reel: -1, rodY: frame < 8 ? -.026 : 0 }, dt);
  assert.equal(state.phase, 'bite');
  assert.equal(sim.candidate.id, fishId);
  assert.ok(state.line.length < looseLength);
  assert.ok(sim.strike());
  advance(sim, s => s.phase === 'fight', .33);
  assert.equal(state.fish.id, fishId);
  const setEvent = state.events.find(event => event.type === 'hook');
  assert.ok(setEvent.forceN > 0);
});
