(() => {
  'use strict';

  const NEWTONS_PER_LOAD = 95;
  const UNITS_PER_METER = 25;

  const CATALOG = {
    rod: {
      soft36: {
        id: 'soft36', name: '3.6 米柔调', description: '受力时竿身参与弯曲，近岸控线容易。',
        length: 90, mainLength: 102, compliance: 0.62, tipFlexMPerN: 0.0021, bendFactor: 0.92, action: 0.42,
        tipLimit: 1.35, raisedTipLimit: 0.88, highStickStart: 1.27,
      },
      firm45: {
        id: 'firm45', name: '4.5 米快调', description: '够得更远，主要靠梢弯曲，急冲时更容易形成负荷峰值。',
        length: 112.5, mainLength: 125, compliance: 0.43, tipFlexMPerN: 0.0013, bendFactor: 0.74, action: 0.74,
        tipLimit: 1.48, raisedTipLimit: 0.85, highStickStart: 1.23,
      },
      creek21: {
        id: 'creek21', name: '2.1 米溪流软调竿', description: '超轻软调，配小型纺车轮观察泄力和竿身弯曲。',
        length: 52.5, mainLength: 63, compliance: .78, tipFlexMPerN: .0034, bendFactor: 1.18, action: .32,
        tipLimit: 1.03, raisedTipLimit: .63, highStickStart: 1.22,
      },
    },
    leader: {
      fine: {
        id: 'fine', name: '细尼龙子线', description: '线细且有延伸，草边隐蔽，受磨后承载下降较快。',
        length: 18, compliance: 0.48, limit: 0.89, mainLimit: 1.45, knotLimit: 1.17,
        abrasion: 1.3, visibility: 0.72,
      },
      standard: {
        id: 'standard', name: '通用尼龙子线', description: '延展与耐磨均衡，适合从空岸开始练习。',
        length: 21, compliance: 0.38, limit: 1.13, mainLimit: 1.45, knotLimit: 1.24,
        abrasion: 1, visibility: 1,
      },
      tough: {
        id: 'tough', name: '耐磨碳子线', description: '摩擦掉强度较慢，伸长较少，同样冲刺会更直接传给竿和钩。',
        length: 24, compliance: 0.29, limit: 1.46, mainLimit: 1.45, knotLimit: 1.31,
        abrasion: 0.57, visibility: 0.96,
      },
      nylon15: {
        id: 'nylon15', name: '1.5 号尼龙', description: '有延展的练习线，先用泄力卸掉急冲峰值。',
        length: 17, compliance: .49, limit: .68, mainLimit: .79, knotLimit: .73,
        abrasion: 1.18, visibility: .82,
      },
    },
    mainLine: {
      main30: { id: 'main30', name: '30 米主线', meters: 30, length: 30 * UNITS_PER_METER, description: '适合近岸，渔轮最多从这卷线中放出 30 米。' },
      main60: { id: 'main60', name: '60 米主线', meters: 60, length: 60 * UNITS_PER_METER, description: '适合湖塘，实际可用长度还受渔轮线杯限制。' },
      main120: { id: 'main120', name: '120 米主线', meters: 120, length: 120 * UNITS_PER_METER, description: '适合深水轮钓，实际上线以线杯容量为上限。' },
    },
    hook: {
      sleeve: {
        id: 'sleeve', name: '小袖钩', description: '开口小、钩条细，适配小饵团和轻口。',
        size: 1, limit: 0.98, hold: 0.89,
      },
      general: {
        id: 'general', name: '通用单钩', description: '中等钩门，可搭中号面饵或剥小的玉米粒。',
        size: 2, limit: 1.34, hold: 1,
      },
      wide: {
        id: 'wide', name: '宽门鲤钩', description: '粗钩条留出大颗粒的空间，对小鱼较难入口。',
        size: 3, limit: 1.58, hold: 1.12,
      },
    },
    float: {
      light: {
        id: 'light', name: '细尾轻漂', description: '轻啄时漂尾动作明显，水面扰动也更容易传进来。',
        sensitivity: 1.3, damping: 0.83,
      },
      stable: {
        id: 'stable', name: '稳漂', description: '配重较稳，细小试口的动作较轻。',
        sensitivity: 1, damping: 1,
      },
    },
    reel: {
      fixed: { id: 'fixed', name: '固定线手竿', description: '定长钓线，靠脚步与竿角卸力。', capacity: 0, rate: 0, drag: 0 },
      spin2000: { id: 'spin2000', name: '纺车轮 2000 型', description: '5.2:1 齿比，适合野塘和湖岸，可调泄力。', capacity: 1500, rate: 42, drag: 0.72 },
      surf4000: { id: 'surf4000', name: '海钓轮 4000 型', description: '较大的线杯和泄力范围，可应对远投、深槽。', capacity: 3000, rate: 55, drag: 0.88 },
      spin1000: { id: 'spin1000', name: '纺车轮 1000 型', description: '轻量轮，能收放线，并可预先调低泄力。', capacity: 800, rate: 38, drag: .30 },
    },
    depth: {
      shallow: {
        id: 'shallow', name: '浅层 0.45 米', description: '在近岸水体上层呈饵。', meters: 0.45,
      },
      mid: {
        id: 'mid', name: '悬饵 0.9 米', description: '钩饵在水面下 0.9 米内悬停。', meters: 0.9,
      },
      bottom: {
        id: 'bottom', name: '贴底', description: '按落点水深调漂，钩饵在水底上方。', meters: null,
      },
    },
  };

  const DEFAULT_SETUP = Object.freeze({
    rod: 'soft36', leader: 'standard', mainLine: 'main120', hook: 'general', float: 'stable', depth: 'mid', reel: 'fixed',
  });

  const TUTORIAL_SETUP = Object.freeze({
    rod: 'creek21', reel: 'spin1000', mainLine: 'main30', leader: 'nylon15',
    hook: 'sleeve', float: 'light', depth: 'shallow',
  });

  const PRESETS = {
    light: {
      id: 'light', name: '轻口', description: '短柔竿、细子线、小袖钩和细尾漂，适合草边小鱼。',
      setup: { rod: 'soft36', leader: 'fine', hook: 'sleeve', float: 'light', depth: 'shallow' },
    },
    reelLight: {
      id: 'reelLight', name: '轻口轮竿', description: '轻线、小袖钩加纺车轮，适合草湾浅层收线和抄小鱼。',
      setup: { rod: 'soft36', leader: 'fine', hook: 'sleeve', float: 'light', depth: 'shallow', reel: 'spin2000' },
    },
    balanced: {
      id: 'balanced', name: '通用', description: '柔调短竿配通用钩线，便于读漂和练走位。',
      setup: DEFAULT_SETUP,
    },
    abrasion: {
      id: 'abrasion', name: '抗磨', description: '长快调竿配耐磨子线和宽门钩，能下探深槽。',
      setup: { rod: 'firm45', leader: 'tough', hook: 'wide', float: 'stable', depth: 'bottom' },
    },
  };

  for (const options of Object.values(CATALOG)) {
    for (const item of Object.values(options)) Object.freeze(item);
    Object.freeze(options);
  }
  Object.freeze(CATALOG);
  for (const preset of Object.values(PRESETS)) {
    Object.freeze(preset.setup);
    Object.freeze(preset);
  }
  Object.freeze(PRESETS);

  function buildRig(setup = DEFAULT_SETUP) {
    const parts = {};
    const selected = {};
    for (const slot of Object.keys(DEFAULT_SETUP)) {
      const options = CATALOG[slot];
      const id = setup?.[slot];
      const item = Object.hasOwn(options, id) ? options[id] : options[DEFAULT_SETUP[slot]];
      parts[slot] = item;
      selected[slot] = item.id;
    }
    const { rod, leader, mainLine, reel } = parts;
    const stiffness = 0.023 / (rod.compliance + leader.compliance);
    return {
      ...parts,
      setup: selected,
      reel: { ...reel, ratedCapacity: reel.capacity, capacity: Math.min(reel.capacity, mainLine.length) },
      lineLength: Math.min(rod.mainLength, mainLine.length) + leader.length,
      stiffness,
      stiffnessNewtonsPerMeter: stiffness * NEWTONS_PER_LOAD * UNITS_PER_METER,
      bendFactor: rod.bendFactor,
    };
  }

  function hookDepth(rig, waterDepth) {
    if (!Number.isFinite(waterDepth) || waterDepth <= 0) return 0;
    const aboveBed = Math.min(0.06, waterDepth * 0.25);
    return Math.min(rig.depth.meters ?? waterDepth, waterDepth - aboveBed);
  }

  function clampUnit(value = 0) {
    return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
  }

  function loadLimits(rig, { wear, pitch = 0, mainWear, knotWear } = {}) {
    const { rod, leader, hook } = rig;
    const highStick = clampUnit((pitch - rod.highStickStart) / 0.13);
    const tipLimit = rod.tipLimit - (rod.tipLimit - rod.raisedTipLimit) * highStick;
    return [
      { id: 'leader', name: '子线', limit: leader.limit - 0.37 * clampUnit(wear) },
      { id: 'main', name: '主线', limit: leader.mainLimit - 0.44 * clampUnit(mainWear) },
      { id: 'knot', name: '线结', limit: leader.knotLimit - 0.4 * clampUnit(knotWear) },
      { id: 'hook', name: '鱼钩', limit: hook.limit },
      { id: 'tip', name: '竿尖', limit: tipLimit },
    ].map(part => ({ ...part, limitNewtons: part.limit * NEWTONS_PER_LOAD }));
  }

  function weakPoint(rig, condition) {
    return loadLimits(rig, condition).reduce((weakest, part) => part.limit < weakest.limit ? part : weakest);
  }

  globalThis.FishingTackle = { CATALOG, DEFAULT_SETUP, TUTORIAL_SETUP, PRESETS, buildRig, hookDepth, weakPoint, loadLimits, NEWTONS_PER_LOAD, UNITS_PER_METER };
})();
