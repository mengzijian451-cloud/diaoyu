const assert = require('node:assert/strict');
const { test } = require('node:test');

require('../field-hud.js');
const { stage, shortcuts, fightCue, tensionBand } = globalThis.FishingFieldHUD;

test('备钓、真口、抄网与落水提示匹配当前操作', () => {
  const state = { phase: 'ready', player: { equipped: false } };
  assert.equal(stage(state), 'gear');
  state.player.equipped = true;
  assert.equal(stage(state), 'bait');
  state.baited = true;
  assert.equal(stage(state), 'aim');
  state.phase = 'waiting';
  assert.deepEqual(shortcuts(stage(state)), []);
  state.phase = 'bite';
  assert.deepEqual(shortcuts(stage(state)), [['F', '提竿']]);
  state.phase = 'fight';
  assert.equal(stage(state, { netReady: true }), 'net-ready');
  assert.deepEqual(shortcuts(stage(state, { netReady: true }))[0], ['右键', '抄网']);
  assert.equal(stage(state, { swimming: true, netReady: true }), 'swim');
  assert.ok(!shortcuts('swim', { canDive: false, held: true }).some(([key]) => key === 'Z'));
});

test('张力色段阈值与真实蓄势、回游和泄力提示一致', () => {
  assert.deepEqual([.39, .4, .75, .9].map(tensionBand), ['low', 'working', 'high', 'critical']);
  const state = { fish: { mode: 'charge' }, line: { capacity: 30 } };
  assert.equal(fightCue(state, .20)[0], '鱼在蓄势');
  state.fish.mode = 'return';
  assert.equal(fightCue(state, .20)[0], '鱼在回游');
  state.line.payingOut = true;
  assert.equal(fightCue(state, .6)[0], '渔轮正在泄力');
  assert.equal(fightCue(state, .91)[0], '线组接近极限');
});
