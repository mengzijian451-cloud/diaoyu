const assert = require('node:assert/strict');
const { test } = require('node:test');

for (const file of ['world', 'waters', 'tackle', 'angler', 'ecology', 'simulation', 'diagnostics']) {
  require(`../${file}.js`);
}

const { FishingDiagnostics: diagnostics, FishingSimulation, FishingWaters } = globalThis;

test('diagnostics reports the current version, phase and bounded event codes without exposing labels', () => {
  const world = FishingWaters.createWorld('pond', { daypart: 'dusk', condition: 'rain' });
  const sim = new FishingSimulation.Simulation(world, { mode: 'pond' });
  const { state } = sim;
  state.elapsed = 22.56251;
  state.player.breathSeconds = 7.21876;
  state.player.waterMode = 'dive';
  state.bait = { id: 'mix', name: '私人配方名', recipe: { name: '私人配方名' }, cornFraction: .45, grain: .21 };
  for (let index = 0; index < 30; index++) {
    state.events.push({ type: 'tap', time: index / 10, text: '事件描述' });
  }
  state.outcome = { code: 'drowned', evidence: { drownCause: 'breath', peakNewtons: 28 } };
  state.phase = 'fallen';
  const snapshot = diagnostics.snapshot({ screen: 'result', view: 'first', device: 'touch', world, simulation: sim });

  assert.equal(snapshot.version, diagnostics.version);
  assert.equal(snapshot.schema, 1);
  assert.equal(snapshot.phase, 'fallen');
  assert.equal(snapshot.timeSeconds, 22.563);
  assert.equal(snapshot.site.daypart, 'dusk');
  assert.equal(snapshot.player.waterMode, 'dive');
  assert.equal(snapshot.player.breathSeconds, 7.219);
  assert.equal(snapshot.line.maximumM, state.rig.lineLength / globalThis.FishingTackle.UNITS_PER_METER);
  assert.equal(snapshot.events.length, 24);
  assert.equal(snapshot.events[0].timeSeconds, .6);
  assert.equal(snapshot.events[23].code, 'tap');
  assert.equal(snapshot.outcome.drownCause, 'breath');
  assert.equal(snapshot.outcome.peakN, 28);
  assert.equal(snapshot.bait.traits.cornFraction, .45);
  assert.doesNotMatch(JSON.stringify(snapshot), /私人配方名|事件描述/);
  assert.equal(state.events.length, 30);
});
