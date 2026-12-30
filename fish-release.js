(() => {
  'use strict';

  const DEPTH_SCALE = 23;
  const STEPS = [13, 21, 29, 35, 45, 57, 70, 84, 100];
  const TURN = [0, .23, -.23, .48, -.48, .78, -.78, 1.14, -1.14, 1.55, -1.55, 2.22, -2.22, Math.PI];
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const mix = (from, to, amount) => from + (to - from) * amount;
  const smooth = value => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t); };

  function move(point, yaw, range) {
    return { x: point.x + Math.cos(yaw) * range, y: point.y + Math.sin(yaw) * range };
  }

  function swimHeading(world, point, ahead) {
    let best;
    let score = -Infinity;
    for (const offset of TURN) {
      const yaw = ahead + offset;
      const samples = [6, 13, 21].map(distance => {
        const to = move(point, yaw, distance);
        return world.sample(to.x, to.y);
      });
      if (samples.some(water => !water.wet || water.depth < .15)) continue;
      const rating = Math.min(.85, ...samples.map(water => water.depth)) * 2 - Math.abs(offset) * .56
        - samples.filter(water => water.reeds).length * .8;
      if (rating > score) { best = yaw; score = rating; }
    }
    return best;
  }

  function plan(world, player, fish, gripZ) {
    if (!fish || fish.id == null) return null;
    const facing = Math.atan2(fish.y - player.y, fish.x - player.x);
    let candidate;
    let merit = -Infinity;
    for (const range of STEPS) {
      for (const offset of TURN) {
        const heading = facing + offset;
        const point = move(player, heading, range);
        const water = world.sample(point.x, point.y);
        if (!water.wet || water.depth < .20) continue;
        const rating = Math.min(.68, water.depth) * 17 - range * .17 - Math.abs(offset) * 5 - (water.reeds ? 11 : 0);
        if (rating <= merit) continue;
        const yaw = swimHeading(world, point, heading);
        if (yaw == null) continue;
        candidate = { point, water, range, yaw, heading };
        merit = rating;
      }
      if (range === 35 && candidate && !candidate.water.reeds) break;
    }
    if (!candidate) return null;
    const { point, water, range, yaw, heading } = candidate;
    const size = Math.cbrt(Math.max(.04, fish.weight ?? .35));
    const depth = Math.min(water.depth - .075, .093 + .045 * size);
    const mode = range <= 35 ? 'hands' : 'net';
    const hands = mode === 'hands';
    const start = { ...move(player, heading - .25, hands ? 12 : 34), z: Math.max(12, (gripZ ?? 13) + (hands ? 9.5 : 5)) };
    const target = { ...point, z: -depth * DEPTH_SCALE };
    const lowerSeconds = mode === 'hands' ? .77 : .93;
    const startingYaw = yaw + 1.03;
    return { mode, start, target, depth, heading, startingYaw, yaw, lowerSeconds,
      speed: clamp(14 + size * 6, 16, 26), pitch: -.16 };
  }

  function sample(motion, elapsed) {
    const p = clamp((elapsed - motion.startedAt) / motion.lowerSeconds, 0, 1);
    const forward = smooth(p / .93);
    const lower = smooth((p - .07) / .93);
    return { point: { x: mix(motion.start.x, motion.target.x, forward),
      y: mix(motion.start.y, motion.target.y, forward), z: mix(motion.start.z, motion.target.z, lower) },
      yaw: mix(motion.startingYaw, motion.departureYaw, smooth((p - .27) / .73)),
      pitch: mix(.13, motion.departurePitch, smooth(p)), swimPhase: p * 4.7 };
  }

  globalThis.FishingRelease = { plan, sample };
})();
