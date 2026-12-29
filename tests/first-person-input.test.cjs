const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

const inputSource = readFileSync(require.resolve('../input.js'), 'utf8');
const dt = 1 / 60;

function harness(locked = true) {
  const calls = [];
  const listeners = new Map();
  const canvasListeners = new Map();
  let phase = 'ready';
  let time = 1000;
  let pad;
  const canvas = {
    addEventListener(type, listener) { canvasListeners.set(type, listener); },
    focus() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 680 }),
  };
  const window = { addEventListener(type, listen) { listeners.set(type, listen); } };
  const document = { addEventListener() {}, hidden: false, pointerLockElement: locked ? canvas : null };
  vm.runInNewContext(inputSource, { window, document, navigator: { getGamepads: () => pad ? [pad] : [] }, performance: { now: () => time } });
  const input = new window.FishingInput.Input(canvas, {
    onAction: (action, payload = {}) => calls.push({ action, ...payload }),
    getPhase: () => phase,
    getView: () => 'first',
  });
  return {
    input, calls,
    changePhase(value) { phase = value; },
    advance(ms) { time += ms; },
    release(code) { listeners.get('keyup')({ code }); },
    canvasEvent(type, event = {}) { canvasListeners.get(type)({ preventDefault() {}, ...event }); },
    gamepad(...buttons) {
      pad = { connected: true, mapping: 'standard', index: 0, axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, (_, index) => ({ pressed: buttons.includes(index), value: Number(buttons.includes(index)) })) };
    },
  };
}

function pointer({ x = 500, y = 350, dx = 0, dy = 0, button = 0, buttons = 1 } = {}) {
  return { pointerType: 'mouse', clientX: x, clientY: y, movementX: dx, movementY: dy, button, buttons };
}

test('左键拖动只控竿，拖动量在松开后的第一帧仍可生效', () => {
  const { input, calls, advance } = harness();
  input.pointerDown(pointer());
  for (let i = 0; i < 8; i++) input.pointerMove(pointer({ dx: 1, dy: -1 }));
  advance(400);
  input.pointerUp(pointer({ buttons: 0 }));
  assert.deepEqual(calls, []);
  const controls = input.consume(dt);
  assert.ok(controls.rodX > 0 && controls.rodY > 0);
  assert.equal(controls.lookX, 0);
  assert.equal(controls.lookY, 0);
  assert.equal(controls.rodManipulating, true);
  assert.equal(input.consume(dt).rodManipulating, false);
});

test('长按或轻按左键都不抛竿，F 仍负责抛竿', () => {
  const { input, calls, advance } = harness();
  input.pointerDown(pointer());
  input.pointerMove(pointer({ dx: 1, dy: -1 }));
  advance(340);
  input.pointerUp(pointer({ buttons: 0 }));
  assert.deepEqual(calls, []);
  input.keyDown({ code: 'KeyF', preventDefault() {} });
  assert.deepEqual(calls, [{ action: 'cast' }]);
});

test('无按键移动鼠标可转头，未锁定时以画布内相邻坐标作基准', () => {
  const { input, calls, canvasEvent } = harness(false);
  canvasEvent('pointerenter', pointer({ buttons: 0 }));
  input.pointerMove(pointer({ x: 468, y: 333, buttons: 0 }));
  let controls = input.consume(dt);
  assert.ok(controls.lookX < 0 && controls.lookY > 0);
  assert.equal(controls.rodManipulating, false);
  input.pointerDown(pointer());
  input.pointerMove(pointer({ x: 468, y: 333 }));
  input.pointerUp(pointer({ buttons: 0 }));
  controls = input.consume(dt);
  assert.ok(controls.rodX < 0 && controls.rodY > 0);
  assert.equal(controls.lookX, 0);
  assert.deepEqual(calls, []);
});

test('左键按下清除同帧遗留转头，裸鼠标看向可以与键盘控竿并行', () => {
  const { input } = harness();
  input.pointerMove(pointer({ dx: 22, dy: -17, buttons: 0 }));
  input.pointerDown(pointer());
  input.pointerMove(pointer({ dx: 8, dy: -3 }));
  let controls = input.consume(dt);
  assert.equal(controls.lookX, 0);
  assert.equal(controls.lookY, 0);
  assert.ok(controls.rodX > 0 && controls.rodY > 0);

  input.pointerUp(pointer({ buttons: 0 }));
  input.keyDown({ code: 'KeyJ', preventDefault() {} });
  input.pointerMove(pointer({ dx: 12, dy: 13, buttons: 0 }));
  controls = input.consume(dt);
  assert.ok(controls.lookX > 0 && controls.lookY < 0);
  assert.ok(controls.rodX < 0 && controls.rodManipulating);
});

test('右击抄网只触发一次，右键拖动不转头也不控竿，双键时仍保留左键控竿', () => {
  const { input, calls, changePhase, canvasEvent } = harness(false);
  changePhase('fight');
  input.pointerDown(pointer({ button: 2, buttons: 2 }));
  canvasEvent('mousedown', { button: 2 });
  input.pointerMove(pointer({ x: 510, y: 335, button: 2, buttons: 2 }));
  input.pointerUp(pointer({ button: 2, buttons: 0 }));
  let controls = input.consume(dt);
  assert.equal(controls.rodManipulating, false);
  assert.equal(controls.rodX, 0);
  assert.equal(controls.lookX, 0);
  assert.deepEqual(calls, [{ action: 'net' }]);

  input.pointerDown(pointer());
  canvasEvent('mousedown', { button: 2 });
  input.pointerMove(pointer({ x: 525, y: 331, button: 2, buttons: 3 }));
  controls = input.consume(dt);
  assert.ok(controls.rodX > 0 && controls.rodY > 0);
  assert.equal(controls.lookX, 0);
  assert.equal(controls.lookY, 0);
  assert.equal(controls.rodManipulating, true);
  assert.equal(input.rodControl, true);
  input.pointerUp(pointer({ button: 2, buttons: 1 }));
  assert.deepEqual(calls, [{ action: 'net' }, { action: 'net' }]);
});

test('E 打开装备，Shift 加 E 收竿，R 换饵，Home 重来，滚轮前放后收', () => {
  const { input, calls, changePhase, canvasEvent } = harness();
  for (const [code, shiftKey] of [['KeyE', false], ['KeyE', true], ['KeyR', false], ['Home', false], ['KeyN', false]]) {
    input.keyDown({ code, shiftKey, preventDefault() {} });
  }
  assert.deepEqual(calls, [{ action: 'equipment', stow: false }, { action: 'equipment', stow: true },
    { action: 'cycle-bait' }, { action: 'reset' }]);
  changePhase('waiting');
  canvasEvent('wheel', { deltaY: -100 });
  canvasEvent('wheel', { deltaY: 100 });
  canvasEvent('wheel', { deltaY: -100, shiftKey: true });
  canvasEvent('wheel', { deltaY: 100, shiftKey: true });
  assert.deepEqual(calls.slice(-4), [{ action: 'line', amount: 8 }, { action: 'line', amount: -8 },
    { action: 'drag', amount: -.05 }, { action: 'drag', amount: .05 }]);
});

test('Esc 释放鼠标且消耗当前按键，避免同一次按键跳回菜单', () => {
  const { input } = harness();
  let cancelled = false;
  input.keyDown({ code: 'Escape', preventDefault: () => { cancelled = true; } });
  assert.equal(cancelled, true);
});

test('左键点击拖竿不请求锁定，只有主动操作才请求鼠标锁定', () => {
  const { input } = harness(false);
  let requests = 0;
  input.canvas.requestPointerLock = () => { requests++; };
  input.pointerDown(pointer());
  input.pointerMove(pointer({ x: 532, y: 335 }));
  input.pointerUp(pointer({ buttons: 0 }));
  assert.ok(input.consume(dt).rodManipulating);
  assert.equal(requests, 0);

  input.togglePointerLock();
  assert.equal(requests, 1);
  assert.equal(input.pointerRequested, true);
  input.keyDown({ code: 'Escape', preventDefault() {} });
  assert.equal(input.pointerExitRequested, true);
});

test('收放线按住时持续输入，和走位、压竿并行，松手立即停线轮', () => {
  const { input, calls, changePhase, release } = harness();
  const press = code => input.keyDown({ code, preventDefault() {} });
  press('PageUp');
  assert.equal(input.consume(dt).reel, 0);
  changePhase('fight');
  press('KeyA');
  press('KeyK');
  for (let i = 0; i < 5; i++) {
    const controls = input.consume(dt);
    assert.equal(controls.reel, -1);
    assert.equal(controls.moveX, -1);
    assert.ok(controls.rodY < 0);
  }
  press('PageDown');
  assert.equal(input.consume(dt).reel, 0);
  release('PageUp');
  assert.equal(input.consume(dt).reel, 1);
  release('PageDown');
  assert.equal(input.consume(dt).reel, 0);
  assert.deepEqual(calls, []);
});

test('标准手柄上下键持续收放，左右键仍单次调整泄力', () => {
  const { input, calls, changePhase, gamepad } = harness();
  changePhase('waiting');
  gamepad(12, 15);
  assert.equal(input.consume(dt).reel, -1);
  assert.equal(input.consume(dt).reel, -1);
  assert.deepEqual(calls, [{ action: 'drag', amount: .05 }]);
  gamepad(13);
  assert.equal(input.consume(dt).reel, 1);
  gamepad();
  assert.equal(input.consume(dt).reel, 0);
});

test('标准手柄 X 装备、Y 抄网、右摇杆按下挂饵', () => {
  const { input, calls, gamepad } = harness();
  for (const button of [2, 3, 11]) {
    gamepad(button);
    input.consume(dt);
    input.consume(dt);
    gamepad();
    input.consume(dt);
  }
  assert.deepEqual(calls, [{ action: 'equipment', stow: false }, { action: 'net' }, { action: 'bait' }]);
});
