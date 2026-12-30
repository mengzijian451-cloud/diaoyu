(() => {
  'use strict';

  const key = 'diao-tu-career-v1';
  const fees = { lake: 140, sea: 480 };
  const mapLevels = { creek: 1, pond: 1, lake: 5, sea: 12 };
  const serviceParts = { wear: .12, mainWear: .05, knotWear: .16 };
  const serviceLimit = .90;
  const handledWaterLosses = new WeakMap();
  const initial = {
    map: 'pond', pondCondition: 'clear', pondDaypart: 'dawn', xp: 0, coins: 120, trainingPoints: 0, catches: 0, kept: [],
    records: {}, permits: [], profile: {}, setup: null, bait: null,
    stamina: 100, skill: 0, accuracy: 0, knowledge: 0, failures: 0,
    tackleService: { wear: {}, mainWear: {}, knotWear: {} }, fightBests: {},
  };

  const wearValue = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
  const fightKey = key => typeof key === 'string' && /^[a-z0-9_-]+:[a-z0-9_-]+:[a-z0-9_-]+$/i.test(key) && key.length <= 96;

  function restoreService(value) {
    return Object.fromEntries(Object.keys(serviceParts).map(part => [part,
      Object.fromEntries(Object.entries(value?.[part] ?? {}).filter(([key, wear]) => /^[a-z0-9_:-]{3,96}$/i.test(key) && wearValue(wear) > 0)
        .slice(-64).map(([key, wear]) => [key, wearValue(wear)])),
    ]));
  }

  function restoreFightBests(value) {
    return Object.fromEntries(Object.entries(value ?? {}).filter(([key, best]) => fightKey(key)
      && Number.isFinite(best?.fightSeconds) && best.fightSeconds > 0).slice(-64).map(([key, best]) => [key, {
      fightSeconds: best.fightSeconds, safeShare: wearValue(best.safeShare),
      bestSafeShare: Math.max(wearValue(best.safeShare), wearValue(best.bestSafeShare)),
    }]));
  }

  function levelFor(xp) {
    return 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 50));
  }

  function load(storage = globalThis.localStorage) {
    try {
      const value = JSON.parse(storage?.getItem(key));
      return { ...structuredClone(initial), ...value, level: levelFor(value?.xp ?? 0),
        tackleService: restoreService(value?.tackleService), fightBests: restoreFightBests(value?.fightBests),
      };
    } catch {
      return { ...structuredClone(initial), level: 1 };
    }
  }

  function save(career, storage = globalThis.localStorage) {
    try { storage?.setItem(key, JSON.stringify(career)); } catch { /* Play is available without local storage. */ }
  }

  function entry(career, id) {
    const level = mapLevels[id] ?? 1;
    if (career.level < level) return { allowed: false, level, cost: 0 };
    const cost = career.permits.includes(id) ? 0 : fees[id] ?? 0;
    return { allowed: cost === 0, level, cost };
  }

  function permit(career, id) {
    const requirement = entry(career, id);
    if (requirement.allowed) return true;
    if (!requirement.cost || career.coins < requirement.cost) return false;
    career.coins -= requirement.cost;
    career.permits.push(id);
    return true;
  }

  function report(fish, seconds, peak) {
    const weight = Number(fish.weight) || 0.3;
    const length = Math.round((fish.species === 'crucian' ? 28 : 38) * weight ** 0.32);
    const rank = peak < 0.66 ? 'S' : peak < 0.93 ? 'A' : peak < 1.11 ? 'B' : 'C';
    const xp = Math.round(55 + weight * 42 + (rank === 'S' ? 38 : rank === 'A' ? 25 : 0));
    return { species: fish.species, name: fish.name, weight, length, seconds, peak, rank, xp,
      coins: Math.round(18 + weight * 30), training: weight > 1 ? 2 : 1 };
  }

  function settle(career, catchReport, keep) {
    career.xp += catchReport.xp;
    career.level = levelFor(career.xp);
    career.trainingPoints += catchReport.training;
    career.catches += 1;
    career.knowledge = Math.min(100, (career.knowledge ?? 0) + 2);
    if (catchReport.rank === 'S' || catchReport.rank === 'A') career.skill = Math.min(100, (career.skill ?? 0) + 2);
    const previous = career.records[catchReport.species];
    if (!previous || catchReport.weight > previous.weight) career.records[catchReport.species] = catchReport;
    if (keep) {
      career.coins += catchReport.coins;
      career.kept.push({ ...catchReport, caughtAt: Date.now() });
      if (career.kept.length > 60) career.kept.shift();
    }
  }

  function fightBest(career, key, snapshot, caught) {
    const previous = fightKey(key) && career.fightBests?.[key] || null;
    if (!caught || !fightKey(key) || !Number.isFinite(snapshot?.fightSeconds) || snapshot.fightSeconds <= 0) {
      return { previous, best: previous, improved: false, first: false, stabilityImproved: false };
    }
    const first = !previous;
    const safeShare = wearValue(snapshot.safeShare);
    const improved = first || snapshot.fightSeconds < previous.fightSeconds - 1 / 120;
    const oldSafeShare = previous?.bestSafeShare ?? 0;
    const best = improved ? { fightSeconds: snapshot.fightSeconds, safeShare } : { ...previous };
    best.bestSafeShare = Math.max(safeShare, oldSafeShare);
    career.fightBests ??= {};
    career.fightBests[key] = best;
    return { previous, best, improved, first, stabilityImproved: first || safeShare > oldSafeShare + .005 };
  }

  function serviceKeys(state) {
    const { rod, reel, mainLine, leader, hook } = state?.rig?.setup ?? {};
    if (![rod, reel, mainLine, leader, hook].every(value => typeof value === 'string' && /^[a-z0-9_-]{1,18}$/i.test(value))) return null;
    const spool = reel === 'fixed' ? rod : reel;
    return { wear: `leader:${leader}`, mainWear: `spool:${spool}:${mainLine}`, knotWear: `knot:${spool}:${mainLine}:${leader}:${hook}` };
  }

  function getTackleService(career, simulation) {
    const keys = serviceKeys(simulation?.state ?? simulation);
    const book = career.tackleService;
    return Object.fromEntries(Object.keys(serviceParts).map(part => [part, wearValue(book?.[part]?.[keys?.[part]])]));
  }

  function applyServiceWear(career, simulation) {
    const state = simulation?.state;
    if (state?.mode !== 'pond' || state.phase !== 'ready') return false;
    const expected = getTackleService(career, simulation);
    let changed = false;
    for (const [part, wear] of Object.entries(expected)) {
      if (wear <= wearValue(state.line[part])) continue;
      state.line[part] = wear;
      changed = true;
    }
    if (changed) simulation.updateLoadLimit();
    return changed;
  }

  function settleDrowning(career, state) {
    if (state?.mode !== 'pond' || state.phase !== 'fallen' || state.outcome?.code !== 'drowned') return null;
    const recorded = handledWaterLosses.get(state);
    if (recorded) return recorded;
    const usedSpare = Boolean(state.droppedRod);
    const baitLost = Boolean(state.baited && state.baitRemaining > 0);
    const keys = serviceKeys(state);
    const gearAffected = Boolean(keys && (state.player.equipped || usedSpare));
    if (baitLost) Object.assign(state, { baited: false, baitRemaining: 0, baitMountedAt: null });
    const impact = { baitLost, gearAffected, usedSpare, wear: 0, mainWear: 0, knotWear: 0 };
    if (gearAffected) {
      career.tackleService ??= restoreService();
      for (const [part, penalty] of Object.entries(serviceParts)) {
        const entry = career.tackleService[part];
        const before = Math.max(wearValue(state.line[part]), wearValue(entry[keys[part]]));
        impact[part] = Math.max(before, Math.min(serviceLimit, before + penalty));
        entry[keys[part]] = state.line[part] = impact[part];
      }
    }
    handledWaterLosses.set(state, impact);
    return impact;
  }

  function serviceTackle(career, simulation) {
    const state = simulation?.state;
    if (state?.mode !== 'pond' || state.phase !== 'ready' || state.player.waterMode !== 'land' || state.player.wet || state.droppedRod) return false;
    const keys = serviceKeys(state);
    const book = career.tackleService;
    if (!keys || !book) return false;
    let changed = false;
    for (const [part, key] of Object.entries(keys)) {
      if (!Object.hasOwn(book[part], key)) continue;
      delete book[part][key];
      state.line[part] = 0;
      changed = true;
    }
    if (changed) simulation.updateLoadLimit();
    return changed;
  }

  function waterRisk(state, ground) {
    if (state?.mode !== 'pond' || !ground?.wet) return '';
    const { depth } = ground;
    const { waterMode, equipped } = state.player;
    if (waterMode === 'sinking' || waterMode === 'dive' || waterMode === 'swim') return '';
    if (depth >= .45) return equipped ? '接近深水。沉水救回后需整备钓组。' : '接近深水。往深处走会离底，先留出回岸路线。';
    return '';
  }

  globalThis.FishingCareer = { load, save, entry, permit, report, settle, levelFor, fightBest,
    getTackleService, applyServiceWear, settleDrowning, serviceTackle, waterRisk,
  };
})();
