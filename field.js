(() => {
  'use strict';

  const tackle = globalThis.FishingTackle;
  const angler = globalThis.FishingAngler;
  const { BAITS, mixBait } = globalThis.FishingEcology;
  const controlsKey = 'chiban.controls.v1';
  const slots = { rod: '竿', leader: '子线', hook: '钩', float: '漂', depth: '钓层' };
  const find = (id) => document.getElementById(id);

  function setText(element, value) {
    const text = String(value);
    if (element.textContent !== text) element.textContent = text;
  }

  function setValue(element, value) {
    const text = String(value);
    if (element.value !== text) element.value = text;
  }

  function setPressed(element, pressed) {
    const value = String(pressed);
    if (element.getAttribute('aria-pressed') !== value) element.setAttribute('aria-pressed', value);
  }

  function setDisabled(element, disabled) {
    if (element.disabled !== disabled) element.disabled = disabled;
  }

  function readPreference(key) {
    try {
      const data = JSON.parse(window.localStorage.getItem(key));
      return data && typeof data === 'object' ? data : {};
    } catch {
      return {};
    }
  }

  function writePreference(key, data) {
    try {
      window.localStorage.setItem(key, JSON.stringify(data));
    } catch {
      // Opening a local file can restrict storage. The current session remains usable.
    }
  }

  function createPreset(preset) {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = preset.id;
    button.textContent = preset.name;
    button.title = preset.description;
    button.setAttribute('aria-pressed', 'false');
    return button;
  }

  function makeRigField(slot, labelText) {
    const row = document.createElement('label');
    row.className = 'field-row';
    const label = document.createElement('span');
    label.textContent = labelText;
    const select = document.createElement('select');
    select.id = `rig-${slot}`;
    for (const part of Object.values(tackle.CATALOG[slot])) {
      const option = document.createElement('option');
      option.value = part.id;
      option.textContent = part.name;
      select.append(option);
    }
    row.append(label, select);
    return { row, select };
  }

  class FieldPanel {
    constructor(simulation, { canvas, input, notify }) {
      this.simulation = simulation;
      this.canvas = canvas;
      this.input = input;
      this.notify = notify;
      this.activePanel = 'water';
      this.activeSlot = 'rod';
      this.tabs = Array.from(document.querySelectorAll('.field-tabs [data-panel]'));
      this.panels = Object.fromEntries(this.tabs.map((tab) => [tab.dataset.panel, find(tab.getAttribute('aria-controls'))]));
      this.controls = {
        bait: find('bait-select'), baitDetail: find('bait-detail'), mix: find('mix-ratio'), mixValue: find('mix-value'),
        mixRow: find('mix-row'), rigDetail: find('rig-detail'), strength: find('strength-rank'), endurance: find('endurance-rank'),
        training: find('training-select'), trainingDetail: find('training-detail'), rest: find('rest-button'),
        restLabel: find('rest-label'), restKey: find('rest-key'), sensitivity: find('sensitivity'),
        sensitivityValue: find('sensitivity-value'), invertY: find('invert-y'), toggleBrace: find('toggle-brace'),
      };
      this.selects = {};
      const fields = find('rig-fields');
      for (const [slot, label] of Object.entries(slots)) {
        const { row, select } = makeRigField(slot, label);
        const inspectPart = () => { this.activeSlot = slot; this.updateRig(); };
        select.addEventListener('focus', inspectPart);
        select.addEventListener('change', () => {
          this.activeSlot = slot;
          this.applyRig({ ...this.simulation.state.rig.setup, [slot]: select.value });
        });
        fields.append(row);
        this.selects[slot] = select;
      }

      const presetContainer = find('presets');
      this.presets = Object.fromEntries(Object.values(tackle.PRESETS).map((preset) => {
        const button = createPreset(preset);
        button.addEventListener('click', () => this.applyRig(preset.setup, preset.id === 'light' ? BAITS.dough : BAITS.corn));
        presetContainer.append(button);
        return [preset.id, button];
      }));

      for (const tab of this.tabs) {
        tab.addEventListener('click', () => this.show(tab.dataset.panel));
      }
      this.bindOptions();
      this.update();
    }

    bindOptions() {
      const ui = this.controls;
      const selectBait = () => {
        const bait = ui.bait.value === 'mix' ? mixBait(ui.mix.valueAsNumber / 100) : BAITS[ui.bait.value];
        this.applyRig(this.simulation.state.rig.setup, bait);
      };
      ui.bait.addEventListener('change', selectBait);
      ui.mix.addEventListener('input', selectBait);
      ui.training.addEventListener('change', () => {
        if (!this.simulation.setTraining(ui.training.value)) this.notify('收竿后可改本竿目标。');
        this.update();
      });
      ui.rest.addEventListener('click', () => {
        if (!this.simulation.rest()) this.notify('回到干岸并卸下竿上负荷后可以坐歇。');
        this.canvas.focus({ preventScroll: true });
        this.updateAngler();
      });

      const saved = readPreference(controlsKey);
      if (Number.isFinite(saved.sensitivity)) {
        ui.sensitivity.value = Math.max(0.4, Math.min(2, saved.sensitivity));
      }
      ui.invertY.checked = saved.invertY === true;
      ui.toggleBrace.checked = saved.toggleBrace === true;
      this.applyInputs(false);
      ui.sensitivity.addEventListener('input', () => this.applyInputs(false));
      ui.sensitivity.addEventListener('change', () => this.applyInputs());
      ui.invertY.addEventListener('change', () => this.applyInputs());
      ui.toggleBrace.addEventListener('change', () => this.applyInputs());
    }

    applyInputs(persist = true) {
      const ui = this.controls;
      const options = { sensitivity: ui.sensitivity.valueAsNumber, invertY: ui.invertY.checked, toggleBrace: ui.toggleBrace.checked };
      this.input.setOptions(options);
      setText(ui.sensitivityValue, options.sensitivity.toFixed(1));
      if (persist) writePreference(controlsKey, options);
    }

    applyRig(setup, bait = this.simulation.state.bait) {
      if (!this.simulation.setRig(setup, bait)) this.notify('先收竿，再调整钓组。');
      this.updateRig();
    }

    show(panel) {
      if (!this.panels[panel] || panel === this.activePanel) return;
      this.activePanel = panel;
      for (const tab of this.tabs) {
        const active = tab.dataset.panel === panel;
        setPressed(tab, active);
        this.panels[tab.dataset.panel].hidden = !active;
      }
      this.update();
    }

    updateRig() {
      const ui = this.controls;
      const { rig, bait, phase, baitRemaining } = this.simulation.state;
      const locked = phase !== 'ready';
      for (const [slot, select] of Object.entries(this.selects)) {
        setValue(select, rig.setup[slot]);
        setDisabled(select, locked);
      }
      for (const [id, button] of Object.entries(this.presets)) {
        const preset = tackle.PRESETS[id];
        const baitId = id === 'light' ? 'dough' : 'corn';
        const matches = bait.id === baitId && Object.entries(preset.setup).every(([slot, part]) => rig.setup[slot] === part);
        setPressed(button, matches);
        setDisabled(button, locked);
      }

      const weak = tackle.weakPoint(rig);
      const retrieve = this.input.device === 'gamepad' ? 'B' : 'Q';
      const detail = locked ? `本竿线长固定。按 ${retrieve} 收竿后可调整。` : rig[this.activeSlot].description;
      setText(ui.rigDetail, `${detail} 无磨损时先达到负荷上限的是${weak.name}。`);
      setValue(ui.bait, bait.id);
      setDisabled(ui.bait, locked);
      setDisabled(ui.mix, locked);
      const hideMix = bait.id !== 'mix';
      if (ui.mixRow.hidden !== hideMix) ui.mixRow.hidden = hideMix;
      if (!hideMix) setValue(ui.mix, Math.round(bait.cornFraction * 100));
      setText(ui.mixValue, `${ui.mix.value}%`);

      const grain = bait.grain > 0.55 ? '粗颗粒' : bait.grain > 0.30 ? '中颗粒' : '细颗粒';
      const water = bait.id === 'corn' ? '适合找底' : bait.id === 'dough' ? '可试草边轻口' : '玉米比例改变颗粒与持饵';
      const remaining = locked ? `，约余 ${Math.round(baitRemaining * 100)}%` : '';
      setText(ui.baitDetail, `${grain} · ${water}。静置持饵约 ${Math.round(bait.life)} 秒${remaining}。`);
    }

    updateAngler() {
      const ui = this.controls;
      const { profile, state } = this.simulation;
      const { player, phase } = state;
      const { track, effort } = player.training;
      setText(ui.strength, `${profile.strength} 级`);
      setText(ui.endurance, player.staminaMax);
      setValue(ui.training, track);
      setDisabled(ui.training, phase !== 'ready');
      if (track === 'none') {
        setText(ui.trainingDetail, '稳姿抗拉练力量，持续控竿练耐力。抄鱼后计入有效负荷。');
      } else if (profile[track] >= angler.maximumRank) {
        setText(ui.trainingDetail, '这项能力已练到当前上限。');
      } else {
        const goal = angler.goal(profile, track).toFixed(1);
        const progress = profile[`${track}Effort`].toFixed(1);
        const pending = effort > 0 ? `，本竿待结算 ${effort.toFixed(1)}` : '';
        setText(ui.trainingDetail, `有效负荷 ${progress} / ${goal}${pending}。`);
      }
      const canRest = !player.wet && (phase === 'ready' || phase === 'waiting');
      setDisabled(ui.rest, !player.resting && !canRest);
      setPressed(ui.rest, player.resting);
      setText(ui.restLabel, player.resting ? '起身' : '坐歇');
      setText(ui.restKey, this.input.device === 'gamepad' ? 'RB' : 'C');
    }

    update() {
      if (this.activePanel === 'rig') this.updateRig();
      if (this.activePanel === 'angler') this.updateAngler();
    }
  }

  globalThis.FishingField = { FieldPanel };
})();
