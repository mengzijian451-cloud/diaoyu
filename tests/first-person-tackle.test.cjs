const assert = require('node:assert/strict');
const { test } = require('node:test');

require('../first-person-tackle.js');

const { draw, drawSubsurfaceLine, drawBaitCloud } = globalThis.FishingFirstPersonTackle;
const player = { x: 180, y: 320, walkSpeed: 0, braceLevel: 0 };
const width = 1200;
const height = 720;

function viewAt(yaw, pitch, eyeZ = 44, viewport = {}) {
  const frameWidth = viewport.width ?? width;
  const frameHeight = viewport.height ?? height;
  const camera = {
    ...player, z: eyeZ, yaw, pitch, cx: frameWidth / 2, cy: frameHeight / 2, focal: 630,
    forwardX: Math.cos(yaw), forwardY: Math.sin(yaw), cosPitch: Math.cos(pitch), sinPitch: Math.sin(pitch),
  };
  return {
    width: frameWidth, height: frameHeight, camera, time: 1, reducedMotion: true,
    project(x, y, z) {
      const dx = x - camera.x;
      const dy = y - camera.y;
      const dz = z - camera.z;
      const forward = dx * camera.forwardX + dy * camera.forwardY;
      const depth = forward * camera.cosPitch + dz * camera.sinPitch;
      if (depth < 6) return null;
      const across = dy * camera.forwardX - dx * camera.forwardY;
      const up = dz * camera.cosPitch - forward * camera.sinPitch;
      return { x: camera.cx + across / depth * camera.focal, y: camera.cy - up / depth * camera.focal, depth };
    },
  };
}

function strokesInFrame(state, view, render = draw) {
  const strokes = [];
  const clipStack = [];
  let clippedAbove = false;
  let path;
  const context = new Proxy({
    globalAlpha: 1,
    save() { clipStack.push(clippedAbove); },
    restore() { clippedAbove = clipStack.pop(); },
    markAboveWaterline() { clippedAbove = true; },
    beginPath() { path = []; },
    moveTo(x, y) { path.push({ x, y }); },
    lineTo(x, y) { path.push({ x, y }); },
    createLinearGradient() { return { addColorStop() {} }; },
    stroke() { strokes.push({ color: this.strokeStyle, path, ...(clippedAbove ? { clippedAbove } : {}) }); },
  }, {
    get(target, key) { return target[key] ?? (() => {}); },
  });
  render(context, state, view);
  return strokes;
}

function lineInFrame(state, view) {
  return strokesInFrame(state, view).find(stroke => stroke.color === (view.submerged ? '#c6eee1ad' : '#eee8c9d9'))?.path;
}

function readyState(yaw) {
  return {
    phase: 'ready', player, line: {},
    rod: { yaw, tip: { x: player.x + 78 * Math.cos(yaw), y: player.y + 78 * Math.sin(yaw), z: 38 } },
  };
}

test('空手时画面没有钓线，拿出钓组后才显示垂线和空钩', () => {
  const ready = readyState(0);
  const view = viewAt(0, -.2);
  const empty = { ...ready, player: { ...ready.player, equipped: false }, baited: false };
  const holding = { ...empty, player: { ...empty.player, equipped: true } };
  assert.equal(lineInFrame(empty, view), undefined);
  assert.ok(lineInFrame(holding, view).length > 2);
});

test('备钓时竿梢和垂下的短线随人物左右转头，俯视时线头仍在画面内', () => {
  const first = lineInFrame(readyState(0), viewAt(0, -.2));
  const newYaw = 1.76;
  const turned = lineInFrame(readyState(newYaw), viewAt(newYaw, -.2));
  assert.ok(first.length > 2 && turned.length === first.length);
  assert.ok(Math.abs(first[0].x - turned[0].x) < 0.01);
  assert.ok(Math.abs(first[0].y - turned[0].y) < 0.01);
  assert.ok(turned.at(-1).y > turned[0].y + 20);
  const steep = lineInFrame(readyState(newYaw), viewAt(newYaw, -1.10));
  assert.ok(steep[0].y > 0 && steep[0].y < height);
});

test('高张力钓线只在钓点之间微振，端点、低动态画面与固定三岸对照保持原位', () => {
  const view = { ...viewAt(0, -.29), showGuide: false, reducedMotion: false };
  const fish = { x: 384, y: 354, depth: .28, weight: 1.36, angle: 0, mode: 'run' };
  const waterPoint = { x: 348, y: 351, z: 0 };
  const high = { ...readyState(0), mode: 'pond', phase: 'fight', elapsed: 6, fish, line: { ratio: .98, waterPoint } };
  const still = lineInFrame(high, { ...view, reducedMotion: true });
  const tensed = lineInFrame(high, view);
  assert.ok(tensed.length > still.length);
  assert.deepEqual(tensed[0], still[0]);
  assert.deepEqual(tensed.at(-1), still.at(-1));
  assert.deepEqual(still, tensed.filter(point => still.some(anchor => anchor.x === point.x && anchor.y === point.y)));
  assert.notDeepEqual(tensed, lineInFrame(high, { ...view, time: view.time + .043 }));

  const relaxed = { ...high, line: { ...high.line, ratio: .68 } };
  assert.deepEqual(lineInFrame(relaxed, view), lineInFrame(relaxed, { ...view, time: 7 }));
  const comparison = { ...high, mode: 'comparison', comparison: {} };
  assert.deepEqual(lineInFrame(comparison, view), lineInFrame(comparison, { ...view, time: 7 }));
  assert.deepEqual(lineInFrame(comparison, view), lineInFrame(comparison, { ...view, reducedMotion: true }));
});

test('抛竿开始时同一条线保留手持姿态，浮漂落水后保持世界位置', () => {
  const ready = readyState(0);
  const view = viewAt(0, -.2);
  const heldTip = ready.rod.tip;
  const launchTip = { x: 255, y: 335, z: 54 };
  const cast = { ...ready, phase: 'casting', rod: { ...ready.rod, tip: launchTip },
    castMotion: { from: launchTip, heldTip, to: { x: 327, y: 364 }, progress: 0 } };
  assert.deepEqual(lineInFrame(cast, view), lineInFrame(ready, view));

  const bobber = { x: 330, y: 345, signal: 0 };
  const waiting = { ...ready, phase: 'waiting', bobber };
  for (const direction of [0, 0.36]) {
    const angle = viewAt(direction, -.2);
    const expected = angle.project(bobber.x, bobber.y, 0.36);
    const endpoint = lineInFrame(waiting, angle).at(-1);
    assert.ok(Math.abs(endpoint.x - expected.x) < 0.01);
    assert.ok(Math.abs(endpoint.y - expected.y) < 0.01);
  }
});

test('自由抛投的漂、子线和竿梢连续，落水时漂尾与水面使用同一位置', () => {
  require('../cast-flight.js');
  const ready = { ...readyState(0), mode: 'pond' };
  const view = viewAt(0, -.2);
  const heldTip = ready.rod.tip;
  const to = { x: 333, y: 359 };
  const casting = {
    ...ready, phase: 'casting',
    castMotion: {
      flight: {}, heldTip, to, stage: 'load', progress: 0, flightProgress: 0,
      point: FishingCastFlight.readyPoint(heldTip),
    },
  };
  assert.deepEqual(lineInFrame(casting, view), lineInFrame(ready, view));
  const readyFloat = strokesInFrame(ready, view).find(stroke => stroke.color === '#f68d44');
  assert.ok(readyFloat);
  assert.deepEqual(strokesInFrame(casting, view).find(stroke => stroke.color === '#f68d44'), readyFloat);

  const inFlight = {
    ...casting, rod: { ...casting.rod, tip: { x: 257, y: 325, z: 62 } },
    castMotion: {
      ...casting.castMotion, stage: 'flight', progress: .58, flightProgress: .41,
      point: { x: 301, y: 339, z: 30, velocity: { x: 74, y: 79, z: 12 } },
    },
  };
  const movingView = { ...view, reducedMotion: false };
  const rigLine = lineInFrame(inFlight, movingView);
  const floatTop = strokesInFrame(inFlight, movingView).find(stroke => stroke.color === '#f68d44').path.at(-1);
  const { point } = inFlight.castMotion;
  const float = view.project(point.x, point.y, point.z);
  const tip = inFlight.rod.tip;
  const tipProjection = view.project(tip.x, tip.y, tip.z);
  assert.deepEqual(rigLine[0], { x: tipProjection.x, y: tipProjection.y });
  assert.ok(floatTop.x < float.x - 6 && floatTop.y < float.y - 6);
  assert.ok(rigLine.at(-1).x > float.x && rigLine.at(-1).y > float.y);

  const lastFlight = {
    ...inFlight, castMotion: { ...inFlight.castMotion, progress: 1, flightProgress: 1, point: { ...to, z: 0 } },
  };
  const landed = {
    ...inFlight, phase: 'waiting', castMotion: null, elapsed: 1,
    bobber: { ...to, landedAt: 1, immersion: 0, landingForce: .18 },
  };
  assert.deepEqual(strokesInFrame(lastFlight, view).find(stroke => stroke.color === '#f68d44'),
    strokesInFrame(landed, view).find(stroke => stroke.color === '#f68d44'));
  const before = lineInFrame(lastFlight, view).at(-1);
  const after = lineInFrame(landed, view).at(-1);
  assert.ok(Math.hypot(before.x - after.x, before.y - after.y) < .25);
});

test('自由抛投落水时画面先承接绷直的空中线，再随时间显出实际松线', () => {
  const view = viewAt(0, -.2);
  const landed = {
    ...readyState(0), phase: 'waiting', elapsed: 1,
    line: { slackLength: 40 }, bobber: { x: 330, y: 345, landedAt: 1, immersion: 0, landingForce: .21 },
  };
  const first = lineInFrame(landed, view);
  const settling = lineInFrame({ ...landed, elapsed: 1.16 }, view);
  const settled = lineInFrame({ ...landed, elapsed: 1.32 }, view);
  const legacy = lineInFrame({ ...landed, bobber: { ...landed.bobber, landingForce: undefined } }, view);
  const withoutSlack = lineInFrame({ ...landed, line: { slackLength: 0 } }, view);
  assert.deepEqual(first, withoutSlack);
  assert.ok(first[4].y < settling[4].y && settling[4].y < settled[4].y);
  assert.deepEqual(settled, legacy);
});

test('试口使漂尾倾斜并沉掉部分色带，实口完整没入且水下钓线接续水面线头', () => {
  const view = viewAt(0, -.20);
  const bobber = { x: 330, y: 345, landedAt: 0, hookDepth: .48, immersion: 0, lineTautness: .16 };
  const waiting = { ...readyState(0), phase: 'waiting', bobber, elapsed: 2 };
  const tap = { ...waiting, bite: 'tap', bobber: { ...bobber, immersion: .41, tiltY: .35 } };
  const take = { ...tap, phase: 'bite', bite: 'take', bobber: { ...tap.bobber, immersion: 1.08, lineTautness: 1 } };
  const orangeTip = '#f68d44';
  const creamStripe = '#e5d9a8';
  const restView = strokesInFrame(waiting, view);
  const tapView = strokesInFrame(tap, view);
  const takeView = strokesInFrame(take, view);
  const restTip = restView.find(stroke => stroke.color === orangeTip)?.path.at(-1);
  const tapTip = tapView.find(stroke => stroke.color === orangeTip)?.path.at(-1);
  assert.ok(restTip && tapTip && tapTip.x > restTip.x + 3 && tapTip.y > restTip.y + 8);
  assert.ok(restView.some(stroke => stroke.color === creamStripe));
  assert.ok(!tapView.some(stroke => stroke.color === creamStripe));
  assert.ok(!takeView.some(stroke => stroke.color === orangeTip));

  const below = strokesInFrame(take, view, drawSubsurfaceLine);
  assert.ok(below.some(stroke => stroke.color === orangeTip));
  const underwaterLine = below.find(stroke => stroke.color?.startsWith('rgba(196,225,212,')).path;
  const entry = lineInFrame(take, view).at(-1);
  assert.ok(Math.hypot(entry.x - underwaterLine[0].x, entry.y - underwaterLine[0].y) < .01);
  assert.ok(lineInFrame(waiting, view)[6].y > lineInFrame(take, view)[6].y + 10);
});

test('自然漂的沉、升露出不同色带，只有移动才在实际水线后产生尾纹', () => {
  const view = { ...viewAt(0, -.20), reducedMotion: false };
  const wet = { x: 330, y: 345, immersion: 0, tiltY: .2, landedAt: 1, landingForce: .3, hookDepth: .5 };
  const state = { ...readyState(0), mode: 'pond', phase: 'waiting', elapsed: 2.2, bobber: wet };
  const rendering = (extra, camera = view) => strokesInFrame({ ...state, bobber: { ...wet, ...extra } }, camera);
  const wake = strokes => strokes.filter(stroke => stroke.color?.startsWith('rgba(222,244,223,'));
  const quiet = rendering({});
  assert.equal(wake(quiet).length, 0);
  assert.equal(quiet.some(stroke => stroke.color?.startsWith('rgba(230,245,222,')), false);
  assert.equal(quiet.some(stroke => stroke.color === '#785842' && stroke.path.length === 2), true);
  const lifted = rendering({ immersion: -.35 });
  assert.equal(lifted.some(stroke => stroke.color === '#394148' && stroke.path.length === 2), true);
  const dipped = rendering({ immersion: 1.06, driftX: 1.4 });
  assert.equal(dipped.some(stroke => stroke.color === '#f68d44'), false);
  assert.equal(wake(dipped).length, 0);

  const current = wake(rendering({ immersion: .25, driftY: 2.5 }));
  assert.equal(current.length, 2);
  assert.ok(current.every(stroke => stroke.path[0].x > stroke.path.at(-1).x));
  const dryView = { ...view, world: { sample: () => ({ wet: false }) } };
  assert.equal(wake(rendering({ immersion: .25, driftY: 2.5 }, dryView)).length, 0);
});

test('自然漂的短水纹留在触水点，漂继续移动和转头时也不会把它带走', () => {
  const view = { ...viewAt(0, -.20), reducedMotion: false };
  const pulse = { at: 3, x: 330, y: 345, strength: .65, kind: 'tap' };
  const state = { ...readyState(0), mode: 'pond', phase: 'waiting', elapsed: 3.1,
    bobber: { x: 329, y: 347, hookDepth: .50, immersion: .3, surfacePulse: pulse } };
  const crest = (frame, camera = view) => strokesInFrame(frame, camera)
    .find(stroke => stroke.color?.startsWith('rgba(229,245,226,'));
  const first = crest(state);
  assert.ok(first?.path.length >= 12);
  const drifted = { ...state, bobber: { ...state.bobber, x: 343, y: 376 } };
  assert.deepEqual(crest(drifted), first);
  const rotated = { ...viewAt(.22, -.20), reducedMotion: false };
  assert.ok(crest(drifted, rotated).path.every(point => point.x < first.path[0].x - 40));
  assert.equal(crest({ ...state, elapsed: 3.35 }), undefined);
  const allDry = { ...view, world: { sample: () => ({ wet: false }) } };
  assert.equal(crest(state, allDry)?.path.length ?? 0, 0);
});

test('刚落水时钩饵按实际浅深度绘制，继续下沉后线头跟到新深度', () => {
  const view = viewAt(0, -.20);
  const bobber = { x: 330, y: 345, landedAt: 0, immersion: .20, tiltY: .11 };
  for (const hookDepth of [0, .035, .48]) {
    const waiting = { ...readyState(0), phase: 'waiting', elapsed: .1, bobber: { ...bobber, hookDepth } };
    const strokes = strokesInFrame(waiting, view, drawSubsurfaceLine);
    const line = strokes.find(stroke => stroke.color?.startsWith('rgba(196,225,212,')).path;
    const point = view.project(bobber.x, bobber.y, -hookDepth * 23);
    assert.ok(Math.hypot(line.at(-1).x - point.x, line.at(-1).y - point.y) < .01);
    assert.equal(line.length, hookDepth < .1 ? 2 : 3);
  }
});

test('漂和钩的水平位置不同时，水下线及实饵跟到同一个钩点', () => {
  const view = viewAt(0, -.22);
  const bobber = { x: 280, y: 335, hookX: 288, hookY: 349, hookDepth: .58, immersion: .4 };
  const state = { ...readyState(0), phase: 'waiting', elapsed: 2, bobber };
  const rendered = strokesInFrame(state, view, drawSubsurfaceLine);
  const line = rendered.find(stroke => stroke.color?.startsWith('rgba(196,225,212,')).path;
  const hook = view.project(bobber.hookX, bobber.hookY, -bobber.hookDepth * 23);
  assert.deepEqual(line.at(-1), { x: hook.x, y: hook.y });
  assert.ok(rendered.some(stroke => stroke.color?.startsWith('rgba(173,192,175,')));
  const blocked = strokesInFrame(state, { ...view, submerged: true, occluded: () => true }, drawSubsurfaceLine);
  assert.ok(!blocked.some(stroke => stroke.color?.startsWith('rgba(173,192,175,')));
});

test('自然鱼含住饵时水下线连到实际鱼嘴，吐掉后回到自由钩点', () => {
  const view = { ...viewAt(0, -.22), submerged: true };
  const mouth = { x: 284, y: 353, z: -8.25 };
  const bobber = { x: 280, y: 335, hookX: 288, hookY: 349, hookDepth: .58, immersion: .4, biteAction: { mouth } };
  const held = { ...readyState(0), mode: 'pond', phase: 'bite', elapsed: 2, bobber };
  const released = { ...held, phase: 'waiting', bobber: { ...bobber, biteAction: null } };
  const belowLineEnd = state => strokesInFrame(state, view, drawSubsurfaceLine)
    .find(stroke => stroke.color?.startsWith('rgba(196,225,212,')).path.at(-1);
  const projected = (x, y, z) => {
    const { x: screenX, y: screenY } = view.project(x, y, z);
    return { x: screenX, y: screenY };
  };
  assert.deepEqual(belowLineEnd(held), projected(mouth.x, mouth.y, mouth.z));
  assert.deepEqual(belowLineEnd(released), projected(bobber.hookX, bobber.hookY, -23 * bobber.hookDepth));
  assert.deepEqual(belowLineEnd({ ...held, comparison: {} }), belowLineEnd(released));
});

test('自然中钩首帧沿用漂目和出水线，随后浮漂留在移动的钓线上', () => {
  const view = viewAt(0, -.21);
  const mouth = { x: 341, y: 351, z: -7.8 };
  const bobber = { x: 334, y: 347, tiltX: -.13, tiltY: .21, immersion: -.32, biteAction: { mouth } };
  const hookSet = { phase: 'loaded', tipTravelM: .33, loadN: 9.6 };
  const biting = { ...readyState(0), mode: 'pond', phase: 'bite', elapsed: 4, hookSet, bobber,
    line: { length: 113, slackLength: 4.2 } };
  const fighting = { ...biting, phase: 'fight', line: { ...biting.line, slackLength: 8 },
    hookSet: { ...hookSet, phase: 'set', seatedAt: 4, seatSlackM: 4.2 / 25 },
    events: [{ type: 'hook', time: 4 }], fish: { x: mouth.x, y: mouth.y, depth: -mouth.z / 23 } };
  const stem = (state, render = draw) => strokesInFrame(state, view, render).find(stroke => stroke.color === '#f68d44')?.path;
  const rope = state => lineInFrame(state, view);
  const underwater = state => strokesInFrame(state, view, drawSubsurfaceLine)
    .find(stroke => stroke.color?.startsWith('rgba(196,225,212,'))?.path;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  assert.ok(distance(stem(biting).at(-1), stem(fighting).at(-1)) < .01);
  assert.ok(distance(rope(biting).at(-1), rope(fighting).at(-1)) < .01);
  assert.ok(distance(underwater(biting).at(-1), underwater(fighting).at(-1)) < .01);

  const swimming = { ...fighting, elapsed: 4.57, fish: { ...fighting.fish, x: 355, y: 378, depth: .25 }, hookSet: null };
  const dragged = stem(swimming) ?? stem(swimming, drawSubsurfaceLine);
  assert.ok(dragged && dragged.at(-1).x > stem(fighting).at(-1).x + 25);
  assert.ok(distance(underwater(swimming).at(-1), view.project(355, 378, -.25 * 23)) < .01);
  assert.equal(stem({ ...swimming, phase: 'lost' }), undefined);
});

test('受力交接时主线经过模拟器发布的同一个浮漂眼，子线继续接鱼嘴', () => {
  const view = viewAt(0, -.21);
  const guide = { x: 328, y: 367, z: 3.6 };
  const mouth = { x: 346, y: 351, z: -8.28 };
  const state = { ...readyState(0), mode: 'pond', phase: 'fight', elapsed: 4.08,
    line: { length: 115, slackLength: 4 }, hookSet: { seatedAt: 4, floatGuide: guide },
    fish: { x: mouth.x, y: mouth.y, depth: .36 },
    bobber: { x: 331, y: 350, immersion: -.18, biteAction: { mouth } } };
  const projectedGuide = view.project(guide.x, guide.y, guide.z);
  assert.ok(lineInFrame(state, view).some(point => Math.hypot(point.x - projectedGuide.x, point.y - projectedGuide.y) < .01));
  const water = strokesInFrame(state, view, drawSubsurfaceLine)
    .find(stroke => stroke.color?.startsWith('rgba(196,225,212,')).path;
  const projectedMouth = view.project(mouth.x, mouth.y, mouth.z);
  assert.deepEqual(water.at(-1), { x: projectedMouth.x, y: projectedMouth.y });

  const spacing = 17;
  const tip = state.rod.tip;
  const amount = spacing / Math.hypot(tip.x - mouth.x, tip.y - mouth.y, tip.z - mouth.z);
  const lastGuide = { x: mouth.x + (tip.x - mouth.x) * amount, y: mouth.y + (tip.y - mouth.y) * amount,
    z: mouth.z + (tip.z - mouth.z) * amount };
  const mount = { spacing };
  const tipBand = frame => strokesInFrame(frame, view).find(stroke => stroke.color === '#f68d44').path.at(-1);
  const guided = tipBand({ ...state, elapsed: 4.2, hookSet: { seatedAt: 4, floatGuide: lastGuide, mount } });
  const released = tipBand({ ...state, elapsed: 4.20001, hookSet: { seatedAt: 4, mount } });
  assert.ok(Math.hypot(guided.x - released.x, guided.y - released.y) < .01);
});

test('刺鱼手势在竿梢走线时开始，钩定当帧竿柄保持连续', () => {
  const view = viewAt(0, -.22);
  const shaft = frame => strokesInFrame(frame, view).find(stroke => stroke.color === '#eedaafbb').path;
  const rest = { ...readyState(0), mode: 'pond', phase: 'bite', elapsed: 3 };
  const stroke = { ...rest, hookSet: { phase: 'slack', tipTravelM: .31, loadN: 0 } };
  const loaded = { ...stroke, hookSet: { ...stroke.hookSet, phase: 'loaded', tipTravelM: .43, loadN: 12 } };
  const seated = { ...loaded, phase: 'fight', hookSet: { ...loaded.hookSet, phase: 'set', seatedAt: 3 },
    events: [{ type: 'hook', time: 3 }], fish: { x: 340, y: 356, depth: .42 } };
  assert.ok(shaft(stroke)[0].y < shaft(rest)[0].y - 5);
  assert.ok(shaft(loaded)[0].y < shaft(stroke)[0].y - 3);
  assert.deepEqual(shaft(seated), shaft(loaded));
  assert.ok(Math.abs(shaft({ ...seated, elapsed: 3.39 })[0].y - shaft(rest)[0].y) < .01);
});

test('摘钩后还可看到同源的残余颗粒，干岸和水下遮挡不透出颗粒', () => {
  const grains = [];
  const context = { save() {}, restore() {}, beginPath() {}, fill() {},
    ellipse(x, y) { grains.push([x, y]); } };
  const view = viewAt(0, -.18);
  const packet = { id: 12, x: 249, y: 329, depth: .49, radius: 6, density: .24, age: 1.4 };
  const state = { phase: 'ready', bobber: null, baitCloud: [packet] };
  drawBaitCloud(context, state, view);
  assert.equal(grains.length, 2);
  const positions = [...grains];
  grains.length = 0;
  drawBaitCloud(context, state, { ...view, time: 9, reducedMotion: false });
  assert.deepEqual(grains, positions);
  grains.length = 0;
  drawBaitCloud(context, state, { ...view, occluded: () => true });
  drawBaitCloud(context, state, { ...view, world: { sample: () => ({ wet: false }) } });
  assert.deepEqual(grains, []);
});

test('隐藏辅助后不再画离屏浮漂标，但显示钓线与漂尾', () => {
  const view = viewAt(0, -.2);
  const state = { ...readyState(0), phase: 'waiting', elapsed: 2,
    bobber: { x: 330, y: 345, immersion: 0, landedAt: 0 } };
  const hidden = { ...view, showGuide: false };
  assert.ok(strokesInFrame(state, hidden).some(stroke => stroke.color === '#f68d44'));
  assert.ok(lineInFrame(state, hidden)?.length > 2);
  assert.ok(!strokesInFrame(state, hidden).some(stroke => stroke.color === '#233a32b5'));
  const offscreen = { ...state, bobber: { ...state.bobber, x: 220, y: 495 } };
  assert.ok(strokesInFrame(offscreen, view).some(stroke => stroke.color === '#f7e2a5'));
  assert.ok(!strokesInFrame(offscreen, hidden).some(stroke => stroke.color === '#f7e2a5'));
});

test('三岸的侧抛飞行和画面线头使用同一条贴水轨迹', () => {
  for (const module of ['world', 'tackle', 'angler', 'ecology', 'simulation']) require(`../${module}.js`);
  const ready = readyState(0);
  const view = viewAt(0, -.2);
  const motion = { from: { x: 267, y: 320, z: 27 }, to: { x: 350, y: 323 },
    heldTip: ready.rod.tip, demo: true, style: 'side', progress: 0.62 };
  const terminal = globalThis.FishingSimulation.demoFlightPoint(motion);
  assert.ok(terminal.z < 22 && terminal.y > motion.to.y);
  const casting = { ...ready, phase: 'casting', rod: { ...ready.rod, tip: motion.from }, castMotion: motion };
  const endpoint = lineInFrame(casting, view).at(-1);
  const projected = view.project(terminal.x, terminal.y, terminal.z);
  assert.ok(Math.hypot(endpoint.x - projected.x, endpoint.y - projected.y) < 0.01);
});

test('潜水时全浸没鱼线从真实竿梢到鱼，水面不需要伪造入水点', () => {
  const camera = { ...viewAt(0, -0.08, -15), afloat: true, submerged: true };
  const diver = { ...player, waterMode: 'dive', equipped: true };
  const tip = { x: 237, y: 323, z: -7 };
  const fish = { x: 301, y: 341, depth: 1.0 };
  const state = {
    phase: 'fight', player: diver, fish,
    rod: { yaw: 0, tip }, line: { waterPoint: null, contact: { x: 278, y: 329, z: -18 }, ratio: 0.6 },
  };
  const curve = lineInFrame(state, camera);
  assert.ok(curve.length > 20);
  const start = camera.project(tip.x, tip.y, tip.z);
  const finish = camera.project(fish.x, fish.y, -23);
  assert.ok(Math.hypot(curve[0].x - start.x, curve[0].y - start.y) < 0.01);
  assert.ok(Math.hypot(curve.at(-1).x - finish.x, curve.at(-1).y - finish.y) < 0.01);
  assert.equal(lineInFrame({ ...state, phase: 'ready' }, camera), undefined);
});

test('水线共视时固定线和有漂遛鱼线各接同一入水点，竿柄留在主视角', () => {
  const camera = { ...viewAt(0, -.08, -.24), afloat: true, submerged: true, sceneOwnsWetLine: true };
  const mixed = { ...camera, clipAboveWaterline: ctx => ctx.markAboveWaterline() };
  const fish = { x: 301, y: 341, depth: .65 };
  const tip = { x: 237, y: 323, z: 7 };
  const state = { ...readyState(0), phase: 'fight', elapsed: 6, fish,
    player: { ...player, waterMode: 'dive', equipped: true, swimGrip: 'fight' },
    rod: { yaw: 0, tip }, line: { length: 80, ratio: .6, slackLength: 0 } };
  const mouth = { x: fish.x, y: fish.y, z: -23 * fish.depth };
  const withFloat = { ...state, mode: 'pond', bobber: { x: 279, y: 335, immersion: .31, biteAction: { mouth } },
    hookSet: { seatedAt: 5.3, mount: { spacing: 20 } } };
  const lineOf = (strokes, color) => strokes.find(stroke => stroke.color?.startsWith(color));
  const close = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < .01;
  for (const rig of [state, withFloat]) {
    const top = strokesInFrame(rig, mixed);
    const dry = lineOf(top, '#eee8c9d9');
    const wet = lineOf(strokesInFrame(rig, camera, drawSubsurfaceLine), 'rgba(196,225,212,');
    assert.ok(dry.clippedAbove);
    assert.equal(lineOf(top, '#172824').clippedAbove, undefined);
    assert.ok(close(dry.path[0], camera.project(tip.x, tip.y, tip.z)));
    assert.ok(close(dry.path.at(-1), wet.path[0]));
    assert.ok(close(wet.path.at(-1), camera.project(mouth.x, mouth.y, mouth.z)));

    const full = { ...rig, rod: { ...rig.rod, tip: { ...tip, z: -7 } } };
    const underwater = { ...viewAt(0, -.08, -13), afloat: true, submerged: true, sceneOwnsWetLine: true };
    assert.equal(lineInFrame(full, underwater), undefined);
    assert.ok(lineOf(strokesInFrame(full, underwater, drawSubsurfaceLine), 'rgba(196,225,212,')?.path.length > 2);
  }
});

test('同一个受力竿尖连着鱼线，快调竿的弧度更多集中在竿梢', () => {
  const view = viewAt(0, -.22);
  const tip = { x: 255, y: 334, z: 29 };
  const flex = { x: 4, y: 14, z: -15 };
  const state = { ...readyState(0), phase: 'fight', elapsed: 2, player: { ...player, equipped: true },
    fish: { x: 330, y: 355, depth: .44 }, rod: { yaw: 0, tip, flex, action: .42 }, line: { ratio: .61, slackLength: 0 } };
  const shaft = current => strokesInFrame(current, view).find(stroke => stroke.color === '#eedaafbb').path;
  const soft = shaft(state);
  const fast = shaft({ ...state, rod: { ...state.rod, action: .74 } });
  const screenTip = view.project(tip.x, tip.y, tip.z);
  const ropeHead = lineInFrame(state, view)[0];
  assert.ok(Math.hypot(soft.at(-1).x - screenTip.x, soft.at(-1).y - screenTip.y) < 1);
  assert.ok(Math.hypot(fast.at(-1).x - screenTip.x, fast.at(-1).y - screenTip.y) < 1);
  assert.ok(Math.hypot(ropeHead.x - screenTip.x, ropeHead.y - screenTip.y) < .01);
  assert.ok(soft[18].x > fast[18].x + 5 && soft[18].y > fast[18].y + 5);
  assert.ok(Math.hypot(soft[0].x - fast[0].x, soft[0].y - fast[0].y) < .01);
});

test('实际多出来的钓线越长越下垂，擦线处仍经过固定折点', () => {
  const view = viewAt(0, -.25);
  const contact = { x: 310, y: 350, z: 20, kind: 'reed' };
  const tip = { x: 240, y: 319, z: 35 };
  const state = { ...readyState(0), phase: 'fight', player: { ...player, equipped: true },
    fish: { x: 360, y: 374, depth: .42, air: 9 }, rod: { yaw: 0, tip }, line: { contact, ratio: .18 } };
  const route = slackLength => lineInFrame({ ...state, line: { ...state.line, slackLength } }, view);
  const taut = route(0);
  const normal = route(3);
  const slack = route(9);
  const pinned = view.project(contact.x, contact.y, contact.z);
  assert.ok(normal[6].y > taut[6].y + 10);
  assert.ok(slack[6].y > normal[6].y + 10);
  for (const path of [taut, normal, slack]) {
    assert.ok(path.some(point => Math.hypot(point.x - pinned.x, point.y - pinned.y) < .01));
    assert.deepEqual(path[0], taut[0]);
  }
});

test('受力反光贴着真实擦线折点，松线和遮挡时消失', () => {
  const wetGround = { sample: () => ({ wet: true, depth: 1 }) };
  const view = { ...viewAt(0, -.25), world: wetGround };
  const contact = { x: 310, y: 350, z: 5, kind: 'reed', pressureN: 24, slideMps: .32 };
  const tip = { x: 240, y: 319, z: 35 };
  const state = { ...readyState(0), phase: 'fight', player: { ...player, equipped: true },
    fish: { x: 360, y: 374, depth: .42 }, rod: { yaw: 0, tip }, line: { contact, ratio: .38 } };
  const reflection = (frame, camera, render) => strokesInFrame(frame, camera, render)
    .find(stroke => stroke.color.startsWith('rgba(194,222,177,'));
  const pinned = view.project(contact.x, contact.y, contact.z);
  const glint = reflection(state, view);
  assert.ok(glint.path.some(point => Math.hypot(point.x - pinned.x, point.y - pinned.y) < .01));
  assert.ok(glint.path.every(point => Math.hypot(point.x - pinned.x, point.y - pinned.y) < 11));
  assert.equal(reflection({ ...state, line: { contact: { ...contact, pressureN: 0 } } }, view), undefined);
  assert.equal(reflection(state, { ...view, occluded: () => true }), undefined);
  const submerged = { ...state, line: { contact: { ...contact, z: -5 }, ratio: .38 } };
  assert.equal(reflection(submerged, view), undefined);
  assert.ok(reflection(submerged, view, drawSubsurfaceLine));
  assert.equal(reflection(submerged, { ...view, world: { sample: () => ({ wet: true, depth: .1 }) } }, drawSubsurfaceLine), undefined);
});

test('浮面持竿时竿柄和右手连在一起，压在水下的竿梢仍按折射定位', () => {
  const angle = viewAt(0, -0.26, 4.2);
  const tackleVisual = {};
  const view = {
    ...angle, afloat: true, tackleVisual,
    projectHeld: angle.project,
    project(x, y, z) { return angle.project(x, y, z >= 0 ? z : z * 0.17); },
  };
  const tip = { x: 256, y: 333, z: -7 };
  const state = { ...readyState(0), phase: 'waiting',
    player: { ...player, equipped: true, swimGrip: 'held', waterMode: 'swim' },
    rod: { tip, yaw: 0.1 }, bobber: { x: 301, y: 345 } };
  const shaft = strokesInFrame(state, view).find(stroke => stroke.color === '#eedaafbb').path;
  const { u, v } = tackleVisual.heldGrip;
  const screen = view.project(tip.x, tip.y, tip.z);
  assert.ok(Math.hypot(shaft[0].x - u * width, shaft[0].y - v * height) < 7);
  assert.ok(Math.hypot(shaft.at(-1).x - screen.x, shaft.at(-1).y - screen.y) < 3);
});

test('竖屏持竿从涉水转游泳、再踩到底时握把渐变，竿尖仍跟真实钓线连接', () => {
  const visual = {};
  const viewport = { width: 390, height: 844 };
  const render = (frame, afloat) => {
    const cameraView = viewAt(0, -.19, 5, viewport);
    const view = { ...cameraView, time: frame / 60, reducedMotion: false, projectHeld: cameraView.project,
      afloat, tackleVisual: visual };
    const state = { ...readyState(0), phase: 'waiting', elapsed: view.time,
      player: { ...player, equipped: true, waterMode: afloat ? 'swim' : 'wade', swimGrip: 'held' },
      bobber: { x: 301, y: 324 } };
    const strokes = strokesInFrame(state, view);
    const shaft = strokes.find(stroke => stroke.color === '#eedaafbb').path;
    const line = strokes.find(stroke => stroke.color === '#eee8c9d9').path;
    assert.ok(Math.hypot(shaft[0].x - visual.heldGrip.u * view.width, shaft[0].y - visual.heldGrip.v * view.height) < 7);
    assert.ok(Math.hypot(shaft.at(-1).x - line[0].x, shaft.at(-1).y - line[0].y) < 2);
    return visual.heldGrip.v * view.height;
  };
  const standing = render(0, false);
  const floating = Array.from({ length: 48 }, (_, frame) => render(frame + 1, true));
  const climbing = Array.from({ length: 48 }, (_, frame) => render(frame + 49, false));
  assert.ok(floating[0] - standing > 0 && floating[0] - standing < 15);
  assert.ok(Math.abs(floating.at(-1) - viewport.height * .91) < .01);
  assert.ok(floating.at(-1) - climbing[0] > 0 && floating.at(-1) - climbing[0] < 15);
  assert.ok(Math.abs(climbing.at(-1) - standing) < .01);
  const afterSlowFrame = render(120, true);
  assert.ok(afterSlowFrame - standing > 0 && afterSlowFrame - standing < 32);
});

function paddleAnchors(state, view) {
  const anchors = new Map();
  let wrist, side;
  const context = new Proxy({
    translate(x, y) { wrist = { x, y }; },
    scale(x) { side = Math.sign(x); },
    createLinearGradient() { return { addColorStop() {} }; },
    stroke() { if (this.strokeStyle === '#393d32') anchors.set(side, wrist); },
  }, { get(target, key) { return target[key] ?? (() => {}); } });
  draw(context, state, view);
  return anchors;
}

test('泳手经过眼前水线不会跳，潜水扶水方向随升降且持竿时只划左手', () => {
  const viewport = { width: 390, height: 844 };
  const render = (eyeZ, speed = 0, equipped = false) => {
    const cameraView = viewAt(0, -.19, eyeZ, viewport);
    const view = { ...cameraView, reducedMotion: false, swimEffort: 1, swimStroke: .13,
      afloat: true, submerged: eyeZ < 0 };
    const state = { ...readyState(0), phase: 'waiting', player: {
      ...player, equipped, swimGrip: equipped ? 'held' : 'free', waterMode: 'dive', swimVZ: speed,
    } };
    return paddleAnchors(state, view);
  };
  const surface = render(.01);
  const submerged = render(-.01);
  assert.equal(surface.size, 2);
  assert.equal(submerged.size, 2);
  for (const side of [-1, 1]) {
    assert.ok(Math.hypot(surface.get(side).x - submerged.get(side).x, surface.get(side).y - submerged.get(side).y) < .15);
  }
  assert.ok(render(-10, .85).get(-1).y < render(-10, -.85).get(-1).y - 4);
  assert.deepEqual([...render(1, .2, true).keys()], [-1]);
});

test('水中松竿时右手先从原握把打开，再并入双手划水', () => {
  const cameraView = viewAt(0, -.19, 4, { width: 390, height: 844 });
  const { width, height } = cameraView;
  const tackleVisual = {};
  const view = { ...cameraView, time: 3.5, reducedMotion: false, swimEffort: 1, swimStroke: .13, afloat: true, tackleVisual };
  const held = { ...readyState(0), elapsed: 3.5,
    player: { ...player, equipped: true, swimGrip: 'held', waterMode: 'swim' } };
  assert.deepEqual([...paddleAnchors(held, view).keys()], [-1]);
  const { u, v } = tackleVisual.heldGrip;
  const released = { ...held, player: { ...held.player, equipped: false, swimGrip: 'free' },
    droppedRod: { x: player.x + 9, y: player.y + 4, z: 2, tip: held.rod.tip, releasedAt: held.elapsed } };
  const open = paddleAnchors(released, view);
  assert.ok(Math.hypot(open.get(1).x - u * width, open.get(1).y - v * height) < .01);
  const settled = paddleAnchors({ ...released, elapsed: 3.8 }, { ...view, time: 3.8 });
  const free = paddleAnchors({ ...released, droppedRod: null }, { ...view, time: 3.8 });
  assert.deepEqual(settled, free);
});

test('悬起轻鱼时线跟随仰起的鱼嘴，网接住后鱼卧在篮内', () => {
  require('../fish-mesh.js');
  const mesh = globalThis.FishingFishMesh;
  const view = { ...viewAt(0, -.28), reducedMotion: false, time: 1.28 };
  const fish = { id: 5, x: 233, y: 324, angle: 1.1, air: 14, depth: 0, weight: 0.28, species: 'crucian', hanging: true };
  const state = { ...readyState(0), fish, elapsed: 7, phase: 'fight', line: { ratio: 0.51 } };
  const hook = mesh.mouth(fish, fish.air, mesh.hangingPose(fish, view));
  const mouth = view.project(hook.x, hook.y, hook.z);
  const line = lineInFrame(state, view);
  assert.ok(hook.z > fish.air + 2.5);
  assert.ok(Math.hypot(line.at(-1).x - mouth.x, line.at(-1).y - mouth.y) < .01);
  assert.equal(strokesInFrame(state, view, drawSubsurfaceLine).length, 0);

  const landed = { ...state, phase: 'caught', elapsed: 7.25,
    netFinish: { kind: 'air', x: 232, y: 322, z: 13, yaw: 0.12, endedAt: 7, outcome: 'caught' } };
  const realDraw = mesh.draw;
  const drawings = [];
  mesh.draw = (context, fish, current, pose) => { drawings.push({ fish, pose }); return realDraw(context, fish, current, pose); };
  try {
    const landedLine = lineInFrame(landed, view);
    assert.equal(drawings.length, 1);
    const settled = drawings[0];
    assert.ok(settled.pose.pitch < 0.1 && settled.pose.z > 10);
    const heldHook = mesh.mouth(settled.fish, settled.pose.z, settled.pose);
    const heldMouth = view.project(heldHook.x, heldHook.y, heldHook.z);
    assert.ok(Math.hypot(landedLine.at(-1).x - heldMouth.x, landedLine.at(-1).y - heldMouth.y) < .01);
  } finally {
    mesh.draw = realDraw;
  }
});

test('自然抄网按网口倾角分开水上和水下网沿', () => {
  const state = { ...readyState(0), mode: 'pond', phase: 'fight', elapsed: 7,
    fish: { x: 244, y: 322, weight: .6, species: 'carp', angle: .17, depth: .4 },
    netMotion: { kind: 'water', x: 244, y: 320, z: -7, yaw: 0, tilt: .2, radiusX: 16, radiusY: 12, progress: .58, stage: 'dip' } };
  const view = viewAt(0, -.30);
  const rim = (state, submerged) => strokesInFrame(state, view, submerged ? drawSubsurfaceLine : draw)
    .find(stroke => stroke.path.length && stroke.color === (submerged ? '#87a798' : '#c4ae80'));
  assert.ok(rim(state, true));
  assert.equal(rim(state, false), undefined);
  const shiftedWater = { ...view, surfaceView: view, project(x, y, z) {
    const point = view.project(x, y, z);
    return point && { ...point, x: point.x + (z < .04 ? 31 : 0) };
  } };
  const wetStrokes = strokesInFrame(state, shiftedWater, drawSubsurfaceLine);
  const ahead = -state.netMotion.radiusX * .92;
  const junction = shiftedWater.project(state.netMotion.x + ahead, state.netMotion.y - state.netMotion.radiusY * .39,
    state.netMotion.z + ahead * state.netMotion.tilt);
  assert.ok(wetStrokes.some(stroke => stroke.color === '#86a998' && stroke.path.some(point => point
    && Math.hypot(point.x - junction.x, point.y - junction.y) < .01)));
  assert.ok(strokesInFrame(state, view).every(stroke => stroke.color !== '#86a998'));
  const scooping = { ...state, netMotion: { ...state.netMotion, z: .2, progress: .8, stage: 'scoop' } };
  assert.ok(rim(scooping, true));
  assert.ok(rim(scooping, false));
});

test('自然抄网从水下托鱼到收网时钓线不断开，竿梢连续回弹', () => {
  require('../fish-mesh.js');
  const mesh = globalThis.FishingFishMesh;
  const view = { ...viewAt(0, -.28), world: { sample: () => ({ wet: true, depth: 1.4 }) } };
  const fish = { id: 5, x: 245, y: 322, z: -4, depth: 4 / 23, weight: .48, species: 'crucian', angle: .8 };
  const rod = { yaw: 0, tip: { x: 257, y: 321, z: 33 }, flex: { x: -1, y: 1, z: -3 }, bend: .28 };
  const netMotion = { kind: 'water', x: 244, y: 321, z: 2, yaw: .08, tilt: .10, radiusX: 18, radiusY: 13, progress: 1,
    stage: 'secured', capture: { ...fish, at: 7, hanging: false, air: 0 } };
  const secured = { ...readyState(0), mode: 'pond', phase: 'fight', elapsed: 7.16, fish, rod, netMotion, line: { length: 110 } };
  const caught = { ...secured, phase: 'caught', netMotion: null, netFinish: { ...netMotion, endedAt: secured.elapsed,
    outcome: 'caught', releaseRod: rod }, rod: { ...rod, tip: { x: 258, y: 320, z: 36 }, flex: { x: 0, y: 0, z: 0 }, bend: 0 } };
  const fishDraw = mesh.draw;
  const pictures = [];
  mesh.draw = (context, fish, camera, pose) => { pictures.push({ fish, pose }); return fishDraw(context, fish, camera, pose); };
  try {
    assert.deepEqual(lineInFrame(secured, view), lineInFrame(caught, view));
    assert.equal(pictures.length, 0, 'the bag-held fish is still underwater');
    strokesInFrame(caught, view, drawSubsurfaceLine);
    assert.equal(pictures.length, 1);
    assert.ok(pictures[0].pose.z < 0);
    const lift = { ...caught, elapsed: 7.70 };
    const line = lineInFrame(lift, view);
    assert.equal(pictures.length, 2);
    const held = pictures[1];
    assert.ok(held.pose.z > 6);
    const mouth = mesh.mouth(held.fish, held.pose.z, held.pose);
    const endpoint = view.project(mouth.x, mouth.y, mouth.z);
    assert.ok(Math.hypot(line.at(-1).x - endpoint.x, line.at(-1).y - endpoint.y) < .01);
    const tip = view.project(lift.rod.tip.x, lift.rod.tip.y, lift.rod.tip.z);
    assert.ok(Math.hypot(line[0].x - tip.x, line[0].y - tip.y) < .01);
  } finally {
    mesh.draw = fishDraw;
  }
});

test('有固定落点的纺车轮教学也使用同一套实物网框', () => {
  const view = { ...viewAt(0, -.28), world: { sample: () => ({ wet: true, depth: 1.4 }) } };
  const state = { ...readyState(0), mode: 'pond', phase: 'fight', elapsed: 6, line: { ratio: .5 },
    netMotion: { kind: 'water', x: 244, y: 326, z: -1.2, yaw: .08, tilt: .10, radiusX: 18, radiusY: 13, progress: .72 } };
  const tutorial = { ...state, mode: 'tutorial', comparison: {} };
  assert.deepEqual(strokesInFrame(tutorial, view, drawSubsurfaceLine), strokesInFrame(state, view, drawSubsurfaceLine));
  assert.deepEqual(strokesInFrame(tutorial, view), strokesInFrame(state, view));
});

test('放流时湿手跟着原鱼的三维位置，水线分层且交回种群后不再画手持的鱼', () => {
  require('../fish-mesh.js');
  const mesh = globalThis.FishingFishMesh;
  const view = { ...viewAt(0, -.54), reducedMotion: false };
  const fish = { id: 14, x: 214, y: 322, species: 'carp', angle: -.8, weight: 1.4 };
  const motion = { mode: 'hands', point: { x: 214, y: 322, z: .02 }, target: { x: 220, y: 322, z: -2.55 },
    yaw: .43, pitch: .14, ownsFish: true, fish, swimPhase: 2.5, startedAt: 7, contactAt: 7.77 };
  const state = { ...readyState(0), mode: 'pond', phase: 'releasing', elapsed: 7.68, releaseMotion: motion };
  const original = mesh.draw;
  const body = [];
  mesh.draw = (context, actor, current, pose) => { body.push({ actor, pose }); return original(context, actor, current, pose); };
  try {
    const above = strokesInFrame(state, view);
    const wet = strokesInFrame(state, view, drawSubsurfaceLine);
    assert.ok(above.some(stroke => stroke.color === '#cfa282'));
    assert.ok(wet.some(stroke => stroke.color === '#cfa282'));
    assert.ok(above.every(stroke => stroke.color !== '#eee8c9d9'));
    assert.deepEqual(body.map(({ actor, pose }) => [actor.id, actor.x, actor.y, actor.angle, pose.z, pose.plane.wet]),
      [[14, 214, 322, .43, .02, false], [14, 214, 322, .43, .02, true]]);

    const released = { ...state, elapsed: 7.89, releaseMotion: { ...motion, ownsFish: false,
      point: { x: 232, y: 325, z: -3 } } };
    const withdrawn = strokesInFrame(released, view);
    assert.ok(withdrawn.some(stroke => stroke.color === '#cfa282'));
    strokesInFrame(released, view, drawSubsurfaceLine);
    assert.equal(body.length, 2);
  } finally {
    mesh.draw = original;
  }
});

test('用网放流时保留伸到水下的网柄和网袋，收网后不再出现网圈或竿线', () => {
  const view = viewAt(0, -.55);
  const motion = { mode: 'net', point: { x: 249, y: 323, z: -2.74 }, target: { x: 249, y: 323, z: -3.5 },
    yaw: .04, ownsFish: true, startedAt: 7, contactAt: 7.93,
    fish: { id: 11, species: 'crucian', weight: .24 } };
  const state = { ...readyState(0), mode: 'pond', phase: 'releasing', elapsed: 7.92, releaseMotion: motion };
  const above = strokesInFrame(state, view);
  const wet = strokesInFrame(state, view, drawSubsurfaceLine);
  assert.ok(above.some(stroke => stroke.color === '#c4ae80'));
  assert.ok(wet.some(stroke => stroke.color === '#7eaaa3'));
  assert.ok(wet.some(stroke => stroke.color === '#86a998'));
  const retracted = { ...state, elapsed: 8.66, releaseMotion: { ...motion, ownsFish: false } };
  assert.equal(strokesInFrame(retracted, view).length, 0);
  assert.equal(strokesInFrame(retracted, view, drawSubsurfaceLine).length, 0);
});

test('真实收线带动摇柄，泄力出线只转线杯', () => {
  const view = { ...viewAt(0, -.24), reducedMotion: false, tackleVisual: {} };
  const state = { ...readyState(0), rig: { reel: { capacity: 140 } }, elapsed: 1, line: { reelRate: -1.1, reelMode: 'retrieve' } };
  const crank = '#c6c2a8';
  const spool = '#d8dec08c';
  const start = strokesInFrame(state, view);
  const retrieve = strokesInFrame({ ...state, elapsed: 1.10 }, view);
  const drag = strokesInFrame({ ...state, elapsed: 1.20, line: { reelRate: 1.8, reelMode: 'drag' } }, view);
  assert.notDeepEqual(start.find(mark => mark.color === crank).path, retrieve.find(mark => mark.color === crank).path);
  assert.deepEqual(retrieve.find(mark => mark.color === crank).path, drag.find(mark => mark.color === crank).path);
  assert.notDeepEqual(retrieve.find(mark => mark.color === spool).path, drag.find(mark => mark.color === spool).path);
});

test('准备态手动控竿时准星标出真实水面落点，裸鼠标观察时回到画面中心', () => {
  const aim = { x: 336, y: 366, valid: true };
  const state = readyState(0);
  const view = viewAt(0.18, -.31);
  const projected = view.project(aim.x, aim.y, 0);
  const markAt = preview => strokesInFrame(state, { ...view, preview }).find(mark => mark.color === '#fce8ab').path[0];
  const manual = markAt({ ...aim, manualAim: true });
  assert.ok(Math.hypot(manual.x + 11 - projected.x, manual.y - projected.y) < 1e-6);
  const normal = markAt(aim);
  assert.equal(normal.x + 11, width / 2);
  assert.equal(normal.y, height / 2);
  const lost = strokesInFrame(state, { ...view, preview: { manualAim: true } });
  assert.ok(lost.some(mark => mark.color === '#d9dfd061'));
  assert.ok(!lost.some(mark => mark.color === '#fce8ab'));
});
