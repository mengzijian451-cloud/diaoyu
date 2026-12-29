(function () {
  'use strict';

  const MIN_WRIST_SPEED = .42;
  const SEATING_SECONDS = .018;
  const HOOK_LOAD = { 1: 3.2, 2: 4.6, 3: 6.4 };
  const IDLE = Object.freeze({ stage: 'idle', ready: false, takeupMeters: 0,
    loadN: 0, peakLoadN: 0, seatedSeconds: 0, quality: 1 });

  function advance(previous, { dt, rise, drawMeters, slackMeters, stiffnessNewtonsPerMeter, hookSize }) {
    if (!(dt > 0 && rise / dt >= MIN_WRIST_SPEED && drawMeters > 0 && stiffnessNewtonsPerMeter > 0)
      || !Number.isFinite(slackMeters)) return IDLE;

    const requiredLoad = HOOK_LOAD[hookSize] ?? HOOK_LOAD[2];
    const usedSlack = Math.min(drawMeters, Math.max(0, slackMeters));
    const takeupMeters = (previous?.takeupMeters ?? 0) + usedSlack;
    const loadN = Math.max(0, drawMeters - slackMeters) * stiffnessNewtonsPerMeter;
    const peakLoadN = Math.max(loadN, previous?.peakLoadN ?? 0);
    const overThreshold = Math.max(0, slackMeters + requiredLoad / stiffnessNewtonsPerMeter);
    const loadedFraction = Math.max(0, 1 - overThreshold / drawMeters);
    const carriedTime = overThreshold === 0 ? previous?.seatedSeconds ?? 0 : 0;
    const seatedSeconds = carriedTime + dt * loadedFraction;
    const ready = seatedSeconds >= SEATING_SECONDS;
    const stage = ready ? 'set' : loadN > 0 ? 'loading' : 'slack';

    // A force peak well beyond the seating load can open the hole in the mouth.
    const excess = Math.max(0, peakLoadN - (18 + requiredLoad));
    const quality = 1 - Math.min(.15, excess * .005);
    return { stage, ready, takeupMeters, loadN, peakLoadN, seatedSeconds, quality };
  }

  globalThis.FishingHookSet = { advance };
})();
