const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

const source = readFileSync(require.resolve('../touch-controls.js'), 'utf8');
const ids = [...readFileSync(require.resolve('../index.html'), 'utf8').matchAll(/id="(touch-[^"]+)"/g)];

class Surface extends EventTarget {
  constructor(id) {
    super();
    this.id = id;
    this.dataset = {};
    this.style = {};
    this.classList = { toggle() {} };
    this.attributes = new Map();
    this.captured = new Set();
  }

  setAttribute(name, value) { this.attributes.set(name, value); }
  getAttribute(name) { return this.attributes.get(name); }
  getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }; }
  hasPointerCapture(id) { return this.captured.has(id); }
  setPointerCapture(id) { this.captured.add(id); }
  releasePointerCapture(id) { this.captured.delete(id); }
}

function harness() {
  const root = new Surface('touch-controls');
  const canvas = new Surface('pond');
  canvas.getBoundingClientRect = () => ({ left: 0, width: 320 });
  const nodes = Object.fromEntries(ids.map(([, id]) => [id.slice(6), new Surface(id)]));
  root.hidden = true;
  root.closest = () => ({ dataset: {}, querySelector: () => canvas });
  root.querySelectorAll = () => Object.values(nodes);
  const window = Object.assign(new EventTarget(), { innerWidth: 320, innerHeight: 568 });
  const scope = { window, document: new EventTarget(), matchMedia: () => ({ matches: true }) };
  vm.runInNewContext(source, scope);
  const actions = [];
  const payloads = [];
  const touch = new scope.FishingTouchControls.TouchControls(root, {
    onAction: (action, payload) => { actions.push(action); payloads.push(payload); },
    options: () => ({ sensitivity: 1 }),
  });
  touch.setActive(true);
  const scene = override => touch.setScene({
    phase: 'fight', prepared: true, equipped: true, stock: 30, reeling: true, ...override,
  });
  scene();
  return { canvas, nodes, touch, scene, window, actions, payloads };
}

function pointer(node, type, id, x = 50, y = 50) {
  const event = Object.assign(new Event(type, { cancelable: true }), {
    pointerId: id, pointerType: 'touch', clientX: x, clientY: y,
  });
  node.dispatchEvent(event);
}

test('阶段变化只提供可用的触屏动作，调泄力不释放左侧摇杆', () => {
  const { nodes, touch, actions, payloads, scene } = harness();
  scene({ phase: 'ready', equipped: false, prepared: false, reeling: false });
  assert.equal(nodes.gear.hidden, false);
  assert.equal(nodes.hook.hidden, true);
  assert.equal(nodes.cast.hidden, true);
  scene({ phase: 'waiting', netReady: false, reeling: false });
  assert.equal(nodes.cast.hidden, true);
  assert.equal(nodes.stop.hidden, false);
  scene({ phase: 'bite', showStrike: false });
  assert.equal(nodes.cast.hidden, true);
  scene({ phase: 'bite' });
  assert.equal(nodes.cast.hidden, false);
  scene({ phase: 'fight', netReady: false });
  assert.equal(nodes.net.hidden, true);
  pointer(nodes.move, 'pointerdown', 1, 76);
  pointer(nodes['drag-toggle'], 'pointerdown', 2);
  pointer(nodes['drag-toggle'], 'pointerup', 2);
  pointer(nodes['drag-loose'], 'pointerdown', 3);
  pointer(nodes['drag-loose'], 'pointerup', 3);
  assert.deepEqual(actions, ['drag']);
  assert.equal(payloads[0].amount, -.05);
  assert.ok(touch.consume().moveX > .5);
  scene({ phase: 'fight', netBusy: true, reeling: false });
  assert.equal(nodes['drag-actions'].hidden, true);
  assert.ok(touch.consume().moveX > .5);
});

test('触屏走位期间，转头和控竿各自响应，快速抬竿不会在单帧截断', () => {
  const { nodes, touch } = harness();
  pointer(nodes.move, 'pointerdown', 1, 74);
  pointer(nodes.drag, 'pointerdown', 2);
  pointer(nodes.drag, 'pointermove', 2, 70);
  let frame = touch.consume();
  assert.ok(frame.moveX > .5);
  assert.ok(Math.abs(frame.lookX - .126) < 1e-9);
  assert.equal(frame.rodX, undefined);

  pointer(nodes.drag, 'pointerup', 2, 70);
  pointer(nodes['rod-drag'], 'pointerdown', 3, 200, 180);
  pointer(nodes['rod-drag'], 'pointerup', 3, 200, 60);
  let lift = 0;
  for (let step = 0; step < 15; step++) {
    frame = touch.consume();
    assert.ok(frame.moveX > .5);
    assert.equal(frame.lookX, undefined);
    assert.ok((frame.rodY ?? 0) <= .10);
    lift += frame.rodY ?? 0;
  }
  assert.ok(Math.abs(lift - .96) < 1e-9);
  assert.equal(touch.rodActive, false);
});

test('锁定的追视在右手托住视角时暂停，取消画布触点只清除未消费的视角位移', () => {
  const { nodes, canvas, touch, scene } = harness();
  nodes.track.dispatchEvent(Object.assign(new Event('click'), { detail: 0 }));
  pointer(nodes.move, 'pointerdown', 1, 76);
  pointer(canvas, 'pointerdown', 2, 170);
  assert.equal(touch.consume().track, undefined);
  pointer(canvas, 'pointermove', 2, 220);
  pointer(canvas, 'pointercancel', 2, 220);
  const frame = touch.consume();
  assert.ok(frame.moveX > .5);
  assert.equal(frame.lookX, undefined);
  assert.equal(frame.track, true);
  scene({ map: true });
  pointer(canvas, 'pointerdown', 3, 185);
  pointer(canvas, 'pointermove', 3, 220);
  assert.equal(touch.consume().lookX, undefined);
  assert.equal(canvas.captured.size, 0);
});

test('左手触点保持时，第二指松开按钮即触发抄网且兼容单击不会重复执行', () => {
  const { nodes, touch, actions } = harness();
  pointer(nodes.move, 'pointerdown', 1, 76);
  pointer(nodes.net, 'pointerdown', 2);
  pointer(nodes.net, 'pointerup', 2);
  nodes.net.dispatchEvent(Object.assign(new Event('click'), { detail: 1 }));
  assert.deepEqual(actions, ['net']);
  assert.ok(touch.consume().moveX > .5);
  pointer(nodes.net, 'pointerdown', 3);
  pointer(nodes.net, 'pointercancel', 3);
  pointer(nodes.net, 'pointerdown', 4);
  pointer(nodes.net, 'pointerup', 4, 120);
  assert.deepEqual(actions, ['net']);
  nodes.net.dispatchEvent(Object.assign(new Event('click'), { detail: 0 }));
  assert.deepEqual(actions, ['net', 'net']);
});

test('卷线拖动超过手指抖动距离后才调整竿，收线失效会消除当前触控', () => {
  const { nodes, touch, scene } = harness();
  const reel = nodes['retrieve-line'];
  pointer(reel, 'pointerdown', 1, 200, 180);
  pointer(reel, 'pointermove', 1, 202, 176);
  let frame = touch.consume();
  assert.equal(frame.reel, -1);
  assert.equal(frame.rodY, undefined);
  pointer(reel, 'pointermove', 1, 207, 153);
  frame = touch.consume();
  assert.equal(frame.reel, -1);
  assert.ok(frame.rodY > 0);
  assert.equal(touch.rodActive, true);
  scene({ phase: 'ready', reeling: false });
  assert.equal(reel.captured.size, 0);
  scene();
  frame = touch.consume();
  assert.equal(frame.reel, undefined);
  assert.equal(frame.rodY, undefined);
  assert.equal(touch.rodActive, false);
});

test('左手保持走位时，逻辑帧之间轻点收放线各执行一次', () => {
  const { nodes, touch } = harness();
  pointer(nodes.move, 'pointerdown', 1, 74);
  for (const [control, direction] of [[nodes['retrieve-line'], -1], [nodes['feed-line'], 1]]) {
    pointer(control, 'pointerdown', 2);
    pointer(control, 'pointerup', 2);
    const frame = touch.consume();
    assert.ok(frame.moveX > .5);
    assert.equal(frame.reel, direction);
    assert.equal(touch.consume().reel, undefined);
  }
});

test('长按收放线松手不多走一帧，取消或切换指令会清除待执行的轻点', () => {
  const { nodes, touch, scene } = harness();
  const retrieve = nodes['retrieve-line'];
  const feed = nodes['feed-line'];
  pointer(feed, 'pointerdown', 1);
  pointer(feed, 'pointerup', 1);
  pointer(retrieve, 'pointerdown', 2);
  assert.equal(touch.consume().reel, -1);
  assert.equal(touch.consume().reel, -1);
  pointer(retrieve, 'pointerup', 2);
  assert.equal(touch.consume().reel, undefined);

  pointer(feed, 'pointerdown', 3);
  pointer(feed, 'pointercancel', 3);
  assert.equal(touch.consume().reel, undefined);
  pointer(feed, 'pointerdown', 4);
  pointer(feed, 'pointerup', 4);
  scene({ phase: 'ready', reeling: false });
  scene();
  assert.equal(touch.consume().reel, undefined);
  pointer(feed, 'pointerdown', 5);
  pointer(feed, 'pointerup', 5);
  touch.clear();
  assert.equal(touch.consume().reel, undefined);
});

test('岸上顶住不会延续为潜水，改变方向后松开全部触点', () => {
  const { nodes, touch, scene, window } = harness();
  pointer(nodes.stance, 'pointerdown', 1);
  assert.equal(touch.consume().brace, true);
  scene({ swimming: true, canDive: true });
  assert.equal(touch.consume().brace, undefined);
  assert.equal(touch.consume().dive, undefined);
  pointer(nodes.stance, 'pointerdown', 2);
  assert.equal(touch.consume().dive, true);

  window.innerHeight = 540;
  window.dispatchEvent(new Event('resize'));
  assert.equal(touch.consume().dive, true);
  Object.assign(window, { innerWidth: 568, innerHeight: 320 });
  window.dispatchEvent(new Event('resize'));
  assert.equal(touch.consume().dive, undefined);
  assert.equal(nodes.stance.captured.size, 0);
});
