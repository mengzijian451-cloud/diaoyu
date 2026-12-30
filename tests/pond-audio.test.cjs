const assert = require('node:assert/strict');
const { test } = require('node:test');

require('../pond-audio.js');
const { SpatialAudio, bearing, earImmersion, hearingCutoff, shoreSource, weatherSound } = FishingPondAudio;

test('原地转身翻转同一水声的左右方位，远离水岸会减小响度', () => {
  const listener = { x: 100, y: 100 };
  const water = { x: 100, y: 175 };
  const facingEast = bearing(water, listener, 0);
  const facingWest = bearing(water, listener, Math.PI);
  assert.ok(facingEast.pan > 0.7);
  assert.equal(facingWest.pan, -facingEast.pan);
  assert.ok(Math.abs(bearing(water, listener, Math.PI / 2).pan) < 0.001);
  const banks = [water, { x: 82, y: 166 }, { x: 126, y: 182 }];
  const close = shoreSource(banks, listener, 0);
  const away = shoreSource(banks, { x: 100, y: 20 }, 0);
  assert.ok(close.pan > 0.6 && away.attenuation < close.attenuation);
});

test('视点穿越水面后逐渐衰减高频，潜深后保持低通过滤', () => {
  const onBank = hearingCutoff(1.65);
  const atWaterline = hearingCutoff(0);
  const submerged = hearingCutoff(-0.24);
  assert.ok(onBank > atWaterline && atWaterline > submerged);
  assert.ok(submerged < 500);
  assert.ok(Math.abs(hearingCutoff(-1.7) - submerged) < 0.001);
});

test('岸风音量随遮挡变化并指向上风侧，下潜能减弱同一片雨声', () => {
  const ear = { x: 230, y: 480 };
  const breeze = { id: 'breeze', windStrength: .72, windX: 0, windY: .72, rain: 0 };
  const open = weatherSound(breeze, 1, ear, 0, false);
  const sheltered = weatherSound(breeze, .25, ear, 0, false);
  assert.ok(open.windGain > sheltered.windGain);
  assert.ok(open.windPan < -.3);
  assert.equal(weatherSound(breeze, 1, ear, Math.PI, false).windPan, -open.windPan);
  assert.equal(open.rainGain, 0);
  const drizzle = { ...breeze, id: 'drizzle', windStrength: .38, rain: .62 };
  const dryEar = weatherSound(drizzle, .6, ear, 0, false);
  const submerged = weatherSound(drizzle, .6, ear, 0, true);
  assert.ok(dryEar.rainGain > submerged.rainGain && submerged.rainGain > 0);
  assert.equal(weatherSound({ id: 'clear' }, 1, ear, 0, false).rainGain, 0);
});

test('遛鱼张力推动绷线音和出线音变化，断线前预警带迟滞，鱼蓄势定位且只响一次', () => {
  const audio = new SpatialAudio();
  const shots = [];
  const samples = () => ({ values: [], setTargetAtTime(value) { this.values.push(value); } });
  const signal = () => ({ gain: samples(), pan: samples(), rate: samples(), level: 1 });
  const world = { sample: () => ({ current: { x: 0, y: 0 } }) };
  const point = { x: 50, y: 92 };
  const state = { player: { x: 40, y: 65 }, fish: point, phase: 'fight', events: [], line: {}, elapsed: 1 };
  Object.assign(audio, {
    active: true, context: { state: 'running', currentTime: 0 }, filter: { frequency: samples() },
    wind: signal(), water: signal(), line: signal(),
    startVoice: signal, oneShot: (name, origin) => shots.push([name, origin]),
  });
  const step = (ratio, reelRate = 0) => {
    state.elapsed += .21;
    state.line = { ratio, reelRate, reelMode: reelRate > 0 ? 'drag' : null, waterPoint: point };
    audio.context.currentTime = state.elapsed;
    audio.update(state, world, 0, .21);
  };
  step(.25);
  step(.53, .18);
  state.events.push({ type: 'fish-charge', point, duration: .60 });
  step(.72, .55);
  step(.91, 1.02);
  assert.deepEqual(shots, [['chargeWake', point], ['lineCreak', point]]);
  assert.deepEqual(audio.line.gain.values.slice(0, 1), [0]);
  for (const values of [audio.line.gain.values, audio.line.rate.values, audio.spool.gain.values, audio.spool.rate.values]) {
    assert.ok(values.every((value, index) => !index || value > values[index - 1]));
  }
  step(.88);
  step(.94);
  assert.equal(shots.length, 2);
  step(.80);
  step(.94);
  assert.deepEqual(shots.at(-1), ['lineCreak', point]);
  assert.equal(shots.length, 3);
  state.phase = 'ready';
  step(.55);
  assert.equal(audio.line.gain.values.at(-1), 0);
  assert.equal(audio.spool.gain.values.at(-1), 0);
});

test('耳部浸水时高频、雨风与水底声随眼高连续改变', () => {
  const audio = new SpatialAudio();
  const meter = () => ({ values: [], setTargetAtTime(value) { this.values.push(value); } });
  const signal = () => ({ gain: meter(), pan: meter(), level: 1 });
  const world = { id: 'pond', condition: { id: 'drizzle', rain: .62, windX: .6 },
    sample: () => ({ windExposure: .7, current: { x: .2, y: .3 } }) };
  Object.assign(audio, {
    active: true, context: { state: 'running', currentTime: 0 }, filter: { frequency: meter() },
    wind: signal(), water: signal(), line: signal(), oneShot() {}, startVoice: signal,
  });
  const player = { x: 20, y: 35, waterMode: 'dive', swimGrip: 'free', canBreathe: false };
  const state = { player, elapsed: 4, phase: 'ready', events: [], line: {} };
  const heights = [.16, .03, -.02, -.08, -.22];
  for (const height of heights) {
    player.eyeOffsetM = height;
    audio.update(state, world, 0, .1);
  }
  assert.deepEqual(audio.filter.frequency.values, heights.map(hearingCutoff));
  assert.ok(audio.underwater.gain.values[0] > 0);
  for (const values of [audio.wind.gain.values, audio.rain.gain.values, audio.water.gain.values]) {
    assert.equal(values.length, heights.length);
    assert.ok(values.every((value, i) => i === 0 || value < values[i - 1]));
  }
  assert.ok(audio.underwater.gain.values.every((value, i, values) => i === 0 || value > values[i - 1]));
  assert.ok(earImmersion(0) > 0 && earImmersion(0) < 1);
});

test('完整潜入只响一次气泡，口鼻打开后才有水声和吸气', () => {
  const audio = new SpatialAudio();
  const sounds = [];
  const world = {};
  Object.assign(audio, { active: true, world, mixIn: 10, context: { state: 'running' }, line: {},
    oneShot(name, point, player, yaw, strength) { sounds.push({ name, point, strength }); } });
  const player = { x: 25, y: 30, waterMode: 'swim', swimGrip: 'free', breathMax: 15 };
  const state = { player, elapsed: 5, phase: 'ready', events: [], line: {} };
  const step = (eyeOffsetM, canBreathe, breathSeconds, swimVZ = 0) => {
    Object.assign(player, { eyeOffsetM, canBreathe, breathSeconds, swimVZ });
    state.elapsed += .08;
    audio.update(state, world, 0, .08);
  };

  step(.19, true, 15);
  step(.025, false, 14.9, -.42);
  step(-.12, false, 14.8, -.67);
  step(-.06, false, 14.7);
  step(-.11, false, 14.6);
  step(.025, false, 13.4, .30);
  step(-.13, false, 13.2, -.35);
  step(.03, false, 5.0, .42);
  assert.deepEqual(sounds.map(({ name }) => name), ['diveBubble']);
  step(.06, true, 5.4, .32);
  step(.17, true, 6.1, .14);
  assert.deepEqual(sounds.map(({ name }) => name), ['diveBubble', 'surfaceWater', 'breath']);
  assert.equal(sounds[1].point, player);
  const recovering = sounds[2].strength;

  step(.04, false, 14.6);
  step(.06, true, 14.7);
  assert.deepEqual(sounds.map(({ name }) => name), ['diveBubble', 'surfaceWater', 'breath', 'breath']);
  assert.ok(sounds[3].strength < recovering);

  step(-.17, false, 12, -.4);
  audio.setActive(false);
  audio.setActive(true);
  step(.16, true, 12.4);
  assert.deepEqual(sounds.map(({ name }) => name), ['diveBubble', 'surfaceWater', 'breath', 'breath', 'diveBubble']);
});

test('自由划水左右手轮换，耳部半浸时拍水和气泡平滑衔接', () => {
  const audio = new SpatialAudio();
  const heard = [];
  audio.oneShot = (name, point, player, yaw, level) => heard.push({ name, pan: bearing(point, player, yaw).pan, level });
  const player = { x: 20, y: 30, waterMode: 'swim', swimGrip: 'free', swimStroke: 0, swimVX: 2, swimVY: 0 };
  audio.playSwimStroke(player, 0, 12, 0);
  assert.deepEqual(heard, []);
  player.swimStroke = 1;
  audio.playSwimStroke(player, 0, 9.5, 0);
  audio.playSwimStroke(player, 0, 9.5, .55);
  assert.deepEqual(heard.map(({ name }) => name), ['stroke', 'stroke', 'bubble']);
  assert.ok(heard[0].pan > .15 && heard[1].pan < -.15);
  assert.equal(heard[1].pan, heard[2].pan);
  assert.equal(heard[1].level + heard[2].level, heard[0].level);
});

test('溅水声使用实际接触点，每次只响一次，重新开启声音不会补放旧水声', () => {
  const audio = new SpatialAudio();
  const played = [];
  const world = {};
  Object.assign(audio, { active: true, world, mixIn: 10, context: { state: 'running' }, line: {},
    oneShot(name, point, player, yaw, gain) { played.push({ name, point, gain }); } });
  const muddyStep = { id: 2, kind: 'wade', x: 482, y: 412, at: 1.99, intensity: .30, sediment: .61 };
  const fishExit = { id: 3, kind: 'fish-exit', x: 491, y: 379, at: 2.00, intensity: .49 };
  const state = {
    elapsed: 2.01, player: { x: 478, y: 412, footfall: { wet: true } }, phase: 'fight', line: {},
    events: [{ type: 'fish-lift' }, { type: 'swim-enter' }],
    surfaceImpacts: [{ id: 1, kind: 'wade', x: 459, y: 413, at: 1.50, intensity: .20 }, muddyStep, fishExit],
  };
  audio.update(state, world, 0, .016);
  audio.update(state, world, 0, .016);
  audio.update({ ...state, phase: 'ready', events: [] }, world, 0, .016);
  assert.deepEqual(played.map(({ name, point }) => ({ name, point })), [
    { name: 'muddyWade', point: muddyStep }, { name: 'fishBreak', point: fishExit },
  ]);

  const fishEntry = { id: 4, kind: 'fish-entry', x: 498, y: 379, at: 2.60, intensity: .74 };
  state.elapsed = 2.61;
  state.events.push({ type: 'fish-splashdown' });
  state.surfaceImpacts.push(fishEntry);
  audio.update(state, world, 0, .016);
  assert.equal(played.length, 3);
  assert.equal(played[2].name, 'fishDrop');
  assert.equal(played[2].point, fishEntry);
  assert.ok(played[2].gain > played[1].gain);

  const swimEntry = { id: 5, kind: 'swim-entry', x: 482, y: 408, at: 2.78, intensity: .68 };
  state.elapsed = 2.79;
  state.surfaceImpacts.push(swimEntry);
  audio.isEnabled = false;
  audio.update(state, world, 0, .016);
  audio.isEnabled = true;
  audio.update(state, world, 0, .016);
  assert.equal(played.length, 3);
});

test('自然抛投用真实触水坐标发出一次落水声，之后的走漂不会移动声音起点', () => {
  const audio = new SpatialAudio();
  const played = [];
  const world = {};
  Object.assign(audio, { active: true, world, mixIn: 10, context: { state: 'running' }, line: {},
    oneShot(name, point, player, yaw, gain) { played.push({ name, point, gain }); } });
  const target = { x: 513, y: 435, z: 0 };
  const state = { elapsed: .75, player: { x: 363, y: 419 }, phase: 'waiting', line: {},
    bobber: { x: 514, y: 436 },
    events: [{ type: 'cast', point: target, landingForce: .3 }],
    surfaceImpacts: [{ id: 1, kind: 'cast-entry', ...target, intensity: .3, at: .73 }],
  };
  audio.update(state, world, 0, .016);
  state.elapsed += .017;
  audio.update(state, world, 0, .017);
  assert.equal(played.length, 1);
  assert.equal(played[0].name, 'land');
  assert.deepEqual(played[0].point, target);
  assert.ok(Math.abs(played[0].gain - 1.07) < 1e-9);
});

test('自然抄网在举柄、碰水和鱼入袋时各响一次', () => {
  const audio = new SpatialAudio();
  const played = [];
  const world = {};
  Object.assign(audio, { active: true, world, mixIn: 10, context: { state: 'running' }, line: {},
    oneShot(name, point) { played.push({ name, point }); } });
  const player = { x: 420, y: 380 };
  const state = { player, elapsed: 4, phase: 'fight', line: {}, events: [{ type: 'net', scoop: true }],
    netMotion: { kind: 'water', stage: 'reach' }, surfaceImpacts: [] };
  audio.update(state, world, 0, .016);
  assert.deepEqual(played, [{ name: 'handle', point: player }]);
  const contact = { id: 1, kind: 'net-entry', x: 457, y: 380, at: 4.19, intensity: .33 };
  state.surfaceImpacts.push(contact);
  state.elapsed = 4.20;
  audio.update(state, world, 0, .016);
  const mesh = { x: 475, y: 382, z: -4 };
  state.events.push({ type: 'net-secured', point: mesh });
  state.elapsed = 4.50;
  audio.update(state, world, 0, .016);
  state.netMotion = null;
  state.netFinish = { kind: 'water', capture: mesh };
  state.phase = 'caught';
  state.events.push({ type: 'caught' });
  state.elapsed = 4.68;
  audio.update(state, world, 0, .016);
  assert.deepEqual(played, [{ name: 'handle', point: player }, { name: 'netDip', point: contact }, { name: 'netCatch', point: mesh }]);
});

test('放流的水声只在鱼碰到水面时从相应位置发出一次', () => {
  const audio = new SpatialAudio();
  const played = [];
  const world = {};
  Object.assign(audio, { active: true, world, mixIn: 10, context: { state: 'running' }, line: {},
    oneShot(name, point) { played.push({ name, point }); } });
  const state = { player: { x: 420, y: 380 }, elapsed: 7, phase: 'releasing', line: {},
    events: [{ type: 'release-start' }], surfaceImpacts: [] };
  audio.update(state, world, 0, .016);
  assert.deepEqual(played, []);
  const contact = { id: 1, kind: 'fish-release', x: 455, y: 394, at: 7.65, intensity: .23 };
  state.surfaceImpacts.push(contact);
  state.elapsed = 7.66;
  audio.update(state, world, 0, .016);
  state.events.push({ type: 'release-swim' });
  state.elapsed = 7.80;
  audio.update(state, world, 0, .016);
  assert.deepEqual(played, [{ name: 'releaseWater', point: contact }]);
});

test('试啄、抬漂和下顿在各自触水位置发声，提早起竿只响竿柄', () => {
  const audio = new SpatialAudio();
  const played = [];
  const world = {};
  Object.assign(audio, { active: true, world, mixIn: 10, context: { state: 'running' }, line: {},
    oneShot(name, point, player, yaw, gain) { played.push({ name, point, gain }); } });
  const player = { x: 420, y: 380 };
  const tap = { x: 510, y: 430 };
  const rise = { x: 511, y: 430 };
  const draw = { x: 517, y: 434 };
  const state = { player, elapsed: 4, phase: 'waiting', line: {}, bobber: { x: 520, y: 436 },
    events: [{ type: 'tap', cue: 'tap', point: tap }, { type: 'bite', cue: 'lift', point: rise },
      { type: 'bite', cue: 'draw', point: draw }, { type: 'early-strike', point: draw }] };
  audio.update(state, world, 0, .016);
  audio.update(state, world, 0, .016);
  assert.deepEqual(played, [{ name: 'nibble', point: tap, gain: .47 }, { name: 'nibble', point: rise, gain: .72 },
    { name: 'take', point: draw, gain: undefined }, { name: 'handle', point: player, gain: .61 }]);
});

test('受力的线擦过草、石才发出对应材质声音，静贴或松线不持续响', () => {
  const audio = new SpatialAudio();
  const played = [];
  const world = {};
  Object.assign(audio, { active: true, world, mixIn: 10, context: { state: 'running' }, line: {},
    oneShot(name, point, player, yaw, gain) { played.push({ name, point, gain }); } });
  const reeds = { kind: 'reed', x: 520, y: 415, z: -1, along: 83 };
  const state = { elapsed: 2, player: { x: 487, y: 401 }, phase: 'fight',
    events: [{ type: 'contact' }], line: { tensionNewtons: 42, contact: reeds, reelRate: 0 } };
  audio.update(state, world, 0, .016);
  state.elapsed = 2.44;
  audio.update(state, world, 0, .016);
  assert.deepEqual(played.map(({ name, point }) => ({ name, point })), [{ name: 'reedRub', point: reeds }]);

  const sliding = { ...reeds, along: 87 };
  state.elapsed = 2.47;
  state.line.contact = sliding;
  audio.update(state, world, 0, .016);
  assert.equal(played[1].name, 'reedRub');
  assert.equal(played[1].point, sliding);

  const rock = { kind: 'rock', x: 524, y: 425, z: -1, along: 93 };
  state.elapsed = 2.94;
  state.line.contact = rock;
  audio.update(state, world, 0, .016);
  assert.equal(played[2].name, 'rockRub');
  assert.equal(played[2].point, rock);
  state.elapsed = 3.20;
  state.line.contact = { ...rock, along: 100 };
  state.line.tensionNewtons = 0;
  audio.update(state, world, 0, .016);
  assert.equal(played.length, 3);
});

test('擦线声根据接触压力和滑过的线长发声，并定位到实际木枝或石缘', () => {
  const audio = new SpatialAudio();
  const heard = [];
  audio.oneShot = (voice, contact, _player, _yaw, strength) => heard.push({ voice, contact, strength });
  const wood = { key: 'wood-1', kind: 'log', x: 70, y: 43, z: .2, pressureN: 24, slideMps: 0 };
  const line = { tensionNewtons: 80, reelRate: 2 };
  const listener = { x: 20, y: 30 };
  let time = 1;
  let previous;
  const pass = (contact, frames) => {
    for (let frame = 0; frame < frames; frame++) {
      audio.playLineContact(contact, previous, line, listener, .2, time, .05);
      previous = contact;
      time += .05;
    }
  };
  pass(wood, 12);
  pass({ ...wood, pressureN: .2, slideMps: 2 }, 12);
  assert.deepEqual(heard, []);
  const scratch = { ...wood, slideMps: .4 };
  pass(scratch, 4);
  assert.equal(heard.length, 1);
  assert.equal(heard[0].voice, 'woodRub');
  assert.equal(heard[0].contact, scratch);
  const rock = { ...scratch, key: 'rock-2', kind: 'rock', z: -8 };
  pass(rock, 1);
  assert.equal(heard.length, 1);
  pass(rock, 9);
  assert.equal(heard[1].voice, 'rockRub');
  assert.equal(heard[1].contact, rock);
  assert.ok(heard[1].strength < heard[0].strength);
  const previousLength = heard.length;
  time = .1;
  pass(scratch, 4);
  assert.equal(heard.length, previousLength + 1);
});

test('自然野塘正午的鸟鸣稀疏，傍晚虫鸣来自芦苇，雨中与水下声更轻', () => {
  const reeds = [{ x: 40, y: 200 }];
  const banks = [{ x: 0, y: 80 }, { x: 0, y: 160 }];
  const simulate = ({ id, mode = 'pond', rain = 0, submerged = false }) => {
    const audio = new SpatialAudio();
    const world = { id: 'pond', reeds, daypart: { id }, condition: { rain } };
    const player = { x: 70, y: 120, submerged };
    const sounds = [];
    const state = { player, mode, phase: 'ready', events: [], line: {} };
    Object.assign(audio, { active: true, world, banks, center: { x: 95, y: 120 }, mixIn: 80,
      context: { state: 'running' }, line: {},
      oneShot(voice, point, listener, yaw, level) { sounds.push({ voice, point, level, side: bearing(point, listener, yaw).pan }); },
    });
    for (let tick = 0; tick < 450; tick++) audio.update(state, world, 0, .10);
    return sounds;
  };

  const dawn = simulate({ id: 'dawn' });
  const noon = simulate({ id: 'noon' });
  const dusk = simulate({ id: 'dusk' });
  assert.ok(dawn.length > noon.length && noon.length >= 1);
  assert.ok(noon[0].level < dawn[0].level);
  assert.equal(dawn[0].voice, 'bankBird');
  assert.equal(dusk[0].voice, 'reedInsects');
  assert.deepEqual(dusk[0].point, reeds[0]);
  assert.ok(dusk[0].side > .6);
  assert.ok(simulate({ id: 'dusk', rain: .7 })[0].level < dusk[0].level);
  assert.ok(simulate({ id: 'dusk', submerged: true })[0].level < dusk[0].level * .15);
  assert.deepEqual(simulate({ id: 'dusk', mode: 'comparison' }), []);
});
