(() => {
  'use strict';

  function point(x, y, z) {
    return { x, y, z };
  }

  function limb(start, end, startRadius, endRadius) {
    const radius = Math.max(startRadius, endRadius);
    return {
      start, end, startRadius, endRadius, name: '横伸的低树枝',
      x: (start.x + end.x) / 2, y: (start.y + end.y) / 2,
      halfX: Math.abs(start.x - end.x) / 2 + radius,
      halfY: Math.abs(start.y - end.y) / 2 + radius,
      minZ: Math.min(start.z, end.z) - radius, maxZ: Math.max(start.z, end.z) + radius,
    };
  }

  function createWorld() {
    const pond = globalThis.FishingWaters.createWorld('pond');
    const target = { x: 540, y: 395 };
    const starts = { shore: { x: 363, y: 419 }, wade: { x: 432, y: 477 }, branch: { x: 372, y: 322 } };
    const branchRoot = point(382, 333, 69);
    const fork = point(451, 356, 53);
    const canopy = [
      limb(branchRoot, fork, 5.8, 4.4),
      limb(fork, point(466, 375, 51), 4.4, 0.9),
      limb(fork, point(471, 325, 61), 3.1, 0.8),
      limb(point(422, 348, 60), point(467, 356, 58), 2.3, 0.55),
      limb(point(396, 338, 66), point(438, 312, 87), 3.2, 0.85),
    ];
    const trunk = [point(353, 337, 0), point(365, 334, 38), branchRoot, point(403, 330, 97), point(405, 321, 125)];
    const scenarios = {
      shore: { name: '碎石岸', subtitle: '脚下稳，身后有退步空间，沿岸可以换线角。' },
      wade: { name: '湿泥浅滩', subtitle: '浅水湿泥，前方很快变深。中鱼先卸力，朝干地斜撤。' },
      branch: { name: '低枝岸', subtitle: '前方有一根横枝。放低竿侧送，鱼近岸再从枝下引出。' },
    };
    return {
      ...pond,
      starts,
      scenarios,
      suggestedCast: { shore: target, wade: target, branch: target },
      comparison: { target, canopy, trunk, runDirection: { x: 1, y: 0.45 } },
    };
  }

  function createTutorialWorld() {
    const pond = globalThis.FishingWaters.createWorld('pond');
    const target = { x: 505, y: 415 };
    return {
      ...pond,
      starts: { shore: { x: 390, y: 420 } },
      scenarios: { shore: { name: '碎石岸', subtitle: '脚下稳，能顺鱼卸力，也方便收线引鱼入网。' } },
      suggestedCast: { shore: target },
      comparison: { target, runDirection: { x: 1, y: -.12 } },
      tutorial: { fish: { id: -2, tag: 'T-01', species: 'carp', name: '鲤鱼', weight: 1.28, power: .88 } },
    };
  }

  globalThis.FishingPondDemo = { createWorld, createTutorialWorld };
})();
