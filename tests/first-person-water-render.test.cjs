const assert = require('node:assert/strict');
const { test } = require('node:test');

require('../first-person.js');
require('../fish-mesh.js');
const { Renderer, makeCamera, project } = globalThis.FishingFirstPerson;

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

test('水下视线只在穿过水面后检测池底，能识别中途的窄浅坎', () => {
  const renderer = Object.create(Renderer.prototype);
  const columns = 52, rows = 20;
  const bedDepths = new Uint16Array(columns * rows).fill(Math.round(1.7 * 256));
  renderer.atlas = { columns, rows, bedDepths };
  function shelf(worldX) {
    const col = Math.floor(worldX / 2.6);
    for (let row = 0; row < rows; row++) bedDepths[row * columns + col] = Math.round(.25 * 256);
  }

  const diver = makeCamera(390, 844, 7, 20, -8, 0, 0);
  const bank = makeCamera(390, 844, 7, 20, 14, 0, -.25);
  assert.ok(renderer.seeThroughWater(diver, 82, 20, -13));
  shelf(41);
  assert.ok(!renderer.seeThroughWater(diver, 82, 20, -13));
  assert.ok(renderer.seeThroughWater(diver, 34, 20, -11));
  assert.ok(renderer.seeThroughWater(bank, 95, 20, -12));
  shelf(92);
  assert.ok(!renderer.seeThroughWater(bank, 95, 20, -12));
});

test('清浅水中按镜头深度交错绘制草叶、自由鱼和同一尾中钩鱼', () => {
  const renderer = Object.create(Renderer.prototype);
  const camera = makeCamera(390, 844, 0, 0, -3, 0, -.20);
  const view = { time: 0, clarity: .91, submerged: true, width: 390, height: 844, camera,
    project: (x, y, z) => project(camera, x, y, z), occluded: x => x === 41,
    world: { sample: () => ({ wet: true, depth: .86 }) } };
  const paints = [];
  const alphaStack = [];
  renderer.context = {
    globalAlpha: 1,
    save() { alphaStack.push(this.globalAlpha); },
    restore() { this.globalAlpha = alphaStack.pop(); },
    fill() { paints.push(typeof this.fillStyle === 'string' ? this.fillStyle : 'gradient'); },
    createLinearGradient() { return { addColorStop() {} }; },
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, ellipse() {}, arc() {}, stroke() {},
  };
  const weed = x => ({ x, y: 0, groundZ: -18, flow: { x: 0, y: 0 },
    blades: [{ angle: Math.PI / 2, offset: 0, height: 12, phase: 0 }] });
  renderer.scenery = { submerged: [weed(27), weed(49)] };
  const fish = { id: 4, status: 'hooked', x: 35, y: 0, species: 'carp', depth: .34, weight: 1, angle: 1.6 };
  renderer.drawWaterLife([], fish, view);
  const singleFight = paints.slice();
  const plant = '#285b41';
  const behind = singleFight.indexOf(plant), inFront = singleFight.lastIndexOf(plant);
  assert.ok(behind >= 0 && inFront > behind + 1);
  assert.ok(singleFight.slice(behind + 1, inFront).length > 15);
  assert.equal(inFront, singleFight.length - 1);

  paints.length = 0;
  renderer.drawWaterLife([{ ...fish, status: 'free' }, { ...fish, id: 5, x: 41, status: 'free' }], fish, view);
  assert.deepEqual(paints, singleFight);

  paints.length = 0;
  renderer.drawWaterLife([{ ...fish, status: 'free' }], null, view);
  assert.deepEqual(paints, singleFight);
});
