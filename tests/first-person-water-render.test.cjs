const assert = require('node:assert/strict');
const { test } = require('node:test');

require('../first-person.js');
const { Renderer, makeCamera } = globalThis.FishingFirstPerson;

function setup() {
  const renderer = Object.create(Renderer.prototype);
  const climate = { deep: [18, 58, 53], shallow: [104, 129, 102], clarity: .74 };
  const gpuCanvas = {};
  const paints = [];
  const uploads = [];
  const gpu = {
    available: true,
    underwater: true,
    revision: 0,
    render() {
      this.revision++;
      return gpuCanvas;
    },
    renderUnderwater(_atlas, raster) {
      if (!this.underwater) return null;
      this.lastRaster = raster;
      this.revision++;
      return gpuCanvas;
    },
  };
  Object.assign(renderer, {
    atlas: { climate, columns: 4, rows: 4, bedDepths: new Uint16Array(16).fill(400),
      bedColors: new Uint8Array(48).fill(76) },
    climate,
    context: { drawImage: source => paints.push(source) },
    terrainPlaneGL: gpu,
    plane: {},
    belowPlane: {},
    belowRaster: { width: 1, height: 2, data: new Uint8ClampedArray(8) },
    belowContext: { putImageData: raster => uploads.push(raster) },
  });
  const camera = makeCamera(320, 568, 5, 5, -3, 0, 0);
  return { renderer, camera, gpu, gpuCanvas, paints, uploads };
}

test('静止潜水可以复用同一张硬件底图，水面画过同一画布后重新绘制', () => {
  const { renderer, camera, gpu, gpuCanvas, paints } = setup();
  renderer.paintUnderwaterPlane(camera, 0);
  renderer.paintUnderwaterPlane({ ...camera }, 0);
  assert.equal(gpu.revision, 1);
  assert.deepEqual(paints, [gpuCanvas, gpuCanvas]);

  renderer.paintGroundPlane({ ...camera, z: 2 });
  renderer.paintUnderwaterPlane(camera, 0);
  assert.equal(gpu.revision, 3);
  renderer.paintUnderwaterPlane(camera, .01);
  assert.equal(gpu.revision, 4);
  renderer.climate = { ...renderer.climate, underwaterLight: .78 };
  renderer.paintUnderwaterPlane(camera, .01);
  assert.equal(gpu.revision, 5);
});

test('潜水着色器不可用时改用 CPU，硬件恢复后刷新原底图', () => {
  const { renderer, camera, gpu, gpuCanvas, paints, uploads } = setup();
  renderer.belowDetail = { width: 2, height: 3 };
  gpu.software = false;
  renderer.paintUnderwaterPlane(camera, 0);
  assert.equal(gpu.lastRaster, renderer.belowDetail);
  gpu.available = false;
  renderer.paintUnderwaterPlane(camera, 0);
  assert.equal(paints.at(-1), renderer.belowPlane);
  assert.equal(renderer.belowFrame, null);
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].data[3], 255);

  gpu.available = true;
  gpu.underwater = false;
  renderer.paintUnderwaterPlane(camera, .01);
  assert.equal(paints.at(-1), renderer.belowPlane);
  assert.equal(uploads.length, 2);
  renderer.paintGroundPlane({ ...camera, z: 2 });
  assert.equal(paints.at(-1), gpuCanvas);
  gpu.underwater = true;
  renderer.paintUnderwaterPlane(camera, .01);
  assert.equal(paints.at(-1), gpuCanvas);
  assert.equal(renderer.belowFrame.revision, gpu.revision);
});
