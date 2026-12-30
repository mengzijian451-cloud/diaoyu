const assert = require('node:assert/strict');
const { test } = require('node:test');

for (const file of ['world', 'waters', 'tackle', 'angler', 'ecology', 'line-contact', 'cast-flight', 'hook-set', 'net-sweep', 'simulation', 'pond-demo']) {
  require(`../${file}.js`);
}

const dt = 1 / 60;

function openLesson() {
  const world = FishingPondDemo.createTutorialWorld();
  return new FishingSimulation.Simulation(world, { mode: 'tutorial', requireSetup: true });
}

function prepare(simulation) {
  const { state, world } = simulation;
  assert.equal(state.player.equipped, false);
  assert.equal(simulation.cast(world.comparison.target), false);
  assert.ok(simulation.equip());
  assert.ok(simulation.baitHook());
  assert.ok(simulation.cast(world.comparison.target));
  assert.ok(state.castMotion.flight);
}

function until(simulation, predicate, seconds) {
  const { state } = simulation;
  for (let step = 0; step < seconds * 60 && !predicate(state); step++) simulation.step({}, dt);
  assert.ok(predicate(state), state.reason || state.message);
}

test('2.1m 轮竿教程用同一尾 1.28kg 鲤鱼，在一分钟内完成泄力、补线和抄网', () => {
  const simulation = openLesson();
  const { state, world, rig } = simulation;
  assert.deepEqual(rig.setup, FishingTackle.TUTORIAL_SETUP);
  assert.equal(rig.rod.length / FishingTackle.UNITS_PER_METER, 2.1);
  assert.equal(rig.reel.id, 'spin1000');
  assert.ok(state.line.capacity > 0 && state.line.dragNewtons < state.line.limitNewtons);
  assert.equal(simulation.setRig(FishingTackle.DEFAULT_SETUP), false);
  prepare(simulation);
  until(simulation, state => state.bite === 'tap', 3);
  assert.equal(state.tutorial.window, null);
  until(simulation, state => state.phase === 'bite', 3);
  const { window } = state.tutorial;
  assert.ok(Math.abs(window.closeAt - window.openAt - 1.5) < 1e-8);
  assert.ok(Math.abs(window.perfect.to - window.perfect.from - .3) < 1e-8);
  until(simulation, state => state.elapsed >= window.peakAt - .03, 2);
  assert.ok(simulation.strike());
  until(simulation, state => state.phase === 'fight', 1);
  assert.equal(state.tutorial.lastTiming, 'perfect');
  assert.equal(state.fish.stamina, 95);
  assert.equal(state.fish.tag, 'T-01');
  assert.equal(state.fish.weight, 1.28);
  assert.equal(state.fish.mode, 'charge');
  const defaultDrag = state.line.dragNewtons;
  assert.ok(simulation.adjustDrag(-.06));
  assert.ok(state.line.dragNewtons < defaultDrag);
  assert.ok(simulation.adjustDrag(.06));

  let paidOut = false, retrieved = false;
  for (let step = 0; step < 60 * 55 && state.phase === 'fight'; step++) {
    const mode = state.fish.mode;
    const angle = { charge: .44, run: .50, return: .74, hold: .75, tiring: 1.05 }[mode];
    simulation.step({ brace: mode === 'run', rodY: Math.max(-.043, Math.min(.043, angle - state.rod.pitch)),
      reel: ['return', 'hold', 'tiring'].includes(mode) ? -.9 : 0 }, dt);
    paidOut ||= state.line.reelMode === 'drag' && state.line.reelRate > 0;
    retrieved ||= state.line.reelMode === 'retrieve' && state.line.reelRate < 0;
    if (state.canNet && !state.netMotion) simulation.net();
  }
  assert.equal(state.phase, 'caught', state.reason || state.message);
  assert.ok(paidOut && retrieved && state.elapsed < 60);
  assert.equal(state.netFinish?.outcome, 'caught');
  assert.ok(state.events.some(event => event.type === 'net-secured'));
  const warnings = state.events.filter(event => event.type === 'fish-charge');
  const runs = state.events.filter(event => event.type === 'run');
  assert.ok(runs.length > 0 && runs.length === warnings.length);
  assert.ok(runs.every((event, index) => event.time - warnings[index].time >= .60 - 1e-8));
  simulation.reset();
  assert.deepEqual(simulation.state.comparison.fish, world.tutorial.fish);
  assert.deepEqual(simulation.state.comparison.target, world.comparison.target);
});

test('轻点不当真口，三次早晚漏口后示范扬竿，仍由玩家完成刺鱼', () => {
  const simulation = openLesson();
  const { state } = simulation;
  prepare(simulation);
  until(simulation, state => state.bite === 'tap', 3);
  assert.equal(simulation.strike(), false);
  assert.equal(state.tutorial.misses, 1);
  until(simulation, state => state.phase === 'bite', 4);
  until(simulation, state => state.tutorial.misses === 2, 3);
  assert.equal(state.phase, 'waiting');
  until(simulation, state => state.bite === 'tap', 3);
  assert.equal(simulation.strike(), false);
  assert.equal(state.tutorial.misses, 3);
  assert.equal(state.tutorial.coach, 'queued');
  until(simulation, state => state.tutorial.coach === 'watch', 4);
  assert.equal(state.tutorial.window, null);
  assert.equal(simulation.strike(), false);
  until(simulation, state => state.tutorial.coach === 'guided', 3);
  assert.equal(state.fish, null);
  assert.ok(state.events.some(event => event.type === 'tutorial-demo-lift'));
  until(simulation, state => state.tutorial.window, 4);
  assert.ok(state.tutorial.window.closeAt - state.tutorial.window.openAt > 1.5);
  assert.ok(simulation.strike());
  until(simulation, state => state.phase === 'fight', 1);
  assert.equal(state.tutorial.lastTiming, 'normal');
  assert.equal(state.fish.stamina, 100);
});
