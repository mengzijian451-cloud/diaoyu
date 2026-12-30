(() => {
  'use strict';

  const TICK = 0.1;
  const BOTTOM_CLEARANCE = 0.07;
  const CLOUD_LIFETIME = 9;
  const CLOUD_LIMIT = 24;
  const PRESENTATION_SPEED = 0.38;
  const WITHDRAW_SPEED = 0.80;
  const DEPTH_SCALE = 23;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const blend = (a, b, amount) => a + (b - a) * amount;
  const turnToward = (angle, bearing) => Math.atan2(Math.sin(bearing - angle), Math.cos(bearing - angle));

  const BAITS = Object.freeze({
    dough: Object.freeze({ id: 'dough', name: '软面团', cornFraction: 0, grain: 0.17, atomization: 0.78, scent: 1.08, life: 34 }),
    corn: Object.freeze({ id: 'corn', name: '玉米粒', cornFraction: 1, grain: 0.76, atomization: 0.08, scent: 0.88, life: 68 }),
    worm: Object.freeze({ id: 'worm', name: '蚯蚓', cornFraction: 0, animalFraction: 0.9, flavor: '腥', grain: 0.31, atomization: 0.18, scent: 1.23, life: 47 }),
    shrimp: Object.freeze({ id: 'shrimp', name: '鲜虾', cornFraction: 0, animalFraction: 1, flavor: '鲜腥', grain: 0.58, atomization: 0.25, scent: 1.36, life: 57 }),
    loach: Object.freeze({ id: 'loach', name: '泥鳅', cornFraction: 0, animalFraction: 1, flavor: '浓腥', grain: 0.84, atomization: 0.12, scent: 1.14, life: 78 }),
  });

  const SPECIES = {
    crucian: { name: '鲫鱼', minWeight: 0.10, sizeRange: 0.32, cruise: 11, approach: 16, alarmLoss: 0.072, radius: 102 },
    carp: { name: '鲤鱼', minWeight: 0.85, sizeRange: 2.25, cruise: 14, approach: 19, alarmLoss: 0.051, radius: 130 },
    chub: { name: '马口', minWeight: 0.08, sizeRange: 0.22, cruise: 17, approach: 23, alarmLoss: 0.085, radius: 137,
      depth: 0.54, tolerance: 0.48, hook: 1, food: 'mixed', power: 0.72, endurance: 0.64, fightingStyle: 'dart' },
    bleak: { name: '白条', minWeight: 0.06, sizeRange: 0.15, cruise: 18, approach: 26, alarmLoss: 0.080, radius: 121,
      depth: 0.25, tolerance: 0.53, hook: 1, food: 'plant', power: 0.53, endurance: 0.49, fightingStyle: 'dart' },
    dace: { name: '宽鳍鱲', minWeight: 0.08, sizeRange: 0.26, cruise: 16, approach: 24, alarmLoss: 0.080, radius: 127,
      depth: 0.39, tolerance: 0.47, hook: 1, food: 'mixed', power: 0.67, endurance: 0.64, fightingStyle: 'dart' },
    streamGrouper: { name: '溪石斑', minWeight: 0.10, sizeRange: 0.38, cruise: 12, approach: 20, alarmLoss: 0.068, radius: 132,
      depth: 'bottom', tolerance: 0.52, hook: 1, food: 'animal', power: 0.78, endurance: 0.71, fightingStyle: 'dive' },
    topmouth: { name: '翘嘴', minWeight: 0.29, sizeRange: 2.80, cruise: 23, approach: 29, alarmLoss: 0.07, radius: 173,
      depth: 0.78, tolerance: 1.14, hook: 2, food: 'animal', power: 1.06, endurance: 0.88, fightingStyle: 'jump' },
    mandarin: { name: '鳜鱼', minWeight: 0.48, sizeRange: 3.25, cruise: 14, approach: 24, alarmLoss: 0.046, radius: 150,
      depth: 'bottom', tolerance: 1.5, hook: 2, food: 'animal', power: 1.17, endurance: 1.09, fightingStyle: 'dive' },
    silverCarp: { name: '鲢鱼', minWeight: 0.75, sizeRange: 4.20, cruise: 19, approach: 28, alarmLoss: 0.055, radius: 174,
      depth: 2.6, tolerance: 1.66, hook: 2, food: 'plant', power: 1.19, endurance: 1.14, fightingStyle: 'jump' },
    blackCarp: { name: '青鱼', minWeight: 1.25, sizeRange: 6.8, cruise: 15, approach: 24, alarmLoss: 0.047, radius: 170,
      depth: 'bottom', tolerance: 1.68, hook: 3, food: 'mixed', power: 1.34, endurance: 1.37, fightingStyle: 'dive' },
    seaBass: { name: '海鲈', minWeight: 0.92, sizeRange: 6.5, cruise: 25, approach: 32, alarmLoss: 0.067, radius: 197,
      depth: 3.7, tolerance: 3.0, hook: 3, food: 'animal', power: 1.30, endurance: 1.26, fightingStyle: 'jump' },
    seaBream: { name: '黄鳍鲷', minWeight: 0.59, sizeRange: 3.80, cruise: 20, approach: 26, alarmLoss: 0.056, radius: 173,
      depth: 'bottom', tolerance: 2.6, hook: 2, food: 'mixed', power: 1.14, endurance: 1.16, fightingStyle: 'dart' },
    amberjack: { name: '章红', minWeight: 2.50, sizeRange: 10.20, cruise: 29, approach: 34, alarmLoss: 0.045, radius: 200,
      depth: 7.8, tolerance: 3.7, hook: 3, food: 'animal', power: 1.48, endurance: 1.48, fightingStyle: 'rush' },
    grouper: { name: '石斑', minWeight: 2.25, sizeRange: 13.70, cruise: 18, approach: 28, alarmLoss: 0.039, radius: 181,
      depth: 'bottom', tolerance: 3.9, hook: 3, food: 'animal', power: 1.55, endurance: 1.65, fightingStyle: 'dive' },
  };

  function mixBait(cornFraction) {
    const portion = Number.isFinite(cornFraction) ? clamp(cornFraction, 0, 1) : 0.5;
    return {
      id: 'mix',
      name: `自制饵 · ${Math.round(portion * 100)}% 玉米`,
      cornFraction: portion,
      grain: blend(0.15, 0.63, portion),
      atomization: blend(0.77, 0.18, portion),
      scent: 1.1 - Math.abs(portion - 0.40) * 0.22,
      life: blend(27, 55, portion),
    };
  }

  function noonExposure(water, condition) {
    const sun = 1 - clamp(condition?.cloud ?? 0, 0, 1) * 0.77;
    return sun * (1 - clamp(water.cover ?? 0, 0, 1) * 0.87);
  }

  function daypartDepth(fish, water, condition, daypart) {
    const crucian = fish.species === 'crucian';
    if (daypart?.id === 'noon') return noonExposure(water, condition) * (crucian ? 0.39 : 0.19);
    if (daypart?.id === 'dusk') return -(crucian ? 0.12 : 0.23);
    return 0;
  }

  function patrolPreference(fish, condition, daypart) {
    const crucian = fish.species === 'crucian';
    if (daypart?.id === 'noon') {
      return water => {
        const depthCover = clamp((water.depth - (crucian ? 0.42 : 0.78)) / (crucian ? 1 : 1.6), 0, 1);
        return 0.54 * depthCover + 0.46 * (1 - noonExposure(water, condition));
      };
    }
    if (daypart?.id === 'dusk') {
      const shelfDepth = crucian ? 0.67 : 1.25;
      return water => 1 - clamp(Math.abs(water.depth - shelfDepth) / 1.6, 0, 1) + (water.cover ?? 0) * 0.28;
    }
    return undefined;
  }

  function preferredDepth(fish, water, condition, daypart) {
    const lower = Math.max(0.04, water.depth - BOTTOM_CLEARANCE);
    const rule = SPECIES[fish.species].depth;
    const baseDepth = Number.isFinite(rule) ? rule * (0.88 + fish.depthBias * 0.3)
      : fish.species === 'crucian' ? 0.32 + fish.depthBias * 0.32 : lower - 0.05 - fish.depthBias * 0.20;
    const depth = baseDepth + daypartDepth(fish, water, condition, daypart);
    if (!condition?.windStrength && !condition?.rain) return clamp(depth, 0.04, lower);
    const chop = condition.windStrength * (water.windExposure ?? 0);
    const dimWater = condition.rain * condition.cloud * (0.70 + (water.cover ?? 0) * .30);
    const isCrucian = fish.species === 'crucian';
    const adjustment = chop * (isCrucian ? .68 : .17) - dimWater * (isCrucian ? .52 : 1.34);
    return clamp(depth + adjustment, 0.04, lower);
  }

  function feedingMouth(fish, pitch) {
    const geometry = globalThis.FishingFishMesh;
    if (geometry) return geometry.mouth(fish, undefined, pitch == null ? {} : { pitch, roll: 0 });
    const length = fish.species === 'crucian' ? 9 : fish.species === 'carp' ? 10.7 : 10.6;
    const jaw = fish.species === 'crucian' ? -.013 : fish.species === 'carp' ? -.041 : 0;
    const scale = clamp(length * Math.cbrt(fish.weight), 3.1, 27);
    const tilt = pitch ?? clamp(fish.swim?.pitch ?? 0, -.48, .48);
    const front = scale * (.525 * Math.cos(tilt) - jaw * Math.sin(tilt));
    return { x: fish.x + Math.cos(fish.angle) * front, y: fish.y + Math.sin(fish.angle) * front,
      z: -fish.depth * DEPTH_SCALE + scale * (.525 * Math.sin(tilt) + jaw * Math.cos(tilt)) };
  }

  function baitDistance(mouth, spot) {
    return Math.hypot(mouth.x - spot.x, mouth.y - spot.y, mouth.z + spot.depth * DEPTH_SCALE);
  }

  class PondEcology {
    constructor(world, seed = 731) {
      this.world = world;
      this.seed = Number(seed) >>> 0;
      this.time = 0;
      this.accumulator = 0;
      this.presentation = null;
      this.plume = [];
      this.baitCloud = [];
      this.packetId = 0;
      this.population = [];
      this.stock();
    }

    random() {
      this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
      return this.seed / 4294967296;
    }

    stock() {
      const { suggestedCast, reeds, width, height } = this.world;
      const nearGrass = suggestedCast.reed ?? (reeds?.[0] && {
        x: reeds[0].x - reeds[0].radius * 0.85,
        y: reeds[0].y + reeds[0].radius * 0.70,
      }) ?? suggestedCast.shore;
      const farGrass = reeds?.at(-1) ?? { x: width * 0.76, y: height * 0.64 };
      const middle = suggestedCast.deep ?? { x: width * 0.67, y: height * 0.50 };
      const locations = {
        crucian: [nearGrass, nearGrass, nearGrass, nearGrass, farGrass, farGrass],
        carp: [suggestedCast.shore, suggestedCast.shore, suggestedCast.wade ?? suggestedCast.shore, middle, middle, farGrass],
      };

      const groups = this.world.fishStock?.map(({ species, center, count }) => [species, Array(count).fill(center)])
        ?? Object.entries(locations);
      if (this.world.id === 'pond') {
        groups.push(['crucian', [{ x: 455, y: 366 }, { x: 447, y: 410 }, { x: 464, y: 444 }]]);
      }
      for (const [species, anchors] of groups) {
        const rules = SPECIES[species];
        for (const anchor of anchors) {
          const home = this.waterNear(anchor, 16, 0.24) ?? this.waterNear(middle, 90, 0.24);
          if (!home) continue;
          const origin = this.waterNear(home, 32, 0.24) ?? home;
          const size = this.random() * 0.65 + this.random() * 0.35;
          const fish = {
            id: this.population.length + 1,
            species, name: rules.name, weight: +blend(rules.minWeight, rules.minWeight + rules.sizeRange, size).toFixed(2),
            x: origin.x, y: origin.y, angle: this.random() * Math.PI * 2,
            depthBias: this.random(), home, target: home, nextPatrol: this.random() * 1.1,
            hunger: 0.59 + this.random() * 0.34, alert: 0.015 + this.random() * 0.075,
            caution: 0.3 + this.random() * 0.62, coolUntil: 0, status: 'free', escape: null,
          };
          fish.depth = preferredDepth(fish, this.world.sample(origin.x, origin.y), this.world.condition, this.world.daypart);
          fish.displayAngle = fish.angle;
          fish.previousPose = { x: fish.x, y: fish.y, depth: fish.depth, angle: fish.displayAngle };
          this.population.push(fish);
        }
      }
    }

    waterNear(center, radius, minDepth, preference) {
      if (!center) return null;
      let selected = null;
      let score = -Infinity;
      let candidates = 0;
      for (let attempt = 0; attempt < 11; attempt++) {
        const angle = this.random() * Math.PI * 2;
        const reach = Math.sqrt(this.random()) * radius;
        const x = center.x + Math.cos(angle) * reach;
        const y = center.y + Math.sin(angle) * reach;
        const sample = this.world.sample(x, y);
        if (!(sample.wet && sample.depth > minDepth && !sample.reeds)) continue;
        if (!preference) return { x, y };
        const value = preference(sample);
        if (value > score) {
          selected = { x, y };
          score = value;
        }
        if (++candidates === 5) break;
      }
      if (selected) return selected;
      const fallback = this.world.sample(center.x, center.y);
      return fallback.wet && fallback.depth > minDepth ? { x: center.x, y: center.y } : null;
    }

    disturb(x, y, intensity) {
      if (![x, y, intensity].every(Number.isFinite) || intensity <= 0) return;
      const source = { x, y };
      const condition = this.world.condition;
      const exposure = condition?.windStrength ? this.world.sample(x, y).windExposure : 0;
      const background = (condition?.rain ?? 0) * .26 + (condition?.windStrength ?? 0) * (exposure ?? 0) * .18;
      const force = clamp(intensity * (1 - background), 0, 1);
      const radius = 42 + force * 90;
      for (const fish of this.population) {
        if (fish.status !== 'free') continue;
        const span = distance(fish, source);
        if (span >= radius) continue;
        fish.alert = Math.min(1, fish.alert + force * (1 - span / radius) ** 0.75);
        if (fish.alert > 0.46) {
          const away = span > 1 ? Math.atan2(fish.y - y, fish.x - x) : fish.angle;
          const travel = 23 + 65 * fish.alert;
          const endpoint = { x: fish.x + Math.cos(away) * travel, y: fish.y + Math.sin(away) * travel };
          fish.escape = this.waterNear(endpoint, 24, 0.27) ?? fish.home;
        }
      }
    }

    setPondLocomotion(enabled) {
      const active = Boolean(enabled && this.world.id === 'pond' && !this.world.comparison);
      if (this.pondLocomotion === active) return;
      this.pondLocomotion = active;
      if (!active) return;
      for (const fish of this.population) {
        if (fish.motion || fish.status !== 'free') continue;
        const bearing = Math.atan2(fish.target.y - fish.y, fish.target.x - fish.x);
        if (distance(fish, fish.target) > 0.01) fish.angle += turnToward(fish.angle, bearing);
        fish.displayAngle = fish.angle;
        const pace = SPECIES[fish.species].cruise * 0.65;
        fish.motion = { speed: pace, drive: pace, turn: 0, pitch: 0, phase: fish.id * 1.73, effort: 0.42 };
        fish.previousPose = { x: fish.x, y: fish.y, depth: fish.depth, angle: fish.angle, motion: fish.motion };
      }
    }

    step(dt, hook, pondLocomotion = this.pondLocomotion) {
      this.setPondLocomotion(pondLocomotion);
      if (hook == null) {
        this.presentation = null;
      } else if (!this.presentation || this.presentation.id !== hook.id) {
        const bait = (typeof hook.bait === 'string' ? BAITS[hook.bait] : hook.bait) ?? BAITS.dough;
        const legacy = BAITS[bait.id]?.atomization ?? (0.77 - (Number(bait.grain) || 0.26) * 0.68);
        this.presentation = {
          id: hook.id, bait, phase: 'search', fish: null, remaining: 1, trail: null,
          settledAt: null, changedAt: this.time, seconds: 0, signal: 0, nextPacketAt: this.time,
          atomization: clamp(Number.isFinite(bait.atomization) ? bait.atomization : legacy, 0, 1),
        };
      }
      this.accumulator += Number.isFinite(dt) ? clamp(dt, 0, 0.5) : 0;
      while (this.accumulator + 1e-9 >= TICK) {
        this.accumulator -= TICK;
        this.time += TICK;
        this.advance(hook);
      }
      if (!this.presentation) return { phase: 'search', signal: 0, baitRemaining: 0, baitCloud: this.baitCloud };
      const { phase, fish, signal, remaining, action } = this.presentation;
      const mouth = phase === 'take' && action?.contact ? feedingMouth(this.visiblePose(fish)) : undefined;
      return { phase, fish: fish ? this.snapshot(fish) : undefined, signal,
        action: action ? { ...action, mouth } : undefined, baitRemaining: remaining, baitCloud: this.baitCloud };
    }

    snapshot(fish) {
      const { id, species, name, weight, x, y, depth, angle } = fish;
      const rules = SPECIES[species];
      const action = rules.fightingStyle ? { fightingStyle: rules.fightingStyle, power: rules.power, endurance: rules.endurance } : {};
      return { id, species, name, weight, x, y, depth, angle, stamina: 100, ...action };
    }

    visiblePose(fish) {
      const fraction = clamp(this.accumulator / TICK, 0, 1);
      const { id, species, weight, previousPose } = fish;
      const pose = { id, species, weight,
        x: blend(previousPose.x, fish.x, fraction), y: blend(previousPose.y, fish.y, fraction),
        depth: blend(previousPose.depth, fish.depth, fraction), angle: blend(previousPose.angle, fish.displayAngle, fraction),
        mode: this.presentation?.fish === fish ? this.presentation.phase : fish.alert > 0.34 ? 'run' : 'patrol' };
      const motion = this.swimPose(fish);
      if (motion) {
        const prior = previousPose.motion ?? motion;
        pose.swim = {
          speed: blend(prior.speed, motion.speed, fraction),
          turn: blend(prior.turn, motion.turn, fraction),
          pitch: blend(prior.pitch, motion.pitch, fraction),
          phase: blend(prior.phase, motion.phase, fraction),
          effort: blend(prior.effort, motion.effort, fraction),
        };
      }
      return pose;
    }

    visibleFish() {
      return this.population.filter(fish => fish.status === 'free').map(fish => this.visiblePose(fish));
    }

    visibleFishById(id) {
      const fish = this.population.find(entry => entry.id === id && entry.status === 'free');
      return fish ? this.visiblePose(fish) : null;
    }

    advance(hook) {
      const presentation = this.presentation;
      const spot = presentation && this.describeSpot(hook);
      if (spot && presentation.phase !== 'spent') {
        presentation.remaining = Math.max(0, presentation.remaining - TICK / presentation.bait.life);
        if (presentation.remaining <= 0) this.setPhase('spent');
      }
      this.movePlume(spot);
      if (spot && presentation.phase !== 'spent') this.considerBait(spot);

      for (const fish of this.population) {
        if (fish.status !== 'free') continue;
        fish.previousPose = { x: fish.x, y: fish.y, depth: fish.depth, angle: fish.displayAngle, motion: this.swimPose(fish) };
        const feeding = spot && presentation.fish === fish && presentation.phase !== 'spent';
        const feedingSpot = feeding ? presentation.trail ?? spot : null;
        this.swim(fish, feedingSpot, feeding ? presentation.phase : 'patrol');
        fish.displayAngle = this.pondLocomotion ? fish.angle
          : fish.displayAngle + clamp(turnToward(fish.displayAngle, fish.angle), -0.48, 0.48);
        fish.alert = Math.max(0, fish.alert - TICK * SPECIES[fish.species].alarmLoss);
        fish.hunger = Math.min(1, fish.hunger + TICK * 0.004);
      }
    }

    movePlume(spot) {
      // These packets are detached from the hook. Old particles stay in the water when the bait moves.
      for (let index = this.plume.length - 1; index >= 0; index--) {
        const packet = this.plume[index];
        const age = this.time - packet.born;
        const water = this.world.sample(packet.x, packet.y);
        if (!water.wet || age >= CLOUD_LIFETIME) {
          this.plume.splice(index, 1);
          continue;
        }
        const current = water.current ?? {};
        const surface = water.surfaceCurrent ?? current;
        const surfaceMix = clamp((0.60 - packet.depth) / 0.40, 0, 1);
        const x = packet.x + blend(current.x ?? 0, surface.x ?? 0, surfaceMix) * TICK;
        const y = packet.y + blend(current.y ?? 0, surface.y ?? 0, surfaceMix) * TICK;
        const next = x === packet.x && y === packet.y ? water : this.world.sample(x, y);
        if (!next.wet || next.depth < 0.02) {
          this.plume.splice(index, 1);
          continue;
        }
        packet.x = x;
        packet.y = y;
        packet.depth = Math.min(Math.max(0.01, next.depth - 0.015), packet.depth + packet.fall * TICK);
        packet.age = age;
        packet.radius = 2.4 + (0.80 + packet.atomization * 1.20) * Math.sqrt(age) + (0.28 + packet.atomization * 0.22) * age;
        packet.density = packet.release * Math.exp(-age / 5) / (1 + age * 0.15);
      }

      const p = this.presentation;
      if (p && spot && spot.depth >= 0.025 && p.phase !== 'spent' && this.time + 1e-8 >= p.nextPacketAt) {
        const grain = Number.isFinite(p.bait.grain) ? clamp(p.bait.grain, 0, 1) : 0.26;
        const release = (0.10 + p.atomization * 0.69) * Math.sqrt(p.remaining);
        this.plume.push({
          id: ++this.packetId, castId: p.id, born: this.time, age: 0, x: spot.x, y: spot.y, depth: spot.depth,
          radius: 2.4, density: release, release, atomization: p.atomization, fall: 0.010 + grain * 0.042,
        });
        p.nextPacketAt = this.time + blend(0.70, 0.44, p.atomization);
        if (this.plume.length > CLOUD_LIMIT) this.plume.shift();
      }
      this.baitCloud = this.plume.map(({ id, x, y, depth, radius, density, age }) => ({ id, x, y, depth, radius, density, age }));
    }

    describeSpot(hook) {
      if (![hook.x, hook.y].every(Number.isFinite)) return null;
      const water = this.world.sample(hook.x, hook.y);
      if (!water.wet) return null;
      const depth = Number.isFinite(hook.depth) ? hook.depth : 0.50;
      return {
        x: hook.x, y: hook.y, water,
        depth: clamp(depth, 0, water.depth), sinking: hook.sinking === true,
        motion: Math.max(0, Number(hook.motion) || 0),
        hookSize: clamp(Number(hook.hookSize) || 2, 1, 3),
        lineVisibility: clamp(Number(hook.visibility) || 1, 0.5, 1.4),
        cover: water.cover ?? 0,
      };
    }

    interest(fish, spot) {
      const { bait, remaining } = this.presentation;
      const rules = SPECIES[fish.species];
      const targetDepth = preferredDepth(fish, spot.water, this.world.condition, this.world.daypart);
      const tolerance = rules.tolerance ?? (fish.species === 'crucian' ? 0.37 : 0.56);
      const depthOffset = (spot.depth - targetDepth) / tolerance;
      const depthMatch = Math.exp(-(depthOffset ** 2));
      const animal = clamp(Number(bait.animalFraction) || 0, 0, 1);
      const corn = clamp(Number(bait.cornFraction) || 0, 0, 1);
      const grain = Number.isFinite(bait.grain) ? clamp(bait.grain, 0, 1) : 0.26;
      if (rules.food) {
        const biteSize = Math.abs(rules.hook - spot.hookSize);
        const sizeMatch = (1 - biteSize * 0.22) * (rules.hook === 1 ? 1 - grain * 0.47 : 0.89 + grain * 0.14);
        const foodMatch = rules.food === 'animal' ? 0.20 + animal * 0.92
          : rules.food === 'plant' ? (0.98 + corn * 0.13) * (1 - animal * 0.63)
            : 0.80 + Math.max(corn, animal) * 0.20;
        const temperature = Number(this.world.info?.temperature) || 20;
        const comfortable = this.world.id === 'creek' ? 16 : this.world.id === 'sea' ? 24 : 21;
        const activity = clamp(1 - Math.abs(temperature - comfortable) * 0.027, 0.66, 1);
        const calm = Math.max(0.06, 1 - fish.alert * 1.55);
        const concealment = 1 + (1 - spot.lineVisibility) * (0.08 + fish.caution * 0.18) * (1 - spot.cover * 0.6);
        return depthMatch * sizeMatch * foodMatch * activity * calm * concealment
          * (0.61 + fish.hunger * 0.39) * (0.66 + 0.34 * remaining);
      }
      const sizeMatch = fish.species === 'crucian'
        ? (spot.hookSize === 3 ? 0.38 : spot.hookSize === 2 ? 0.82 : 1) * (1 - grain * 0.61)
        : spot.hookSize === 1 ? 0.80 : 1;
      const foodMatch = fish.species === 'crucian' ? 1.03 - corn * 0.72 : 0.46 + corn * 0.57;
      const calm = Math.max(0.06, 1 - fish.alert * 1.55);
      const concealment = 1 + (1 - spot.lineVisibility) * (0.10 + fish.caution * 0.2) * (1 - spot.cover * 0.6);
      const period = this.world.daypart?.id;
      const appetite = period === 'noon' ? 1 - noonExposure(spot.water, this.world.condition) * clamp(1 - spot.depth / 1.5, 0, 1) * 0.18
        : period === 'dusk' ? 1.06 : 1;
      return depthMatch * sizeMatch * foodMatch * calm * concealment * (0.60 + fish.hunger * 0.4) * (0.65 + 0.35 * remaining) * appetite;
    }

    considerBait(spot) {
      const p = this.presentation;
      const inPhase = this.time - p.changedAt;
      const presenting = !spot.sinking && spot.depth >= 0.025 && spot.motion < PRESENTATION_SPEED;
      p.settledAt = presenting ? p.settledAt ?? this.time : null;
      if (p.phase === 'search') {
        const soakingSeconds = p.settledAt == null ? 0 : this.time - p.settledAt;
        if (soakingSeconds < 1.65) return;
        const maturity = clamp(0.34 + (soakingSeconds - 1.65) * 0.15, 0.34, 1);
        let bestFish = null;
        let trail = null;
        let bestScore = 0.14;
        for (const fish of this.population) {
          if (fish.status !== 'free' || fish.coolUntil > this.time || fish.alert > 0.60) continue;
          const interest = this.interest(fish, spot);
          if (interest <= bestScore) continue;
          const detected = this.detectBait(fish, spot, maturity);
          const score = interest * detected.strength;
          if (score <= bestScore) continue;
          bestScore = score;
          bestFish = fish;
          trail = detected.packet;
        }
        if (bestFish) {
          this.setPhase('approach', bestFish);
          if (trail && distance(trail, spot) > 10) p.trail = trail;
        }
        return;
      }

      const fish = p.fish;
      if (p.phase === 'take') {
        p.signal = 0.88 + Math.sin(inPhase * 9) * 0.10;
        if (inPhase + 1e-8 >= p.seconds || distance(fish, spot) > 18 || fish.alert > 0.75) {
          this.rejectBait(0.14);
          return;
        }
        p.action = this.baitAction(fish, inPhase);
        return;
      }
      if (fish.alert > 0.63 || this.interest(fish, spot) < 0.14) {
        this.rejectBait();
        return;
      }
      if (p.phase === 'approach') {
        p.signal = 0;
        if (p.trail && (inPhase > 1.2 || distance(fish, p.trail) < 8 || !presenting || !this.plume.includes(p.trail))) p.trail = null;
        if (presenting && baitDistance(feedingMouth(this.feedingPose(fish)), spot) < 2.10) {
          this.setPhase('tap', fish, fish.species === 'crucian' ? 0.85 + this.random() * 0.60 : 0.62 + this.random() * 0.50);
          p.heading = fish.displayAngle;
        }
        return;
      }
      if (p.phase === 'tap') {
        if (spot.motion >= WITHDRAW_SPEED) {
          this.rejectBait();
          return;
        }
        if (!presenting || Math.abs(fish.depth - spot.depth) > 0.28) {
          this.setPhase('approach', fish);
          return;
        }
        const pulse = Math.max(0, Math.sin(inPhase * (fish.species === 'crucian' ? 27 : 15)));
        const gap = baitDistance(feedingMouth(this.feedingPose(fish)), spot);
        const contact = gap < 1.8;
        p.signal = contact ? pulse * (fish.species === 'crucian' ? 0.35 : 0.49) : 0;
        p.action = contact ? { kind: 'tap', x: Math.cos(fish.displayAngle) * p.signal * .18,
          y: Math.sin(fish.displayAngle) * p.signal * .18, vertical: -p.signal * .78, contact }
          : { kind: 'tap', x: 0, y: 0, vertical: 0, contact };
        if (!contact || inPhase < p.seconds) {
          if (inPhase > p.seconds + .6) this.setPhase('approach', fish);
          return;
        }
        const confidence = this.interest(fish, spot) - fish.caution * 0.10;
        const accepts = confidence >= 0.66 || this.random() < 0.18 + confidence * 0.9;
        if (accepts) {
          this.setPhase('take', fish, fish.species === 'crucian' ? 2.65 : 3.7);
          p.heading = fish.displayAngle;
          p.action = this.baitAction(fish, 0);
        }
        else this.rejectBait(0.06);
      }
    }

    feedingPose(fish) {
      const { x, y, depth, species, weight, displayAngle } = fish;
      return { x, y, depth, species, weight, angle: displayAngle, swim: this.swimPose(fish) };
    }

    swimPose(fish) {
      return this.pondLocomotion || fish.releaseGlide ? fish.motion : fish.feedingMotion;
    }

    baitAction(fish, age) {
      const { heading } = this.presentation;
      const headingChange = (fish.id % 2 ? 1 : -1) * .48 * clamp(age / 1.35, 0, 1);
      const direction = heading + headingChange;
      const crucian = fish.species === 'crucian';
      const rise = crucian ? clamp((age - .12) / .3, 0, 1) : 0;
      const side = crucian ? .16 + .23 * clamp(age / 1.4, 0, 1) : .29 + .45 * clamp(age / .9, 0, 1);
      const vertical = crucian ? -.22 + rise * (.89 - .25 * clamp((age - 1.2) / 1.4, 0, 1))
        : -(fish.species === 'carp' ? .56 : .42) - .22 * clamp(age / .55, 0, 1);
      const lean = side * clamp(age * 5, .16, 1);
      return { kind: rise > .30 ? 'lift' : 'draw', x: Math.cos(direction) * lean,
        y: Math.sin(direction) * lean, vertical, contact: true };
    }

    feedingStation(fish, spot) {
      const { phase, heading, action } = this.presentation;
      const held = phase === 'take';
      const aim = heading ?? Math.atan2(spot.y - fish.y, spot.x - fish.x);
      const look = held ? aim + turnToward(aim, Math.atan2(action.y, action.x)) * .64 : aim;
      const heldX = spot.x + (held ? action.x * 3.0 : 0);
      const heldY = spot.y + (held ? action.y * 3.0 : 0);
      const displaced = held ? this.world.sample(heldX, heldY) : spot.water;
      const room = displaced.wet && displaced.depth > .10;
      const mouthX = room ? heldX : spot.x;
      const mouthY = room ? heldY : spot.y;
      const water = room ? displaced : spot.water;
      const mouthDepth = clamp(spot.depth - (held ? action.vertical * .13 : 0), .025, water.depth - .01);
      const pitch = water.depth - mouthDepth < .16 ? -.35 : held ? action.vertical * .18 : -.05;
      const offset = feedingMouth({ species: fish.species, weight: fish.weight, x: 0, y: 0, depth: 0, angle: look }, pitch);
      return { x: mouthX - offset.x, y: mouthY - offset.y, depth: mouthDepth + offset.z / DEPTH_SCALE,
        heading: look, pitch, stationKeeping: phase !== 'approach' || distance(fish, spot) < 11 };
    }

    detectBait(fish, spot, maturity) {
      const p = this.presentation;
      const rules = SPECIES[fish.species];
      let strength = Math.max(0, 1 - distance(fish, spot) / 19) * Math.max(0, 1 - Math.abs(spot.depth - fish.depth) / 0.55);
      let strongest = null;
      const range = rules.radius * clamp(Number(p.bait.scent) || 1, 0.2, 2);
      for (const packet of this.plume) {
        if (packet.castId !== p.id) continue;
        // Dissolved cues extend farther than the drifting, visible particles.
        const reach = range * Math.min(maturity, packet.radius / (7.8 + packet.atomization * 1.5));
        const proximity = Math.max(0, 1 - distance(fish, packet) / reach);
        const mismatch = (fish.depth - packet.depth) / (0.43 + (rules.tolerance ?? 0.56) + packet.radius / 30);
        const layerMatch = 0.66 + 0.34 * Math.exp(-(mismatch ** 2));
        const concentration = packet.density / (0.10 + packet.atomization * 0.69);
        const intensity = proximity * layerMatch * (0.84 + 0.16 * Math.sqrt(concentration));
        if (intensity > strength) {
          strength = intensity;
          strongest = packet;
        }
      }
      return { strength, packet: strongest };
    }

    setPhase(phase, fish = null, seconds = 0) {
      Object.assign(this.presentation, {
        phase, fish, seconds, trail: null, heading: null, action: undefined,
        changedAt: this.time, signal: phase === 'take' ? 0.9 : 0,
      });
    }

    rejectBait(eaten = 0) {
      const p = this.presentation;
      if (p.fish) {
        p.fish.coolUntil = this.time + 2 + p.fish.caution * 3;
        p.fish.hunger = Math.max(0.18, p.fish.hunger - eaten * 1.4);
        p.fish.nextPatrol = 0;
      }
      p.remaining = Math.max(0, p.remaining - eaten);
      this.setPhase(p.remaining > 0 ? 'search' : 'spent');
    }

    withdrawBait() {
      const p = this.presentation;
      if (!p?.fish || (p.phase !== 'tap' && p.phase !== 'take')) return false;
      p.fish.alert = clamp(p.fish.alert + .24, 0, 1);
      this.rejectBait(p.phase === 'take' ? .14 : .025);
      return true;
    }

    swim(fish, spot, behavior) {
      const rules = SPECIES[fish.species];
      const water = this.world.sample(fish.x, fish.y);
      const glide = fish.releaseGlide;
      if (glide && !spot && this.time < glide.until) {
        this.steer(fish, glide.target, glide.speed, glide.depth, water, false, true);
        return;
      }
      if (glide) delete fish.releaseGlide;
      const station = spot && this.presentation?.fish === fish && !this.presentation.trail
        ? this.feedingStation(fish, spot) : null;
      let target;
      let speed;
      const fleeing = !spot && fish.alert > 0.34 && Boolean(fish.escape);
      let desiredDepth = preferredDepth(fish, water, this.world.condition, this.world.daypart);

      if (spot) {
        target = station ?? spot;
        speed = behavior === 'approach' ? rules.approach : rules.approach * 0.52;
        desiredDepth = target.depth;
      } else if (fleeing) {
        target = fish.escape;
        speed = rules.cruise * 2.2;
      } else {
        if (this.time >= fish.nextPatrol || distance(fish, fish.target) < 3) {
          const radius = rules.fightingStyle ? (rules.hook === 1 ? 38 : rules.hook === 3 ? 73 : 57)
            : fish.species === 'crucian' ? 42 : 59;
          fish.target = this.waterNear(fish.home, radius, 0.22, patrolPreference(fish, this.world.condition, this.world.daypart)) ?? fish.home;
          fish.nextPatrol = this.time + 2.4 + this.random() * 3;
          fish.escape = null;
        }
        target = fish.target;
        speed = rules.cruise;
      }

      if (this.pondLocomotion) {
        if (fleeing) desiredDepth += 0.10 + 0.33 * fish.alert;
        this.steer(fish, target, speed, desiredDepth, water, Boolean(spot), fleeing, station);
        return;
      }

      const reach = distance(fish, target);
      const fraction = Math.min(1, speed * TICK / Math.max(0.0001, reach));
      const drift = spot ? 0 : 0.21 * TICK;
      const x = blend(fish.x, target.x, fraction) + (water.current?.x ?? 0) * drift;
      const y = blend(fish.y, target.y, fraction) + (water.current?.y ?? 0) * drift;
      const next = this.world.sample(x, y);
      const clear = next.wet && next.depth > 0.09;
      if (clear) {
        if (station?.stationKeeping) fish.angle += clamp(turnToward(fish.angle, station.heading), -.42, .42);
        else if (reach > 0.01) fish.angle = Math.atan2(target.y - fish.y, target.x - fish.x);
        fish.x = x;
        fish.y = y;
      } else {
        fish.nextPatrol = 0;
      }
      const maxDepth = Math.max(0.04, (clear ? next.depth : water.depth) - BOTTOM_CLEARANCE);
      fish.depth = clamp(blend(fish.depth, desiredDepth, 0.18), 0.04, maxDepth);
      if (station?.stationKeeping || fish.feedingMotion) {
        const previous = fish.feedingMotion ?? { pitch: 0, phase: fish.id * 1.73 };
        const pitch = blend(previous.pitch, station?.stationKeeping ? station.pitch : 0, .4);
        fish.feedingMotion = station?.stationKeeping || Math.abs(pitch) > .016
          ? { pitch, speed: clear ? reach * fraction / TICK : 0, turn: 0, phase: previous.phase + TICK * 5, effort: .25 }
          : undefined;
      }
    }

    steer(fish, target, speed, depth, water, feeding, fleeing, station) {
      const cruise = SPECIES[fish.species].cruise;
      const prior = fish.motion ?? { speed: 0, drive: 0, turn: 0, pitch: 0, phase: fish.id * 1.73, effort: 0.23 };
      const reach = distance(fish, target);
      const stationKeeping = station?.stationKeeping;
      const path = reach > 0.01 ? Math.atan2(target.y - fish.y, target.x - fish.x) : fish.angle;
      const bearing = stationKeeping ? station.heading : path;
      const error = turnToward(fish.angle, bearing);
      const turnLimit = fleeing || feeding && reach < 11 ? 4.2 : feeding ? 3.6 : 2.55;
      const correction = clamp(error * 7.5, -turnLimit, turnLimit);
      const rotation = clamp(blend(prior.turn, correction, 0.72) * TICK, Math.min(0, error), Math.max(0, error));
      const heading = stationKeeping ? path : fish.angle + rotation * 0.5;

      const alignment = stationKeeping ? 1 : clamp(Math.cos(error), 0.06, 1);
      // A patrol waypoint is part of a route; the bait and refuge are places to slow down.
      const approachRate = stationKeeping ? 2.6 : feeding || fleeing ? 1.28 : 1.8;
      const desiredSpeed = Math.min(speed * alignment, reach * approachRate);
      const acceleration = cruise * (fleeing ? 4.8 : 2.8);
      const drive = prior.drive + clamp(desiredSpeed - prior.drive, -cruise * 4.4 * TICK, acceleration * TICK);
      const step = Math.min(reach, (prior.drive + drive) * 0.5 * TICK);
      const dx = Math.cos(heading) * step, dy = Math.sin(heading) * step;
      const x = fish.x + dx, y = fish.y + dy;
      const mid = this.world.sample(fish.x + dx * 0.5, fish.y + dy * 0.5);
      const next = this.world.sample(x, y);
      const clear = mid.wet && mid.depth > 0.09 && next.wet && next.depth > 0.09
        && !(fish.releaseGlide && (mid.reeds || next.reeds));
      if (clear) {
        fish.x = x;
        fish.y = y;
      } else if (!feeding) {
        fish.nextPatrol = 0;
        fish.escape = null;
      }
      if (fleeing && reach < 2.4) fish.escape = null;
      fish.angle += rotation;

      const actualSpeed = clear ? step / TICK : 0;
      const clearance = Math.max(0.04, (clear ? next.depth : water.depth) - BOTTOM_CLEARANCE);
      const lastDepth = fish.depth;
      fish.depth = clamp(blend(fish.depth, depth, 0.18), 0.04, clearance);
      const climb = Math.atan2((lastDepth - fish.depth) * 23, Math.max(0.6, actualSpeed * TICK));
      const thrust = Math.max(0, drive - prior.drive) / (cruise * 0.6);
      const effort = blend(prior.effort, clamp(0.20 + 0.34 * actualSpeed / cruise + 0.32 * thrust, 0, 1), 0.44);
      const strokes = (fish.species === 'crucian' ? 3.85 : 3.15) + effort * 8.5;
      fish.motion = {
        speed: actualSpeed, drive: clear ? drive : 0, turn: rotation / TICK,
        pitch: blend(prior.pitch, stationKeeping ? station.pitch : clamp(climb, -0.56, 0.56), 0.4),
        phase: prior.phase + strokes * TICK, effort,
      };
    }

    hook(id) {
      const presentation = this.presentation;
      if (presentation?.phase !== 'take' || presentation.fish?.id !== id) return null;
      const fish = presentation.fish;
      fish.status = 'hooked';
      this.setPhase('spent');
      return this.snapshot(fish);
    }

    release(id, position, launch) {
      const fish = this.population.find((entry) => entry.id === id && entry.status === 'hooked');
      if (!fish) return false;
      let water;
      if (position && [position.x, position.y].every(Number.isFinite)) {
        const location = this.world.sample(position.x, position.y);
        if (location.wet && location.depth >= 0.14) {
          water = location;
          fish.x = position.x;
          fish.y = position.y;
          fish.depth = preferredDepth(fish, location, this.world.condition, this.world.daypart);
        }
      }
      fish.status = 'free';
      fish.feedingMotion = undefined;
      delete fish.releaseGlide;
      if (fish.motion) fish.motion = { ...fish.motion, speed: 0, drive: 0, turn: 0, pitch: 0 };
      fish.alert = 0.82;
      fish.hunger = Math.max(0.18, fish.hunger - 0.22);
      fish.coolUntil = this.time + 7;
      fish.escape = fish.home;
      if (water && !this.world.comparison && Number.isFinite(launch?.yaw) && Number.isFinite(launch.depth)) {
        this.beginReleaseGlide(fish, water, launch);
      }
      fish.previousPose = { x: fish.x, y: fish.y, depth: fish.depth, angle: fish.displayAngle, motion: fish.motion };
      return true;
    }

    beginReleaseGlide(fish, water, { yaw, depth, speed, pitch, phase }) {
      const cruise = SPECIES[fish.species].cruise;
      const initialSpeed = Number.isFinite(speed) ? clamp(speed, 0, cruise * 2.2) : cruise * .72;
      let target = { x: fish.x, y: fish.y };
      let targetDepth = water.depth;
      let score = 0;

      // Check the full corridor, since a deeper endpoint may be across a sandbar or behind reeds.
      for (const turn of [0, -.38, .38, -.76, .76, -1.22, 1.22]) {
        const dx = Math.cos(yaw + turn), dy = Math.sin(yaw + turn);
        for (let reach = 3; reach <= 36; reach += 3) {
          const x = fish.x + dx * reach, y = fish.y + dy * reach;
          const ahead = this.world.sample(x, y);
          if (!ahead.wet || ahead.depth < .14 || ahead.reeds) break;
          const candidate = reach - Math.abs(turn) * 12 + clamp(ahead.depth - water.depth, 0, .55) * 7;
          if (candidate <= score) continue;
          score = candidate;
          target = { x, y };
          targetDepth = ahead.depth;
        }
      }

      fish.depth = clamp(depth, .015, water.depth - BOTTOM_CLEARANCE);
      fish.angle = fish.displayAngle = yaw;
      fish.motion = {
        speed: initialSpeed, drive: initialSpeed, turn: 0, effort: .38,
        pitch: Number.isFinite(pitch) ? clamp(pitch, -.48, .48) : 0,
        phase: Number.isFinite(phase) ? phase : fish.id * 1.73,
      };
      const dive = Math.min(Math.max(fish.depth, targetDepth - BOTTOM_CLEARANCE), fish.depth + .39);
      fish.releaseGlide = { target, depth: dive, speed: Math.max(cruise * 1.39, initialSpeed), until: this.time + 1.15 };
      if (score > 0) fish.escape = target;
    }

    land(id) {
      const index = this.population.findIndex((entry) => entry.id === id && entry.status === 'hooked');
      if (index < 0) return false;
      [this.landedFish] = this.population.splice(index, 1);
      return true;
    }

    releaseCaught(id, position, launch) {
      if (!this.landedFish || this.landedFish.id !== id) return false;
      this.population.push(this.landedFish);
      this.landedFish = null;
      return this.release(id, position, launch);
    }
  }

  globalThis.FishingEcology = { PondEcology, BAITS, mixBait };
})();
