(() => {
  'use strict';

  const key = 'diao-tu-career-v1';
  const fees = { lake: 140, sea: 480 };
  const mapLevels = { creek: 1, pond: 1, lake: 5, sea: 12 };
  const initial = {
    map: 'pond', pondCondition: 'clear', pondDaypart: 'dawn', xp: 0, coins: 120, trainingPoints: 0, catches: 0, kept: [],
    records: {}, permits: [], profile: {}, setup: null, bait: null,
    stamina: 100, skill: 0, accuracy: 0, knowledge: 0, failures: 0,
  };

  function levelFor(xp) {
    return 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 50));
  }

  function load(storage = globalThis.localStorage) {
    try {
      const value = JSON.parse(storage?.getItem(key));
      return { ...structuredClone(initial), ...value, level: levelFor(value?.xp ?? 0) };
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

  globalThis.FishingCareer = { load, save, entry, permit, report, settle, levelFor };
})();
