const assert = require('node:assert/strict');
const { test } = require('node:test');

require('../first-person.js');
const { Renderer } = globalThis.FishingFirstPerson;

function rendererFixture(hasRendered) {
  return Object.assign(Object.create(Renderer.prototype), {
    hasRendered, atlasMix: 0, artMix: { horizon: 0, sprites: 0, ground: 0 }, artStarts: {},
  });
}

test('岸景和远景独立就绪，从在场的第一帧开始过渡', () => {
  const renderer = rendererFixture(true);
  renderer.startShoreFade('horizon');
  renderer.updateShoreArt(8, false);
  assert.deepEqual(renderer.artMix, { horizon: 0, sprites: 0, ground: 0 });
  renderer.updateShoreArt(8.375, false);
  assert.equal(renderer.artMix.horizon, 0.5);
  renderer.startShoreFade('sprites');
  renderer.updateShoreArt(8.75, false);
  assert.deepEqual(renderer.artMix, { horizon: 1, sprites: 0, ground: 0 });
  renderer.updateShoreArt(8.9, true);
  assert.equal(renderer.artMix.sprites, 1);

  const firstFrame = rendererFixture(false);
  firstFrame.startShoreFade('horizon');
  firstFrame.updateShoreArt(3, false);
  assert.equal(firstFrame.artMix.horizon, 1);
});

test('地面和水底的颜色过渡共用原有深度，并逐步刷新缓存', () => {
  const renderer = rendererFixture(true);
  const bedDepths = new Uint16Array([210]);
  const createAtlas = tint => ({
    bedDepths, texels: new Uint8ClampedArray([tint, tint, tint, 255]), bedColors: new Uint8ClampedArray([tint, tint, tint]),
  });
  renderer.atlas = renderer.baseGround = createAtlas(60);
  renderer.detailedGround = createAtlas(100);
  renderer.belowFrame = renderer.planeCamera = {};
  renderer.startShoreFade('ground');

  renderer.updateShoreArt(5, false);
  assert.equal(renderer.atlas, renderer.baseGround);
  renderer.updateShoreArt(5.375, false);
  assert.equal(renderer.atlas.bedDepths, bedDepths);
  assert.deepEqual([...renderer.atlas.texels], [80, 80, 80, 255]);
  assert.deepEqual([...renderer.atlas.bedColors], [80, 80, 80]);
  assert.equal(renderer.belowFrame, null);
  assert.equal(renderer.planeCamera, null);

  renderer.updateShoreArt(5.75, false);
  assert.equal(renderer.atlas, renderer.detailedGround);
  assert.equal(renderer.baseGround, null);
});
