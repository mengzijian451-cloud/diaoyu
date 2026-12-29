(() => {
  'use strict';

  const width = 1200;
  const height = 700;
  const outline = [
    [514, 111], [600, 85], [702, 84], [765, 73], [866, 89], [961, 123],
    [1035, 168], [1084, 228], [1106, 302], [1099, 380], [1115, 460],
    [1084, 530], [1022, 588], [947, 611], [833, 607], [742, 633],
    [665, 641], [585, 616], [519, 606], [463, 574], [421, 537], [405, 498],
    [386, 455], [398, 415], [399, 375], [379, 332], [382, 291], [411, 249],
    [434, 205], [471, 172],
  ].map(([x, y]) => ({ x, y }));

  // The sampled bank and painted shoreline follow the same rounded outline.
  const pond = outline.flatMap((point, index) => {
    const previous = outline[(index + outline.length - 1) % outline.length];
    const next = outline[(index + 1) % outline.length];
    const a = { x: point.x * 0.83 + previous.x * 0.17, y: point.y * 0.83 + previous.y * 0.17 };
    const b = { x: point.x * 0.83 + next.x * 0.17, y: point.y * 0.83 + next.y * 0.17 };
    return [a, { x: (a.x + 2 * point.x + b.x) / 4, y: (a.y + 2 * point.y + b.y) / 4 }, b];
  });

  const reeds = [
    { x: 555, y: 270, radius: 47 },
    { x: 522, y: 194, radius: 26 },
    { x: 997, y: 526, radius: 43 },
    { x: 961, y: 566, radius: 19 },
  ];

  const snags = [
    { x: 650, y: 219, radius: 28, kind: 'log', height: 0.18, angle: 0.44 },
    { x: 985, y: 477, radius: 27, kind: 'log', height: 0.23, angle: -0.82 },
  ];

  const starts = { shore: { x: 363, y: 419 }, wade: { x: 432, y: 477 }, reed: { x: 371, y: 261 } };
  const suggestedCast = { shore: { x: 513, y: 435 }, wade: { x: 548, y: 454 }, reed: { x: 512, y: 298 } };
  const scenarios = {
    shore: { name: '碎石坡脚', subtitle: '坡面稳，前方是泥槽入口' },
    wade: { name: '湿泥浅滩', subtitle: '离陡坎近，冲刺时容易打滑' },
    reed: { name: '北岸草湾', subtitle: '草尖缓水，留意钓线碰草' },
  };

  const zones = [
    { id: 'reed', x: 487, y: 324, name: '草尖浅湾', habitat: 'reed-edge', hint: '水草外侧的缓水' },
    { id: 'shore', x: 332, y: 399, name: '碎石坡脚', habitat: 'flat', hint: '远一些是泥槽入口' },
    { id: 'wade', x: 427, y: 518, name: '湿泥浅滩', habitat: 'flat', hint: '水色转暗处是陡坎' },
    { id: 'channel', x: 675, y: 451, name: '泥底深槽', habitat: 'channel', hint: '从坡脚向塘心斜切' },
    { id: 'log', x: 669, y: 195, name: '倒木', habitat: 'pool', hint: '钩线碰到木枝可能磨损' },
  ];

  const shelf = { x: 501, y: 284, width: 150, height: 113, angle: -0.32 };
  const channel = { x: 703, y: 467, width: 244, height: 100, angle: -0.48 };
  const ramp = { x: 371, y: 405, width: 124, height: 125, angle: 0.16 };
  const siltBar = { x: 425, y: 481, width: 76, height: 48, angle: -0.37 };
  const shortGrass = { x: 390, y: 243, width: 104, height: 116, angle: 0.35 };
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

  function influence(x, y, patch) {
    const dx = x - patch.x;
    const dy = y - patch.y;
    const cosine = Math.cos(patch.angle);
    const sine = Math.sin(patch.angle);
    const along = (dx * cosine + dy * sine) / patch.width;
    const across = (dy * cosine - dx * sine) / patch.height;
    const remaining = Math.max(0, 1 - along * along - across * across);
    return remaining * remaining;
  }

  function distanceToSegmentSquared(x, y, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const portion = ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy);
    const t = Math.max(0, Math.min(1, portion));
    return (x - a.x - t * dx) ** 2 + (y - a.y - t * dy) ** 2;
  }

  function signedBankDistance(x, y) {
    let inside = false;
    let distanceSquared = Infinity;
    for (let i = 0; i < pond.length; i++) {
      const a = pond[i];
      const b = pond[(i + 1) % pond.length];
      if ((a.y > y) !== (b.y > y) && x < a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y)) {
        inside = !inside;
      }
      distanceSquared = Math.min(distanceSquared, distanceToSegmentSquared(x, y, a, b));
    }
    return (inside ? 1 : -1) * Math.sqrt(distanceSquared);
  }

  function sample(x, y) {
    const bank = signedBankDistance(x, y);
    const wet = bank > 0;
    const siltyBank = clamp(influence(x, y, siltBar) * 1.47, 0, 1);
    const flat = influence(x, y, shelf) * clamp((378 - y) / 53, 0, 1);
    const trench = wet ? influence(x, y, channel) * clamp((bank - 59) / 92, 0, 1) : 0;
    const depth = wet ? Math.min(4.3, bank / 75 * (1 - flat * 0.54) + trench * 1.1) : 0;
    const gravel = influence(x, y, ramp);
    const grass = influence(x, y, shortGrass);
    const steepness = wet ? clamp(0.27 + trench * 0.45 - flat * 0.21 + siltyBank * 0.18, 0, 1) : 0.08 + gravel * 0.18;
    let cover = 0;
    let reedContact = null;
    for (const reed of reeds) {
      const distance = Math.hypot(x - reed.x, y - reed.y) / reed.radius;
      if (distance < 1) reedContact = reed;
      cover = Math.max(cover, clamp(1 - (distance - 0.65) / 1.35, 0, 1));
    }
    const plantCover = cover;
    const snag = snags.find((obstacle) => (x - obstacle.x) ** 2 + (y - obstacle.y) ** 2 < obstacle.radius ** 2) ?? null;
    if (snag) cover = Math.max(0.6, cover);
    const mud = siltyBank > 0.26 && bank > -20;
    const terrain = wet ? (mud ? 'mud' : flat > 0.25 ? 'reed-bed' : 'shoal') : (mud ? 'mud' : gravel > 0.23 ? 'gravel' : 'grass');
    const bottom = wet ? (trench > 0.26 || mud ? 'silt' : plantCover > 0.3 ? 'vegetation' : gravel > 0.23 ? 'gravel' : 'sand') : null;
    const habitat = wet ? (trench > 0.31 ? 'channel' : plantCover > 0.23 || flat > 0.31 ? 'reed-edge' : depth > 1.75 ? 'pool' : 'flat') : null;
    const grip = wet ? 0.33 - siltyBank * 0.19 + flat * 0.04 : 0.88 - (bank > -15 ? siltyBank * 0.4 : grass * 0.08);
    return { depth, grip, wet, deep: depth > 0.65, reeds: reedContact, bank, terrain, bottom, habitat, shelf: wet && depth <= 0.65, steepness, cover, snag };
  }

  globalThis.FishingWorld = { width, height, pond, reeds, snags, zones, starts, suggestedCast, scenarios, sample, signedBankDistance };
})();
