const { test } = require('node:test');
const assert = require('node:assert/strict');

for (const name of ['world', 'waters', 'line-contact']) require(`../${name}.js`);

const { resolve } = globalThis.FishingLineContact;
const pond = globalThis.FishingWaters.createWorld('pond');
const line = (x, y, z, length = 120) => [{ x: x - length / 2, y, z }, { x: x + length / 2, y, z }];

test('岩礁或芦苇上方的线越过可见轮廓后不产生接触', () => {
  const reed = pond.reeds[0];
  const rock = { x: 662, y: 329, kind: 'rock', radius: 16, height: .42 };
  for (const [obstacle, height, clear] of [[reed, 22, 38], [rock, 4, 12]]) {
    const { x, y } = obstacle;
    assert.ok(resolve(pond, [obstacle], ...line(x, y, height)));
    assert.equal(resolve(pond, [obstacle], ...line(x, y, clear)), null);
    assert.equal(resolve(pond, [obstacle], ...line(x, y + obstacle.radius * 1.3, height)), null);
  }
});

test('浮木的接触沿可见树干，下潜的线和旁侧空水能通过', () => {
  const [wood] = pond.snags;
  const { x, y, radius, angle } = wood;
  const across = { x: -Math.sin(angle), y: Math.cos(angle) };
  const span = (z, shift = 0) => {
    const center = { x: x + Math.cos(angle) * shift, y: y + Math.sin(angle) * shift };
    return [
      { x: center.x - across.x * 36, y: center.y - across.y * 36, z },
      { x: center.x + across.x * 36, y: center.y + across.y * 36, z },
    ];
  };
  const contact = resolve(pond, [wood], ...span(3));
  assert.equal(contact.kind, 'log');
  assert.match(contact.key, /:trunk$/);
  assert.ok(contact.z >= 0 && contact.z < 7);
  assert.equal(resolve(pond, [wood], ...span(-9)), null);
  assert.equal(resolve(pond, [wood], ...span(16)), null);
  assert.equal(resolve(pond, [wood], ...span(2, radius * 1.25)), null);
  const branch = resolve(pond, [wood], ...line(654, 235, 9, 40));
  assert.match(branch.key, /:fork$/);
  assert.ok(branch.z > 7);
});

test('芦苇只让钓线轻微改向，穿过草心时不会突然换边，绕开后释放', () => {
  const [reed] = pond.reeds;
  const { x, y } = reed;
  const z = 10;
  let previous = resolve(pond, [reed], ...line(x, y + 4, z));
  assert.ok(previous.deflection > .05 && previous.deflection < .20);
  for (const offset of [3, 2, 1, 0, -1, -2, -3, -4]) {
    const next = resolve(pond, [reed], ...line(x, y + offset, z), previous);
    assert.ok(next.y > y + offset, '小幅移动时保持碰草的一侧');
    assert.equal(next.z, z, '高于水面的接触不落到水线上');
    assert.ok(Math.hypot(next.x - previous.x, next.y - previous.y, next.z - previous.z) <= 3.01);
    previous = next;
  }
  assert.equal(resolve(pond, [reed], ...line(x, y - reed.radius - 3, z), previous), null);
});

test('一段钓线只采用从竿尖遇到的第一个实质接触', () => {
  const nearer = { x: 12, y: 0, radius: 5, kind: 'rock', height: .42 };
  const farther = { x: 59, y: 0, radius: 7, kind: 'rock', height: .42 };
  const tip = { x: 0, y: 0, z: 4 };
  const end = { x: 90, y: 0, z: 4 };
  const contact = resolve(pond, [farther, nearer], tip, end);
  assert.equal(contact.kind, 'rock');
  assert.ok(contact.x < 25);
  assert.ok(contact.u > 0 && contact.u < .3);
  assert.ok(contact.deflection > 0);
  assert.equal(resolve(pond, [farther, nearer], tip, tip), null);
});
