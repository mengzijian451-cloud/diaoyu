(() => {
  'use strict';

  const version = '2026.12.30-02';
  const schema = 1;
  const eventLimit = 24;
  const rigFields = ['rod', 'mainLine', 'leader', 'hook', 'float', 'depth', 'reel'];
  const number = value => Number.isFinite(value) ? Number(value.toFixed(3)) : undefined;
  const id = value => typeof value === 'string' && /^[\w-]{1,40}$/.test(value) ? value : undefined;
  const point = value => value && { x: number(value.x), y: number(value.y), z: number(value.z) };

  function snapshot({ screen, visit, view, device, world, simulation, camera }) {
    const { state, skill, profile, ecology } = simulation;
    const { rig, bait, player, line, fish, bobber, outcome } = state;
    const evidence = outcome?.evidence;
    const perMeter = globalThis.FishingTackle.UNITS_PER_METER;
    return {
      version, schema, screen: id(screen), mode: id(visit ?? state.mode), phase: id(state.phase), timeSeconds: number(state.elapsed),
      site: { id: id(world.id), station: id(state.scenario), condition: id(world.condition?.id), daypart: id(world.daypart?.id),
        ecologySeedState: number(ecology?.seed) },
      controls: { view: id(view), device: id(device) },
      camera: camera && { yawRadians: number(camera.yaw), pitchRadians: number(camera.pitch) },
      player: { ...point(player), waterMode: id(player.waterMode), waterDepthM: number(player.waterDepth), eyeOffsetM: number(player.eyeOffsetM),
        stamina: number(player.stamina), breathSeconds: number(player.breathSeconds), canBreathe: Boolean(player.canBreathe),
        equipped: Boolean(player.equipped), skill: number(skill), strengthRank: number(profile?.strength), enduranceRank: number(profile?.endurance) },
      rig: Object.fromEntries(rigFields.map(slot => [slot, id(rig.setup[slot])])),
      bait: { id: id(bait.id), mounted: Boolean(state.baited), remaining: number(state.baitRemaining),
        traits: bait.id === 'mix' ? { cornFraction: number(bait.cornFraction), animalFraction: number(bait.animalFraction),
          grain: number(bait.grain), atomization: number(bait.atomization), scent: number(bait.scent), life: number(bait.life) } : undefined },
      float: bobber ? { ...point(bobber), bite: id(state.bite), cue: id(bobber.biteCue), immersion: number(bobber.immersion),
        hookDepthM: number(bobber.hookDepth), landedAtSeconds: number(bobber.landedAt) } : null,
      fish: fish ? { ...point(fish), id: number(fish.id) ?? id(fish.id), species: id(fish.species), mode: id(fish.mode),
        weightKg: number(fish.weight), stamina: number(fish.stamina), depthM: number(fish.depth) } : null,
      line: { lengthM: number(line.length / perMeter), maximumM: number((line.capacity || rig.lineLength) / perMeter),
        tensionN: number(line.tensionNewtons), limitN: number(line.limitNewtons), dragN: number(line.dragNewtons), slackM: number(line.slackLength / perMeter),
        reelMode: id(line.reelMode), contact: id(line.contact?.kind), failurePart: id(line.failurePart) },
      outcome: outcome ? { code: id(outcome.code), trigger: id(evidence?.trigger), tensionN: number(evidence?.tensionNewtons), peakN: number(evidence?.peakNewtons),
        limitN: number(evidence?.limitNewtons), requestedN: number(evidence?.requestedNewtons),
        shockLimitN: number(evidence?.shockLimitNewtons), failurePart: id(evidence?.part ?? line.failurePart),
        abrasion: id(evidence?.abrasion?.kind), wear: number(evidence?.wear), durationSeconds: number(evidence?.seconds),
        drownCause: id(evidence?.drownCause), waterSeconds: number(evidence?.waterSeconds) } : null,
      events: state.events.slice(-eventLimit).map(event => ({ code: id(event.type), timeSeconds: number(event.time),
        point: point(event.point), cue: id(event.cue), kind: id(event.kind), forceN: number(event.forceN) })),
    };
  }

  function mount(dialog, { triggers, getSnapshot, onOpen, onClose }) {
    const report = dialog.querySelector('#diagnostics-json');
    const status = dialog.querySelector('#diagnostics-status');
    const copy = dialog.querySelector('#copy-diagnostics');
    const close = dialog.querySelector('#close-diagnostics');
    let revision = 0;

    function open() {
      if (dialog.open) return;
      revision += 1;
      status.textContent = '';
      report.value = JSON.stringify(getSnapshot(), null, 2);
      report.scrollTop = report.scrollLeft = 0;
      dialog.showModal();
      onOpen();
    }

    function closePanel() {
      if (!dialog.open) return;
      dialog.close();
      onClose();
    }

    for (const trigger of triggers) {
      const label = `版本 ${version}`;
      trigger.textContent = trigger.dataset.compact ? '版本' : label;
      trigger.title = `${label} · 游戏诊断`;
      trigger.setAttribute('aria-label', `${label}，打开游戏诊断`);
      trigger.addEventListener('click', open);
    }
    dialog.querySelector('#diagnostics-version').textContent = `版本 ${version}`;
    close.addEventListener('click', closePanel);
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      closePanel();
    });
    copy.addEventListener('click', async () => {
      const current = revision;
      let copied = false;
      if (globalThis.navigator?.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(report.value);
          copied = true;
        } catch { /* Browser permissions vary for local files and insecure origins. */ }
      }
      if (!dialog.open || current !== revision) return;
      if (!copied) {
        report.focus();
        report.select();
        try { copied = Boolean(document.execCommand?.('copy')); } catch { /* Keep the selected text available for manual copying. */ }
      }
      status.textContent = copied ? '已复制诊断信息。' : '已选中诊断内容，请用浏览器的复制操作。';
    });
    return { open };
  }

  globalThis.FishingDiagnostics = { version, snapshot, mount };
})();
