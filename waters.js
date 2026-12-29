(() => {
  'use strict';

  const catalog = [
    {
      id: 'creek', name: '山涧小溪', type: '浅水', minLevel: 1, depthLabel: '0.3–1.5 米',
      description: '清浅急流穿过圆石滩，回水弯适合轻线探浅。', temperature: 16, weather: '晴', wind: '西风 1 级',
      guideSpecies: ['马口', '白条', '溪石斑', '宽鳍鱲'], shoreLabel: '可在浅石滩涉水',
      recommended: { bait: 'dough', setup: { rod: 'soft36', leader: 'fine', hook: 'sleeve', float: 'light', depth: 'shallow', reel: 'fixed' } },
      layers: [
        { name: '表层', depth: '0–0.4 米', species: ['白条', '宽鳍鱲'] },
        { name: '中层', depth: '0.4–0.9 米', species: ['马口'] },
        { name: '石缝', depth: '0.9–1.5 米', species: ['溪石斑'] },
      ],
    },
    {
      id: 'pond', name: '村口野塘', type: '浅水', minLevel: 1, depthLabel: '1–3 米',
      description: '芦苇把浅湾与泥底深槽分开，浮漂和贴底都能找到鱼口。', temperature: 22, weather: '晴', wind: '东南风 2 级',
      guideSpecies: ['鲫鱼', '鲤鱼'], shoreLabel: '可在浅滩涉水',
      recommended: { bait: 'corn', setup: { rod: 'soft36', leader: 'standard', hook: 'general', float: 'stable', depth: 'bottom', reel: 'fixed' } },
      layers: [
        { name: '草湾', depth: '0–1 米', species: ['鲫鱼'] },
        { name: '坡脚', depth: '1–2 米', species: ['鲤鱼', '鲫鱼'] },
        { name: '泥槽', depth: '2 米以下', species: ['鲤鱼'] },
      ],
    },
    {
      id: 'lake', name: '青岚湖', type: '浅水', minLevel: 5, depthLabel: '2–12 米',
      description: '背风浅湾通向陡降的深槽，岸台可绕开陡坡，一竿探入不同水层。', temperature: 18, weather: '多云', wind: '东南风 2 级',
      guideSpecies: ['翘嘴', '鲢鱼', '鳜鱼', '青鱼', '鲤鱼'], shoreLabel: '深水区从岸台作钓',
      recommended: { bait: 'corn', setup: { rod: 'firm45', leader: 'tough', hook: 'general', float: 'stable', depth: 'bottom', reel: 'spin2000' } },
      layers: [
        { name: '表层', depth: '0–2 米', species: ['翘嘴'] },
        { name: '中层', depth: '2–6 米', species: ['鲢鱼', '鳜鱼'] },
        { name: '底层', depth: '6 米以下', species: ['鲤鱼', '青鱼'] },
      ],
    },
    {
      id: 'sea', name: '外海礁区', type: '深海', minLevel: 12, depthLabel: '8–60 米',
      description: '礁边涌浪下有陡降的水底，从连有引桥的锚泊船甲板下钩。', temperature: 24, weather: '有风', wind: '东北风 4 级',
      guideSpecies: ['海鲈', '黄鳍鲷', '章红', '石斑'], shoreLabel: '从锚泊船甲板作钓',
      recommended: { bait: 'shrimp', drag: 0.54, setup: { rod: 'firm45', leader: 'tough', hook: 'general', float: 'stable', depth: 'bottom', reel: 'surf4000' } },
      layers: [
        { name: '近礁', depth: '8–16 米', species: ['海鲈', '黄鳍鲷'] },
        { name: '悬水', depth: '16–32 米', species: ['章红'] },
        { name: '礁底', depth: '32 米以下', species: ['石斑'] },
      ],
    },
  ];

  const configs = {
    creek: {
      // The winding channel meets both ends of the map.
      outline: [[447, -55], [749, -55], [729, 79], [791, 146], [881, 199], [943, 310],
        [881, 429], [792, 511], [849, 618], [845, 756], [502, 756], [544, 648],
        [457, 556], [371, 499], [409, 423], [472, 340], [499, 264], [455, 202], [380, 116]],
      stations: {
        shore: [[363, 417], [537, 410], '溪石回水', '石滩抓地好，流水外侧有回旋鱼口'],
        wade: [[422, 438], [541, 425], '脚踝石滩', '可涉浅水，注意深沟的水色'],
        reed: [[419, 229], [561, 244], '桥头浅弯', '向清浅弯道抛投'],
      },
      reeds: [[537, 154, 23], [655, 472, 34], [814, 334, 24]],
      snags: [[586, 329, 16, 'rock', 0.3, 0.25], [687, 364, 26, 'rock', 0.4, 0.65], [592, 548, 19, 'log', 0.17, -0.42]],
      habitats: [['tail', 696, 296, '急流石脊', 'channel', '深浅交错，钓线易擦石'], ['eddy', 525, 465, '下游回水', 'pool', '碎石外侧有缓水']],
      stocks: [['chub', 'shore', 5], ['bleak', 'reed', 5], ['dace', 'wade', 4], ['streamGrouper', 'tail', 3]],
    },
    lake: {
      outline: [[489, 68], [661, 33], [852, 31], [1021, 70], [1148, 177], [1175, 361],
        [1150, 519], [1053, 605], [884, 671], [663, 675], [502, 625], [412, 549],
        [429, 489], [402, 455], [357, 415], [354, 340], [409, 306], [448, 250], [399, 186], [424, 111]],
      pier: { after: 14, outline: [[357, 413], [388, 413], [388, 348], [354, 348]] },
      stations: {
        shore: [[337, 382], [509, 379], '背风木钓台', '木台伸向深水，走到台沿时留意脚下'],
        wade: [[410, 528], [565, 536], '南侧岸台', '从硬岸伸竿到坡脚深槽'],
        reed: [[380, 158], [532, 156], '青岚芦湾', '近湾水层浅，适合浮钓'],
      },
      reeds: [[558, 220, 45], [487, 303, 24], [946, 556, 45], [1008, 501, 27]],
      snags: [[628, 278, 31, 'log', 0.26, 0.8], [775, 563, 35, 'rock', 0.5, -0.25]],
      habitats: [['shelf', 609, 157, '浅湾回游带', 'reed-edge', '日光穿过的近岸浅水'], ['trench', 728, 437, '青岚深槽', 'channel', '湖底向外逐步加深']],
      stocks: [['carp', 'shore', 5], ['mandarin', 'wade', 4], ['topmouth', 'reed', 5], ['silverCarp', 'shelf', 4], ['blackCarp', 'trench', 4]],
      deck: { x: 350, y: 380.5, width: 76, height: 65, kind: 'deck' },
    },
    sea: {
      // The rectangular recess is an anchored deck attached to the shore by a gangway.
      outline: [[443, -90], [1370, -90], [1370, 800], [430, 800], [400, 652], [481, 572],
        [465, 476], [424, 422], [410, 385], [528, 385], [528, 320], [410, 320],
        [419, 276], [455, 230], [410, 175], [438, 112], [470, 55]],
      stations: {
        shore: [[494, 344], [663, 342], '艏侧甲板', '锚泊船前段，面向礁边水沟'],
        wade: [[497, 370], [646, 425], '艉侧甲板', '船尾走道，深水从舷外开始'],
        reed: [[421, 532], [575, 523], '梯口礁岸', '远离浪头的岩台，可向侧面落竿'],
      },
      reeds: [],
      snags: [[622, 214, 32, 'rock', 0.95, 0.8], [715, 266, 25, 'rock', 0.72, -0.52], [589, 598, 35, 'rock', 0.68, -0.21]],
      habitats: [['reef', 680, 225, '露礁边缘', 'reef', '岩壁边缘容易擦伤钓线'], ['drop', 835, 495, '外海深降', 'channel', '离开礁脊后水深迅速增加']],
      stocks: [['seaBream', 'shore', 5], ['seaBass', 'wade', 5], ['amberjack', 'reef', 4], ['grouper', 'drop', 4]],
      deck: { x: 471, y: 352.5, width: 113, height: 60, kind: 'deck' },
    },
  };

  const point = ([x, y]) => ({ x, y });
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const width = 1200;
  const height = 700;
  const stillWater = Object.freeze({ x: 0, y: 0 });
  const windExposureFields = new Map();

  const pondConditions = Object.freeze([
    { id: 'clear', name: '晴静', weather: '晴', wind: '近静风', temperature: 22,
      summary: '水面平稳，适合观察漂尾和浅水里的鱼。', direction: [0, 0], windStrength: 0, rain: 0, cloud: 0, clarity: 1 },
    { id: 'breeze', name: '岸风', weather: '晴间有云', wind: '东南风 3 级', temperature: 21,
      summary: '东南风把漂推向西北，草湾和上风岸相对平稳。', direction: [-.87, -.49], windStrength: .55, rain: 0, cloud: .22, clarity: .96 },
    { id: 'drizzle', name: '细雨', weather: '小雨', wind: '偏西风 2 级', temperature: 20,
      summary: '细雨压低反光，漂向东缓移，有鱼会在较浅的水层巡游。', direction: [.95, .31], windStrength: .24, rain: .46, cloud: .72, clarity: .86 },
  ].map(({ direction, windStrength, ...preset }) => {
    const span = Math.hypot(...direction) || 1;
    return Object.freeze({ ...preset, windStrength, windX: direction[0] * windStrength / span, windY: direction[1] * windStrength / span });
  }));

  const pondDayparts = Object.freeze([
    { id: 'dawn', name: '清晨', clock: '06:20', temperatureOffset: 0, summary: '岸边光线柔和，可在草缘观察浅层鱼。' },
    { id: 'noon', name: '正午', clock: '12:30', temperatureOffset: 2, summary: '开阔处日光强，试试草荫或更深的钓层。' },
    { id: 'dusk', name: '傍晚', clock: '17:40', temperatureOffset: 1, summary: '低角度日光在水面拉出亮带，回湾浅缘可以试饵。' },
  ].map(part => Object.freeze(part)));

  function pondWindExposure(pond, condition) {
    if (!condition.windStrength) return () => 0;
    if (windExposureFields.has(condition.id)) return windExposureFields.get(condition.id);
    const { windX, windY, windStrength } = condition;
    const ux = -windX / windStrength;
    const uy = -windY / windStrength;
    const shore = pond.pond.map((a, i, points) => {
      const b = points[(i + 1) % points.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      return { x: a.x, y: a.y, dx, dy, across: ux * dy - uy * dx };
    }).filter(edge => Math.abs(edge.across) > 1e-6);
    const spacing = 24;
    const columns = Math.ceil(pond.width / spacing) + 1;
    const rows = Math.ceil(pond.height / spacing) + 1;
    const field = new Float32Array(columns * rows);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        const x = i * spacing;
        const y = j * spacing;
        if (pond.signedBankDistance(x, y) <= 0) continue;
        let fetch = Infinity;
        for (const edge of shore) {
          const dx = edge.x - x;
          const dy = edge.y - y;
          const alongEdge = (dx * uy - dy * ux) / edge.across;
          if (alongEdge < 0 || alongEdge > 1) continue;
          const length = (dx * edge.dy - dy * edge.dx) / edge.across;
          if (length >= 0) fetch = Math.min(fetch, length);
        }
        // The surface gradually opens up downwind of the bank over roughly a few rod lengths.
        field[j * columns + i] = .12 + .88 * (1 - Math.exp(-fetch / 125));
      }
    }
    const at = (x, y) => {
      const gx = clamp(x / spacing, 0, columns - 1.001);
      const gy = clamp(y / spacing, 0, rows - 1.001);
      const ix = Math.floor(gx);
      const iy = Math.floor(gy);
      const tx = gx - ix;
      const ty = gy - iy;
      const first = iy * columns + ix;
      const second = first + columns;
      return (field[first] * (1 - tx) + field[first + 1] * tx) * (1 - ty)
        + (field[second] * (1 - tx) + field[second + 1] * tx) * ty;
    };
    windExposureFields.set(condition.id, at);
    return at;
  }

  function makeOutline(config) {
    const vertices = config.outline.map(point);
    if (config.pier) vertices.splice(config.pier.after + 1, 0, ...config.pier.outline.map(point));
    // Preserve the pier and deck's right-angle edges.
    if (config.deck) return vertices;
    return vertices.flatMap((here, i) => {
      const before = vertices[(i + vertices.length - 1) % vertices.length];
      const after = vertices[(i + 1) % vertices.length];
      return [point([here.x * 0.87 + before.x * 0.13, here.y * 0.87 + before.y * 0.13]),
        here, point([here.x * 0.87 + after.x * 0.13, here.y * 0.87 + after.y * 0.13])];
    });
  }

  function makeBankDistance(outline) {
    const segments = outline.map((a, i) => {
      const b = outline[(i + 1) % outline.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      return { a, b, dx, dy, inverseLength: 1 / (dx * dx + dy * dy) };
    });
    return function signedBankDistance(x, y) {
      let wet = false;
      let best = Infinity;
      for (const { a, b, dx, dy, inverseLength } of segments) {
        if ((a.y > y) !== (b.y > y) && x < a.x + dx * (y - a.y) / dy) wet = !wet;
        const px = x - a.x;
        const py = y - a.y;
        const t = clamp((px * dx + py * dy) * inverseLength, 0, 1);
        best = Math.min(best, (px - t * dx) ** 2 + (py - t * dy) ** 2);
      }
      return (wet ? 1 : -1) * Math.sqrt(best);
    };
  }

  function depthAt(id, bank, x, y) {
    if (id === 'sea') return Math.min(60, 8 + Math.min(bank, 150) * 0.038 + Math.max(0, x - 690) * 0.086);
    if (id === 'creek') {
      const riffle = 0.81 + 0.12 * Math.sin(y / 71) + 0.07 * Math.cos(x / 37);
      return Math.min(1.5, bank / 77 * riffle + 0.08 * (1 - Math.exp(-bank / 12)));
    }
    const deepChannel = Math.max(0, 1 - Math.abs(y - 0.30 * x - 222) / 166);
    return Math.min(12, bank / 45 + Math.min(6.7, bank / 40) * deepChannel * 0.96);
  }

  function flowAt(id, x, y, depth) {
    if (depth <= 0) return stillWater;
    const shoreline = clamp(depth * 2.2, 0.04, 1);
    if (id === 'creek') {
      const downstream = (3.0 + depth * 2.5) * shoreline;
      return { x: downstream * 0.79 * Math.sin((y - 114) / 65), y: downstream };
    }
    if (id === 'sea') return { x: 2.8 + 0.35 * Math.sin(y * 0.023), y: 1.6 };
    if (id === 'lake') return { x: (0.25 - 0.16 * Math.sin(y * 0.024)) * shoreline, y: 0.5 * shoreline };
    return { x: (-0.40 + (y - 380) * 0.0012) * shoreline, y: (-0.22 - (x - 620) * 0.0007) * shoreline };
  }

  function createWorld(id = 'pond', { condition = 'clear', daypart = 'dawn' } = {}) {
    const info = catalog.find(item => item.id === id) ?? catalog[1];
    if (info.id === 'pond') {
      const pond = globalThis.FishingWorld;
      const weather = pondConditions.find(preset => preset.id === condition) ?? pondConditions[0];
      const light = pondDayparts.find(preset => preset.id === daypart) ?? pondDayparts[0];
      const exposureAt = pondWindExposure(pond, weather);
      const weatherInfo = { ...info, temperature: weather.temperature + light.temperatureOffset, weather: weather.weather, wind: weather.wind };
      return { ...pond, id: info.id, info: weatherInfo, condition: weather, daypart: light, sample(x, y) {
        const ground = pond.sample(x, y);
        const current = flowAt(info.id, x, y, ground.depth);
        const windExposure = ground.wet ? exposureAt(x, y) * (1 - ground.cover * .66) : 0;
        const windDrift = 7 * windExposure;
        const surfaceCurrent = windDrift > 0 ? { x: current.x + weather.windX * windDrift, y: current.y + weather.windY * windDrift } : current;
        return { ...ground, current, surfaceCurrent, windExposure };
      } };
    }
    const config = configs[info.id];
    const pond = makeOutline(config);
    const signedBankDistance = makeBankDistance(pond);
    const naturalBankDistance = config.pier ? makeBankDistance(config.outline.map(point)) : null;
    const reeds = config.reeds.map(([x, y, radius]) => ({ x, y, radius }));
    const snags = config.snags.map(([x, y, radius, kind, height, angle]) => ({ x, y, radius, kind, height, angle }));
    const zones = config.habitats.map(([id, x, y, name, habitat, hint]) => ({ id, x, y, name, habitat, hint }));
    const starts = {};
    const suggestedCast = {};
    const scenarios = {};
    for (const [slot, [start, target, name, subtitle]] of Object.entries(config.stations)) {
      starts[slot] = point(start);
      suggestedCast[slot] = point(target);
      scenarios[slot] = { name, subtitle };
      zones.push({ id: slot, ...starts[slot], name, habitat: 'bank', hint: subtitle });
    }

    const fishStock = config.stocks.map(([species, zone, count]) => ({ species, count,
      center: suggestedCast[zone] ?? zones.find(item => item.id === zone) }));

    function sample(x, y) {
      const bank = signedBankDistance(x, y);
      const wet = bank > 0;
      // The platform changes footing without raising the waterbed around its rails.
      const waterbed = wet && naturalBankDistance ? Math.max(bank, naturalBankDistance(x, y)) : bank;
      const depth = wet ? depthAt(info.id, waterbed, x, y) : 0;
      const deep = wet && depth > 0.65;
      const isSea = info.id === 'sea';
      const isCreek = info.id === 'creek';
      const deck = !wet && config.deck && Math.abs(x - config.deck.x) <= config.deck.width / 2
        && Math.abs(y - config.deck.y) <= config.deck.height / 2;
      const snag = snags.find(item => (x - item.x) ** 2 + (y - item.y) ** 2 < item.radius ** 2) ?? null;
      let cover = snag ? 0.7 : 0;
      let reedContact = null;
      for (const reed of reeds) {
        const d = Math.hypot(x - reed.x, y - reed.y) / reed.radius;
        if (d < 1) reedContact = reed;
        cover = Math.max(cover, clamp(1 - (d - 0.65) / 1.4, 0, 1));
      }
      const softBank = !isSea && !isCreek && y > 455 && y < 505 && Math.abs(bank) < 39;
      const terrain = deck ? 'deck' : wet ? (softBank ? 'mud' : reedContact ? 'reed-bed' : 'shoal')
        : (isSea || isCreek || bank > -53 ? 'gravel' : 'grass');
      const bottom = wet ? (snag || isSea || isCreek ? 'gravel' : cover > 0.31 ? 'vegetation' : depth > 1.8 ? 'silt' : 'sand') : null;
      const habitat = wet ? (isSea ? (snag ? 'reef' : 'channel') : cover > 0.35 ? 'reed-edge' : depth > (isCreek ? 0.92 : 4) ? 'channel' : 'flat') : null;
      const grip = wet ? (isSea ? 0.12 : softBank ? 0.16 : isCreek ? 0.38 : 0.31) : (deck ? 0.94 : 0.89);
      const current = flowAt(info.id, x, y, depth);
      return { depth, grip, wet, deep, reeds: reedContact, bank, terrain, bottom, habitat, shelf: wet && !deep,
        steepness: wet ? (isSea ? 0.78 : softBank ? 0.45 : 0.21) : 0.12, cover, snag, current };
    }

    return { width, height, id: info.id, info, pond, starts, suggestedCast, scenarios, zones, reeds, snags, fishStock,
      platforms: config.deck ? [config.deck] : [], sample, signedBankDistance };
  }

  globalThis.FishingWaters = { catalog, pondConditions, pondDayparts, createWorld };
})();
