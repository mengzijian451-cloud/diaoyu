(function () {
  'use strict';

  const angler = globalThis.FishingAngler;
  const tackle = globalThis.FishingTackle;
  const { PondEcology, BAITS } = globalThis.FishingEcology;
  const { NEWTONS_PER_LOAD, UNITS_PER_METER } = tackle;
  const DEPTH_SCALE = 23;
  const START_PITCH = 0.42;
  const MAX_PITCH = 1.46;
  const NET_REACH = 105;
  const CAST_SECONDS = 0.48;
  const NET_SECONDS = 0.46;
  const NET_RECOVERY_SECONDS = 0.56;
  const NET_DIP_SECONDS = .27;
  const NET_SWEEP_SECONDS = .61;
  const NET_BAG_SECONDS = .17;
  const NET_RADIUS_X = 19;
  const NET_RADIUS_Y = 15;
  const AIR_NET_REACH = 3.3 * UNITS_PER_METER;
  const AIR_NET_MIN_Z = 3.7;
  const AIR_NET_MAX_Z = 33;
  const JUMP_SECONDS = 0.70;
  const JUMP_HEIGHT = 8;
  const DEMO_FISH = Object.freeze({ id: -1, tag: 'B-01', species: 'carp', name: '鲤鱼', weight: 1.65 });
  const TRAINING_BITE = Object.freeze({ opensAfter: 2.5, peakAfter: .40, closesAfter: 1.50, perfectRadius: .15, coachRate: .8 });
  const CHARGE_SECONDS = .60;
  const SIDE_CAST_PITCH = 0.16;
  const SHOOT_RELEASE = 0.22;
  const LINE_DAMPING_NS_PER_METER = 0.001 * NEWTONS_PER_LOAD * UNITS_PER_METER;
  const MAX_PAYOUT_METERS_PER_SECOND = 72 / UNITS_PER_METER;
  const ROD_PICKUP_REACH = 0.9 * UNITS_PER_METER;
  const ROD_SETTLE_SECONDS = 0.65;
  const FRESHWATER_DENSITY_KG_PER_M3 = 998;
  const REFERENCE_FISH_INERTIA_KG = NEWTONS_PER_LOAD * UNITS_PER_METER / 680;
  const LINE_RESERVE = 0.16 * UNITS_PER_METER;
  const SETTLED_DEPTH_TOLERANCE = 0.02;
  const FLOAT_STEM_UNITS = 5.82;
  const FLOAT_EYE_OFFSET = -2.76;
  const FLOAT_DRAW_SECONDS = .20;
  const STRIKE_RISE = 0.125;
  const STRIKE_PAUSE_SECONDS = .11;
  const SURFACE_IMPACT_SECONDS = 6;
  const MAX_SURFACE_IMPACTS = 24;
  const FISH_WAKE_SECONDS = 0.88;
  const FISH_WAKE_INTERVAL = 0.26;
  const MAX_FISH_WAKES = 32;
  const RELEASE_WATCH_SECONDS = .72;
  const AIR_CLEARANCE = 0.001;
  const NO_FLEX = Object.freeze({ x: 0, y: 0, z: 0 });
  const CONTACT_NAMES = { rock: '岩礁', log: '倒木', reed: '芦苇' };
  const ABRASION_SURFACE = { rock: 1.48, log: .91, reed: .58 };
  // The in-game ratings allow a short overload band; a stronger shock breaks immediately.
  const IMMEDIATE_BREAK_FACTOR = 1.30;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const approach = (value, target, fraction) => value + (target - value) * fraction;
  const angleTo = (from, to) => Math.atan2(to.y - from.y, to.x - from.x);

  function smoothProgress(value) {
    const t = clamp(value, 0, 1);
    return t * t * (3 - 2 * t);
  }

  function direction(dx, dy) {
    const length = Math.hypot(dx, dy);
    return { x: dx / (length || 1), y: dy / (length || 1), length };
  }

  function rodTip(player, yaw, pitch, length, flex = NO_FLEX) {
    const reach = length * Math.cos(pitch);
    const gripZ = player.waterDepth > 0.52 && Number.isFinite(player.eyeOffsetM)
      ? Math.min(13, (player.eyeOffsetM - 0.55) * DEPTH_SCALE) : 13;
    return {
      x: player.x + Math.cos(yaw) * reach + flex.x,
      y: player.y + Math.sin(yaw) * reach + flex.y,
      z: gripZ + length * Math.sin(pitch) + flex.z,
      gripZ,
    };
  }

  function rodAxis(rod) {
    const reach = Math.cos(rod.pitch);
    return { x: Math.cos(rod.yaw) * reach, y: Math.sin(rod.yaw) * reach, z: Math.sin(rod.pitch) };
  }

  function rodPull(axis, x, y, z, span) {
    const inverseSpan = 1 / Math.max(span, 1);
    const parallel = (x * axis.x + y * axis.y + z * axis.z) * inverseSpan;
    return { parallel, transverse: { x: x * inverseSpan - axis.x * parallel,
      y: y * inverseSpan - axis.y * parallel, z: z * inverseSpan - axis.z * parallel } };
  }

  function respondToRodLoad(rod, model, axis, transverse, load, dt) {
    const transverseLength = Math.hypot(transverse.x, transverse.y, transverse.z);
    const flexTravel = Math.min(model.length * 0.095, load * model.tipFlexMPerN * UNITS_PER_METER * transverseLength);
    const travelPerUnit = flexTravel / (transverseLength || 1);
    // Bending a cantilever also shortens the axial projection of its unchanged shaft length.
    const axialRetreat = 0.6 * flexTravel ** 2 / model.length;
    const response = 1 - Math.exp(-dt * 13);
    const previous = rod.flex;
    rod.flex = {
      x: approach(previous.x, transverse.x * travelPerUnit - axis.x * axialRetreat, response),
      y: approach(previous.y, transverse.y * travelPerUnit - axis.y * axialRetreat, response),
      z: approach(previous.z, transverse.z * travelPerUnit - axis.z * axialRetreat, response),
    };
  }

  function measureSlack(line, pathLength) {
    line.pathLength = pathLength;
    line.slackLength = Math.max(0, line.length - pathLength);
  }

  function fishHeight(fish) {
    return fish.air > 0 ? fish.air : -fish.depth * DEPTH_SCALE;
  }

  function surfaceLineLength(tip, surface) {
    return Math.hypot(surface.x - tip.x, surface.y - tip.y, tip.z);
  }

  function spanLength(from, to) {
    return Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  }

  function floatEye(bobber) {
    const stem = FLOAT_EYE_OFFSET / Math.hypot(bobber.tiltX, bobber.tiltY, 1);
    return { x: bobber.x + stem * bobber.tiltX, y: bobber.y + stem * bobber.tiltY,
      z: stem - bobber.immersion * FLOAT_STEM_UNITS };
  }

  function strikeFloatPath(tip, fish, set, elapsed) {
    if (!set?.mount || elapsed - set.seatedAt >= FLOAT_DRAW_SECONDS || fish.hanging) return null;
    const { eye, offset, spacing } = set.mount;
    const age = clamp((elapsed - set.seatedAt) / FLOAT_DRAW_SECONDS, 0, 1);
    const straighten = age * age * (3 - 2 * age);
    const end = { x: fish.x + offset.x * (1 - straighten), y: fish.y + offset.y * (1 - straighten),
      z: fishHeight(fish) + offset.z * (1 - straighten) };
    const along = clamp(spacing / Math.max(1, spanLength(end, tip)), 0, .95);
    const anchor = {
      x: approach(eye.x, approach(end.x, tip.x, along), straighten),
      y: approach(eye.y, approach(end.y, tip.y, along), straighten),
      z: approach(eye.z, approach(end.z, tip.z, along), straighten),
    };
    return { anchor, end };
  }

  function reachableDepth(lineLength, surfaceLength, rigDepth) {
    return clamp((lineLength - surfaceLength) / UNITS_PER_METER, 0, rigDepth);
  }

  function surfaceDrift(water, underwaterCoupling, surfaceCoupling) {
    const x = water.current?.x ?? 0;
    const y = water.current?.y ?? 0;
    const surface = water.surfaceCurrent;
    return { x: x * underwaterCoupling + ((surface?.x ?? x) - x) * surfaceCoupling,
      y: y * underwaterCoupling + ((surface?.y ?? y) - y) * surfaceCoupling };
  }

  function appliedLoad(player, rod, load) {
    const { tip } = rod;
    const { fx, fy, fz } = load;
    const chord = (1 - 0.40 * rod.bend) / UNITS_PER_METER;
    const rx = (tip.x - player.x) * chord;
    const ry = (tip.y - player.y) * chord;
    const rz = (tip.z - tip.gripZ) * chord;
    return { horizontalNewtons: Math.hypot(fx, fy), verticalNewtons: fz,
      rodMomentNm: Math.hypot(ry * fz - rz * fy, rz * fx - rx * fz, rx * fy - ry * fx) };
  }

  function fishBody(fish) {
    const massKg = Math.max(0.06, fish.weight || DEMO_FISH.weight);
    const areaScale = Math.pow(massKg / DEMO_FISH.weight, 2 / 3);
    const addedMassKg = (REFERENCE_FISH_INERTIA_KG - DEMO_FISH.weight) * areaScale;
    return { massKg, inertiaKg: massKg + addedMassKg, areaM2: 0.008 * areaScale };
  }

  function dragCoefficient(fish) {
    if (fish.mode === 'tiring') return 0.36;
    if (fish.mode === 'return' || fish.mode === 'hold') return 0.29;
    return 0.18;
  }

  function unloadTackle(state) {
    state.line.tension = 0;
    state.line.tensionNewtons = 0;
    state.line.ratio = 0;
    state.line.requestedNewtons = 0;
    state.line.rodMomentNm = 0;
    state.line.pathLength = 0;
    state.line.slackLength = 0;
    state.line.payingOut = false;
    state.line.reelRate = 0;
    state.line.reelMode = 'idle';
    state.rod.bend = 0;
    const { tip, flex } = state.rod;
    state.rod.tip = { ...tip, x: tip.x - flex.x, y: tip.y - flex.y, z: tip.z - flex.z };
    state.rod.flex = NO_FLEX;
  }

  function demoCastPitch(style, progress) {
    const windup = Math.sin(Math.PI * clamp(progress / SHOOT_RELEASE, 0, 1));
    return style === 'side' ? SIDE_CAST_PITCH + windup * 0.04 : START_PITCH + windup * 0.49;
  }

  function demoFlightPoint(motion) {
    const progress = clamp((motion.progress - SHOOT_RELEASE) / (1 - SHOOT_RELEASE), 0, 1);
    const { from, to, style } = motion;
    if (progress === 1) return { x: to.x, y: to.y, z: 0 };
    const wave = Math.sin(Math.PI * progress);
    const across = style === 'side' ? direction(from.y - to.y, to.x - from.x) : { x: 0, y: 0 };
    return { x: approach(from.x, to.x, progress) + across.x * wave * 13,
      y: approach(from.y, to.y, progress) + across.y * wave * 13,
      z: (from.z - 15) * (1 - progress) + wave * (style === 'side' ? 12 : 38) };
  }

  function intersections(from, to, branch) {
    let near = 0;
    let far = 1;
    for (const [axis, min, max] of [
      ['x', branch.x - branch.halfX, branch.x + branch.halfX],
      ['y', branch.y - branch.halfY, branch.y + branch.halfY],
      ['z', branch.minZ, branch.maxZ],
    ]) {
      const start = from[axis];
      const delta = to[axis] - start;
      if (Math.abs(delta) < 0.001) {
        if (start < min || start > max) return false;
        continue;
      }
      const enter = (min - start) / delta;
      const exit = (max - start) / delta;
      near = Math.max(near, Math.min(enter, exit));
      far = Math.min(far, Math.max(enter, exit));
      if (near > far) return false;
    }
    return true;
  }

  function blockingBranch(player, target, rig, style, canopy) {
    const yaw = angleTo(player, target);
    const hand = { ...player, z: 13 };
    const motion = { from: rodTip(player, yaw, demoCastPitch(style, 1), rig.rod.length), to: target, style, progress: SHOOT_RELEASE };
    const flight = Array.from({ length: 15 }, (_, index) => demoFlightPoint({ ...motion,
      progress: approach(SHOOT_RELEASE, 1, index / 14) }));
    const sweep = [0, 0.25, 0.5, 0.75, 1].map(t => rodTip(player, yaw, demoCastPitch(style, t * SHOOT_RELEASE), rig.rod.length));
    return canopy.find(branch => sweep.some(point => intersections(hand, point, branch)) ||
      flight.slice(1).some((point, index) => intersections(flight[index], point, branch)));
  }

  function waterEntry(tip, end, anchor) {
    const path = anchor ? [tip, anchor, end] : [tip, end];
    for (let i = 1; i < path.length; i++) {
      const from = path[i - 1];
      const to = path[i];
      if ((from.z > 0) === (to.z > 0)) continue;
      const fraction = from.z / (from.z - to.z);
      return { x: approach(from.x, to.x, fraction), y: approach(from.y, to.y, fraction), z: 0 };
    }
    return null;
  }

  function measureFishLine(line, tip, fish, contact, floatPath) {
    const anchor = contact ?? floatPath?.anchor;
    const end = floatPath?.end ?? { x: fish.x, y: fish.y, z: fishHeight(fish) };
    const along = anchor ? spanLength(tip, anchor) : 0;
    line.contact = publishedContact(contact, along);
    measureSlack(line, along + spanLength(anchor ?? tip, end));
    line.waterPoint = waterEntry(tip, end, anchor);
  }

  function publishedContact(contact, along) {
    if (!contact) return null;
    if (contact.key != null) return { ...contact, along };
    const { x, y, z, kind } = contact;
    return { x, y, z, kind, along };
  }

  function insideHoop(net, x, y) {
    const dx = x - net.x;
    const dy = y - net.y;
    const ahead = (dx * Math.cos(net.yaw) + dy * Math.sin(net.yaw)) / net.radiusX;
    const across = (-dx * Math.sin(net.yaw) + dy * Math.cos(net.yaw)) / net.radiusY;
    return ahead ** 2 + across ** 2 <= 1;
  }

  function firstLineContact(tip, fish, obstacles) {
    const dx = fish.x - tip.x;
    const dy = fish.y - tip.y;
    const lineSquared = dx * dx + dy * dy;
    if (lineSquared < 1) return null;
    let closest = null;
    for (const obstacle of obstacles) {
      const u = clamp(((obstacle.x - tip.x) * dx + (obstacle.y - tip.y) * dy) / lineSquared, 0, 1);
      const x = tip.x + dx * u;
      const y = tip.y + dy * u;
      const distance = Math.hypot(x - obstacle.x, y - obstacle.y);
      if (distance > obstacle.radius * 0.9 || (closest && u >= closest.u)) continue;
      const height = (obstacle.height ?? 2.1) * DEPTH_SCALE;
      const lineHeight = approach(tip.z, fishHeight(fish), u);
      if (lineHeight > height) continue;
      closest = { x, y, u, z: Math.min(lineHeight, 0), kind: obstacle.kind ?? 'reed' };
    }
    return closest;
  }

  class Simulation {
    constructor(world, { mode = 'drill', profile, seed = 731, skill = 0, requireSetup = false } = {}) {
      this.world = world;
      this.mode = mode;
      this.profile = angler.normalizeProfile(profile);
      this.skill = clamp(Number(skill) || 0, 0, 100);
      this.requireSetup = Boolean(requireSetup);
      this.ecology = new PondEcology(world, seed);
      this.rig = tackle.buildRig(mode === 'tutorial' ? tackle.TUTORIAL_SETUP
        : ['pond', 'comparison'].includes(mode) ? { depth: 'bottom' } : undefined);
      this.bait = BAITS.corn;
      this.obstacles = [...world.reeds, ...(world.snags ?? [])];
      this.castId = 0;
      this.surfaceImpactId = 0;
      this.reset();
    }

    reset(scenario = 'shore', { mode = this.mode, keepPosition = false } = {}) {
      if (!Object.hasOwn(this.world.starts, scenario)) scenario = 'shore';
      const previous = this.state?.player;
      const previousWear = this.state?.line;
      const elapsed = keepPosition ? this.state?.elapsed ?? 0 : 0;
      this.releaseFish();
      this.mode = mode === 'tutorial' && this.world.tutorial ? 'tutorial'
        : mode === 'comparison' && this.world.comparison ? 'comparison' : mode === 'pond' ? 'pond' : 'drill';
      this.ecology.setPondLocomotion(this.mode === 'pond');
      const tutorial = this.mode === 'tutorial' ? this.world.tutorial : null;
      const comparison = this.mode === 'comparison' || tutorial ? this.world.comparison : null;
      if (tutorial) {
        this.rig = tackle.buildRig(tackle.TUTORIAL_SETUP);
        this.bait = BAITS.corn;
      }
      const player = (keepPosition && previous) || angler.create(this.world.starts[scenario],
        comparison ? angler.normalizeProfile() : this.profile, comparison ? null : previous);
      angler.syncWater(player, this.world);
      player.equipped = keepPosition && previous ? previous.equipped : !this.requireSetup;
      const yaw = angleTo(player, this.world.suggestedCast[scenario]);
      this.state = {
        phase: 'ready', mode: this.mode, scenario, elapsed, player, rig: this.rig, bait: this.bait,
        rod: { yaw, pitch: START_PITCH, tip: rodTip(player, yaw, START_PITCH, this.rig.rod.length), flex: NO_FLEX,
          bend: 0, action: this.rig.rod.action, manualAim: false },
        fish: null, bobber: null, castMotion: null, netMotion: null, netFinish: null,
        droppedRod: keepPosition ? this.state?.droppedRod ?? null : null,
        line: { length: this.rig.lineLength, tension: 0, tensionNewtons: 0, requestedNewtons: 0, peakNewtons: 0, rodMomentNm: 0,
          wear: 0, mainWear: 0, knotWear: 0, contact: null, waterPoint: null, pathLength: 0, slackLength: 0,
          capacity: this.rig.reel.capacity, drag: this.rig.reel.drag, dragNewtons: this.rig.reel.drag * NEWTONS_PER_LOAD, payingOut: false,
          reelRate: 0, reelMode: 'idle' },
        bite: 'search', baitRemaining: this.requireSetup ? 0 : 1, baited: !this.requireSetup, baitMountedAt: null,
        baitCloud: keepPosition && this.mode === 'pond' ? this.state?.baitCloud ?? [] : [],
        canNet: false, message: this.requireSetup ? (player.equipped ? '钓组已握在手里，先挂饵。' : '先取出预装好的钓组。') : '瞄准水面，按 F 抛竿。',
        reason: '', events: [], outcome: null,
        surfaceImpacts: keepPosition ? this.state?.surfaceImpacts ?? [] : [],
        fishWakes: keepPosition && this.mode === 'pond' ? this.state?.fishWakes ?? [] : [],
        comparison: comparison ? { target: comparison.target, fish: tutorial?.fish ?? DEMO_FISH, swimmer: null, castStyle: null, castBlocks: [] } : null,
      };
      if (tutorial) this.state.tutorial = {
        misses: keepPosition ? this.tutorialMisses ?? 0 : 0,
        coach: null, window: null, lastTiming: null,
      };
      if (this.mode === 'pond') this.state.hookSet = null;
      if (!comparison && previousWear && this.state.line.capacity === previousWear.capacity) {
        this.state.line.drag = previousWear.drag;
        this.state.line.dragNewtons = previousWear.drag * NEWTONS_PER_LOAD;
        this.state.line.wear = previousWear.failurePart === 'leader' ? 0 : previousWear.wear;
        this.state.line.mainWear = previousWear.failurePart === 'main' ? 0 : previousWear.mainWear;
        this.state.line.knotWear = previousWear.failurePart === 'knot' ? 0 : previousWear.knotWear;
      }
      this.updateLoadLimit();
      this.castAt = 0;
      this.biteAt = 0;
      this.hookAt = 0;
      this.modeAt = 0;
      this.lastMessageAt = 0;
      this.slackTime = 0;
      this.overloadTime = 0;
      this.overloadSeconds = 0;
      this.warnedSlack = false;
      this.fishVelocity = { x: 0, y: 0 };
      this.yawBase = yaw;
      this.grassAt = -Infinity;
      this.pendingLift = 0;
      this.candidate = null;
      this.hookSweep = null;
      this.hookStrokeAt = -Infinity;
      this.nextDisturbance = 0;
      this.nextFishWake = elapsed + FISH_WAKE_INTERVAL;
      this.strikeTravel = 0;
      this.holdQuality = 1;
      this.exhaustedTime = 0;
      this.jumpAt = -Infinity;
      this.tutorialMisses = this.state.tutorial?.misses ?? 0;
      if (!keepPosition) this.tutorialCoached = false;
      this.tutorialAttemptAt = null;
      this.tutorialMissAt = -Infinity;
      if (!keepPosition || !angler.isSwimming(player)) {
        this.slipCause = null;
        this.waterEntry = null;
      }
      if (comparison) this.updateComparisonSwimmer();
      return this.state;
    }

    setRig(setup, bait = this.bait) {
      const state = this.state;
      if (state.phase !== 'ready' || state.tutorial) return false;
      const original = this.rig;
      this.rig = tackle.buildRig(setup);
      this.bait = bait;
      state.rig = this.rig;
      state.bait = bait;
      state.line.length = this.rig.lineLength;
      state.line.capacity = this.rig.reel.capacity;
      if (original.reel.id !== this.rig.reel.id) state.line.drag = this.rig.reel.drag;
      state.line.dragNewtons = state.line.drag * NEWTONS_PER_LOAD;
      state.rod.action = this.rig.rod.action;
      state.rod.tip = rodTip(state.player, state.rod.yaw, state.rod.pitch, this.rig.rod.length);
      const replacedRod = original.rod.id !== this.rig.rod.id;
      if (replacedRod) this.centerAim();
      const replacedMain = replacedRod || original.reel.id !== this.rig.reel.id || original.mainLine.id !== this.rig.mainLine.id;
      const replacedLeader = original.leader.id !== this.rig.leader.id;
      if (replacedMain) state.line.mainWear = 0;
      if (replacedLeader) state.line.wear = 0;
      if (replacedMain || replacedLeader || original.hook.id !== this.rig.hook.id) state.line.knotWear = 0;
      this.updateLoadLimit();
      if (this.requireSetup) {
        state.baited = false;
        state.baitMountedAt = null;
        state.baitRemaining = 0;
      }
      return true;
    }

    centerAim() {
      this.state.rod.manualAim = false;
    }

    equip(holding = !this.state.player.equipped) {
      const state = this.state;
      if (state.phase !== 'ready') {
        state.message = '先把钩线收回，再收起或更换钓组。';
        return false;
      }
      if (holding && state.droppedRod) {
        if (!this.canPickUpRod()) {
          state.message = '钓组还在落竿处。靠近并浮出水面后，可按 E 捞回。';
          return false;
        }
        state.droppedRod = null;
        state.player.equipped = true;
        this.centerAim();
        this.record('rod-pickup', '捞回了落水的钓组。站稳后再挂饵。');
        return true;
      }
      if (angler.isSwimming(state.player) && holding) {
        state.message = '回到能站稳的位置再取竿。';
        return false;
      }
      if (state.player.equipped !== Boolean(holding)) this.centerAim();
      state.player.equipped = Boolean(holding);
      if (!state.player.equipped && this.requireSetup) {
        state.baited = false;
        state.baitMountedAt = null;
        state.baitRemaining = 0;
      }
      state.message = state.player.equipped ? '钓组已取出。' : '已收起钓组。';
      return true;
    }

    canPickUpRod() {
      const { droppedRod, player, elapsed } = this.state;
      return Boolean(droppedRod && player.canBreathe && player.waterMode !== 'sinking' &&
        elapsed - droppedRod.releasedAt >= ROD_SETTLE_SECONDS &&
        Math.hypot(droppedRod.x - player.x, droppedRod.y - player.y) <= ROD_PICKUP_REACH);
    }

    dropRod() {
      const state = this.state;
      const { player, rod, fish, bobber, line } = state;
      if (!angler.isSwimming(player) || !player.equipped || state.phase === 'fallen') return false;

      const { yaw, tip } = rod;
      const pull = line.contact ?? fish;
      const tension = direction((pull?.x ?? tip.x) - tip.x, (pull?.y ?? tip.y) - tip.y);
      const push = Math.min(18, line.tensionNewtons * 0.18);
      state.droppedRod = {
        x: player.x, y: player.y, z: tip.gripZ, yaw, length: this.rig.rod.length,
        tip: { ...tip }, releasedAt: state.elapsed,
        lineEnd: fish ? { x: fish.x, y: fish.y, z: fishHeight(fish) } : bobber ? { x: bobber.x, y: bobber.y, z: 0 } : null,
        vx: player.swimVX * 0.25 + tension.x * push,
        vy: player.swimVY * 0.25 + tension.y * push,
      };
      this.releaseFish();
      this.stepEcology(0, null);
      unloadTackle(state);
      line.contact = line.waterPoint = null;
      line.length = this.rig.lineLength;
      state.phase = 'ready';
      state.fish = state.bobber = state.castMotion = state.netMotion = state.netFinish = null;
      state.canNet = state.baited = player.equipped = false;
      state.baitMountedAt = null;
      state.baitRemaining = 0;
      state.bite = 'search';
      player.swimGrip = 'free';
      player.horizontalLoad = 0;
      Object.assign(player.force, { horizontalN: 0, verticalN: 0, effortRatio: 0, rodMomentNm: 0 });
      this.pendingLift = 0;
      this.hookAt = 0;
      this.record('rod-drop', '你松开了鱼竿。钓线不再牵拉，空出两手游向浅处。');
      return true;
    }

    driftDroppedRod(dt) {
      const rod = this.state.droppedRod;
      if (!rod) return;
      const drift = surfaceDrift(this.world.sample(rod.x, rod.y), .60, .92);
      const drag = Math.min(1, 2.2 * dt);
      rod.vx = approach(rod.vx, drift.x, drag);
      rod.vy = approach(rod.vy, drift.y, drag);
      const x = clamp(rod.x + rod.vx * dt, 0, this.world.width);
      const y = clamp(rod.y + rod.vy * dt, 0, this.world.height);
      if (this.world.sample(x, y).wet) Object.assign(rod, { x, y });
      else rod.vx = rod.vy = 0;
    }

    baitHook() {
      const state = this.state;
      if (angler.isSwimming(state.player)) {
        state.message = '回到能站稳的位置再挂饵。';
        return false;
      }
      if (state.phase !== 'ready') {
        state.message = '先把钩线收回，再给鱼钩挂饵。';
        return false;
      }
      if (!state.player.equipped) {
        state.message = '先取出钓组，再挂准备好的饵。';
        return false;
      }
      if (!state.bait?.name || !(state.bait.life > 0)) {
        state.message = '先准备可用的饵料。';
        return false;
      }
      if (!state.baited) {
        state.baited = true;
        state.baitMountedAt = state.elapsed;
        state.baitRemaining = 1;
      }
      state.message = '已挂上' + state.bait.name + '，可以瞄准水面。';
      return true;
    }

    rest() {
      return angler.toggleRest(this.state.player, this.world, ['ready', 'waiting'].includes(this.state.phase));
    }

    adjustDrag(amount) {
      const line = this.state.line;
      if (!line.capacity || !Number.isFinite(amount)) return false;
      line.drag = clamp(line.drag + amount, 0.18, 1.15);
      line.dragNewtons = line.drag * NEWTONS_PER_LOAD;
      return true;
    }

    feedLine(amount) {
      const { line, phase, netMotion, netFinish } = this.state;
      if (!line.capacity || !['waiting','bite','fight'].includes(phase) || !Number.isFinite(amount)) return false;
      if (netMotion?.stage || netFinish?.stage) return false;
      if (amount < 0 && line.tensionNewtons >= line.dragNewtons) return false;
      line.length = clamp(line.length + amount, 25, line.capacity);
      if (line.pathLength > 0) measureSlack(line, line.pathLength);
      return true;
    }

    driveReel(demand, dt, loadNewtons) {
      const { line } = this.state;
      if (!line.capacity || !demand || !dt) return;
      const { rate } = this.rig.reel;
      let speed = rate * 1.2;
      if (demand < 0) {
        const loadFraction = Math.max(0, loadNewtons) / line.dragNewtons;
        if (loadFraction >= 1) {
          line.reelMode = 'blocked';
          return;
        }
        speed = rate * (1 - .86 * loadFraction ** 1.3);
      }
      const previous = line.length;
      line.length = clamp(previous + demand * speed * dt, 25, line.capacity);
      const moved = line.length - previous;
      line.reelRate = moved / (UNITS_PER_METER * dt);
      line.reelMode = moved === 0 ? 'blocked' : moved < 0 ? 'retrieve' : 'feed';
    }

    setTraining(track) {
      if (this.state.phase !== 'ready' || !['none', 'strength', 'endurance'].includes(track)) return false;
      this.profile.track = track;
      this.state.player.training = { track, effort: 0 };
      return true;
    }

    releaseFish() {
      const motion = this.state?.releaseMotion;
      if (motion) {
        if (motion.ownsFish) this.rejoinReleasedFish(motion, false);
        return;
      }
      const fish = this.state?.fish;
      if (fish?.id != null && !fish.released && this.state.phase !== 'caught') {
        this.ecology.release(fish.id, fish);
        fish.released = true;
      }
    }

    startRelease() {
      const state = this.state;
      const { fish, player, elapsed } = state;
      const tool = globalThis.FishingRelease;
      if (this.mode !== 'pond' || state.phase !== 'caught' || !tool || !fish || this.ecology.landedFish?.id !== fish.id) return false;
      const plan = tool.plan(this.world, player, fish, state.rod.tip.gripZ);
      if (!plan) return false;

      state.phase = 'releasing';
      state.netFinish = null;
      state.canNet = false;
      player.walkSpeed = 0;
      player.resting = false;
      player.bracing = false;
      const contactAt = elapsed + plan.lowerSeconds;
      state.releaseMotion = { ...plan, fish: { ...fish }, startedAt: elapsed, contactAt,
        endsAt: contactAt + RELEASE_WATCH_SECONDS, departureYaw: plan.yaw, departurePitch: plan.pitch,
        point: plan.start, yaw: plan.startingYaw, pitch: .13, swimPhase: 0,
        stage: 'lower', ownsFish: true, progress: 0, surfaceAt: null };
      this.record('release-start', '把鱼托到水面，等它自己游开。');
      return true;
    }

    rejoinReleasedFish(motion, announce) {
      if (!motion.ownsFish) return false;
      const launch = { yaw: motion.departureYaw, depth: motion.depth, speed: motion.speed,
        pitch: motion.departurePitch, phase: 4.7 };
      if (!this.ecology.releaseCaught(motion.fish.id, motion.target, launch)) return false;
      motion.ownsFish = false;
      motion.released = true;
      if (announce) {
        this.record('release-swim', '鱼摆了摆尾，游回水里。');
        Object.assign(this.state.events.at(-1), { fishId: motion.fish.id, point: { ...motion.target } });
      }
      return true;
    }

    moveRelease(dt) {
      const { releaseMotion: motion, elapsed, player } = this.state;
      motion.progress = clamp((elapsed - motion.startedAt) / (motion.endsAt - motion.startedAt), 0, 1);
      angler.recover(player, dt);
      this.stepEcology(dt, null);
      if (motion.ownsFish) {
        const before = motion.point;
        const pose = globalThis.FishingRelease.sample(motion, elapsed);
        const point = pose.point;
        if (point.z <= 0 && !this.world.sample(point.x, point.y).wet) point.z = .06;
        Object.assign(motion, pose);
        if (motion.surfaceAt == null && before.z > 0 && point.z <= 0) {
          const crossed = before.z / (before.z - point.z);
          const x = approach(before.x, point.x, crossed);
          const y = approach(before.y, point.y, crossed);
          const wetPoint = this.world.sample(x, y).wet ? { x, y } : point;
          motion.surfaceAt = elapsed - dt * (1 - crossed);
          const size = Math.cbrt(motion.fish.weight ?? .3);
          const swim = { x: Math.cos(motion.departureYaw), y: Math.sin(motion.departureYaw) };
          this.addSurfaceImpact('fish-release', wetPoint.x, wetPoint.y, swim, clamp(.12 + size * .13, .15, .34), 0, motion.surfaceAt);
        }
        if (elapsed + 1e-6 >= motion.contactAt) this.rejoinReleasedFish(motion, true);
      }
      if (!motion.ownsFish) {
        motion.stage = elapsed - motion.contactAt < .34 ? 'glide' : 'return';
        const fish = this.ecology.visibleFishById?.(motion.fish.id);
        if (fish) motion.point = { x: fish.x, y: fish.y, z: -fish.depth * DEPTH_SCALE };
        if (this.world.id !== 'pond' && dt > 0) this.updateFishWakes(motion.fish.id);
      }
      if (elapsed + 1e-6 < motion.endsAt) return this.state;
      return this.reset(this.state.scenario, { keepPosition: true });
    }

    record(type, text) {
      const state = this.state;
      state.events.push({ type, time: state.elapsed, text });
      state.message = text;
      this.lastMessageAt = state.elapsed;
    }

    previewCast(target, { style = 'overhead' } = {}) {
      const { player, baited } = this.state;
      if (angler.isSwimming(player)) {
        return { x: target?.x ?? player.x, y: target?.y ?? player.y, valid: false,
          code: 'swimming', reason: '先游回能踩到底的地方，再抛竿。' };
      }
      if (this.requireSetup && (!player.equipped || !baited)) {
        return { x: target?.x ?? player.x, y: target?.y ?? player.y, valid: false,
          code: player.equipped ? 'bait-required' : 'equip-required',
          reason: player.equipped ? '钩上还没有饵，先挂准备好的饵。' : '双手空着，先取出预装钓组。' };
      }
      if (!target || !Number.isFinite(target.x) || !Number.isFinite(target.y)) {
        return { x: player.x, y: player.y, valid: false, reason: '先瞄准一处水面。' };
      }
      const comparison = this.state.comparison;
      if (comparison && Math.hypot(target.x - comparison.target.x, target.y - comparison.target.y) > 1.5) {
        return { x: target.x, y: target.y, valid: false, code: 'comparison-target',
          reason: this.state.tutorial ? '把钩饵抛到金色标记，练同一尾鱼。' : '三岸对照使用同一个水面落点。' };
      }
      target = comparison?.target ?? target;
      const { x, y } = target;
      const distance = Math.hypot(x - player.x, y - player.y);
      const surface = this.world.sample(x, y);
      const physicalCast = this.mode === 'pond' || this.mode === 'tutorial';
      const pitch = comparison && !physicalCast ? demoCastPitch(style, 1) : START_PITCH;
      const tip = rodTip(player, angleTo(player, target), pitch, this.rig.rod.length);
      if (!surface.wet) return { x, y, valid: false, reason: '瞄准水面再抛。' };
      if (surface.reeds) return { x, y, valid: false, reason: '钩饵容易落入水草，试试明水。' };
      if (surface.snag) return { x, y, valid: false, reason: surface.snag.kind === 'rock' ? '落点贴近岩礁，往明水移一点。' : '落点在倒木上，往两侧挪一点。' };
      const { capacity } = this.rig.reel;
      const surfaceLength = surfaceLineLength(tip, target);
      const rigDepth = tackle.hookDepth(this.rig, surface.depth);
      const payoutLength = physicalCast
        ? surfaceLength + rigDepth * UNITS_PER_METER + LINE_RESERVE
        : Math.hypot(x - tip.x, y - tip.y, tip.z + 18);
      const lineOut = capacity ? clamp(payoutLength, 25, capacity) : this.rig.lineLength;
      const range = capacity ? Math.min(capacity, this.rig.rod.length * 6.2) : lineOut;
      const depthLimit = reachableDepth(lineOut, surfaceLength, rigDepth);
      const shortOfWater = !capacity && this.mode !== 'pond'
        ? Math.hypot(x - tip.x, y - tip.y, tip.z + 12) > this.rig.lineLength + 5 : surfaceLength > range;
      if (distance < 56 || shortOfWater) {
        return { x, y, valid: false, reason: '落点超出当前钓组的抛投范围。' };
      }
      if (comparison && blockingBranch(player, target, this.rig, style, this.world.comparison.canopy ?? [])) {
        const reason = style === 'side' ? '侧抛线也会扫到低枝，沿岸挪一步再试。' : '高抛路径碰到低枝，切到侧抛，贴水送饵。';
        return { x, y, valid: false, code: 'canopy', reason };
      }
      return { x, y, valid: true, rigDepth, depthLimit, lineOut };
    }

    cast(target, { style = 'overhead' } = {}) {
      const state = this.state;
      if (state.phase !== 'ready' && state.phase !== 'waiting') return false;
      if (this.requireSetup && state.phase !== 'ready') {
        state.message = '先把钩线收回，再重新挂饵抛投。';
        return false;
      }
      style = style === 'side' && state.comparison && !state.tutorial ? 'side' : 'overhead';
      const preview = this.previewCast(target, { style });
      if (!preview.valid) {
        state.message = preview.reason;
        if (state.comparison && preview.code === 'canopy') {
          state.comparison.castBlocks.push({ style, time: state.elapsed, reason: preview.reason });
          this.record('cast-blocked', preview.reason);
        }
        return false;
      }
      const { x, y } = preview;
      const heldTip = { ...state.rod.tip };
      const heldYaw = state.rod.yaw;
      const heldPitch = state.rod.pitch;
      const targetYaw = angleTo(state.player, preview);
      const casting = this.mode === 'pond' || this.mode === 'tutorial' ? globalThis.FishingCastFlight : null;
      const flight = casting?.plan({
        heldTip, origin: { x: state.player.x, y: state.player.y }, to: { x, y },
        yaw: targetYaw, pitch: heldPitch, rodLength: this.rig.rod.length,
        lineLength: preview.lineOut, spinning: state.line.capacity > 0, action: this.rig.rod.action,
      });
      const beforeLength = state.line.length;
      unloadTackle(state);
      this.centerAim();
      this.yawBase = targetYaw;
      state.rod.yaw = flight ? heldYaw : targetYaw;
      state.rod.pitch = flight ? heldPitch : state.comparison ? demoCastPitch(style, 0) : START_PITCH;
      state.rod.tip = flight ? heldTip : rodTip(state.player, targetYaw, state.rod.pitch, this.rig.rod.length);
      if (state.line.capacity) state.line.length = flight ? Math.min(25, preview.lineOut) : preview.lineOut;
      state.player.resting = false;
      state.events.length = 0;
      state.fish = null;
      state.bobber = null;
      state.line.peakNewtons = 0;
      state.castMotion = { from: { ...state.rod.tip }, heldTip, to: { x, y }, progress: 0 };
      state.castMotion.rigDepth = preview.rigDepth;
      if (flight) {
        const point = casting.sample(flight, null, 0, heldTip);
        Object.assign(state.castMotion, {
          flight, point, stage: 'load', flightProgress: 0, heldYaw, beforeLength, landingLineOut: preview.lineOut,
          castPivot: { x: state.player.x, y: state.player.y }, load: 0, follow: 0,
        });
      }
      if (state.comparison) {
        if (!flight) state.castMotion.demo = true;
        state.castMotion.style = style;
        state.comparison.castStyle = style;
        this.record('cast-start', style === 'side' ? '侧身贴水，把钩饵从枝下送出去。' : '竿尖抬过肩，从头顶送出钩饵。');
      }
      state.phase = 'casting';
      state.baitRemaining = 1;
      if (this.requireSetup) {
        state.baited = false;
        state.baitMountedAt = null;
      }
      state.bite = 'search';
      this.pendingLift = 0;
      this.strikeTravel = 0;
      this.hookSweep = null;
      if (this.mode === 'pond') state.hookSet = null;
      if (state.tutorial) {
        state.tutorial.window = null;
        this.tutorialAttemptAt = null;
      }
      this.candidate = null;
      this.castId += 1;
      this.stepEcology(0, null);
      this.castAt = state.elapsed;
      return true;
    }

    strike() {
      const state = this.state;
      if (state.phase !== 'bite') {
        if (state.phase === 'waiting') {
          if (state.tutorial) {
            this.pendingLift = .16;
            this.missTutorialBite('early');
          } else if (this.mode === 'pond') {
            this.pendingLift = Math.max(this.pendingLift, 0.16);
            if (!this.withdrawEarly()) state.message = '这一扬没有中鱼。留意漂尾是否稳抬或带走。';
          } else if (state.comparison) {
            state.message = '漂还没沉稳，先等鱼真正含住饵。';
            this.castAt = Math.max(this.castAt, state.elapsed - 0.6);
            state.bite = 'search';
            this.record('early-strike', '漂尾只是试啄，鲤鱼退开了。等漂连续下沉再提竿。');
          } else {
            state.message = '漂还没沉稳，先等鱼真正含住饵。';
            this.pendingLift = 0.16;
          }
        }
        return false;
      }
      if (state.tutorial?.coach === 'watch') return false;
      if ((this.mode === 'pond' || state.tutorial) && state.rod.pitch > MAX_PITCH - .06) {
        this.record('short-strike', '竿已抬到顶，先略压竿，再扬腕提钩。');
        return false;
      }
      if (state.tutorial) this.tutorialAttemptAt ??= state.elapsed;
      this.pendingLift = Math.max(this.pendingLift, 0.48);
      return true;
    }

    withdrawEarly() {
      if (!this.ecology.withdrawBait?.()) return false;
      const state = this.state;
      state.bite = 'search';
      state.bobber.biteAction = null;
      state.bobber.biteCue = null;
      state.bobber.cueSince = null;
      state.bobber.mouthDepth = null;
      this.strikeTravel = 0;
      this.record('early-strike', '提竿太早，试饵的鱼退开了。等漂尾稳抬或被带走再提。');
      state.events.at(-1).point = { x: state.bobber.x, y: state.bobber.y, z: 0 };
      return true;
    }

    workHookSet(rise, drawMeters, dt, model) {
      const { state } = this;
      if (state.phase !== 'bite') return;
      if (rise > dt * .35) {
        const slackMeters = (state.line.length - state.line.pathLength) / UNITS_PER_METER;
        const continuing = this.hookSweep != null;
        this.hookSweep = model.advance(this.hookSweep, { rise, drawMeters, slackMeters, dt,
          stiffnessNewtonsPerMeter: this.rig.stiffnessNewtonsPerMeter, hookSize: this.rig.hook.size });
        this.hookStrokeAt = state.elapsed;
        state.hookSet = {
          startedAt: continuing ? state.hookSet.startedAt : state.elapsed - dt,
          tipTravelM: (continuing ? state.hookSet.tipTravelM : 0) + Math.max(0, drawMeters),
          phase: this.hookSweep.loadN > 0 ? 'loaded' : 'slack',
          slackM: Math.max(0, slackMeters - drawMeters),
          loadN: this.hookSweep.loadN,
        };
      } else if (this.hookSweep) {
        this.hookSweep = { ...this.hookSweep, ready: false, seatedSeconds: 0 };
        state.hookSet.loadN *= Math.exp(-dt * 28);
        if (state.elapsed - this.hookStrokeAt >= STRIKE_PAUSE_SECONDS) this.finishShortHookSet();
      }
    }

    finishShortHookSet() {
      const { state } = this;
      this.hookSweep = null;
      if (state.hookSet.tipTravelM < .09) {
        state.hookSet = null;
        return;
      }
      const hasSlack = state.line.slackLength > UNITS_PER_METER * .035;
      state.hookSet.phase = 'short';
      state.hookSet.endedAt = state.elapsed;
      state.hookSet.loadN = 0;
      this.record('strike-short', hasSlack
        ? (state.line.capacity ? '扬竿只带起了松线。仍有鱼口时，收一点线再扬。' : '扬竿只带起了松线。仍有鱼口时，沿线退一小步再扬。')
        : '线已经带紧，刚才的扬竿还没送到钩上。留出一点竿角再扬。');
    }

    hookFish() {
      const state = this.state;
      const candidate = this.mode === 'pond' ? this.ecology.hook(this.candidate?.id) : state.comparison?.fish;
      if (this.mode === 'pond' && !candidate) return false;
      const { x: floatX, y: floatY, hookDepth } = state.bobber;
      const x = this.mode === 'pond' ? state.bobber.hookX ?? floatX : floatX;
      const y = this.mode === 'pond' ? state.bobber.hookY ?? floatY : floatY;
      state.player.resting = false;
      state.phase = 'fight';
      this.hookAt = state.elapsed;
      this.modeAt = state.elapsed;
      this.pendingLift = 0;
      const reed = this.world.reeds[0];
      const intoPond = direction(x - state.player.x, y - state.player.y);
      const alternative = reed && reed.y < y ? 0.25 : -0.25;
      const matchedRun = this.world.comparison?.runDirection;
      this.runDirection = state.comparison ? direction(matchedRun?.x ?? 1, matchedRun?.y ?? 0.12)
        : direction(intoPond.x, intoPond.y + alternative);
      state.fish = {
        name: '鲤鱼', species: 'carp', weight: 1.65, ...candidate,
        x: this.mode === 'pond' ? candidate.x : x,
        y: this.mode === 'pond' ? candidate.y : y,
        depth: state.comparison?.swimmer?.depth ?? candidate?.depth ?? (this.mode === 'pond' ? hookDepth : 0.50),
        air: 0, hanging: false, verticalVelocityMps: 0,
        mode: 'run', stamina: 100, angle: this.mode === 'pond' ? candidate.angle : state.comparison ? Math.atan2(this.runDirection.y, this.runDirection.x)
          : Math.atan2(intoPond.y, intoPond.x),
      };
      if (state.comparison) {
        state.comparison.swimmer = null;
      }
      if (state.tutorial) {
        const window = state.tutorial.window;
        const requested = this.tutorialAttemptAt ?? state.elapsed;
        const perfect = window && requested >= window.perfect.from && requested <= window.perfect.to;
        state.tutorial.lastTiming = perfect ? 'perfect' : 'normal';
        state.tutorial.window = null;
        state.tutorial.coach = null;
        state.fish.stamina = perfect ? 95 : 100;
      }
      const tip = state.rod.tip;
      const contact = this.obstacleContact(tip, state.fish);
      let floatPath = null;
      if (this.mode === 'pond' && this.hookSweep) {
        const eye = floatEye(state.bobber);
        const mouth = state.bobber.biteAction?.mouth ?? { x, y, z: -hookDepth * DEPTH_SCALE };
        const offset = { x: mouth.x - state.fish.x, y: mouth.y - state.fish.y, z: mouth.z - fishHeight(state.fish) };
        Object.assign(state.hookSet, { phase: 'set', seatedAt: state.elapsed, seatSlackM: state.line.slackLength / UNITS_PER_METER,
          floatGuideSeconds: FLOAT_DRAW_SECONDS, mount: { eye, offset, spacing: spanLength(eye, mouth) } });
        floatPath = contact ? null : strikeFloatPath(tip, state.fish, state.hookSet, state.elapsed);
        state.hookSet.floatGuide = floatPath?.anchor ?? null;
        this.holdQuality = clamp(this.rig.hook.hold * this.hookSweep.quality, 0.6, 1.3);
      } else {
        this.holdQuality = clamp(this.rig.hook.hold * (this.strikeTravel > 0.30 ? 0.86 : 1), 0.6, 1.3);
      }
      measureFishLine(state.line, tip, state.fish, contact, floatPath);
      if (state.hookSet?.phase === 'set') {
        const feeding = state.bobber.biteAction;
        const onsetSpeed = 8 + 16 * Math.hypot(feeding?.x ?? 0, feeding?.y ?? 0);
        const initialDirection = direction(intoPond.x + Math.cos(candidate.angle) * .38, intoPond.y + Math.sin(candidate.angle) * .38);
        this.fishVelocity = { x: onsetSpeed * initialDirection.x, y: onsetSpeed * initialDirection.y };
      } else {
        const initialVelocity = state.comparison ? this.runDirection : intoPond;
        this.fishVelocity = { x: 28 * initialVelocity.x, y: 28 * initialVelocity.y };
      }
      this.record('hook', state.tutorial?.lastTiming === 'perfect'
        ? '提竿正合漂相，鱼少一分冲劲。跟住第一波冲刺。' : '中鱼！看线角与脚下，准备接第一波冲刺。');
      if (state.hookSet?.phase === 'set') {
        Object.assign(state.events.at(-1), { forceN: state.hookSet.loadN, seatedAfter: state.elapsed - state.hookSet.startedAt });
      }
      this.hookSweep = null;
      if (state.tutorial || this.mode === 'pond' && state.fish.weight >= 1) this.beginCharge(this.runDirection);
      else this.record('run', '鱼往外冲。送竿卸力，脚下稳时按住空格。');
      return true;
    }

    net() {
      const state = this.state;
      if (state.phase !== 'fight' || state.netMotion || state.netFinish) return false;
      if (!state.canNet || angler.isSwimming(state.player)) {
        state.message = state.comparison || state.fish.hanging || this.mode === 'pond' ? this.netObstruction()
          : '抄网还够不到。提竿把鱼引到近处浅层，等它游慢。';
        this.lastMessageAt = state.elapsed;
        return false;
      }
      const { fish, player } = state;
      const pull = direction(fish.x - player.x, fish.y - player.y);
      this.sweep = { x: fish.x + this.fishVelocity.x * 0.16, y: fish.y + this.fishVelocity.y * 0.16 };
      const kind = fish.hanging ? 'air' : 'water';
      state.netMotion = {
        x: player.x + pull.x * 24, y: player.y + pull.y * 24, z: 13, kind,
        yaw: Math.atan2(pull.y, pull.x), radiusX: NET_RADIUS_X, radiusY: NET_RADIUS_Y, progress: 0,
      };
      const netModel = this.mode === 'pond' || state.tutorial ? globalThis.FishingNetSweep : null;
      if (netModel) {
        const net = state.netMotion;
        Object.assign(net, { startedAt: state.elapsed, tilt: .07, stage: 'reach', lastFish: netModel.body(fish) });
      }
      this.record('net', kind === 'air' ? '把网口伸到悬起的小鱼下方，稳住鱼竿。' : '抄网贴水伸过去，保持鱼头在网口前。');
      if (netModel) state.events.at(-1).scoop = true;
      return true;
    }

    netObstruction() {
      const { fish, player } = this.state;
      if (angler.isSwimming(player)) return '游回能站稳的浅处，再把鱼引进抄网。';
      if (player.slipping) return '脚还在滑，先卸力并找稳地再伸网。';
      if (fish.hanging) return '把鱼稳在身前和网口上方。鱼提得太高时，稍微放线或降低竿尖。';
      if (fish.stamina > 34) return '鱼还有冲劲。继续控线，等它游慢并侧身。';
      if (Math.hypot(fish.x - player.x, fish.y - player.y) >= NET_REACH) return '鱼离网还远。缓抬竿引鱼，必要时沿岸走近。';
      if (fish.depth >= 0.57) return '鱼还在网口下面。适当抬竿，引到浅层再伸网。';
      if (this.world.sample(fish.x, fish.y).reeds) return '鱼还在草里。先换线角，把它带到明水。';
      return '先等鱼游慢，再把网口贴到水面。';
    }

    step(input = {}, dt = 1 / 60) {
      dt = clamp(dt, 0, 0.05);
      const state = this.state;
      state.elapsed += dt;
      for (let i = state.surfaceImpacts.length - 1; i >= 0; i--) {
        if (state.surfaceImpacts[i].at < state.elapsed - SURFACE_IMPACT_SECONDS) state.surfaceImpacts.splice(i, 1);
      }
      if (state.tutorial) {
        while (state.fishWakes.length && state.elapsed >= state.fishWakes[0].fadeAt) state.fishWakes.shift();
      }
      state.line.reelRate = 0;
      state.line.reelMode = 'idle';
      if (state.phase === 'releasing') return this.moveRelease(dt);
      const reel = Number.isFinite(input.reel) ? clamp(input.reel, -1, 1) : 0;
      this.driftDroppedRod(dt);
      if (state.netFinish?.outcome === 'miss' && state.phase === 'fight'
        && state.elapsed - state.netFinish.endedAt >= NET_RECOVERY_SECONDS) state.netFinish = null;
      if (['caught', 'fallen'].includes(state.phase) || (state.phase === 'lost' && !angler.isSwimming(state.player))) {
        this.stepEcology(dt, null);
        return state;
      }

      const previousPitch = state.rod.pitch;
      const previousTip = state.rod.tip;
      const voluntaryLift = clamp(input.rodY || 0, -dt * 6.6, dt * 6.6);
      const hookModel = this.mode === 'pond' ? globalThis.FishingHookSet : null;
      const lift = Math.min(this.pendingLift, dt * 4);
      const { player } = state;
      const swimmingBefore = angler.isSwimming(player);
      const waterControl = swimmingBefore ? (player.submerged ? 0.52 : voluntaryLift < 0 ? 0.88 : 0.76) : 1;
      const response = (0.64 + Math.min(1, player.stamina / 35) * 0.36) * (state.netMotion ? 0.35 : waterControl);
      this.pendingLift -= lift;
      let strikeRise = 0;
      let strikeDraw = 0;
      let strikeGuide = null;
      if (state.phase === 'ready' && Number.isFinite(input.viewYaw) && Number.isFinite(input.viewPitch)) {
        if (!state.rod.manualAim || !player.equipped) {
          this.yawBase = input.viewYaw;
          state.rod.yaw = input.viewYaw;
          state.rod.pitch = clamp(0.40 + input.viewPitch * 0.76, -0.52, 1.19);
        }
        if (player.equipped && input.rodManipulating && (input.rodX || input.rodY)) {
          state.rod.manualAim = true;
          state.rod.pitch = clamp(state.rod.pitch + voluntaryLift * response, -0.52, 1.19);
          state.rod.yaw = clamp(state.rod.yaw + (input.rodX || 0) * response, this.yawBase - 1.38, this.yawBase + 1.38);
        }
      } else {
        const commandedPitch = clamp(previousPitch + (voluntaryLift + lift) * response, 0.08, MAX_PITCH);
        strikeRise = Math.max(0, commandedPitch - previousPitch);
        if (hookModel && state.phase === 'bite' && strikeRise > 0) {
          const movedTip = rodTip(player, state.rod.yaw, commandedPitch, this.rig.rod.length, state.rod.flex);
          strikeGuide = floatEye(state.bobber);
          strikeDraw = (spanLength(movedTip, strikeGuide) - spanLength(previousTip, strikeGuide)) / UNITS_PER_METER;
        }
        state.rod.pitch = clamp(commandedPitch + (input.carryPitch || 0) * response, 0.08, MAX_PITCH);
        state.rod.yaw = clamp(state.rod.yaw + ((input.rodX || 0) + (input.carryYaw || 0)) * response,
          this.yawBase - 1.38, this.yawBase + 1.38);
      }
      const swimGrip = !player.equipped ? 'free' : state.phase === 'fight' ? 'fight' : 'held';
      const feetInput = { ...input, swimGrip };
      if (state.netMotion) {
        feetInput.moveX *= 0.45;
        feetInput.moveY *= 0.45;
      }
      const depthBeforeMove = state.player.waterDepth;
      const slidingIntoWater = state.phase === 'fight' && state.player.slipping;
      const previousFootfall = player.footfall;
      this.updateWaterActivity(angler.stepFeet(player, this.world, feetInput, dt), depthBeforeMove, slidingIntoWater);
      if (player.footfall !== previousFootfall && player.footfall?.wet && !angler.isSwimming(player)) this.wadeImpact();
      if (state.phase === 'fallen') return state;
      if (swimmingBefore && !angler.isSwimming(state.player)) {
        this.record('footing-regained', '脚重新踩到水底，可以涉水回岸。');
        this.waterEntry = null;
        this.slipCause = null;
      }
      if (state.phase === 'lost') {
        this.stepEcology(dt, null);
        return state;
      }
      if (state.castMotion?.demo) {
        const progress = (state.elapsed - this.castAt) / CAST_SECONDS;
        state.rod.pitch = demoCastPitch(state.castMotion.style, progress);
      }
      state.rod.tip = rodTip(state.player, state.rod.yaw, state.rod.pitch, this.rig.rod.length, state.rod.flex);
      if (state.castMotion?.flight) this.moveCast(dt);
      this.disturbFishWhileMoving();

      if (state.phase === 'fight') {
        this.stepEcology(dt, null);
        if (state.netMotion?.capture) this.liftLoadedNet(dt);
        else this.fight(dt, previousTip, state.netMotion?.stage || state.netFinish?.stage ? 0 : reel);
        return state;
      }

      angler.recover(state.player, dt);
      if (state.phase === 'casting') this.finishCast();
      if (state.phase === 'waiting' || state.phase === 'bite') {
        this.driveReel(reel, dt, state.phase === 'bite' ? state.hookSet?.loadN ?? 0 : 0);
        if (hookModel) {
          if (strikeGuide) {
            const actualDraw = (spanLength(state.rod.tip, strikeGuide) - spanLength(previousTip, strikeGuide)) / UNITS_PER_METER;
            strikeDraw = Math.min(strikeDraw, actualDraw);
          }
          this.workHookSet(strikeRise, strikeDraw, dt, hookModel);
        }
        this.wait(dt);
        if (hookModel && state.phase === 'bite' && state.hookSet) state.hookSet.slackM = state.line.slackLength / UNITS_PER_METER;
        if (hookModel && state.phase === 'bite' && this.hookSweep?.ready) this.hookFish();
        if (state.phase === 'ready' && hookModel) {
          this.hookSweep = null;
          state.hookSet = null;
        }
      }
      else this.stepEcology(dt, null);
      if (state.comparison) this.updateComparisonSwimmer();
      if (state.tutorial && state.phase === 'waiting' && state.elapsed - this.tutorialMissAt > .38) {
        this.strikeTravel = Math.max(0, this.strikeTravel - dt * .28) + strikeRise;
        if (this.strikeTravel > STRIKE_RISE) this.missTutorialBite('early');
      }
      if (this.mode === 'pond' && state.phase === 'waiting') {
        this.strikeTravel = Math.max(0, this.strikeTravel - dt * 0.28) + strikeRise;
        if (this.strikeTravel > STRIKE_RISE) {
          this.withdrawEarly();
          this.strikeTravel = 0;
        }
      }
      if (state.phase === 'bite' && !hookModel) {
        this.strikeTravel = Math.max(0, this.strikeTravel - dt * 0.28) + strikeRise;
        if (state.tutorial) this.finishTutorialBite();
        else if (this.strikeTravel > STRIKE_RISE) this.hookFish();
        else if (this.mode !== 'pond' && state.elapsed - this.biteAt > 4.1) {
          this.castAt = state.elapsed - 0.5;
          state.phase = 'waiting';
          state.bite = 'search';
          if (!state.comparison) state.bobber.signal = 0;
          this.record('miss', '漂浮回来了，鱼已经吐饵。下一次看准沉漂再提竿。');
        }
      }
      return state;
    }

    moveCast(dt) {
      const { castMotion: motion, elapsed, rod, player, line } = this.state;
      const { flight } = motion;
      const casting = globalThis.FishingCastFlight;
      const seconds = elapsed - this.castAt;
      if (!motion.launch && angler.isSwimming(player)) {
        this.returnCast('脚已离底，已收回待抛钩饵。');
        return;
      }
      const pose = casting.poseAt(flight, seconds);
      const sweep = clamp(seconds / flight.releaseAt, 0, 1);
      const turn = Math.atan2(Math.sin(flight.yaw - motion.heldYaw), Math.cos(flight.yaw - motion.heldYaw));
      rod.yaw = motion.heldYaw + turn * sweep * sweep * (3 - 2 * sweep);
      rod.pitch = pose.pitch;
      const bend = pose.load * (1 - this.rig.rod.action * .64);
      rod.bend = bend * .52;
      rod.flex = bend > 0 ? { x: -Math.cos(rod.yaw) * bend * 4.2, y: -Math.sin(rod.yaw) * bend * 4.2, z: -bend * 4.9 } : NO_FLEX;
      rod.tip = rodTip(player, rod.yaw, rod.pitch, this.rig.rod.length, rod.flex);
      if (!motion.launch && seconds >= flight.releaseAt) {
        const cross = dt > 0 ? clamp(1 - (seconds - flight.releaseAt) / dt, 0, 1) : 1;
        const pivot = { ...player, x: approach(motion.castPivot.x, player.x, cross), y: approach(motion.castPivot.y, player.y, cross) };
        const releaseTip = rodTip(pivot, flight.yaw, flight.releasePitch, this.rig.rod.length);
        motion.launch = casting.launch(flight, releaseTip);
      }
      const point = casting.sample(flight, motion.launch ?? null, seconds, rod.tip);
      Object.assign(motion, { point, progress: point.progress, flightProgress: point.flightProgress,
        stage: motion.launch ? 'flight' : sweep < .5 ? 'load' : 'send',
        load: pose.load, follow: pose.follow, castPivot: { x: player.x, y: player.y } });
      if (line.capacity && motion.launch) {
        const length = clamp(point.lineOut, line.length, motion.landingLineOut);
        if (length > line.length) {
          line.reelRate = dt > 0 ? (length - line.length) / UNITS_PER_METER / dt : 0;
          line.reelMode = 'cast';
          line.length = length;
        }
      }
      measureSlack(line, Math.hypot(point.x - rod.tip.x, point.y - rod.tip.y, point.z - rod.tip.z));
    }

    returnCast(reason) {
      const state = this.state;
      if (state.line.capacity) state.line.length = state.castMotion.beforeLength;
      state.castMotion = null;
      state.phase = 'ready';
      state.rod.flex = NO_FLEX;
      state.rod.bend = 0;
      state.rod.tip = rodTip(state.player, state.rod.yaw, state.rod.pitch, this.rig.rod.length);
      measureSlack(state.line, 0);
      if (this.requireSetup) state.baited = true;
      this.record('cast-cancelled', reason);
    }

    finishCast() {
      const state = this.state;
      const motion = state.castMotion;
      if (!motion.flight) motion.progress = clamp((state.elapsed - this.castAt) / CAST_SECONDS, 0, 1);
      if (motion.progress < 1) return;
      const { x, y } = motion.flight ? motion.point : motion.to;
      const velocity = motion.flight ? motion.point.velocity : null;
      let landedAt = state.elapsed;
      let landingForce;
      if (motion.flight) {
        if (motion.point.z > .04 || !this.world.sample(x, y).wet) {
          this.returnCast('抛投中线长不够，钩饵没有到达水面，已收回。');
          return;
        }
        if (state.line.capacity) state.line.length = motion.landingLineOut;
        landedAt = Math.min(state.elapsed, this.castAt + motion.flight.duration);
        const movement = direction(velocity.x, velocity.y);
        landingForce = clamp(.105 + Math.abs(velocity.z) / DEPTH_SCALE * .021 + movement.length / UNITS_PER_METER * .01, .12, .40);
        this.addSurfaceImpact('cast-entry', x, y, movement, landingForce, 0, landedAt);
      }
      state.bobber = {
        x, y, rigDepth: motion.rigDepth, hookX: x, hookY: y, hookDepth: 0, hookMotion: 0, depthLimit: 0, sinking: true,
        landedAt, signal: 0, immersion: 0, tiltX: 0, tiltY: 0,
        driftX: 0, driftY: 0, lineTautness: 0,
      };
      if (motion.flight) Object.assign(state.bobber, { landingForce, castVelocity: velocity });
      state.castMotion = null;
      state.phase = 'waiting';
      this.castAt = state.elapsed;
      if (this.mode === 'pond') this.ecology.disturb(x, y, motion.flight ? .10 + landingForce * .23 : .15);
      this.record('cast', '钩饵落水。留意漂尾和水面动静。');
      if (motion.flight) Object.assign(state.events.at(-1), { point: { x, y, z: 0 }, landingForce });
    }

    driftHook(bobber, startX, startY, remainingDepth, dt) {
      const oldX = bobber.hookX ?? startX;
      const oldY = bobber.hookY ?? startY;
      const oldDepth = bobber.hookDepth;
      const hookWater = this.world.sample(oldX, oldY);
      const flow = surfaceDrift(hookWater, 1, .45 * Math.exp(-oldDepth * 3.2));
      const metres = UNITS_PER_METER;
      const wetLength = remainingDepth * metres;
      const seconds = Math.max(dt, .001);
      const relative = direction(flow.x - (bobber.x - startX) / seconds, flow.y - (bobber.y - startY) / seconds);
      const ballast = this.rig.depth.id === 'bottom' ? remainingDepth * .9 : 0;
      const drag = wetLength * .67 * relative.length / (20 + ballast + relative.length);
      const settle = 1 - Math.exp(-dt * 4);
      const dx = approach(oldX - bobber.x, relative.x * drag, settle);
      const dy = approach(oldY - bobber.y, relative.y * drag, settle);
      const sideways = direction(dx, dy);
      const offset = Math.min(sideways.length, wetLength * .70);
      let x = bobber.x + sideways.x * offset;
      let y = bobber.y + sideways.y * offset;
      let ground = this.world.sample(x, y);
      if (!ground.wet) {
        x = bobber.x;
        y = bobber.y;
        ground = this.world.sample(x, y);
      }
      const lateral = Math.hypot(x - bobber.x, y - bobber.y);
      const reach = Math.sqrt(Math.max(0, wetLength ** 2 - lateral ** 2)) / metres;
      bobber.hookX = x;
      bobber.hookY = y;
      bobber.depthLimit = Math.min(reach, tackle.hookDepth(this.rig, ground.depth));
      return { oldX, oldY, oldDepth };
    }

    wait(dt) {
      const state = this.state;
      const { bobber } = state;
      const startX = bobber.x;
      const startY = bobber.y;
      const water = this.world.sample(startX, startY);
      const flightLanding = Number.isFinite(bobber.landingForce);
      const age = state.elapsed - (flightLanding ? this.castAt : bobber.landedAt);
      const sinkingSpeed = 0.49 + (this.bait.grain ?? 0.26) * 0.48;
      const natural = this.mode === 'pond';
      const fishHeading = state.comparison ? this.world.comparison.runDirection : this.candidate && {
        x: Math.cos(this.candidate.angle), y: Math.sin(this.candidate.angle),
      };
      const actionBefore = bobber.biteAction;
      const biteAge = Math.max(0, state.elapsed - this.biteAt - 0.16);
      const pullSpeed = state.phase === 'bite'
        ? bobber.immersion * Math.min(biteAge * 3, 1.35) * Math.exp(-biteAge * 0.74) : 0;
      const floatDrift = surfaceDrift(water, .14, .82);
      const drawSpeed = actionBefore?.kind === 'draw' ? 5.7 : 2.7;
      const driftX = floatDrift.x + (natural ? (actionBefore?.x ?? 0) * drawSpeed : (fishHeading?.x ?? 0) * pullSpeed);
      const driftY = floatDrift.y + (natural ? (actionBefore?.y ?? 0) * drawSpeed : (fishHeading?.y ?? 0) * pullSpeed);
      const x = startX + driftX * dt;
      const y = startY + driftY * dt;
      if (age > 0 && this.world.sample(x, y).wet) Object.assign(bobber, { x, y });
      const tip = state.rod.tip;
      const towardTip = direction(tip.x - bobber.x, tip.y - bobber.y);
      const excess = Math.hypot(towardTip.length, tip.z + (natural ? 0 : 7)) - state.line.length;
      if (age > 0 && excess > (natural ? 0.5 : 5)) {
        const drag = Math.min(excess * 5 * dt, towardTip.length);
        const dragX = bobber.x + towardTip.x * drag;
        const dragY = bobber.y + towardTip.y * drag;
        if (this.world.sample(dragX, dragY).wet) Object.assign(bobber, { x: dragX, y: dragY });
        else {
          state.phase = 'ready';
          state.bobber = null;
          if (natural) this.stepEcology(dt, null);
          unloadTackle(state);
          this.record('retrieve', this.requireSetup ? '钩线已拉回岸边，挂饵后可重新抛竿。' : '钩饵已拉回岸边，可以重新抛竿。');
          return;
        }
      }
      const surfaceLength = surfaceLineLength(tip, bobber);
      const bottom = this.world.sample(bobber.x, bobber.y).depth;
      const rigDepth = Math.min(bobber.rigDepth, tackle.hookDepth(this.rig, bottom));
      bobber.depthLimit = reachableDepth(state.line.length, surfaceLength, rigDepth);
      const previousHook = natural ? this.driftHook(bobber, startX, startY, bobber.depthLimit, flightLanding ? Math.min(age, dt) : dt) : null;
      if (!natural) Object.assign(bobber, { hookX: bobber.x, hookY: bobber.y });
      bobber.hookDepth = Math.min(bobber.depthLimit, bobber.hookDepth + Math.min(age, dt) * sinkingSpeed);
      bobber.sinking = bobber.depthLimit - bobber.hookDepth > SETTLED_DEPTH_TOLERANCE;
      if (natural) {
        const { oldX, oldY, oldDepth } = previousHook;
        const speed = Math.hypot((bobber.hookX - oldX) / UNITS_PER_METER, (bobber.hookY - oldY) / UNITS_PER_METER,
          bobber.hookDepth - oldDepth) / Math.max(dt, .001);
        bobber.hookMotion = approach(bobber.hookMotion ?? 0, speed, 1 - Math.exp(-dt * 11));
        this.readBite(dt);
      } else if (state.comparison) {
        this.stepEcology(dt, null);
        if (state.tutorial) this.readTutorialBite(dt);
        else this.readComparisonBite(dt);
      } else if (state.phase === 'waiting' && state.elapsed - this.castAt > 2.55) {
        state.phase = 'bite';
        state.bite = 'take';
        bobber.signal = 1;
        this.biteAt = state.elapsed;
        this.strikeTravel = 0;
        this.record('bite', '浮漂持续下沉！向上提竿，或按 F 提竿。');
      }

      const damping = this.rig.float.damping;
      const response = 1 - Math.exp(-dt * 12 / damping);
      const driftResponse = 1 - Math.exp(-dt * 7);
      bobber.driftX = approach(bobber.driftX, dt > 0 ? (bobber.x - startX) / dt : 0, driftResponse);
      bobber.driftY = approach(bobber.driftY, dt > 0 ? (bobber.y - startY) / dt : 0, driftResponse);
      const impactScale = flightLanding ? .24 + bobber.landingForce * .8 : .50;
      const impact = Math.exp(-age * 7) * impactScale * Math.abs(Math.sin(age * 21));
      const { signal } = bobber;
      const action = bobber.biteAction;
      const immersionBefore = bobber.immersion;
      const submerge = natural ? impact - clamp((action?.vertical ?? 0) * this.rig.float.sensitivity, -1.36, .67)
        : impact + signal * (state.phase === 'bite' ? 1.18 : 0.90);
      bobber.immersion = approach(bobber.immersion, submerge, response);
      const mouth = action?.mouth;
      const mouthDepth = mouth ? Math.max(0, -mouth.z / DEPTH_SCALE) : null;
      if (natural) bobber.mouthDepth = mouthDepth;
      const wetPath = Math.hypot((mouth?.x ?? bobber.hookX) - bobber.x, (mouth?.y ?? bobber.hookY) - bobber.y,
        (mouthDepth ?? bobber.hookDepth) * UNITS_PER_METER);
      const slack = state.line.length - surfaceLength - wetPath;
      bobber.lineTautness = approach(bobber.lineTautness, clamp(0.82 - slack / 23 + signal * 0.31, 0, 1), response);
      const axis = rodAxis(state.rod);
      const { transverse } = rodPull(axis, bobber.x - tip.x, bobber.y - tip.y, -tip.z, surfaceLength);
      // A bite can twitch the grip only once the main line has taken up the slack.
      const floatLoad = clamp(-slack * 0.52 + (slack <= 0.2 ? signal * 1.3 : 0), 0, 3.5);
      const strikeLoad = state.phase === 'bite' && this.hookSweep ? state.hookSet.loadN : 0;
      if (natural && globalThis.FishingHookSet) {
        state.line.tensionNewtons = strikeLoad;
        state.line.requestedNewtons = strikeLoad;
        state.line.tension = strikeLoad / NEWTONS_PER_LOAD;
        state.line.ratio = strikeLoad / state.line.limitNewtons;
        state.line.peakNewtons = Math.max(state.line.peakNewtons, strikeLoad);
        state.rod.bend = approach(state.rod.bend, clamp(state.line.tension * this.rig.bendFactor, 0, 1), response);
      }
      respondToRodLoad(state.rod, this.rig.rod, axis, transverse, Math.max(floatLoad, strikeLoad), dt);
      state.rod.tip = rodTip(state.player, state.rod.yaw, state.rod.pitch, this.rig.rod.length, state.rod.flex);
      const leanScale = 1 / (2.5 + Math.hypot(bobber.driftX, bobber.driftY));
      const brace = clamp(excess / 10, 0, 0.22);
      const fishLean = state.bite === 'tap' ? signal * 0.56 : 0;
      const carryX = natural ? (action?.x ?? 0) * .19 : (fishHeading?.x ?? 0) * fishLean;
      const carryY = natural ? (action?.y ?? 0) * .19 : (fishHeading?.y ?? 0) * fishLean;
      bobber.tiltX = approach(bobber.tiltX, clamp(-bobber.driftX * leanScale + towardTip.x * brace - carryX, -0.49, 0.49), response);
      bobber.tiltY = approach(bobber.tiltY, clamp(-bobber.driftY * leanScale + towardTip.y * brace - carryY, -0.49, 0.49), response);
      const loadedGuide = mouth && globalThis.FishingHookSet ? floatEye(bobber) : null;
      measureSlack(state.line, loadedGuide ? spanLength(state.rod.tip, loadedGuide) + spanLength(loadedGuide, mouth)
        : surfaceLineLength(state.rod.tip, bobber) + wetPath);
      if (natural) this.readFloatCue(immersionBefore, dt);
    }

    readComparisonBite(dt) {
      const state = this.state;
      const seconds = state.elapsed - this.castAt;
      const signal = state.phase === 'bite' ? 0.9 + Math.sin(seconds * 8) * 0.06
        : seconds >= 1.35 ? Math.max(0, Math.sin((seconds - 1.35) * 12)) * 0.42 : 0;
      state.bobber.signal = approach(state.bobber.signal, signal, Math.min(1, dt * 17));
      if (state.phase !== 'waiting') return;
      if (seconds >= 2.8) {
        if (Math.hypot(state.bobber.x - state.comparison.target.x, state.bobber.y - state.comparison.target.y) > 16) {
          this.castAt = state.elapsed - 0.55;
          state.bite = 'search';
          this.record('miss', '钩饵已经被拖离草外落点。按 Q 收线，再抛回标记水面。');
          return;
        }
        state.phase = 'bite';
        state.bite = 'take';
        this.biteAt = state.elapsed;
        this.strikeTravel = 0;
        this.record('bite', '漂尾连续没入水面，鲤鱼已含饵。现在提竿。');
      } else if (seconds >= 1.35 && state.bite !== 'tap') {
        state.bite = 'tap';
        this.record('tap', '漂尾轻点后回弹，鲤鱼正在试饵。');
      }
    }

    readTutorialBite(dt) {
      const { state } = this;
      const { bobber, tutorial, elapsed } = state;
      const rate = tutorial.coach ? TRAINING_BITE.coachRate : 1;
      const age = (elapsed - this.castAt) * rate;
      const lift = state.phase === 'bite';
      const fromOpen = (elapsed - this.biteAt) * rate;
      const signal = lift ? .51 + Math.min(fromOpen / .28, 1) * .45
        : age >= 1.25 && age < 2.18 ? Math.max(0, Math.sin((age - 1.25) * 12)) * .35 : 0;
      bobber.signal = approach(bobber.signal, signal, Math.min(1, dt * 17));
      if (state.phase !== 'waiting') return;
      if (age >= TRAINING_BITE.opensAfter) {
        state.phase = 'bite';
        state.bite = 'take';
        bobber.biteCue = 'draw';
        const point = { x: bobber.x, y: bobber.y, z: 0 };
        bobber.surfacePulse = { ...point, at: elapsed, strength: .75, kind: 'pull' };
        this.biteAt = elapsed;
        this.strikeTravel = 0;
        this.tutorialAttemptAt = null;
        const peakAt = elapsed + TRAINING_BITE.peakAfter / rate;
        if (tutorial.coach === 'queued') {
          tutorial.coach = 'watch';
          this.record('tutorial-demo', '看示范：轻点先等，漂尾连续下沉时扬竿。');
        } else {
          tutorial.window = { openAt: elapsed, peakAt, closeAt: elapsed + TRAINING_BITE.closesAfter / rate,
            perfect: { from: peakAt - TRAINING_BITE.perfectRadius, to: peakAt + TRAINING_BITE.perfectRadius } };
          this.record('bite', '漂尾持续下沉，鲤鱼已含饵。现在提竿。');
        }
        Object.assign(state.events.at(-1), { point, cue: 'draw' });
      } else if (age >= 1.25 && state.bite !== 'tap') {
        state.bite = 'tap';
        this.record('tap', '漂尾轻点后回弹。等它连续下顿再提。');
        state.events.at(-1).point = { x: bobber.x, y: bobber.y, z: 0 };
      }
    }

    finishTutorialBite() {
      const { state } = this;
      const { tutorial, elapsed } = state;
      if (tutorial.coach === 'watch') {
        const age = (elapsed - this.biteAt) * TRAINING_BITE.coachRate;
        if (age >= TRAINING_BITE.peakAfter && !this.tutorialCoached) {
          this.tutorialCoached = true;
          this.pendingLift = .31;
          this.record('tutorial-demo-lift', '漂尾还在下沉，这时利落提一下。下一口由你来。');
        }
        if (age >= TRAINING_BITE.closesAfter) {
          tutorial.coach = 'guided';
          this.restartTutorialBite();
        }
        return;
      }
      const window = tutorial.window;
      if (!window) return;
      const attemptAt = this.tutorialAttemptAt ?? elapsed;
      if (this.strikeTravel > STRIKE_RISE && attemptAt <= window.closeAt) this.hookFish();
      else if (elapsed > window.closeAt && (!this.tutorialAttemptAt || elapsed > window.closeAt + .18)) this.missTutorialBite('late');
    }

    restartTutorialBite() {
      const { state } = this;
      state.phase = 'waiting';
      state.bite = 'search';
      state.bobber.biteCue = null;
      state.tutorial.window = null;
      this.castAt = state.elapsed - .55;
      this.strikeTravel = 0;
      this.tutorialAttemptAt = null;
      this.tutorialMissAt = state.elapsed;
    }

    missTutorialBite(kind) {
      const { state } = this;
      if (state.elapsed - this.tutorialMissAt < .38) return;
      this.restartTutorialBite();
      state.tutorial.misses = ++this.tutorialMisses;
      if (this.tutorialMisses >= 3 && !this.tutorialCoached) state.tutorial.coach = 'queued';
      this.record(kind === 'early' ? 'early-strike' : 'miss', kind === 'early'
        ? '提早了。漂尾轻点是试饵，等下一口持续下顿。' : '这口已经吐饵，下一口漂尾连续下沉时提竿。');
    }

    updateComparisonSwimmer() {
      const state = this.state;
      const { target, fish } = state.comparison;
      const seconds = Math.max(0, state.elapsed - this.castAt);
      const followingBait = state.bobber && ['waiting', 'bite'].includes(state.phase);
      const approachBait = followingBait ? clamp(seconds / 2.3, 0, 1) : 0;
      const angle = (followingBait ? seconds : state.elapsed) * 0.55;
      const x = approach(target.x + 17 + 10 * Math.cos(angle), state.bobber?.x ?? target.x, approachBait);
      const y = approach(target.y + 7 * Math.sin(angle), state.bobber?.y ?? target.y, approachBait);
      const depth = approach(0.48 + Math.sin(angle) * 0.08, Math.min(0.85, state.bobber?.rigDepth ?? 0.85), approachBait);
      state.comparison.swimmer = { ...fish, x, y, depth, angle: followingBait ? angleTo({ x: x + 1, y: y + 0.38 }, target) : angle + Math.PI / 2 };
    }

    stepEcology(dt, hook) {
      const pond = this.mode === 'pond';
      const reading = this.ecology.step(dt, hook, pond);
      this.state.baitCloud = pond ? reading.baitCloud ?? [] : [];
      if (pond && this.world.id === 'pond' && !this.world.comparison && dt > 0) this.updateFishWakes();
      return reading;
    }

    disturbFishWhileMoving() {
      const { player, elapsed } = this.state;
      if (this.mode !== 'pond' || !player.wet || elapsed <= this.nextDisturbance) return;
      const swimSpeed = this.world.id === 'pond' && !this.world.comparison && angler.isSwimming(player)
        ? Math.hypot(player.swimVX ?? 0, player.swimVY ?? 0) : 0;
      if (swimSpeed <= 9 && !(player.walkSpeed > 16)) return;
      const strength = swimSpeed > 9 ? clamp(swimSpeed / 150, .08, .23) * (player.submerged ? .72 : 1) : .09;
      this.ecology.disturb(player.x, player.y, strength);
      this.nextDisturbance = elapsed + .36;
    }

    updateFishWakes(releasedId = null) {
      const { fishWakes, elapsed } = this.state;
      while (fishWakes.length && elapsed >= fishWakes[0].fadeAt) fishWakes.shift();
      if (elapsed + 1e-9 < this.nextFishWake) return;
      this.nextFishWake = elapsed + FISH_WAKE_INTERVAL;
      const population = releasedId == null ? this.ecology.visibleFish() : [this.ecology.visibleFishById?.(releasedId)];
      for (const fish of population) {
        if (!fish) continue;
        const speed = fish.swim?.speed ?? 0;
        if (speed < 6) continue;
        const size = Math.cbrt(fish.weight);
        const reach = .17 + size * .16 + Math.min(.15, speed * .004);
        const closeToSurface = Math.max(0, 1 - fish.depth / reach);
        const water = this.world.sample(fish.x, fish.y);
        if (!water.wet || water.depth <= .09) continue;
        const weatherLoss = (this.world.condition?.windStrength ?? 0) * (water.windExposure ?? 0) * .48
          + (this.world.condition?.rain ?? 0) * .28;
        const intensity = clamp(closeToSurface ** 1.3 * speed / 13 * (1 - weatherLoss), 0, 1);
        if (intensity < .07) continue;
        const current = water.surfaceCurrent ?? water.current;
        fishWakes.push({ ...fish, at: elapsed, fadeAt: elapsed + FISH_WAKE_SECONDS,
          intensity, currentX: current?.x ?? 0, currentY: current?.y ?? 0 });
      }
      if (fishWakes.length > MAX_FISH_WAKES) fishWakes.splice(0, fishWakes.length - MAX_FISH_WAKES);
    }

    readBite(dt) {
      const state = this.state;
      const { hookX, hookY, hookDepth, hookMotion, sinking } = state.bobber;
      const bite = this.stepEcology(dt, {
        id: this.castId, x: hookX, y: hookY, depth: hookDepth, motion: hookMotion, bait: this.bait, hookSize: this.rig.hook.size,
        visibility: this.rig.leader.visibility, sinking,
      });
      state.bite = bite.phase;
      state.baitRemaining = bite.baitRemaining;
      const bobberSignal = bite.action?.contact ? clamp(bite.signal * this.rig.float.sensitivity, 0, 1) : 0;
      state.bobber.signal = approach(state.bobber.signal, bobberSignal, Math.min(1, dt * 19 / this.rig.float.damping));
      state.bobber.biteAction = bite.action ?? null;
      this.candidate = bite.fish;
      if (bite.phase !== 'take' && state.phase === 'bite') {
        state.phase = 'waiting';
        this.pendingLift = 0;
        this.hookSweep = null;
        state.hookSet = null;
        const wasLift = state.bobber.biteCue === 'lift';
        this.record('miss', wasLift ? '浮起的漂尾落回原位，鱼吐了饵。' : '漂尾弹回水面，鱼吐了饵。');
      }
      if (bite.phase !== 'take' && bite.phase !== 'tap') state.bobber.biteCue = null;
    }

    readFloatCue(previous, dt) {
      const { bobber, phase, bite, elapsed } = this.state;
      const { immersion, biteAction } = bobber;
      const rise = biteAction?.kind === 'lift';
      const committed = bite === 'take' && biteAction?.contact && (rise ? immersion <= -.19 : immersion >= .49);
      const stem = .04 + FLOAT_STEM_UNITS * immersion;
      const point = { x: bobber.x + stem * bobber.tiltX, y: bobber.y + stem * bobber.tiltY, z: 0 };
      if (bite === 'tap' && previous < .105 && immersion >= .105) {
        if (elapsed - (bobber.surfacePulse?.at ?? -Infinity) >= .16) {
          bobber.surfacePulse = { ...point, at: elapsed, strength: clamp((immersion - previous) / Math.max(dt, .001) / 2, .21, .56), kind: 'tap' };
        }
        if (bobber.biteCue !== 'tap') {
          bobber.biteCue = 'tap';
          this.record('tap', '漂尾轻点后回弹，鱼还在试饵。');
          Object.assign(this.state.events.at(-1), { point, cue: 'tap' });
        }
      }
      if (phase === 'bite') return;
      bobber.cueSince = committed ? bobber.cueSince ?? elapsed : null;
      if (!committed || elapsed - bobber.cueSince < .065) return;
      bobber.biteCue = rise ? 'lift' : 'draw';
      bobber.surfacePulse = { ...point, at: elapsed, strength: rise ? .53 : .8, kind: rise ? 'rise' : 'pull' };
      this.state.phase = 'bite';
      this.biteAt = elapsed;
      this.strikeTravel = 0;
      this.record('bite', rise ? '漂尾稳稳抬高，鱼含住饵抬头了。现在提竿。' : '漂尾持续下顿并横移，鱼含住饵游开了。现在提竿。');
      Object.assign(this.state.events.at(-1), { point, cue: bobber.biteCue });
    }

    obstacleContact(tip, fish, previous = null) {
      const geometry = globalThis.FishingLineContact;
      if (this.mode !== 'pond' || !geometry) return firstLineContact(tip, fish, this.obstacles);
      const end = { x: fish.x, y: fish.y, z: fishHeight(fish) };
      const contact = geometry.resolve(this.world, this.obstacles, tip, end, previous);
      if (!contact) return null;
      const path = Math.hypot(tip.x - contact.x, tip.y - contact.y, tip.z - contact.z)
        + Math.hypot(end.x - contact.x, end.y - contact.y, end.z - contact.z);
      const slackAllowance = previous?.key === contact.key ? .13 : .045;
      return this.state.line.length - path > slackAllowance * UNITS_PER_METER ? null : contact;
    }

    fight(dt, previousTip, reel) {
      const state = this.state;
      const { fish, player, rod, line } = state;
      this.chooseFishMode();
      const tip = rod.tip;
      const previousContact = line.contact;
      const contact = this.obstacleContact(tip, fish, previousContact);
      const floatPath = contact ? null : strikeFloatPath(tip, fish, state.hookSet, state.elapsed);
      const guide = contact ?? floatPath?.anchor;
      const fishSide = guide ?? tip;
      const fishEnd = floatPath?.end ?? fish;
      const fishDirection = direction(fishEnd.x - fishSide.x, fishEnd.y - fishSide.y);
      const fishZ = floatPath?.end.z ?? fishHeight(fish);
      const fishRise = fishSide.z - fishZ;
      const fishLeg = Math.hypot(fishDirection.length, fishRise);
      const tipLeg = guide ? spanLength(tip, guide) : 0;
      line.contact = publishedContact(contact, tipLeg);
      const pathLength = fishLeg + tipLeg;
      let stretchM = (pathLength - line.length) / UNITS_PER_METER;
      const fishOpeningMps = (this.fishVelocity.x * fishDirection.x + this.fishVelocity.y * fishDirection.y) / UNITS_PER_METER
        - (fish.verticalVelocityMps ?? 0) * fishRise / Math.max(fishLeg, 1);
      const personSide = guide ?? fishEnd;
      const farZ = guide?.z ?? fishZ;
      const personLeg = guide ? tipLeg : fishLeg;
      const directPull = { x: personSide.x - tip.x, y: personSide.y - tip.y, z: farZ - tip.z };
      const axis = rodAxis(rod);
      const { parallel, transverse } = rodPull(axis, directPull.x, directPull.y, directPull.z, personLeg);
      const pullScale = 1 / Math.max(personLeg, 1);
      const tipOpeningMps = previousTip && dt > 0 ? ((tip.x - previousTip.x) * (tip.x - personSide.x) +
        (tip.y - previousTip.y) * (tip.y - personSide.y) + (tip.z - previousTip.z) * (tip.z - farZ)) /
        (dt * UNITS_PER_METER * Math.max(1, personLeg)) : 0;
      // A little travel at the rod tip is absorbed by flex rather than sent as a line shock.
      const dampingNewtons = (fishOpeningMps + clamp(tipOpeningMps, -1, 1) * 0.40) * LINE_DAMPING_NS_PER_METER *
        (1 - (state.comparison ? 0 : this.skill) * 0.0025);
      // The stored rig rate already includes the rod. Move its explicitly simulated tip compliance out of the line spring.
      const apparentCompliance = this.rig.rod.tipFlexMPerN * Math.max(0, 1 - parallel ** 2);
      const spring = 1 / (1 / this.rig.stiffnessNewtonsPerMeter - apparentCompliance);
      line.payingOut = false;
      this.driveReel(reel, dt, stretchM > 0 ? stretchM * spring + dampingNewtons : 0);
      stretchM = (pathLength - line.length) / UNITS_PER_METER;
      if (line.capacity && stretchM > 0 && stretchM * spring + dampingNewtons > line.dragNewtons && line.length < line.capacity) {
        const available = Math.max(0, MAX_PAYOUT_METERS_PER_SECOND - Math.max(0, line.reelRate)) * dt;
        const payout = Math.min((line.capacity - line.length) / UNITS_PER_METER, available,
          stretchM, stretchM + (dampingNewtons - line.dragNewtons) / spring);
        line.length += payout * UNITS_PER_METER;
        stretchM -= payout;
        line.payingOut = payout > 0.0004;
        if (dt > 0) line.reelRate += payout / dt;
        if (line.payingOut) line.reelMode = 'drag';
      }
      line.requestedNewtons = stretchM > 0 ? Math.max(0, stretchM * spring + dampingNewtons) : 0;
      const dynamicLimitNewtons = this.updateLoadLimit().limitNewtons * IMMEDIATE_BREAK_FACTOR;
      line.tensionNewtons = Math.min(line.requestedNewtons, dynamicLimitNewtons);
      line.tension = line.tensionNewtons / NEWTONS_PER_LOAD;
      line.peakNewtons = Math.max(line.peakNewtons, line.tensionNewtons);
      rod.bend = approach(rod.bend, clamp(line.tension * this.rig.bendFactor, 0, 1), Math.min(1, dt * 13));
      const pullAtFeet = direction(personSide.x - tip.x, personSide.y - tip.y);
      const newtonsPerUnit = line.tensionNewtons * pullScale;
      const force = appliedLoad(player, rod, { fx: directPull.x * newtonsPerUnit,
        fy: directPull.y * newtonsPerUnit, fz: directPull.z * newtonsPerUnit });
      line.rodMomentNm = force.rodMomentNm;
      const pullXY = line.tension * fishDirection.length / Math.max(fishLeg, 1);
      const upwardNewtons = line.tensionNewtons * fishRise / Math.max(fishLeg, 1);
      this.swim(fishDirection, pullXY, dt, upwardNewtons);
      if (contact?.key != null) this.wearAtContact(previousContact, fishLeg, pathLength, dt);
      else if (!contact && previousContact?.since != null && state.elapsed - previousContact.since > .20) {
        this.record('contact-clear', '钓线已离开' + (CONTACT_NAMES[previousContact.kind] ?? '障碍') + '。');
      }
      if (this.updateTackle(contact, dt)) return;

      const horizontalLoad = force.horizontalNewtons / NEWTONS_PER_LOAD;
      this.dragPlayer(pullAtFeet, horizontalLoad, dt, force);
      if (state.phase !== 'fight') return;
      respondToRodLoad(rod, this.rig.rod, axis, transverse, line.tensionNewtons, dt);
      rod.tip = rodTip(player, rod.yaw, rod.pitch, this.rig.rod.length, rod.flex);
      const updatedFloatPath = floatPath && strikeFloatPath(rod.tip, fish, state.hookSet, state.elapsed);
      if (state.hookSet?.phase === 'set') state.hookSet.floatGuide = updatedFloatPath?.anchor ?? null;
      measureFishLine(line, rod.tip, fish, line.contact, updatedFloatPath);
      angler.train(player, horizontalLoad, dt);
      const range = Math.hypot(fish.x - player.x, fish.y - player.y);
      const speed = Math.hypot(this.fishVelocity.x, this.fishVelocity.y);
      const clearNetSweep = !this.world.sample(fish.x, fish.y).reeds;
      const netInAir = fish.hanging && fish.air >= AIR_NET_MIN_Z && fish.air <= AIR_NET_MAX_Z && range < AIR_NET_REACH
        && speed < 58 && Math.abs(fish.verticalVelocityMps) < 1.15;
      const netInWater = !fish.hanging && (fish.air ?? 0) < 0.12 && range < NET_REACH && speed < 70 && fish.stamina <= 34 && fish.depth < 0.57;
      state.canNet = (netInAir || netInWater) && !angler.isSwimming(player) && clearNetSweep && !player.slipping && !state.netFinish;
      if (state.netMotion) {
        if (angler.isSwimming(player)) {
          this.missNet('失去脚下支撑，先游回浅处再伸网。');
          return;
        }
        this.moveNet(dt);
        return;
      }
      if (state.canNet && state.elapsed - this.lastMessageAt > 0.7) {
        state.message = fish.hanging ? '鱼悬在网口够得到的高度，可以从下方抄起。' : '鱼侧身到了抄网范围，可以伸网。';
      } else if (fish.mode === 'tiring' && state.elapsed - this.lastMessageAt > 2.2) {
        state.message = '鱼累了。抬竿引到近岸，必要时沿岸走近。';
      }
    }

    moveNet(dt) {
      const state = this.state;
      const { player, fish, netMotion: net } = state;
      if (net.stage) {
        this.moveNaturalNet(net, dt);
        return;
      }
      net.progress = Math.min(1, net.progress + dt / NET_SECONDS);
      const soften = Math.min(1, dt * (6 + 10 * net.progress));
      net.x = approach(net.x, this.sweep.x, soften);
      net.y = approach(net.y, this.sweep.y, soften);
      const airNet = net.kind === 'air';
      const shallowDrop = airNet && !fish.hanging && fish.depth < .22;
      if (airNet) {
        const belowFish = shallowDrop ? -fish.depth * DEPTH_SCALE - 1
          : clamp(fish.air - 5 + net.progress * 4.3, .15, AIR_NET_MAX_Z - .5);
        net.z = approach(net.z, belowFish, soften * .84);
      } else net.z = 13 * (1 - net.progress) ** 3 - 0.8 * net.progress;
      if (net.progress < 1) return;
      const nose = fish.species === 'crucian' ? 2.5 : 5;
      const headX = fish.x + Math.cos(fish.angle) * nose;
      const headY = fish.y + Math.sin(fish.angle) * nose;
      const missed = !insideHoop(net, headX, headY) || !insideHoop(net, fish.x, fish.y);
      const range = Math.hypot(player.x - fish.x, player.y - fish.y);
      const tooFar = range > (airNet ? AIR_NET_REACH + 7 : NET_REACH + 12);
      const gap = fishHeight(fish) - net.z;
      const separated = airNet ? (!fish.hanging && !shallowDrop) || gap > 6 || gap < -2.0 : fish.depth > 0.62 || fish.hanging;
      if (missed || tooFar || separated || player.slipping || Math.hypot(this.fishVelocity.x, this.fishVelocity.y) > 77) {
        const reason = player.slipping ? '脚下滑动时网口偏了，先站稳再伸网。' :
          airNet ? '网口没接到悬起的鱼。把鱼稳在身前，再从下面接网。' :
            fish.depth > 0.62 ? '鱼从网口下面穿过。再把鱼引到浅层。' : '鱼偏出网口了，重新把它引到近岸。';
        this.missNet(reason);
        return;
      }
      this.landNet(airNet);
    }

    moveNaturalNet(net, dt) {
      const { fish, player, elapsed } = this.state;
      const model = globalThis.FishingNetSweep;
      const before = { ...net };
      const body = model.body(fish);
      const age = elapsed - net.startedAt;
      const air = net.kind === 'air';
      const ahead = direction(fish.x - player.x, fish.y - player.y);
      const extend = smoothProgress(age / NET_DIP_SECONDS);
      const follow = 1 - Math.exp(-dt * 23);
      const reach = air ? AIR_NET_REACH : NET_REACH;
      const lead = air ? .055 : .09;
      const aim = direction(fish.x - player.x + this.fishVelocity.x * lead, fish.y - player.y + this.fishVelocity.y * lead);
      const distance = Math.min(aim.length, reach);
      net.x = approach(net.x, player.x + approach(ahead.x * 24, aim.x * distance, extend), follow);
      net.y = approach(net.y, player.y + approach(ahead.y * 24, aim.y * distance, extend), follow);
      const yawError = Math.atan2(ahead.y, ahead.x) - net.yaw;
      net.yaw += Math.atan2(Math.sin(yawError), Math.cos(yawError)) * follow * .5;
      const bottom = this.world.sample(net.x, net.y);
      const floor = bottom.wet ? -bottom.depth * DEPTH_SCALE + .95 : .5;
      const lift = smoothProgress((age - NET_DIP_SECONDS) / (NET_SWEEP_SECONDS - NET_DIP_SECONDS));
      net.stage = age < .105 ? 'reach' : age < NET_DIP_SECONDS ? 'dip' : 'scoop';
      net.progress = Math.min(1, age / NET_SWEEP_SECONDS);
      net.tilt = approach(air ? -.065 : -.14, air ? .062 : .14, lift);
      const below = Math.max(floor, body.z - (air ? 5.5 : 4.5));
      if (net.stage !== 'scoop') {
        net.z = Math.max(floor, approach(13, below, smoothProgress((age - .045) / (NET_DIP_SECONDS - .045))));
      } else {
        net.scoopFrom ??= net.z;
        net.scoopTo ??= air ? clamp(body.z + 4.8, .85, AIR_NET_MAX_Z) : Math.max(1.8, body.z + 5.2);
        net.z = Math.max(floor, approach(net.scoopFrom, net.scoopTo, lift));
      }
      this.netWaterContact(before, net, dt);
      if (player.slipping) {
        this.missNet('脚下滑动时网口偏了，先站稳再伸网。');
        return;
      }
      const near = ahead.length <= reach + (air ? 7 : 12);
      const slow = Math.hypot(this.fishVelocity.x, this.fishVelocity.y) <= 77;
      const unobstructed = !this.world.sample(fish.x, fish.y).reeds;
      const validHeight = air ? fish.hanging || fish.depth < .22 : !fish.hanging && fish.air < .12;
      const contact = net.stage === 'scoop' && near && slow && unobstructed && validHeight
        ? model.crossing(before, net, net.lastFish, body) : null;
      net.lastFish = body;
      if (contact) {
        net.capture = { ...contact, at: elapsed - dt * (1 - contact.time), angle: fish.angle,
          air: fish.air, depth: fish.depth, hanging: fish.hanging, fishId: fish.id };
        net.stage = 'secured';
        net.bagFrom = { x: net.x, y: net.y, z: net.z, tilt: net.tilt, progress: net.progress };
        this.state.canNet = false;
        this.record('net-secured', '鱼已入网袋，托稳网柄收回来。');
        Object.assign(this.state.events.at(-1), { point: { x: contact.x, y: contact.y, z: contact.z }, kind: net.kind });
        return;
      }
      if (age < NET_SWEEP_SECONDS) return;
      const above = model.heightGap(net, body) > 1.5;
      const reason = !near ? '鱼拉出了网柄能及的范围。先引回身前再伸网。'
        : !unobstructed ? '网口进不了草丛。换个线角，把鱼带回明水。'
          : !validHeight ? (air ? '鱼落回了水下。把网伸到浅层，从下方再托。' : '鱼被抬出了水面。缓压竿梢，或改从鱼身下方接网。')
            : above ? '鱼从网口上方滑过。稳住竿角，重新把网伸到鱼身下方。'
              : fish.depth > .62 ? '鱼钻到了网口下面。抬竿把它引到浅层再托。'
                : !slow ? '鱼加速游过网口。等它慢下来再托。'
                  : !model.inside(net, body) ? '鱼身偏出了网圈。把鱼带到网口正前方再抄。'
                    : '鱼钻到了网口下面。抬竿把它引到浅层再托。';
      this.missNet(reason);
    }

    netWaterContact(before, net, dt) {
      if (net.waterAt != null) return;
      const rim = pose => {
        const offset = (pose.tilt < 0 ? 1 : -1) * pose.radiusX;
        return { x: pose.x + Math.cos(pose.yaw) * offset, y: pose.y + Math.sin(pose.yaw) * offset,
          z: pose.z - Math.abs(pose.tilt) * pose.radiusX };
      };
      const from = rim(before);
      const to = rim(net);
      if (!(from.z > 0 && to.z <= 0)) return;
      const cross = from.z / (from.z - to.z);
      const x = approach(from.x, to.x, cross);
      const y = approach(from.y, to.y, cross);
      if (!this.world.sample(x, y).wet) return;
      const at = this.state.elapsed - dt * (1 - cross);
      const speed = (from.z - to.z) / Math.max(.001, dt) / UNITS_PER_METER;
      net.waterAt = at;
      this.addSurfaceImpact('net-entry', x, y, direction(to.x - from.x, to.y - from.y), clamp(.14 + speed * .08, .16, .46), 0, at);
    }

    liftLoadedNet(dt) {
      const { netMotion: net, line, rod, player, elapsed } = this.state;
      if (angler.isSwimming(player) || player.slipping) {
        this.missNet('脚下失去支撑，网口滑回水里。站稳后再抄。');
        return;
      }
      const lift = smoothProgress((elapsed - net.capture.at) / NET_BAG_SECONDS);
      const from = net.bagFrom;
      net.x = approach(from.x, player.x, lift * .09);
      net.y = approach(from.y, player.y, lift * .09);
      net.z = from.z + lift * (net.kind === 'air' ? 2.8 : 4.5);
      net.tilt = approach(from.tilt, .04, lift);
      net.progress = approach(from.progress, 1, lift);
      const settle = 1 - Math.exp(-dt * 20);
      for (const reading of ['tension', 'tensionNewtons', 'requestedNewtons', 'ratio', 'rodMomentNm']) {
        line[reading] = approach(line[reading] ?? 0, 0, settle);
      }
      respondToRodLoad(rod, this.rig.rod, rodAxis(rod), NO_FLEX, 0, dt);
      rod.bend = approach(rod.bend, 0, settle);
      rod.tip = rodTip(player, rod.yaw, rod.pitch, this.rig.rod.length, rod.flex);
      if (lift >= 1) this.landNet(net.kind === 'air');
    }

    missNet(reason) {
      const scoop = Boolean(this.state.netMotion?.stage);
      this.finishNet('miss');
      if (scoop) {
        this.state.netFinish.reason = reason;
        delete this.state.netFinish.capture;
      }
      this.record('net-miss', reason);
    }

    landNet(airNet) {
      const state = this.state;
      const { player, fish, rod } = state;
      this.finishNet('caught');
      state.phase = 'caught';
      state.canNet = false;
      if (state.comparison) this.describeOutcome('caught', `鲤鱼头部和鱼身穿过网口，成功抄起。`,
        state.tutorial ? '用同一套钓组再试这尾鱼，比较用时和张力。' : '换个岸位，再试同一片水面。',
        { fishDepth: fish.depth, netDistance: Math.hypot(player.x - fish.x, player.y - fish.y) / 25 });
      if (state.netFinish?.stage) state.netFinish.releaseRod = { tip: { ...rod.tip }, flex: { ...rod.flex }, bend: rod.bend };
      unloadTackle(state);
      if (fish.id != null) this.ecology.land(fish.id);
      state.trainingResult = angler.settleTraining(player, this.profile);
      this.record('caught', airNet ? `抄网从下方接住鱼身，收获一尾${fish.name}。` : `鱼头进网，收获一尾${fish.name}。`);
    }

    finishNet(outcome) {
      const state = this.state;
      if (!state.netMotion) return;
      state.netFinish = { ...state.netMotion, endedAt: state.elapsed, outcome };
      state.netMotion = null;
      state.canNet = false;
    }

    chooseFishMode() {
      const state = this.state;
      const { fish } = state;
      const elapsed = state.elapsed - this.hookAt;
      if (fish.mode === 'charge') {
        if (state.elapsed < fish.charge.endsAt) return;
        fish.mode = 'run';
        fish.charge = null;
        if (fish.swim) fish.swim = { ...fish.swim, pitch: 0 };
        this.modeAt = state.elapsed;
        this.record('run', state.tutorial ? '鲤鱼开始冲刺。压竿送力，给纺车轮泄力出线。' : '鱼由蓄势转成急冲。送竿或顺鱼方向跟一步。');
        return;
      }
      if (state.tutorial) {
        this.chooseTutorialMode();
        return;
      }
      if (this.mode === 'pond') {
        this.chooseWildMode();
        return;
      }
      let mode = 'run';
      if (elapsed >= 10.3 && (!state.comparison || state.fish.stamina <= 34)) mode = 'tiring';
      else if (elapsed >= 6.1) mode = 'reeds';
      else if (elapsed >= 3.1) mode = 'return';
      if (mode === state.fish.mode) return;
      state.fish.mode = mode;
      const messages = {
        return: '鱼突然回游，线变松。提竿或沿岸退半步补线。',
        reeds: '鱼转向水草。换线角，把它带向明水。',
        tiring: '冲劲变小了。把鱼从浅层引进网口。',
      };
      this.record(mode, messages[mode]);
    }

    beginCharge(run) {
      const { fish, elapsed, fishWakes } = this.state;
      fish.mode = 'charge';
      fish.charge = { at: elapsed, endsAt: elapsed + CHARGE_SECONDS };
      fish.swim = { ...fish.swim, pitch: -.16, turn: 0, effort: .47 };
      this.modeAt = elapsed;
      this.runDirection = run;
      const point = { x: fish.x, y: fish.y, z: fishHeight(fish) };
      this.record('fish-charge', '鱼低头蓄势。准备顺冲送竿，给它出线空间。');
      Object.assign(this.state.events.at(-1), { point, duration: CHARGE_SECONDS });
      const water = this.world.sample(fish.x, fish.y);
      if (water.wet && fish.depth < .64) {
        const current = water.surfaceCurrent ?? water.current;
        fishWakes.push({ ...fish, angle: Math.atan2(run.y, run.x), at: elapsed, fadeAt: elapsed + FISH_WAKE_SECONDS,
          intensity: clamp(1 - fish.depth * .80, .45, .95), currentX: current?.x ?? 0, currentY: current?.y ?? 0 });
        if (fishWakes.length > MAX_FISH_WAKES) fishWakes.shift();
      }
    }

    chooseTutorialMode() {
      const { fish, elapsed, player } = this.state;
      const duration = elapsed - this.modeAt;
      let mode = fish.mode;
      if (fish.stamina <= 34) mode = 'tiring';
      else if (mode === 'run' && duration >= 2.35) mode = 'return';
      else if (mode === 'return' && duration >= 2.1) mode = 'hold';
      else if (mode === 'hold' && duration >= .9) {
        this.beginCharge(direction(fish.x - player.x, fish.y - player.y + 8));
        return;
      }
      if (mode === fish.mode) return;
      fish.mode = mode;
      this.modeAt = elapsed;
      this.record(mode, { return: '鲤鱼回游。收线带住松线，别猛扬竿。', hold: '鱼暂时停住。稳住线，留一点竿角。',
        tiring: '鱼游慢了。缓收线引到近处浅层，等抄网可用。' }[mode]);
    }

    chooseWildMode() {
      const { fish, player, elapsed, line } = this.state;
      if (fish.hanging) return;
      const small = fish.species === 'crucian';
      const duration = elapsed - this.modeAt;
      const nearbyReeds = this.world.reeds.some((patch) => Math.hypot(patch.x - fish.x, patch.y - fish.y) < 190);
      let mode = fish.mode;
      if (fish.stamina < 35) mode = 'tiring';
      else if (fish.mode === 'jump' && duration > JUMP_SECONDS) mode = 'return';
      else if (fish.fightingStyle === 'jump' && fish.mode === 'run' && fish.depth < 0.55 && duration > 1.05 && elapsed - this.jumpAt > 6.5) mode = 'jump';
      else if (fish.mode === 'run' && duration > (small ? 1.15 + fish.weight * 0.4 : 2 + fish.weight * 0.25)) {
        mode = fish.fightingStyle === 'dive' ? 'hold' : 'return';
      } else if (fish.mode === 'hold' && duration > 0.8 + fish.weight * 0.22) mode = 'return';
      else if (fish.mode === 'return' && duration > (small ? 0.9 : 1.25) + fish.weight * 0.2) {
        mode = nearbyReeds && !small && (line.tension > 0.10 || duration > 2.1) ? 'reeds' : 'run';
      } else if (fish.mode === 'reeds' && duration > 2.25 && (line.tension > 0.21 || !nearbyReeds)) mode = 'return';
      else if (fish.mode === 'tiring' && fish.stamina > 42 && line.tension < 0.07 && duration > 2.2) mode = 'run';
      if (mode === fish.mode) return;
      if (mode === 'run') {
        const away = direction(fish.x - player.x, fish.y - player.y);
        const sweep = small ? 0.49 : 0.25;
        const side = Math.sin(elapsed * 2.4) > 0 ? sweep : -sweep;
        const run = direction(away.x - away.y * side, away.y + away.x * side);
        if (fish.weight >= 1 && fish.stamina > 42) {
          this.beginCharge(run);
          return;
        }
        this.runDirection = run;
      }
      fish.mode = mode;
      this.modeAt = elapsed;
      if (mode === 'jump') this.jumpAt = elapsed;
      this.record(mode, { run: '水面拉出一条快纹。', return: '线突然松下来。', reeds: '障碍边的水面晃动。',
        hold: '鱼潜下去打桩了，缓抬竿保持张力。', tiring: '鱼游慢了，可以逐步引到近岸。', jump: '鱼跃出水面甩头，压低竿梢减轻张力。' }[mode]);
    }

    swim(pull, horizontalLoad, dt, upwardNewtons = 0) {
      const { fish, player, rod } = this.state;
      const surfaceBefore = { x: fish.x, y: fish.y, z: fishHeight(fish), airborne: fish.air > AIR_CLEARANCE,
        hanging: fish.hanging, verticalMps: fish.verticalVelocityMps };
      const thrust = this.fishThrust();
      const fishVelocity = this.fishVelocity;
      const mass = this.mode === 'pond' ? clamp(0.86 + fish.weight * 0.10, 0.88, 1.16) : 1;
      const body = fishBody(fish);
      const freeSwim = this.mode === 'pond' || this.state.tutorial;
      const submerged = !(fish.air > 0.1);
      const inertiaKg = submerged ? body.inertiaKg * (freeSwim ? 1 : fish.mode === 'tiring' ? 680 / 690 : 1) : body.massKg;
      const water = this.world.sample(fish.x, fish.y);
      const currentX = submerged ? (water.current?.x ?? 0) / UNITS_PER_METER : 0;
      const currentY = submerged ? (water.current?.y ?? 0) / UNITS_PER_METER : 0;
      const vx = fishVelocity.x / UNITS_PER_METER - currentX;
      const vy = fishVelocity.y / UNITS_PER_METER - currentY;
      const control = freeSwim ? 0.86 + 0.14 * fish.stamina / 100 : 1;
      const targetX = thrust.x / UNITS_PER_METER * control;
      const targetY = thrust.y / UNITS_PER_METER * control;
      const linearDrag = !submerged ? 0 : freeSwim ? REFERENCE_FISH_INERTIA_KG * 4.5 * Math.sqrt(body.areaM2 / 0.008) : inertiaKg * 4.5;
      const quadraticDrag = freeSwim && submerged ? 0.5 * FRESHWATER_DENSITY_KG_PER_M3 * dragCoefficient(fish) * body.areaM2 : 0;
      const drive = linearDrag;
      const resistance = linearDrag + quadraticDrag * Math.hypot(vx, vy);
      const waterDragX = resistance * vx;
      const waterDragY = resistance * vy;
      const lineNewtons = horizontalLoad * NEWTONS_PER_LOAD;
      fish.force = { massKg: body.massKg, inertiaKg, effortNewtons: drive * Math.hypot(targetX, targetY),
        waterDragNewtons: Math.hypot(waterDragX, waterDragY), lineNewtons: this.state.line.tensionNewtons,
        horizontalLineNewtons: lineNewtons };
      const step = dt * UNITS_PER_METER / inertiaKg;
      const airDamping = fish.hanging ? Math.exp(-5.2 * dt) : 1;
      fishVelocity.x = (fishVelocity.x + (drive * targetX - waterDragX - pull.x * lineNewtons) * step) * airDamping;
      fishVelocity.y = (fishVelocity.y + (drive * targetY - waterDragY - pull.y * lineNewtons) * step) * airDamping;
      const x = fish.x + fishVelocity.x * dt;
      const y = fish.y + fishVelocity.y * dt;
      const next = this.world.sample(x, y);
      if (next.wet) {
        fish.x = x;
        fish.y = y;
      } else {
        if (this.world.sample(x, fish.y).wet) fish.x = x;
        else fishVelocity.x *= 0.45;
        if (this.world.sample(fish.x, y).wet) fish.y = y;
        else fishVelocity.y *= 0.45;
      }
      if (Math.hypot(fishVelocity.x, fishVelocity.y) > 4) fish.angle = Math.atan2(fishVelocity.y, fishVelocity.x);

      const depthBias = this.mode === 'pond' ? (fish.species === 'crucian' ? -0.17 : 0.07) : 0;
      const swimDepth = (fish.mode === 'run' ? 0.76 : fish.mode === 'tiring' ? 0.36 : fish.mode === 'charge' ? Math.min(fish.depth, .54) : 0.56) + depthBias;
      const diving = fish.fightingStyle === 'dive' && ['run','hold'].includes(fish.mode);
      const depthLimit = diving ? clamp(0.85 + fish.weight * 0.34, 1.1, 3.5) : 0.9;
      const targetDepth = clamp((diving ? depthLimit : swimDepth) - horizontalLoad * Math.sin(rod.pitch) * 0.65, 0.11, depthLimit);
      const waterDepth = Math.max(0.1, this.world.sample(fish.x, fish.y).depth - 0.04);
      const riseLimit = freeSwim && fish.depth > 1.35 ? dt * (0.58 + Math.max(0, Math.sin(rod.pitch)) * horizontalLoad * 0.94) : Infinity;
      const easedDepth = approach(fish.depth, fish.mode === 'jump' ? 0.06 : targetDepth, dt * (fish.mode === 'jump' ? 9 : 3.2));
      if (!this.liftFish(body, upwardNewtons, waterDepth, dt)) {
        fish.depth = Math.min(Math.max(fish.depth - riseLimit, easedDepth), waterDepth);
        fish.air = fish.mode === 'jump' ? Math.sin(Math.PI * clamp((this.state.elapsed - this.modeAt) / JUMP_SECONDS, 0, 1)) * JUMP_HEIGHT : 0;
      }
      this.fishSurfaceImpact(surfaceBefore, dt);
      const effort = this.mode === 'pond'
        ? (fish.mode === 'tiring' ? 1.35 : Math.max(2.4, Math.hypot(thrust.x, thrust.y) * 0.055)) / mass
        : fish.mode === 'run' || fish.mode === 'reeds' ? 6.5 : 4;
      const fightingLoad = horizontalLoad * (this.mode === 'pond' ? 14 : 6);
      const endurance = fish.endurance ? 0.75 + fish.endurance * 0.25 : 1;
      const skill = this.state.comparison ? 0 : this.skill;
      fish.stamina = clamp(fish.stamina - (effort + fightingLoad * (1 + skill * 0.0012)) * dt / endurance, 0, 100);
      if (horizontalLoad < 0.025 && fish.mode === 'tiring') {
        fish.stamina = clamp(fish.stamina + 2.2 * dt, 0, 100);
      }
      if (player.slipping) fish.stamina = clamp(fish.stamina + dt, 0, 100);
    }

    liftFish(body, upwardNewtons, waterDepth, dt) {
      const { fish, player, line, rod } = this.state;
      if (this.mode !== 'pond' || fish.mode === 'jump') return false;
      const weightNewtons = body.massKg * angler.adult.gravity;
      const armM = this.rig.rod.length / UNITS_PER_METER;
      const reserve = .55 + .45 * player.stamina / player.staminaMax;
      // A raised rod needs spare capacity for the transition from supported in water to carrying full weight.
      const support = Math.min(line.limitNewtons * .19, angler.adult.controlMomentNm * player.strength * reserve * .37 / armM);
      const intentionalLift = rod.pitch >= .93 && fish.depth < .48 && !player.slipping && !angler.isSwimming(player) && !line.contact;
      const canLift = intentionalLift && weightNewtons < support && upwardNewtons > weightNewtons * 1.08;
      const inAir = fish.air > 0 && fish.hanging;
      if (!canLift && !inAir) {
        fish.verticalVelocityMps = 0;
        return false;
      }
      const heightM = fishHeight(fish) / DEPTH_SCALE;
      const halfBodyM = .04 + Math.cbrt(body.massKg) * .05;
      const submerged = clamp((halfBodyM - heightM) / (halfBodyM * 2), 0, 1);
      const displacedWeight = weightNewtons * .88 * submerged;
      const swimResistance = weightNewtons * (.32 + fish.stamina * .0045) * submerged;
      const inertia = approach(body.massKg, body.inertiaKg, submerged);
      const acceleration = clamp((upwardNewtons - weightNewtons + displacedWeight - swimResistance) / inertia, -angler.adult.gravity, 17);
      const damping = approach(2.8, 7.8, submerged);
      const velocityMps = clamp((fish.verticalVelocityMps + acceleration * dt) * Math.exp(-damping * dt), -3.6, 1.9);
      const height = clamp(heightM + velocityMps * dt, -waterDepth, Math.max(heightM, rod.tip.z / DEPTH_SCALE - .13));
      const alreadyHanging = fish.hanging;
      fish.verticalVelocityMps = velocityMps;
      fish.force.liftNewtons = upwardNewtons;
      fish.force.weightNewtons = weightNewtons;
      fish.depth = Math.max(0, -height);
      fish.air = Math.max(0, height * DEPTH_SCALE);
      fish.hanging = height > 0;
      if (!alreadyHanging && height > 0) this.record('fish-lift', '小鱼离水，稳住竿尖，把抄网伸到鱼身下方。');
      if (alreadyHanging && height <= 0) {
        fish.verticalVelocityMps = 0;
        this.record('fish-splashdown', '鱼坠回水面，保持线角后再抄。');
      }
      return true;
    }

    fishThrust() {
      const { fish, player, elapsed, comparison } = this.state;
      const small = this.mode === 'pond' && fish.species === 'crucian';
      if (fish.mode === 'charge') {
        const progress = clamp((elapsed - fish.charge.at) / CHARGE_SECONDS, 0, 1);
        const speed = 28 - progress * 13;
        return { x: this.runDirection.x * speed, y: this.runDirection.y * speed };
      }
      if (fish.mode === 'run' || fish.mode === 'jump') {
        const power = fish.power ? 0.80 + fish.power * 0.20 : 1;
        const speed = (small ? 94 : this.mode === 'pond' ? clamp(109 + fish.weight * 6, 115, 128) : 129) * power;
        return { x: this.runDirection.x * speed, y: this.runDirection.y * speed };
      }
      if (fish.mode === 'return') {
        const back = direction(player.x - fish.x, player.y - fish.y + 25);
        const speed = clamp((back.length - 105) * 0.84, small ? 36 : 28, 96);
        return { x: back.x * speed, y: back.y * speed };
      }
      if (fish.mode === 'reeds' && this.world.reeds.length) {
        const nearest = this.world.reeds.reduce((best, reed) => {
          return Math.hypot(reed.x - fish.x, reed.y - fish.y) < Math.hypot(best.x - fish.x, best.y - fish.y) ? reed : best;
        });
        const toReeds = direction(nearest.x - fish.x, nearest.y - fish.y);
        const speed = clamp(toReeds.length * 1.05, 24, 99);
        return { x: toReeds.x * speed, y: toReeds.y * speed };
      }
      const away = direction(fish.x - player.x, fish.y - player.y);
      const flutter = Math.sin((comparison ? elapsed - this.hookAt : elapsed) * 2.1) * 12;
      const speed = fish.mode === 'hold' ? 24 + fish.stamina * 0.19 : 9 + fish.stamina * 0.17;
      return { x: away.x * speed - away.y * flutter, y: away.y * speed + away.x * flutter };
    }

    wearAtContact(previous, fishLeg, pathLength, dt) {
      const { line, elapsed } = this.state;
      const contact = line.contact;
      const same = previous?.key === contact.key;
      const pressureN = 2 * line.tensionNewtons * Math.sin(contact.deflection * .5);
      // Distances in the unstretched line locate the contact relative to the tied leader.
      const fromHook = fishLeg * line.length / Math.max(1, pathLength);
      const scrape = same && Number.isFinite(previous.fromHook)
        ? Math.abs(fromHook - previous.fromHook) + .25 * Math.hypot(contact.x - previous.x, contact.y - previous.y, contact.z - previous.z) : 0;
      const slideMps = dt > 0 ? clamp(scrape / (dt * UNITS_PER_METER), 0, 3.2) : 0;
      const leaderGap = fromHook - this.rig.leader.length;
      const knotShare = Math.max(0, 1 - Math.abs(leaderGap) / 2.2);
      const part = leaderGap < 0 ? 'leader' : 'main';
      const section = knotShare >= .5 ? 'knot' : part;
      const since = same ? previous.since : undefined;
      Object.assign(contact, { pressureN, fromHook, slideMps, section, since });
      if (since == null && pressureN > 2.5) {
        contact.since = elapsed;
        if (elapsed - this.grassAt > .6) {
          this.grassAt = elapsed;
          this.record('contact', '钓线压在' + (CONTACT_NAMES[contact.kind] ?? '障碍') + '上。换个线角或顺势松线。');
        }
      }
      const surface = ABRASION_SURFACE[contact.kind] ?? .91;
      const material = part === 'leader' ? this.rig.leader.abrasion : .62;
      const wear = surface * material * clamp((pressureN - 1.5) / 29, 0, 2.4) * slideMps * .16 * dt;
      if (wear <= 0) return;
      const key = part === 'leader' ? 'wear' : 'mainWear';
      line[key] = clamp(line[key] + wear * (1 - knotShare * .45), 0, 1);
      const rubbing = { kind: contact.kind, pressureN, slideMps, x: contact.x, y: contact.y, z: contact.z };
      line.lastAbrasion ??= {};
      line.lastAbrasion[part] = rubbing;
      if (knotShare > 0) {
        line.knotWear = clamp(line.knotWear + wear * knotShare * .7, 0, 1);
        line.lastAbrasion.knot = rubbing;
      }
    }

    updateTackle(contact, dt) {
      const state = this.state;
      const { line, fish, rod } = state;
      if (contact && contact.key == null) {
        const leaderStart = 1 - this.rig.leader.length / line.length;
        const atLeader = contact.u > leaderStart;
        const material = atLeader ? this.rig.leader.abrasion : 0.62;
        const surface = contact.kind === 'rock' ? 1.45 : contact.kind === 'log' ? 1.28 : 1;
        const wear = surface * material * (0.065 + line.tension * 0.155) * dt;
        const key = atLeader ? 'wear' : 'mainWear';
        line[key] = clamp(line[key] + wear, 0, 1);
        if (Math.abs(contact.u - leaderStart) < 0.042) line.knotWear = clamp(line.knotWear + wear * 0.45, 0, 1);
        if (state.elapsed - this.grassAt > 3.4) {
          this.grassAt = state.elapsed;
          this.record('contact', `钓线擦到${contact.kind === 'rock' ? '岩礁' : contact.kind === 'log' ? '倒木' : '芦苇'}。`);
        }
      }
      const weak = this.updateLoadLimit();
      line.ratio = line.tensionNewtons / line.limitNewtons;
      if (line.ratio > 1) {
        this.overloadTime += dt * (1 + (line.ratio - 1) * 3);
        this.overloadSeconds += dt;
      } else {
        this.overloadTime = Math.max(0, this.overloadTime - dt * 2.3);
        this.overloadSeconds = 0;
      }
      const snappedOnShock = line.requestedNewtons >= weak.limitNewtons * IMMEDIATE_BREAK_FACTOR;
      const wornKnot = Boolean(line.lastAbrasion?.knot && line.knotWear >= 1);
      const wearLimitReached = line.wear >= 1 || line.mainWear >= 1 || wornKnot;
      if (snappedOnShock || this.overloadTime > 0.46 || wearLimitReached) {
        const part = line.wear >= 1 ? 'leader' : line.mainWear >= 1 ? 'main' : wornKnot ? 'knot' : weak.id;
        const names = { leader: '子线', main: '主线', knot: '结节', hook: '鱼钩', tip: '竿梢' };
        line.failurePart = part;
        const wear = part === 'leader' ? line.wear : part === 'main' ? line.mainWear : line.knotWear;
        const abrasion = line.lastAbrasion?.[part];
        const abraded = wear > .46 && (part === 'leader' || part === 'main' || (part === 'knot' && abrasion));
        const failure = part === 'tip' ? (state.comparison ? '竿角抬得太高，竿梢承受的负荷超过限值。' : '近岸高举时竿梢局部过载。')
          : part === 'hook' ? '鱼钩在负荷下张开。'
            : `${names[part]}${abraded ? '在' + (CONTACT_NAMES[abrasion?.kind] ?? '障碍') + '上反复摩擦后断了。' : '承受的拉力过大，断了。'}`;
        this.finishLost(failure, abraded ? 'abrasion' : 'overload',
          abraded && abrasion ? '卸力后沿岸换线角，先让线离开障碍。'
            : abraded ? '沿岸横移换线角，先让线离开草或倒木。' : '听见竿线紧响就送竿，或顺鱼方向跟一步卸力。',
          { part, partName: names[part], wear,
            ...(abraded && abrasion ? { abrasion, abrasionName: CONTACT_NAMES[abrasion.kind] } : {}),
            trigger: wearLimitReached ? 'wear' : snappedOnShock ? 'shock' : 'overload',
            seconds: this.overloadSeconds, snappedOnShock,
            ...(snappedOnShock ? { shockLimitNewtons: weak.limitNewtons * IMMEDIATE_BREAK_FACTOR } : {}) });
        return true;
      }

      if (fish.mode === 'jump' && line.ratio > 0.68 && rod.pitch > 0.77) this.slackTime += dt * 3;
      else if (line.tension < 0.012 && state.elapsed - this.hookAt > 1.2) this.slackTime += dt;
      else this.slackTime = Math.max(0, this.slackTime - 4 * dt);
      if (state.comparison && this.slackTime >= 0.65 && !this.warnedSlack) {
        this.warnedSlack = true;
        this.record('slack', state.tutorial ? '线已垂弯，鱼有甩钩的空间。稳住竿角，马上收回松线。'
          : '线已垂弯，鱼有甩钩的空间。缓抬竿或沿岸退一步补线。');
      } else if (this.slackTime < 0.2) this.warnedSlack = false;
      const hold = this.mode === 'drill' ? 1 : this.holdQuality;
      if (this.slackTime > (fish.stamina > 35 ? 3.85 : 9.5) * hold) {
        const jumped = fish.mode === 'jump';
        this.finishLost(jumped ? '鱼跃出水面甩掉了钩。' : state.comparison ? '松线持续太久，鱼甩掉了钩。' : '弛线持续太久，鱼甩掉了钩。', 'slack',
          '鱼回游时抬竿补松线，必要时沿稳固岸面退一小步。',
          { seconds: this.slackTime, jumped });
        return true;
      }
      return false;
    }

    updateLoadLimit() {
      const { line, rod } = this.state;
      const weak = tackle.weakPoint(this.rig, { wear: line.wear, mainWear: line.mainWear, knotWear: line.knotWear, pitch: rod.pitch });
      line.limit = weak.limit;
      line.limitNewtons = weak.limitNewtons;
      line.weakPoint = weak.name;
      return weak;
    }

    addSurfaceImpact(kind, x, y, movement, intensity, sediment = 0, at = this.state.elapsed) {
      const impacts = this.state.surfaceImpacts;
      impacts.push({ id: ++this.surfaceImpactId, kind, x, y, at, intensity, dx: movement.x, dy: movement.y, sediment });
      if (impacts.length > MAX_SURFACE_IMPACTS) impacts.shift();
    }

    wadeImpact() {
      const { footfall, walkSpeed } = this.state.player;
      const ground = this.world.sample(footfall.x, footfall.y);
      if (!ground.wet || ground.depth < .035 || ground.depth > angler.water.swimDepth - .075) return;
      const speed = walkSpeed / UNITS_PER_METER;
      const force = clamp(.14 + speed * .15 + ground.depth * .15, .14, .69);
      const looseBottom = ground.terrain === 'mud' ? 1 : { silt: .87, vegetation: .46, sand: .22, gravel: .035 }[ground.bottom] ?? 0;
      const sediment = looseBottom * clamp(speed * .33, 0, 1);
      this.addSurfaceImpact('wade', footfall.x, footfall.y, { x: footfall.dx, y: footfall.dy }, force, sediment);
    }

    fishSurfaceImpact(before, dt) {
      const { fish, elapsed } = this.state;
      const airborne = fish.air > AIR_CLEARANCE;
      if (before.airborne === airborne) return;
      const afterZ = fishHeight(fish);
      const travel = Math.abs(before.z) + Math.abs(afterZ);
      const crossing = travel > 0 ? Math.abs(before.z) / travel : 1;
      const x = approach(before.x, fish.x, crossing);
      const y = approach(before.y, fish.y, crossing);
      if (!this.world.sample(x, y).wet) return;
      const movement = direction(fish.x - before.x, fish.y - before.y);
      const lifted = before.hanging || fish.hanging;
      const jumpMps = Math.PI * JUMP_HEIGHT / (JUMP_SECONDS * DEPTH_SCALE);
      const verticalMps = lifted ? Math.abs(airborne ? fish.verticalVelocityMps : before.verticalMps) : jumpMps;
      const speed = Math.hypot(movement.length / Math.max(dt, .001) / UNITS_PER_METER, verticalMps);
      const force = clamp(Math.cbrt(fish.weight) * (.12 + speed * .12) * (airborne ? .74 : 1), .06, .95);
      this.addSurfaceImpact(airborne ? 'fish-exit' : 'fish-entry', x, y, movement, force, 0, elapsed - (1 - crossing) * dt);
    }

    updateWaterActivity({ enteredWater, drowned } = {}, depthBefore, pulled = false) {
      const state = this.state;
      const player = state.player;
      if (enteredWater) {
        this.waterEntry = { time: state.elapsed, depth: player.waterDepth, pulled };
        const movement = direction(player.swimVX, player.swimVY);
        const force = clamp((pulled ? .67 : .46) + movement.length / UNITS_PER_METER * .13, .46, .98);
        this.addSurfaceImpact('swim-entry', player.x, player.y, movement, force);
        this.record('swim-enter', pulled
          ? '鱼线把你一路拉离浅滩。单手朝岸划水并送竿，必要时按 G 松竿。'
          : '双脚离开水底，开始游泳。按住 Z 潜水，松开上浮。');
        state.events.at(-1).pulled = pulled;
        if (this.mode === 'pond') this.ecology.disturb(player.x, player.y, 0.33);
      }
      if (!drowned) return;

      const entry = this.waterEntry;
      const slip = entry?.pulled ? this.slipCause : null;
      const failure = player.drownCause === 'breath' ? '憋气耗尽，没能及时浮出水面换气。' : '游水时耐力耗尽，身体下沉，没能浮回水面。';
      state.phase = 'fallen';
      state.reason = (entry?.pulled ? '鱼线牵引曾让你滑离浅滩。' : '') + failure;
      this.describeOutcome('drowned', state.reason, '留出换气和回岸的余量。中鱼落水时先送竿，必要时按 G 松竿。', {
        ...slip, depthBefore: slip?.depthBefore ?? entry?.depth ?? depthBefore, depthAfter: player.waterDepth,
        submergedDepth: Math.max(0, -player.eyeOffsetM), waterSeconds: Math.max(0, state.elapsed - (entry?.time ?? state.elapsed)),
        breathSeconds: player.breathSeconds, drownCause: player.drownCause,
      });
      unloadTackle(state);
      state.canNet = false;
      state.netMotion = null;
      state.castMotion = null;
      state.bobber = null;
      this.stepEcology(0, null);
      this.releaseFish();
      this.record('fallen', state.reason);
    }

    dragPlayer(pull, load, dt, force) {
      const state = this.state;
      const player = state.player;
      const footing = this.world.sample(player.x, player.y);
      const result = angler.stepLoad(player, this.world, pull, load, dt, force);
      const { beganSlip } = result;
      if (beganSlip) {
        this.slipCause = { terrain: footing.terrain, depthBefore: footing.depth, load,
          support: player.support, horizontalNewtons: force?.horizontalNewtons, supportNewtons: player.force?.supportN,
          verticalNewtons: force?.verticalNewtons, time: state.elapsed };
        this.record('slip', state.comparison ? '绷线的水平拉力超过脚下支撑，开始滑脚。松空格，压竿并向侧后方撤。' :
          '脚下打滑！送竿卸力，或松开空格朝碎石岸退开。');
        if (this.mode === 'pond') this.ecology.disturb(player.x, player.y, 0.29);
      }
      this.updateWaterActivity(result, footing.depth, true);
      if (state.phase !== 'fight') return;
      this.exhaustedTime = !angler.isSwimming(player) && player.stamina <= 0 && load > 0.4 ? this.exhaustedTime + dt : 0;
      if (this.exhaustedTime > 0.65) {
        this.finishLost('体力耗尽，在大鱼持续拉拽下脱手。', 'exhaustion',
          '减少持续站定硬顶，用短步和送竿维持体力。', { seconds: this.exhaustedTime });
      }
    }

    describeOutcome(code, reason, next, evidence = {}) {
      const { line, comparison, elapsed, player } = this.state;
      this.state.outcome = { code, reason, next, evidence: {
        ratio: line.ratio ?? 0, fightSeconds: this.hookAt ? Math.max(0, elapsed - this.hookAt) : undefined,
        castStyle: comparison?.castStyle, ...evidence,
        tensionNewtons: line.tensionNewtons, peakNewtons: line.peakNewtons, limitNewtons: line.limitNewtons, requestedNewtons: line.requestedNewtons,
        rodMomentNm: line.rodMomentNm, anglerMassKg: player.massKg,
      } };
    }

    finishLost(reason, code, next, evidence) {
      const state = this.state;
      this.describeOutcome(code, reason, next, evidence);
      state.phase = 'lost';
      state.reason = reason;
      state.canNet = false;
      this.finishNet('miss');
      unloadTackle(state);
      this.releaseFish();
      this.record('lost', reason);
    }
  }

  globalThis.FishingSimulation = { Simulation, demoFlightPoint };
})();
