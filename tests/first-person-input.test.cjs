const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
require('../view-motion.js');

const inputSource = readFileSync(require.resolve('../input.js'), 'utf8');
const dt = 1 / 60;

function harness(locked = true) {
  const calls = [];
  const listeners = new Map();
  const canvasListeners = new Map();
  let phase = 'ready';
  let time = 1000;
  let pad;
  let interactive = true;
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
    canInteract: () => interactive,
  });
  return {
    input, calls,
    setInteractive(value) { interactive = value; },
    changePhase(value) { phase = value; },
    advance(ms) { time += ms; },
    release(code) { listeners.get('keyup')({ code }); },
    canvasEvent(type, event = {}) { canvasListeners.get(type)({ preventDefault() {}, ...event }); },
    gamepad(...buttons) {
      pad = { connected: true, mapping: 'standard', index: 0, axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, (_, index) => ({ pressed: buttons.includes(index), value: Number(buttons.includes(index)) })) };
      return pad;
    },
    disconnect() { pad = null; },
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

test('自由鼠标和显式锁定模式各十次拖竿，持续追视也无法旋转镜头', () => {
  const { stepView } = globalThis.FishingViewMotion;
  for (const locked of [false, true]) {
    const { input, calls, changePhase } = harness(locked);
    changePhase('fight');
    input.keyDown({ code: 'ShiftLeft', preventDefault() {} });
    const camera = { yaw: .2, pitch: -.3, tracking: true, lookSwing: { x: .1, y: -.1 } };
    const player = { x: 200, y: 280 };
    const fish = { x: 225, y: 408 };
    const fight = { phase: 'fight', rod: { yaw: .4, pitch: .35 }, line: { ratio: .65 } };
    for (let sample = 0; sample < 10; sample++) {
      const before = { yaw: camera.yaw, pitch: camera.pitch };
      input.pointerMove(pointer({ x: 475, y: 365, dx: -24, dy: 12, buttons: 0 }));
      input.pointerDown(pointer());
      input.pointerMove(pointer({ x: 520, y: 333, dx: 20, dy: -17 }));
      const held = input.consume(dt);
      assert.ok(held.holdCamera && held.rodX > 0 && held.rodY > 0);
      stepView(camera, held, player, fish, 43, dt, fight);
      assert.equal(camera.yaw, before.yaw);
      assert.equal(camera.pitch, before.pitch);
      assert.equal(camera.tracking, false);
      input.pointerUp(pointer({ x: 520, y: 333, buttons: 0 }));
      input.pointerMove(pointer({ x: 522, y: 334, dx: 2, dy: 1, buttons: 0 }));
      const released = input.consume(dt);
      assert.ok(!released.holdCamera && released.lookX > 0 && released.lookY < 0);
      stepView(camera, released, player, fish, 43, dt, fight);
      assert.ok(camera.yaw - before.yaw > 0 && camera.yaw - before.yaw < .012);
      assert.ok(camera.pitch - before.pitch < 0 && camera.pitch - before.pitch > -.009);
    }
    assert.deepEqual(calls, []);
  }
});

test('中键按住只要求临时对准落点，快速拖竿的松手帧仍隔离追视', () => {
  const { input, calls } = harness(false);
  input.pointerDown(pointer({ button: 1, buttons: 4 }));
  let cancelled = false;
  input.mouseDown({ ...pointer({ button: 1, buttons: 4 }), target: input.canvas, preventDefault: () => { cancelled = true; } });
  input.pointerMove(pointer({ x: 511, y: 337, button: 1, buttons: 4 }));
  assert.equal(cancelled, true);
  let controls = input.consume(dt);
  assert.equal(controls.focusCast, true);
  assert.equal(controls.lookX, 0);
  assert.equal(controls.rodX, 0);
  input.pointerDown(pointer({ buttons: 5 }));
  input.pointerMove(pointer({ x: 527, y: 339, buttons: 5 }));
  input.pointerUp(pointer({ buttons: 4 }));
  controls = input.consume(dt);
  assert.ok(controls.focusCast && controls.holdCamera && controls.rodManipulating);
  input.pointerUp(pointer({ button: 1, buttons: 0 }));
  assert.equal(input.consume(dt).focusCast, false);
  assert.deepEqual(calls, []);
});

test('手柄反馈按拉力分段、冲刺单发，结束、禁用和断开会停止', () => {
  const { input, gamepad, advance, disconnect, changePhase } = harness();
  const pulses = [];
  let resets = 0;
  const pad = gamepad(7);
  pad.vibrationActuator = {
    effects: ['dual-rumble'],
    playEffect(kind, detail) { assert.equal(kind, 'dual-rumble'); pulses.push(detail); },
    reset() { resets++; },
  };
  changePhase('fight');
  assert.equal(input.consume(dt).holdCamera, true);
  const state = { phase: 'fight', fish: { mode: 'return' }, line: { ratio: .25 } };
  input.feedback(state);
  assert.equal(pulses.length, 0);
  state.line.ratio = .57;
  input.feedback(state);
  input.feedback(state);
  assert.equal(pulses.length, 1);
  advance(105);
  state.fish.mode = 'run';
  input.feedback(state);
  input.feedback(state);
  assert.equal(pulses.length, 2);
  assert.ok(pulses[1].strongMagnitude > pulses[0].strongMagnitude);
  advance(150);
  state.line.ratio = .95;
  input.feedback(state);
  assert.ok(pulses.at(-1).weakMagnitude > .8);
  input.feedback(state, false);
  assert.equal(resets, 1);
  input.feedback(state);
  assert.equal(pulses.length, 4);
  input.setOptions({ vibration: false });
  input.feedback(state);
  assert.equal(resets, 2);
  assert.equal(pulses.length, 4);
  input.setOptions({ vibration: true });
  input.feedback(state);
  disconnect();
  input.consume(dt);
  assert.equal(resets, 3);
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

test('暂停释放鼠标捕获，屏蔽按键和滚轮，回来后不会继承旧的左键或手柄输入', () => {
  const { input, calls, changePhase, setInteractive, canvasEvent, gamepad } = harness(false);
  let capture = null;
  Object.assign(input.canvas, {
    setPointerCapture(id) { capture = id; },
    hasPointerCapture(id) { return capture === id; },
    releasePointerCapture() { capture = null; },
  });
  changePhase('fight');
  input.keyDown({ code: 'KeyW', preventDefault() {} });
  input.pointerDown({ ...pointer(), pointerId: 1 });
  assert.equal(capture, 1);

  setInteractive(false);
  input.releasePointer();
  input.requireNeutral();
  input.keyDown({ code: 'KeyQ', preventDefault() {} });
  canvasEvent('wheel', { deltaY: 100 });
  assert.equal(input.consume(dt).moveY, 0);
  assert.deepEqual(calls, []);
  assert.equal(capture, null);

  setInteractive(true);
  const heldPad = gamepad(12);
  heldPad.axes[1] = -1;
  input.pointerMove(pointer({ x: 520 }));
  input.pointerMove(pointer({ x: 541 }));
  let frame = input.consume(dt);
  assert.equal(frame.rodManipulating, false);
  assert.equal(frame.moveY, 0);
  assert.equal(frame.reel, 0);
  gamepad();
  input.consume(dt);
  input.pointerDown(pointer({ x: 541 }));
  input.pointerMove(pointer({ x: 560 }));
  frame = input.consume(dt);
  assert.ok(frame.rodX > 0);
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
