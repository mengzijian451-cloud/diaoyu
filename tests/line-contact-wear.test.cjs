const assert = require('node:assert/strict');
const { test } = require('node:test');

for (const file of ['world', 'waters', 'tackle', 'angler', 'ecology', 'line-contact', 'hook-set', 'simulation']) {
  require(`../${file}.js`);
}

const { Simulation } = FishingSimulation;
const span = (from, to) => Math.hypot(from.x - to.x, from.y - to.y, from.z - to.z);

function atTrunk(leader = 'standard', fishOffset = 17) {
  const world = FishingWaters.createWorld('pond');
  const sim = new Simulation(world, { mode: 'pond' });
  sim.setRig({ ...sim.rig.setup, leader });
  const [log] = world.snags;
  sim.obstacles = [log];
  const cos = Math.cos(log.angle);
  const sin = Math.sin(log.angle);
  const point = (offset, z) => ({ x: log.x + cos * 3 - sin * offset, y: log.y + sin * 3 + cos * offset, z });
  const tip = point(-33, -.7);
  const end = point(fishOffset, -.7);
  const fish = { ...end, depth: -end.z / 23, air: 0, mode: 'hold', stamina: 100, weight: 1.1 };
  const anchor = FishingLineContact.resolve(world, [log], tip, end);
  assert.equal(anchor.kind, 'log');
  const fishLeg = span(anchor, end);
  const path = span(tip, anchor) + fishLeg;
  const line = sim.state.line;
  line.length = path - .5;
  line.tensionNewtons = 48;
  sim.state.fish = fish;
  sim.state.phase = 'fight';
  return {
    sim, line, anchor, fish, tip, path,
    sample() {
      const previous = line.contact;
      line.contact = sim.obstacleContact(tip, fish, previous);
      assert.equal(line.contact?.key, anchor.key);
      sim.wearAtContact(previous, fishLeg, path, .1);
    },
  };
}

test('绷直的鱼线压住倒木，静止不累计磨损，滑动后按实际子线位置磨损', () => {
  const setup = atTrunk();
  const { line, sim, tip, fish, path } = setup;
  setup.sample();
  assert.equal(line.contact.section, 'leader');
  assert.ok(line.contact.pressureN > 8);
  setup.sample();
  assert.equal(line.contact.slideMps, 0);
  assert.equal(line.wear, 0);
  line.length -= 2;
  setup.sample();
  assert.ok(line.contact.slideMps > 0);
  assert.ok(line.wear > 0);
  assert.equal(line.mainWear, 0);
  assert.equal(line.knotWear, 0);
  assert.equal(line.lastAbrasion.leader.kind, 'log');

  const tough = atTrunk('tough');
  tough.sample();
  tough.line.length -= 2;
  tough.sample();
  assert.ok(tough.line.wear > 0 && tough.line.wear < line.wear * .65);

  line.length = path + 4;
  assert.equal(sim.obstacleContact(tip, fish, line.contact), null);
  assert.equal(sim.obstacleContact({ ...tip, z: 42 }, { ...fish, depth: 0, air: 42 }, null), null);
});

test('线结滑过倒木会留下线结磨损，摩擦削弱断线和纯拉断有不同证据', () => {
  const setup = atTrunk('standard', 21.3);
  setup.sample();
  assert.equal(setup.line.contact.section, 'knot');
  setup.line.length -= 1.6;
  setup.sample();
  assert.ok(setup.line.knotWear > 0);
  assert.equal(setup.line.lastAbrasion.knot.kind, 'log');

  const rubbed = atTrunk();
  rubbed.sample();
  rubbed.line.length -= 2;
  rubbed.sample();
  rubbed.line.wear = .75;
  rubbed.line.requestedNewtons = 300;
  assert.equal(rubbed.sim.updateTackle(rubbed.line.contact, .1), true);
  assert.equal(rubbed.sim.state.outcome.code, 'abrasion');
  assert.equal(rubbed.sim.state.outcome.evidence.part, 'leader');
  assert.equal(rubbed.sim.state.outcome.evidence.abrasion.kind, 'log');
  assert.ok(rubbed.sim.state.outcome.evidence.abrasion.slideMps > 0);

  const shock = atTrunk();
  shock.line.requestedNewtons = 300;
  assert.equal(shock.sim.updateTackle(null, .1), true);
  assert.equal(shock.sim.state.outcome.code, 'overload');
  assert.equal(shock.sim.state.outcome.evidence.abrasion, undefined);
});
