const { test } = require('node:test');
const assert = require('node:assert/strict');

require('../fish-mesh.js');
const { draw, drawSchool, mouth } = globalThis.FishingFishMesh;

const species = ['crucian', 'carp', 'chub', 'bleak', 'dace', 'streamGrouper', 'topmouth', 'mandarin',
  'silverCarp', 'blackCarp', 'seaBass', 'seaBream', 'amberjack', 'grouper'];

function view(yaw = 0, pitch = -.3, time = .84) {
  const camera = { x: 0, y: 0, z: 34, focal: 600, forwardX: Math.cos(yaw), forwardY: Math.sin(yaw),
    sinPitch: Math.sin(pitch), cosPitch: Math.cos(pitch) };
  return {
    camera, time, width: 840, height: 480,
    project(x, y, z) {
      const forward = x * camera.forwardX + y * camera.forwardY;
      const side = y * camera.forwardX - x * camera.forwardY;
      const rise = z - camera.z;
      const depth = forward * camera.cosPitch + rise * camera.sinPitch;
      if (depth < 6) return null;
      return { x: 420 + 600 * side / depth, y: 240 - 600 * (rise * camera.cosPitch - forward * camera.sinPitch) / depth, depth };
    },
  };
}

function tracker() {
  return {
    polygons: [], alphas: [], gradients: 0, save() {}, restore() {}, stroke() {}, closePath() {},
    createLinearGradient() { this.gradients += 1; return { addColorStop() {} }; },
    ellipse() {},
    beginPath() { this.path = []; },
    moveTo(x, y) { this.path.push([x, y]); },
    lineTo(x, y) { this.path.push([x, y]); },
    arc(x, y, radius) { this.path.push([x, y, radius]); },
    fill() {
      this.polygons.push(this.path);
      this.alphas.push(this.globalAlpha);
    },
  };
}

test('all fourteen local species render distinct 3D geometry at a playable viewing distance', () => {
  const silhouettes = new Set();
  for (const id of species) {
    const context = tracker();
    assert.equal(draw(context, { x: 130, y: 0, depth: .22, angle: 1.32, weight: .7, species: id }, view()), true, id);
    assert.ok(context.polygons.filter(points => points.length >= 3).length >= 25, id);
    silhouettes.add(JSON.stringify(context.polygons));
  }
  assert.equal(silhouettes.size, species.length);
});

test('fish crossing a water plane splits its visible body without rendering faces on the opposite side', () => {
  const actor = { x: 39, y: 0, depth: 0, angle: 1.08, weight: .52, species: 'carp' };
  const optics = { ...view(), project(x, y, z) { return { x: 420 + y * 15, y: 240 - z * 15, depth: x }; } };
  const parts = [tracker(), tracker()];
  for (const [index, wet] of [false, true].entries()) {
    assert.ok(draw(parts[index], actor, optics, { z: .04, plane: { z: .04, wet } }));
    assert.ok(parts[index].polygons.length > 8);
    const boundary = optics.project(actor.x, 0, .04).y;
    assert.ok(parts[index].polygons.flat().every(([, y]) => wet ? y >= boundary - 1e-8 : y <= boundary + 1e-8));
  }
  assert.equal(draw(tracker(), actor, optics, { z: 4, plane: { z: .04, wet: true } }), false);
});

test('changing fish heading foreshortens the body, and the modeled mouth follows the same rotation and leap', () => {
  const sideways = { x: 102, y: 0, depth: .16, weight: 1.1, angle: Math.PI / 2, species: 'carp' };
  const forward = { ...sideways, angle: 0 };
  const lateral = tracker();
  const frontal = tracker();
  const camera = view();
  assert.ok(draw(lateral, sideways, camera));
  assert.ok(draw(frontal, forward, camera));
  const screenWidth = context => {
    const xs = context.polygons.flat().map(point => point[0]);
    return Math.max(...xs) - Math.min(...xs);
  };
  assert.ok(screenWidth(lateral) > screenWidth(frontal) * 1.8);
  assert.ok(mouth(sideways).y > 4 && Math.abs(mouth(sideways).x - sideways.x) < 1e-6);
  assert.ok(mouth(forward).x > forward.x + 4 && Math.abs(mouth(forward).y) < 1e-6);
  const inAir = { ...sideways, air: 6 };
  assert.ok(mouth(inAir, 6).z > 6);
  assert.ok(draw(tracker(), inAir, camera, { z: 6 }));
});

test('schools exclude hidden depths, dry terrain, out-of-view and hooked fish', () => {
  const fish = { id: 1, x: 112, y: 10, depth: .23, weight: .9, angle: .6, species: 'carp' };
  const school = [fish, { ...fish, id: 2, status: 'hooked' }, { ...fish, id: 3, depth: 3 },
    { ...fish, id: 4, x: 116 }, { ...fish, id: 5, x: -50 }, { ...fish, id: 6, y: -900 }];
  const context = tracker();
  assert.equal(drawSchool(context, school, view(), { clarity: .88, groundDepth: x => x === 116 ? 0 : 2.1 }), 1);
  assert.ok(context.polygons.length > 20);
  assert.equal(drawSchool(tracker(), school, view(), { clarity: .88, groundDepth: x => x === 116 ? 0 : 2.1, excludeId: 1 }), 0);
});

test('close carp uses rounded body shading and a distant fish keeps a cheaper silhouette', () => {
  const eye = view(0, 0);
  eye.camera.z = 6;
  const fish = { x: 36, y: 0, depth: .25, weight: 1.65, angle: Math.PI / 2, species: 'carp' };
  const near = tracker();
  const far = tracker();
  assert.ok(draw(near, fish, eye));
  assert.ok(draw(far, { ...fish, x: 230 }, eye));
  assert.ok(near.gradients > 18);
  assert.equal(far.gradients, 0);
  assert.ok(near.polygons.length > far.polygons.length * 1.7);
});

test('underwater fish visibility follows distance from the diver at the same absolute depth', () => {
  const eye = view(0, 0);
  eye.camera.z = -3 * 23;
  eye.submerged = true;
  const fish = { x: 26, y: 0, depth: 3, weight: .7, angle: Math.PI / 2, species: 'crucian' };
  const near = tracker();
  const far = tracker();
  const settings = { clarity: .85, groundDepth: () => 3.8 };
  assert.equal(drawSchool(near, [fish], eye, settings), 1);
  assert.equal(drawSchool(far, [{ ...fish, x: 118 }], eye, settings), 1);
  assert.ok(Math.max(...near.alphas) > .55);
  assert.ok(Math.max(...far.alphas) < Math.max(...near.alphas) * .6);
  assert.equal(drawSchool(tracker(), [fish], view(0, 0), settings), 0);
});
