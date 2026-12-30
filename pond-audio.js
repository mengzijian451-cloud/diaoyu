(() => {
  'use strict';

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const preferenceKey = 'diao-tu-field-audio-v1';
  const unitsPerMeter = 25;

  function bearing(source, listener, yaw) {
    const x = source.x - listener.x;
    const y = source.y - listener.y;
    const distance = Math.hypot(x, y) / unitsPerMeter;
    const pan = (-x * Math.sin(yaw) + y * Math.cos(yaw)) / Math.max(unitsPerMeter, Math.hypot(x, y));
    return { pan: pan * 0.88, attenuation: 1 / (1 + distance * 0.21), distance };
  }

  function hearingCutoff(eyeLevel) {
    const underwater = clamp((0.06 - eyeLevel) / 0.24, 0, 1);
    return 7500 * (430 / 7500) ** underwater;
  }

  function weatherSound(condition, exposure, listener, yaw, underwater, fallback = 1) {
    const amount = clamp(condition?.windStrength ?? 0, 0, 1);
    const rain = clamp(condition?.rain ?? 0, 0, 1);
    const variable = condition && condition.id !== 'clear';
    const source = { x: listener.x - (condition?.windX ?? 0) * 75, y: listener.y - (condition?.windY ?? 0) * 75 };
    const shelter = 0.35 + clamp(exposure ?? 1, 0, 1) * 0.65;
    return {
      windGain: (variable ? 1 + amount * 1.65 * shelter : fallback) * (underwater ? .27 : 1),
      windPan: variable ? bearing(source, listener, yaw).pan * (underwater ? .20 : .58) : 0,
      rainGain: rain * (underwater ? .24 : .58 + shelter * .48),
    };
  }

  function shoreSource(points, player, yaw) {
    const nearest = points.map(point => ({ point, ...bearing(point, player, yaw) }))
      .sort((a, b) => a.distance - b.distance).slice(0, 3);
    if (!nearest.length) return { pan: 0, attenuation: 0 };
    let side = 0;
    let weight = 0;
    for (const point of nearest) {
      const contribution = 1 / (1 + (point.distance / 3) ** 2);
      side += point.pan * contribution;
      weight += contribution;
    }
    return { pan: side / weight, attenuation: nearest[0].attenuation, point: nearest[0].point };
  }

  const voices = {
    wind: { seconds: 5.8, high: 370, low: 52, wash: true, level: 0.055 },
    lap: { seconds: 4.1, high: 980, low: 125, wash: true, level: 0.095 },
    rain: { seconds: 4.7, high: 5200, low: 580, wash: true, grains: 41, level: 0.21 },
    strain: { seconds: 1.35, high: 1500, low: 570, wash: true, level: 0.11 },
    spool: { seconds: 0.71, high: 2900, low: 530, wash: true, grains: 17, level: 0.18 },
    reelClick: { seconds: 0.073, high: 2970, low: 750, grains: 5, tail: 3.2, level: 0.16 },
    gravel: { seconds: 0.29, high: 3700, low: 560, grains: 19, level: 0.32 },
    grass: { seconds: 0.23, high: 2100, low: 210, grains: 12, level: 0.22 },
    mud: { seconds: 0.30, high: 1050, low: 90, grains: 6, level: 0.36 },
    wood: { seconds: 0.20, high: 690, low: 80, grains: 5, level: 0.28 },
    wade: { seconds: 0.37, high: 2200, low: 490, grains: 9, tail: 1.3, drops: [390, 3, 0.06], level: 0.37 },
    muddyWade: { seconds: 0.40, high: 1380, low: 224, grains: 7, tail: 1.45, drops: [302, 3, 0.10], level: 0.40 },
    stroke: { seconds: 0.46, high: 1850, low: 410, grains: 8, tail: 1.5, drops: [510, 3, 0.07], level: 0.26 },
    bubble: { seconds: 0.54, high: 850, low: 115, grains: 12, tail: 1.1, drops: [330, 5, 0.12], level: 0.21 },
    swing: { seconds: 0.28, high: 2400, low: 420, attack: 0.23, level: 0.22 },
    land: { seconds: 0.40, high: 2600, low: 260, grains: 9, tail: 1.4, drops: [620, 3, 0.17], level: 0.41 },
    nibble: { seconds: 0.12, high: 3800, low: 1380, tail: 2.8, drops: [880, 1, 0.12], level: 0.24 },
    take: { seconds: 0.29, high: 2050, low: 230, grains: 6, drops: [385, 2, 0.17], level: 0.29 },
    scrape: { seconds: 0.38, high: 2800, low: 460, grains: 16, level: 0.34 },
    reedRub: { seconds: 0.31, high: 3380, low: 940, grains: 9, tail: 1.7, level: 0.24 },
    woodRub: { seconds: 0.31, high: 1770, low: 290, grains: 10, tail: 1.8, level: 0.32 },
    rockRub: { seconds: 0.22, high: 4250, low: 1040, grains: 12, tail: 2.1, level: 0.30 },
    snap: { seconds: 0.15, high: 5600, low: 920, tail: 3.8, level: 0.29 },
    splash: { seconds: 0.62, high: 2800, low: 185, grains: 11, tail: 1.4, drops: [260, 5, 0.12], level: 0.48 },
    fishBreak: { seconds: 0.27, high: 3500, low: 630, grains: 7, tail: 2.2, drops: [770, 3, 0.12], level: 0.40 },
    fishDrop: { seconds: 0.50, high: 2480, low: 210, grains: 10, tail: 1.45, drops: [340, 5, 0.18], level: 0.54 },
    handle: { seconds: 0.16, high: 1360, low: 380, grains: 6, level: 0.18 },
    netDip: { seconds: .33, high: 3480, low: 380, grains: 8, tail: 1.7, drops: [650, 3, .09], level: .30 },
    netCatch: { seconds: .24, high: 1770, low: 210, grains: 6, tail: 2.1, level: .28 },
    releaseWater: { seconds: .35, high: 2380, low: 400, grains: 8, tail: 1.7, drops: [540, 3, .075], level: .29 },
    breath: { seconds: 0.55, high: 1600, low: 280, attack: 0.17, tail: 1.5, level: 0.33 },
    bankBird: { seconds: .60, high: 4700, low: 1150, call: 'bird', level: .17 },
    reedInsects: { seconds: .98, high: 5500, low: 2400, call: 'insects', level: .145 },
  };

  const fieldCalls = {
    dawn: { voice: 'bankBird', delay: 3.9, gap: 11, level: .72 },
    noon: { voice: 'bankBird', delay: 17, gap: 32, level: .42 },
    dusk: { voice: 'reedInsects', delay: 2.8, gap: 7, level: .68 },
  };

  function wildlifeSample(call, seconds, noise) {
    if (call === 'bird') {
      const phrase = Math.min(2, Math.floor(seconds / .182));
      const age = seconds - phrase * .182;
      const duration = phrase === 0 ? .112 : .142;
      if (age >= duration) return 0;
      const envelope = Math.sin(Math.PI * age / duration) ** 1.65;
      const phase = 2 * Math.PI * ((1690 + phrase * 880) * age + (phrase === 1 ? -3150 : 4940) * age ** 2);
      return (Math.sin(phase) * .46 + Math.sin(phase * 2 + .2) * .10 + noise * .15) * envelope;
    }
    const pulse = seconds * 10.7 % 1;
    const envelope = Math.max(0, Math.sin(Math.PI * pulse / .66)) ** 2
      * Math.sin(Math.PI * Math.min(1, seconds / .98));
    const vibration = (Math.sin(seconds * Math.PI * 2 * 3470) * .19 + Math.sin(seconds * Math.PI * 2 * 3910) * .08);
    return (noise * .58 + vibration) * envelope;
  }

  function bubbleResonance(phase, seconds, drops) {
    if (!drops) return 0;
    const [frequency, count, strength] = drops;
    let sum = 0;
    for (let i = 0; i < count; i++) {
      const age = phase * seconds - i * seconds * 0.085;
      if (age < 0 || age > 0.11) continue;
      const center = frequency * (1 + 0.16 * i);
      const oscillation = center * (age + (0.26 / 48) * (1 - Math.exp(-48 * age)));
      const envelope = Math.min(1, age * 630) * Math.exp(-age * (49 + i * 5));
      sum += Math.sin(Math.PI * 2 * oscillation) * envelope / (1 + i * 0.65);
    }
    return sum * strength;
  }

  function renderVoice(context, voice) {
    const frames = Math.ceil(context.sampleRate * voice.seconds);
    const buffer = context.createBuffer(1, frames, context.sampleRate);
    const samples = buffer.getChannelData(0);
    const high = 1 - Math.exp(-2 * Math.PI * voice.high / context.sampleRate);
    const low = 1 - Math.exp(-2 * Math.PI * voice.low / context.sampleRate);
    let seed = 12347 + voice.high;
    let upper = 0;
    let lower = 0;
    for (let frame = 0; frame < frames; frame++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      upper += high * (noise - upper);
      lower += low * (upper - lower);
      if (voice.call) {
        samples[frame] = wildlifeSample(voice.call, frame / context.sampleRate, upper - lower);
        continue;
      }
      const phase = frame / frames;
      const grain = voice.grains ? 0.3 + 0.7 * (0.5 + 0.5 * Math.cos(2 * Math.PI * (phase * voice.grains + phase * phase * 1.6))) ** 2 : 1;
      const wash = 0.62 + 0.24 * Math.sin(2 * Math.PI * phase) + 0.14 * Math.sin(6 * Math.PI * phase + 0.6);
      const envelope = voice.wash ? wash : Math.min(1, phase / (voice.attack ?? 0.018)) * (1 - phase) ** (voice.tail ?? 2.1);
      samples[frame] = (upper - lower) * grain * envelope + bubbleResonance(phase, voice.seconds, voice.drops);
    }
    if (voice.wash) {
      const seam = Math.min(Math.floor(context.sampleRate * 0.018), frames / 2);
      for (let i = 0; i < seam; i++) {
        const blend = i / seam;
        samples[i] *= blend;
        samples[frames - 1 - i] *= blend;
      }
    }
    return buffer;
  }

  const eventVoices = {
    'cast-blocked': ['scrape', 'self'], cast: ['land', 'float'], tap: ['nibble', 'float'], bite: ['take', 'float'],
    hook: ['handle', 'self'], slip: ['mud', 'self'], 'net-secured': ['netCatch', 'fish'],
    net: ['land', 'fish'], caught: ['splash', 'fish'], 'net-miss': ['wade', 'self'], 'rod-drop': ['splash', 'rod'],
    'rod-pickup': ['wade', 'self'], fallen: ['bubble', 'self'], 'early-strike': ['take', 'float'],
  };

  const impactVoices = {
    wade: 'wade', 'swim-entry': 'splash', 'fish-exit': 'fishBreak', 'fish-entry': 'fishDrop', 'net-entry': 'netDip', 'fish-release': 'releaseWater',
  };
  const contactVoices = { rock: 'rockRub', log: 'woodRub', reed: 'reedRub' };

  class SpatialAudio {
    constructor() {
      this.isEnabled = true;
      try { this.isEnabled = localStorage.getItem(preferenceKey) !== 'muted'; } catch { /* Sound still works without local storage. */ }
      this.active = false;
      this.buffers = new Map();
      this.heardSurfaceImpacts = new WeakMap();
      this.strokeDistance = 0;
      this.reelDistance = 0;
      this.contactTravel = 0;
      this.contactAt = -Infinity;
      this.wildlifeSequence = 0;
    }

    unlock() {
      if (!this.isEnabled || !this.active || !globalThis.AudioContext) return;
      try {
        if (!this.context) {
          const context = new AudioContext();
          this.context = context;
          this.filter = context.createBiquadFilter();
          this.filter.type = 'lowpass';
          this.filter.frequency.value = 7500;
          this.filter.Q.value = 0.45;
          this.master = context.createGain();
          this.master.gain.value = 0;
          this.filter.connect(this.master).connect(context.destination);
          this.wind = this.startVoice('wind', true);
          this.water = this.startVoice('lap', true);
          this.line = this.startVoice('strain', true);
        }
        if (this.context.state === 'suspended') this.context.resume().catch(() => {});
        this.applyState();
      } catch { /* Keep the visual signals available in browsers without a working audio device. */ }
    }

    setEnabled(enabled) {
      this.isEnabled = Boolean(enabled);
      try { localStorage.setItem(preferenceKey, this.isEnabled ? 'on' : 'muted'); } catch { /* Optional preference persistence. */ }
      if (this.isEnabled) this.unlock();
      this.applyState();
      return this.isEnabled;
    }

    setActive(active) {
      this.active = Boolean(active);
      if (this.active && this.context && this.isEnabled) this.unlock();
      else this.applyState();
    }

    applyState() {
      clearTimeout(this.idleTimer);
      if (!this.master) return;
      const audible = this.active && this.isEnabled;
      this.master.gain.setTargetAtTime(audible ? 0.82 : 0, this.context.currentTime, audible ? 0.07 : 0.035);
      if (!audible) this.idleTimer = setTimeout(() => {
        if ((!this.active || !this.isEnabled) && this.context.state === 'running') this.context.suspend().catch(() => {});
      }, 260);
    }

    startVoice(name, loop, volume = 0, pan = 0, rate = 1) {
      const context = this.context;
      const settings = voices[name];
      if (!this.buffers.has(name)) this.buffers.set(name, renderVoice(context, settings));
      const source = context.createBufferSource();
      source.buffer = this.buffers.get(name);
      source.loop = loop;
      source.playbackRate.value = rate;
      const gain = context.createGain();
      gain.gain.value = volume * settings.level;
      const panner = context.createStereoPanner?.();
      if (panner) {
        panner.pan.value = pan;
        source.connect(gain).connect(panner).connect(this.filter);
      } else source.connect(gain).connect(this.filter);
      if (!loop) source.onended = () => { source.disconnect(); gain.disconnect(); panner?.disconnect(); };
      source.start();
      return { gain: gain.gain, pan: panner?.pan, level: settings.level };
    }

    oneShot(name, point, player, yaw, strength = 1) {
      const item = bearing(point ?? player, player, yaw);
      this.startVoice(name, false, strength * item.attenuation, item.pan, 0.87 + Math.random() * 0.24);
    }

    playWildlife(state, world, yaw, dt) {
      if (world.id !== 'pond' || state.mode !== 'pond') return;
      const cue = fieldCalls[world.daypart?.id];
      if (!cue) return;
      this.wildlifeCountdown = (this.wildlifeCountdown ?? cue.delay) - dt;
      if (this.wildlifeCountdown > 0) return;
      const sequence = this.wildlifeSequence++;
      this.wildlifeCountdown = cue.gap * (1 + (sequence % 4) * .13);

      const insects = cue.voice === 'reedInsects';
      const sources = insects && world.reeds?.length ? world.reeds : this.banks;
      const { player } = state;
      const nearby = sources.map(source => ({ source, distance: Math.hypot(source.x - player.x, source.y - player.y) }))
        .sort((a, b) => a.distance - b.distance).slice(0, 3);
      if (!nearby.length) return;
      const bank = nearby[sequence % nearby.length].source;
      const awayX = bank.x - this.center.x;
      const awayY = bank.y - this.center.y;
      const offset = insects ? 0 : 35 / Math.max(1, Math.hypot(awayX, awayY));
      const emitter = { x: bank.x + awayX * offset, y: bank.y + awayY * offset };
      const rain = world.condition?.rain ?? 0;
      const waterDamping = player.submerged ? .09 : 1;
      const fightDamping = state.phase === 'fight' ? .62 : 1;
      this.oneShot(cue.voice, emitter, player, yaw, cue.level * (1 - rain * .63) * waterDamping * fightDamping);
    }

    playLineContact(contact, previous, line, player, yaw, elapsed, dt) {
      if (Number.isFinite(contact?.pressureN)) {
        this.playMeasuredContact(contact, previous, player, yaw, elapsed, dt);
        return;
      }
      const tension = line.tensionNewtons ?? 0;
      if (!contact || tension < 4) {
        this.contactTravel = 0;
        return;
      }
      const travel = previous?.kind === contact.kind ? Math.hypot(contact.x - previous.x, contact.y - previous.y, contact.z - previous.z) : Infinity;
      const began = travel > unitsPerMeter * .45;
      if (began) this.contactTravel = 0;
      else {
        const sliding = Math.abs((contact.along ?? 0) - (previous.along ?? 0));
        const reelTravel = Math.abs(line.reelRate ?? 0) * dt;
        this.contactTravel += Math.max(travel, sliding) / unitsPerMeter + reelTravel;
      }
      if (elapsed - this.contactAt < .23 || (!began && this.contactTravel < .13)) return;
      this.contactAt = elapsed;
      this.contactTravel = 0;
      this.oneShot(contactVoices[contact.kind] ?? contactVoices.reed, contact, player, yaw, .28 + clamp(tension / 95, 0, .55));
    }

    playMeasuredContact(contact, previous, player, yaw, elapsed, dt) {
      const pressure = contact.pressureN;
      const slip = Math.abs(contact.slideMps ?? 0);
      if (elapsed < this.contactAt) {
        this.contactAt = -Infinity;
        this.contactTravel = 0;
      }
      if (pressure <= 1.5 || slip < .025) {
        this.contactTravel = 0;
        return;
      }
      if (contact.key !== previous?.key || contact.kind !== previous?.kind || !Number.isFinite(previous?.pressureN)) {
        this.contactTravel = 0;
      }
      this.contactTravel += slip * dt;
      const load = Math.sqrt(clamp(pressure / 38, 0, 1));
      if (elapsed - this.contactAt < .22 || this.contactTravel < .075 - load * .035) return;
      this.contactAt = elapsed;
      this.contactTravel = 0;
      const passing = clamp(slip / 1.6, 0, 1);
      const depth = Math.max(0, -contact.z / 23);
      const throughSurface = player.submerged ? 1 : 1 / (1 + depth * 1.7);
      const strength = (.13 + .67 * load) * (.49 + .51 * passing) * throughSurface;
      this.oneShot(contactVoices[contact.kind] ?? contactVoices.reed, contact, player, yaw, strength);
    }

    update(state, world, yaw, dt) {
      if (!this.active) return;
      const { player, line, phase, events, elapsed, surfaceImpacts } = state;
      if (world !== this.world) {
        this.world = world;
        if (this.rain && !world.condition?.rain) {
          const now = this.context.currentTime;
          this.rain.gain.cancelScheduledValues(now);
          this.rain.gain.setValueAtTime(0, now);
        }
        this.banks = (world.pond ?? []).map(point => ({ x: point.x ?? point[0], y: point.y ?? point[1] }));
        const center = this.banks.reduce((sum, point) => ({ x: sum.x + point.x, y: sum.y + point.y }), { x: 0, y: 0 });
        const count = Math.max(1, this.banks.length);
        this.center = { x: center.x / count, y: center.y / count };
        this.mixIn = 0;
        this.wildlifeCountdown = null;
        this.wildlifeSequence = 0;
        this.lineContact = null;
        this.contactTravel = 0;
        this.contactAt = -Infinity;
      }
      const moved = this.player === player ? Math.hypot(player.x - this.x, player.y - this.y) : 0;
      const stride = player.footfall !== this.footfall ? player.footfall : null;
      const surfaced = this.player === player && player.canBreathe && this.breathing === false;
      const swinging = phase === 'casting' && this.phase !== phase;
      const last = this.events === events ? events.lastIndexOf(this.lastEvent) : -1;
      const newEvents = events.slice(Math.max(last + 1, events.length - 8));
      const lastImpact = this.heardSurfaceImpacts.get(surfaceImpacts) ?? 0;
      const latestImpact = surfaceImpacts?.at(-1)?.id ?? lastImpact;
      if (latestImpact > lastImpact) this.heardSurfaceImpacts.set(surfaceImpacts, latestImpact);
      const previousContact = this.lineContact;
      const lineContact = phase === 'fight' ? line.contact : null;
      Object.assign(this, { player, x: player.x, y: player.y, footfall: player.footfall, breathing: player.canBreathe,
        phase, events, lastEvent: events.at(-1), lineContact });
      if (!this.isEnabled || this.context?.state !== 'running' || !this.line) {
        this.contactTravel = 0;
        return;
      }
      this.playLineContact(lineContact, previousContact, line, player, yaw, elapsed, dt);

      const afloat = ['swim', 'dive', 'sinking'].includes(player.waterMode);
      const under = player.submerged;
      this.playWildlife(state, world, yaw, dt);
      if (swinging) this.oneShot('swing', player, player, yaw);
      if (stride && !afloat && !stride.wet) {
        const name = ({ gravel: 'gravel', deck: 'wood', mud: 'mud' })[stride.terrain] ?? 'grass';
        this.oneShot(name, stride, player, yaw, 0.58 + clamp(player.walkSpeed / 170, 0, 0.48));
      }
      if (latestImpact > lastImpact) {
        for (const impact of surfaceImpacts) {
          if (impact.id <= lastImpact || elapsed - impact.at > .22) continue;
          const name = impact.kind === 'wade' && impact.sediment > .36 ? 'muddyWade' : impactVoices[impact.kind];
          if (name) this.oneShot(name, impact, player, yaw, .30 + .75 * Math.sqrt(impact.intensity));
        }
      }
      this.strokeDistance = afloat ? this.strokeDistance + moved : 0;
      if (afloat && this.strokeDistance >= (player.swimGrip === 'free' ? 9.5 : 11.5)) {
        this.strokeDistance = 0;
        this.oneShot(under ? 'bubble' : 'stroke', player, player, yaw, 0.58 + (player.swimStroke ?? 0) * 0.42);
      }
      if (surfaced) this.oneShot('breath', player, player, yaw, player.breathSeconds < 6 ? 1 : 0.63);
      const reelRate = Math.abs(line.reelRate ?? 0);
      this.reelDistance = line.reelMode === 'retrieve' ? this.reelDistance + reelRate * dt : 0;
      if (this.reelDistance >= .18) {
        this.reelDistance %= .18;
        this.oneShot('reelClick', player, player, yaw, .54 + clamp(reelRate / 4, 0, .42));
      }
      for (const event of newEvents) {
        const net = state.netMotion ?? state.netFinish;
        if (event.type === 'caught' && net?.capture) continue;
        if (event.type === 'net' && event.scoop) {
          this.oneShot('handle', player, player, yaw, .62);
          continue;
        }
        const inAirNet = net?.kind === 'air' && ['net', 'net-miss', 'caught'].includes(event.type);
        const sound = inAirNet ? ['handle', 'fish']
          : eventVoices[event.type] ?? (event.type === 'lost' && line.failurePart ? ['snap', 'self'] : null);
        if (!sound) continue;
        const positions = { float: state.bobber, line: line.contact ?? line.waterPoint, fish: state.fish, rod: state.droppedRod };
        if (event.type === 'cast' && Number.isFinite(event.landingForce)) {
          this.oneShot(sound[0], event.point ?? positions.float, player, yaw, .62 + event.landingForce * 1.5);
        } else if (event.cue === 'lift' || event.cue === 'tap') {
          this.oneShot('nibble', event.point ?? positions.float, player, yaw, event.cue === 'lift' ? .72 : .47);
        } else if (event.type === 'early-strike' && event.point) {
          this.oneShot('handle', player, player, yaw, .61);
        } else if (event.type === 'hook' && Number.isFinite(event.forceN)) {
          this.oneShot('handle', player, player, yaw, .44 + clamp(event.forceN / 42, 0, .63));
        } else this.oneShot(sound[0], event.point ?? positions[sound[1]], player, yaw);
      }

      this.mixIn -= dt;
      if (this.mixIn > 0) return;
      this.mixIn = 0.075;
      const now = this.context.currentTime;
      const aim = Number.isFinite(yaw) ? yaw : 0;
      const water = shoreSource(this.banks, player, aim);
      const source = water.point ?? player;
      const inwardX = this.center.x - source.x;
      const inwardY = this.center.y - source.y;
      const reach = 9 / Math.max(9, Math.hypot(inwardX, inwardY));
      const waterSample = afloat ? world.sample(player.x, player.y) : world.sample(source.x + inwardX * reach, source.y + inwardY * reach);
      const flow = under ? waterSample.current : waterSample.surfaceCurrent ?? waterSample.current;
      const ripple = 0.94 + clamp(Math.hypot(flow?.x ?? 0, flow?.y ?? 0) * 0.075, 0, 0.36);
      const wetLevel = afloat ? (under ? 0.78 : 1.26) * ripple : water.attenuation * ripple;
      const weather = weatherSound(world.condition, waterSample.windExposure, player, aim, under, world.id === 'sea' ? 1.34 : 1);
      if (weather.rainGain > 0 && !this.rain) this.rain = this.startVoice('rain', true);
      const linePoint = bearing(line.waterPoint ?? state.fish ?? player, player, aim);
      const strain = phase === 'fight' ? clamp(((line.ratio ?? 0) - 0.57) * 1.9, 0, 1) : 0;
      const payingOut = line.reelMode === 'drag' ? clamp(reelRate / 1.1, 0, 1) : 0;
      if (payingOut > 0 && !this.spool) this.spool = this.startVoice('spool', true);
      this.filter.frequency.setTargetAtTime(hearingCutoff(player.eyeOffsetM ?? 1.6), now, 0.12);
      this.wind.gain.setTargetAtTime(this.wind.level * weather.windGain, now, 0.3);
      this.wind.pan?.setTargetAtTime(weather.windPan, now, 0.18);
      if (this.rain) this.rain.gain.setTargetAtTime(this.rain.level * weather.rainGain, now, 0.35);
      this.water.gain.setTargetAtTime(this.water.level * wetLevel, now, 0.23);
      this.water.pan?.setTargetAtTime(afloat ? water.pan * 0.20 : water.pan, now, 0.15);
      this.line.gain.setTargetAtTime(this.line.level * strain, now, 0.07);
      this.line.pan?.setTargetAtTime(linePoint.pan * 0.78, now, 0.12);
      if (this.spool) this.spool.gain.setTargetAtTime(this.spool.level * payingOut, now, 0.075);
    }
  }

  globalThis.FishingPondAudio = { SpatialAudio, bearing, hearingCutoff, shoreSource, weatherSound };
})();
