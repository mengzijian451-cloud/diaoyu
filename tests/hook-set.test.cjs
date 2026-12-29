const assert = require('node:assert/strict');
const { test } = require('node:test');

require('../hook-set.js');

const dt = 1 / 60;
const { advance } = FishingHookSet;

function tick(previous, slackMeters, inputs = {}) {
  return advance(previous, {
    dt, rise: .06, drawMeters: .22, slackMeters, stiffnessNewtonsPerMeter: 55, hookSize: 2, ...inputs,
  });
}

function stroke(slackMeters, inputs = {}) {
  const frames = [];
  for (const drawMeters of [.22, .22, .22, .22, .22, .22, .22, .13]) {
    const previous = frames.at(-1);
    const frame = tick(previous, slackMeters, { drawMeters, ...inputs });
    frames.push(frame);
    if (frame.ready) break;
    slackMeters -= drawMeters;
  }
  return frames;
}

test('扬竿先取掉余线，钓线拉直前没有刺鱼力', () => {
  const taut = stroke(.02);
  const loose = stroke(1.13);
  assert.equal(taut.length, 2);
  assert.equal(taut.at(-1).stage, 'set');
  assert.ok(loose.length >= 6 && loose.length <= 8);
  assert.equal(loose.at(-1).stage, 'set');
  assert.ok(loose.slice(0, 5).every(frame => frame.stage === 'slack' && frame.peakLoadN === 0));
  assert.ok(Math.abs(loose.at(-1).takeupMeters - 1.13) < 1e-9);
  assert.ok(stroke(2.68).every(frame => frame.stage === 'slack' && !frame.ready));
});

test('失去牵引会中止刺鱼，已经绷紧的线也要有主动向外扬竿', () => {
  const half = tick(null, -.1, { drawMeters: .02 });
  assert.equal(half.stage, 'loading');
  for (const change of [{ rise: 0 }, { rise: .003 }, { drawMeters: -.04 }, { drawMeters: 0 }]) {
    const broken = tick(half, -.1, change);
    assert.deepEqual(broken, tick(null, -.1, change));
    assert.equal(broken.stage, 'idle');
    assert.equal(broken.loadN, 0);
  }
});

test('同样的短促抬腕，小袖钩比宽门钩更容易钩定', () => {
  const lift = { drawMeters: .03, rise: .02, stiffnessNewtonsPerMeter: 40 };
  const first = tick(null, -.07, { ...lift, hookSize: 1 });
  const thin = tick(first, -.10, { ...lift, hookSize: 1 });
  const wide = tick(tick(null, -.07, { ...lift, hookSize: 3 }), -.10, { ...lift, hookSize: 3 });
  assert.equal(thin.ready, true);
  assert.equal(wide.ready, false);
  assert.equal(wide.loadN, thin.loadN);
  assert.equal(thin.quality, 1);
});
