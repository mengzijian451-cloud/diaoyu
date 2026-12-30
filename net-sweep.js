(() => {
  'use strict';

  const DEPTH_SCALE = 23;
  const MOUTH_POSITION = .525;
  const HANGING_PITCH = 1.42;
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  const mix = (from, to, time) => from + (to - from) * time;

  function mixAngle(from, to, time) {
    const turn = to - from;
    return from + Math.atan2(Math.sin(turn), Math.cos(turn)) * time;
  }

  function body(fish) {
    const z = fish.air > 0 ? fish.air : -(fish.depth ?? 0) * DEPTH_SCALE;
    const mouth = globalThis.FishingFishMesh?.mouth({ ...fish, x: 0, y: 0, angle: 0 }, 0, { pitch: 0, roll: 0 });
    const weight = Number.isFinite(fish.weight) ? fish.weight : 1;
    const fallback = clamp((fish.species === 'crucian' ? 9 : 10.7) * Math.cbrt(Math.max(.028, weight)), 3.1, 27);
    const length = mouth?.x > 0 ? mouth.x / MOUTH_POSITION : fallback;
    return { x: fish.x, y: fish.y, z, angle: fish.angle ?? 0, length, width: length * .16, hanging: Boolean(fish.hanging) };
  }

  function horizontalLength(pose) {
    if (!pose.hanging) return pose.length;
    return Math.hypot(pose.length * Math.cos(HANGING_PITCH), pose.width * Math.sin(HANGING_PITCH));
  }

  function heightGap(net, pose) {
    const ahead = (pose.x - net.x) * Math.cos(net.yaw) + (pose.y - net.y) * Math.sin(net.yaw);
    return pose.z - net.z - ahead * (net.tilt ?? 0);
  }

  function inside(net, pose) {
    if (!(net.radiusX > 0 && net.radiusY > 0)) return false;
    const dx = pose.x - net.x;
    const dy = pose.y - net.y;
    const cos = Math.cos(net.yaw);
    const sin = Math.sin(net.yaw);
    const ahead = dx * cos + dy * sin;
    const across = -dx * sin + dy * cos;
    const heading = pose.angle - net.yaw;
    const axisX = Math.cos(heading);
    const axisY = Math.sin(heading);
    const length = horizontalLength(pose);
    const fits = (along, side = 0) => ((ahead + along * axisX - side * axisY) / net.radiusX) ** 2
      + ((across + along * axisY + side * axisX) / net.radiusY) ** 2 <= 1;
    return fits(0) && fits(length * .52) && fits(-length * .49)
      && fits(length * .12, pose.width * .5) && fits(length * .12, -pose.width * .5);
  }

  function interpolateNet(from, to, time) {
    return { x: mix(from.x, to.x, time), y: mix(from.y, to.y, time), z: mix(from.z, to.z, time),
      yaw: mixAngle(from.yaw, to.yaw, time), tilt: mix(from.tilt ?? 0, to.tilt ?? 0, time),
      radiusX: mix(from.radiusX, to.radiusX, time), radiusY: mix(from.radiusY, to.radiusY, time) };
  }

  function interpolateBody(from, to, time) {
    return { x: mix(from.x, to.x, time), y: mix(from.y, to.y, time), z: mix(from.z, to.z, time),
      angle: mixAngle(from.angle, to.angle, time), width: mix(from.width, to.width, time),
      length: mix(horizontalLength(from), horizontalLength(to), time) };
  }

  function crossing(previousNet, net, previousFish, fish) {
    if (!(heightGap(previousNet, previousFish) > 0 && heightGap(net, fish) <= 0)) return null;

    // Locate the trunk on the moving rim plane, then check its projected footprint at that instant.
    let before = 0;
    let after = 1;
    for (let step = 0; step < 12; step++) {
      const time = (before + after) * .5;
      const rim = interpolateNet(previousNet, net, time);
      const pose = interpolateBody(previousFish, fish, time);
      if (heightGap(rim, pose) > 0) before = time;
      else after = time;
    }
    const time = (before + after) * .5;
    const rim = interpolateNet(previousNet, net, time);
    const pose = interpolateBody(previousFish, fish, time);
    return inside(rim, pose) ? { time, x: pose.x, y: pose.y, z: pose.z } : null;
  }

  globalThis.FishingNetSweep = { body, heightGap, inside, crossing };
})();
