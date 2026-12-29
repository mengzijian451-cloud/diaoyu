(() => {
  'use strict';

  const pageTitles = {
    gear: ['预装钓组', '组装鱼竿、鱼线与鱼钩'],
    bait: ['调饵备料', '调好的饵先放进饵盒'],
    profile: ['钓手档案', 'ANGLER PROFILE'],
    settings: ['设置', 'SETTINGS'],
  };
  const slots = { rod: '鱼竿', leader: '子线', hook: '鱼钩', reel: '渔轮', float: '浮漂', depth: '钓层', mainLine: '主线' };
  const rigArt = { rod: [473, 290], leader: [473, 584], hook: [473, 883], reel: [473, 1173] };
  const raw = [
    { id: 'corn', name: '玉米', note: '甜香', color: '#c9a653', crop: [224, 378, 309, 205], sweet: .84, bind: .22, cloud: .30, grain: .74 },
    { id: 'flour', name: '面粉', note: '黏合', color: '#aeab81', crop: [620, 379, 275, 198], sweet: .07, bind: .96, cloud: .25, grain: .14 },
    { id: 'loach', name: '泥鳅', note: '腥浓', color: '#7d6941', crop: [962, 378, 318, 195], fishy: 1, bind: .36, cloud: .35, grain: .66 },
    { id: 'worm', name: '蚯蚓', note: '腥', color: '#994d37', crop: [226, 826, 298, 202], fishy: .92, bind: .31, cloud: .59, grain: .47 },
    { id: 'sugar', name: '白糖', note: '增甜', color: '#c2bba1', crop: [624, 822, 258, 209], sweet: 1, bind: .37, cloud: .79, grain: .11 },
    { id: 'flakes', name: '雪花粉', note: '雾化', color: '#aab5a7', crop: [973, 831, 302, 200], bind: .15, cloud: 1, grain: .21 },
  ];
  const recipeDefaults = [
    { name: '玉米面团', values: { corn: 60, flour: 40 }, water: 10 },
    { name: '腥香底窝', values: { corn: 45, flour: 20, loach: 25, flakes: 10 }, water: 15 },
  ];
  const storedRecipes = 'diaotu.recipes.v1';
  const storedControls = 'chiban.controls.v1';
  const terminal = new Set(['caught', 'lost', 'fallen']);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const amount = (number, fallback = 0) => Number.isFinite(number) ? number : fallback;

  function load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }

  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch { /* The current session remains usable without storage. */ }
  }

  function element(tag, className, label) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (label !== undefined) node.textContent = label;
    return node;
  }

  function setText(node, next) {
    const content = String(next);
    if (node && node.textContent !== content) node.textContent = content;
  }

  function button(label, callback, kind = '') {
    const node = element('button', `wb-button${kind ? ` wb-${kind}` : ''}`, label);
    node.type = 'button';
    node.addEventListener('click', callback);
    return node;
  }

  // The supplied artwork is framed around the illustration region. UI text stays live HTML.
  function art(number, x, y, width, height, label = '') {
    const originalWidth = number === 7 ? 1536 : 2720;
    const crop = element('div', 'wb-art');
    crop.style.aspectRatio = `${width} / ${height}`;
    const picture = element('img');
    picture.src = `docs/${number}.jpg`;
    picture.alt = label;
    picture.draggable = false;
    picture.style.setProperty('--art-w', `${originalWidth / width * 100}%`);
    picture.style.setProperty('--art-x', `${-x / width * 100}%`);
    picture.style.setProperty('--art-y', `${-y / height * 100}%`);
    crop.append(picture);
    return crop;
  }

  function metric(label, tone = '') {
    const wrapper = element('div', `wb-meter-row ${tone}`);
    const title = element('span', '', label);
    const meter = element('progress');
    meter.max = 100;
    meter.value = 0;
    meter.setAttribute('aria-label', label);
    const readout = element('output');
    wrapper.append(title, meter, readout);
    return { wrapper, meter, readout };
  }

  function fillMetric(record, ratio, label) {
    const percent = clamp(Math.round(ratio * 100), 0, 100);
    if (record.meter.value !== percent) record.meter.value = percent;
    setText(record.readout, label ?? `${percent}%`);
  }

  function validRecipes(saved) {
    return Array.isArray(saved) ? saved.filter(item => item?.name && item.values && Number.isFinite(item.water)).slice(0, 12) : [];
  }

  function savedLoadouts(career) {
    return Array.isArray(career?.rigLoadouts) ? career.rigLoadouts.filter(entry =>
      typeof entry?.name === 'string' && entry.name.trim() && entry.setup && typeof entry.setup === 'object').slice(0, 6) : [];
  }

  function savedBaits(career, previousBait) {
    const valid = bait => bait?.id === 'mix' && typeof bait.name === 'string' && bait.name.trim() &&
      Number.isFinite(bait.grain) && Number.isFinite(bait.life) && bait.life > 0 && Number.isFinite(bait.scent) && bait.scent > 0;
    const stored = Array.isArray(career?.preparedBaits) ? career.preparedBaits.filter(valid).slice(0, 7) : [];
    if (valid(previousBait) && !stored.some(bait => bait.name === previousBait.name)) {
      return [previousBait, ...stored].slice(0, 7);
    }
    return stored;
  }

  function preparedBaits(career, previousBait) {
    return [...Object.values(globalThis.FishingEcology.BAITS), ...savedBaits(career, previousBait)];
  }

  function sameSetup(left, right) {
    const tackle = globalThis.FishingTackle;
    const canonical = tackle.buildRig(left).setup;
    return Object.entries(tackle.buildRig(right).setup).every(([slot, id]) => canonical[slot] === id);
  }

  function canPrepare(sim) {
    return sim?.state.phase === 'ready' && (!sim.requireSetup || !sim.state.player.equipped);
  }

  function recipeTraits(values, water) {
    const total = raw.reduce((sum, part) => sum + amount(values[part.id]), 0);
    if (!total) return null;
    const shares = Object.fromEntries(raw.map(part => [part.id, amount(values[part.id]) / total]));
    const attribute = (name) => raw.reduce((sum, part) => sum + shares[part.id] * (part[name] ?? 0), 0);
    const humidity = water / 100;
    return {
      shares,
      sweet: attribute('sweet'), fishy: attribute('fishy'),
      cloud: clamp(attribute('cloud') + humidity * .85, 0, 1),
      bind: clamp(attribute('bind') + Math.min(.15, humidity) - Math.max(0, humidity - .18) * 1.9, 0, 1),
      grain: attribute('grain'),
    };
  }

  class Workbench {
    constructor(host, { getSimulation, onClose = () => {}, notify = () => {}, onSave = () => {},
      getCareer = () => ({}), train, spend, getInput = () => null } = {}) {
      this.host = host;
      this.getSimulation = getSimulation;
      this.onClose = onClose;
      this.notify = notify;
      this.onSave = onSave;
      this.getCareer = getCareer;
      this.train = train;
      this.spend = spend;
      this.getInput = getInput;
      this.recipes = [...recipeDefaults, ...validRecipes(load(storedRecipes, []))];
      const preferences = load(storedControls, {}) || {};
      this.options = {
        sensitivity: clamp(amount(preferences.sensitivity, 1), .4, 2.2),
        invertY: preferences.invertY === true, toggleBrace: preferences.toggleBrace === true,
      };
      this.page = null;
      this.host.classList.add('wb-host');
      this.host.addEventListener('keydown', event => {
        if (this.page && event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          this.close();
        }
      });
      this.syncInput();
    }

    syncInput() {
      const input = this.getInput();
      if (input && input !== this.boundInput) {
        input.setOptions(this.options);
        this.boundInput = input;
      }
    }

    open(page) {
      if (!Object.hasOwn(pageTitles, page)) return;
      this.page = page;
      this.host.hidden = false;
      const shell = element('div', `wb-shell wb-page-${page}`);
      const header = element('header', 'wb-heading');
      const back = button('‹ 返回', () => this.close(), 'back');
      const title = element('div', 'wb-title');
      title.append(element('h1', '', pageTitles[page][0]), element('p', '', pageTitles[page][1]));
      const wallet = element('output', 'wb-wallet');
      header.append(back, title, wallet);
      const content = element('div', 'wb-content');
      shell.append(header, content);
      this.host.replaceChildren(shell);
      this.view = { content, wallet };
      if (page === 'gear') this.buildGear();
      else if (page === 'bait') this.buildBait();
      else if (page === 'profile') this.buildProfile();
      else this.buildSettings();
      this.update();
      this.host.scrollTop = 0;
      back.focus({ preventScroll: true });
    }

    close(returnToPrevious = true) {
      if (!this.page) return;
      const current = this.page;
      this.page = null;
      this.host.hidden = true;
      if (returnToPrevious) this.onClose(current);
    }

    report(text) {
      setText(this.view?.notice, text);
      this.notify(text);
    }

    simulationForRig() {
      const sim = this.getSimulation();
      if (terminal.has(sim?.state.phase)) {
        sim.reset(sim.state.scenario, { keepPosition: sim.state.phase !== 'fallen' });
      }
      return canPrepare(sim) ? sim : null;
    }

    footer(left, right) {
      const footer = element('footer', 'wb-footer');
      const notice = element('p', 'wb-notice');
      notice.setAttribute('role', 'status');
      if (left) footer.append(left);
      footer.append(notice);
      if (right) footer.append(right);
      this.view.content.append(footer);
      this.view.notice = notice;
    }

    buildGear() {
      const sim = this.getSimulation();
      if (!sim) return;
      const catalog = globalThis.FishingTackle.CATALOG;
      this.gearDraft = { ...sim.state.rig.setup };
      this.gearBait = sim.state.bait;
      const layout = element('div', 'wb-gear-grid');
      const hero = element('div', 'wb-rod-hero');
      hero.append(art(7, 65, 211, 339, 1245, '实物竿身细节'));
      const equipment = element('section', 'wb-gear-list');
      const gearStats = element('section', 'wb-panel wb-diagnostic');
      gearStats.append(element('h2', '', '相性校验'));
      this.view.gearStats = gearStats;
      const gearMessages = element('div', 'wb-check-list');
      gearStats.append(gearMessages);
      this.view.gearMessages = gearMessages;
      this.view.gearRows = [];

      const kit = element('section', 'wb-kit');
      kit.append(element('h2', '', '装备包'));
      const kitSelect = element('select', 'wb-ready-select');
      kitSelect.setAttribute('aria-label', '已预装的钓组');
      kitSelect.addEventListener('change', () => {
        const selected = this.view.loadouts[Number(kitSelect.value)];
        if (!selected || kitSelect.value === '') return;
        this.gearDraft = { ...globalThis.FishingTackle.buildRig(selected.setup).setup };
        this.view.kitName.value = selected.name;
        this.refreshGear();
        this.report(`已调入「${selected.name}」，按「装配并备好」后带到钓位。`);
      });
      const kitName = element('input', 'wb-ready-input');
      kitName.type = 'text';
      kitName.maxLength = 18;
      kitName.placeholder = '给这套钓组起个名字';
      kitName.setAttribute('aria-label', '钓组名称');
      const activeKit = element('output', 'wb-kit-status');
      kit.append(kitSelect, kitName, activeKit);
      gearStats.append(kit);
      Object.assign(this.view, { kitSelect, kitName, activeKit });
      this.refreshLoadouts(true);

      const order = ['rod', 'mainLine', 'leader', 'hook', 'reel', 'float', 'depth'];
      for (const slot of order.filter(key => catalog[key] && this.gearDraft[key] !== undefined)) {
        const label = element('label', 'wb-part');
        const mark = rigArt[slot] ? art(7, ...rigArt[slot], 170, 170) : element('span', 'wb-part-symbol', slot === 'float' ? '│' : '≈');
        const body = element('div', 'wb-part-copy');
        const title = element('strong', 'wb-part-label', slots[slot]);
        const select = element('select', 'wb-slot-select');
        select.setAttribute('aria-label', slots[slot]);
        for (const [id, part] of Object.entries(catalog[slot])) {
          const option = element('option', '', part.name);
          option.value = id;
          select.append(option);
        }
        select.value = this.gearDraft[slot];
        const hint = element('small', 'wb-part-note');
        body.append(title, select, hint);
        label.append(mark, body);
        equipment.append(label);
        this.view.gearRows.push({ slot, select, hint });
        select.addEventListener('change', () => {
          this.gearDraft[slot] = select.value;
          this.refreshGear();
        });
      }

      if (!this.view.gearRows.some(row => row.slot === 'reel')) {
        const fixed = element('div', 'wb-part wb-fixed-line');
        fixed.append(art(7, ...rigArt.reel, 170, 170), element('div', 'wb-fixed-copy'));
        fixed.lastChild.append(element('strong', '', '固定线手竿'), element('small', '', '作钓线长随竿长确定'));
        equipment.append(fixed);
      }

      layout.append(hero, equipment, gearStats);
      this.view.content.append(layout);
      const presetButtons = element('div', 'wb-inline-group');
      presetButtons.setAttribute('aria-label', '方案预设');
      for (const preset of Object.values(globalThis.FishingTackle.PRESETS)) {
        presetButtons.append(button(preset.name, () => {
          this.gearDraft = { ...globalThis.FishingTackle.buildRig(preset.setup).setup };
          this.view.kitName.value = preset.name;
          this.view.kitSelect.value = '';
          this.refreshGear();
          setText(this.view.notice, preset.description);
        }));
      }
      const actions = element('div', 'wb-inline-group');
      actions.append(button('调饵备料', () => this.open('bait')));
      const commit = button('装配并备好', () => this.prepareKit(), 'primary');
      actions.append(commit);
      this.view.commitGear = commit;
      this.footer(presetButtons, actions);
      this.refreshGear();
    }

    refreshLoadouts(setName = false) {
      const career = this.getCareer();
      const rig = this.getSimulation().state.rig;
      const loadouts = savedLoadouts(career);
      const active = loadouts.findIndex(item => item.name === career?.selectedLoadout && sameSetup(item.setup, rig.setup));
      this.view.loadouts = loadouts;
      this.view.kitSelect.replaceChildren(element('option', '', loadouts.length ? '调入一套已预装钓组' : '这里会保存已预装的钓组'));
      this.view.kitSelect.firstChild.value = '';
      for (const [index, kit] of loadouts.entries()) {
        const option = element('option', '', kit.name);
        option.value = String(index);
        this.view.kitSelect.append(option);
      }
      this.view.kitSelect.value = active < 0 ? '' : String(active);
      this.view.kitSelect.disabled = !loadouts.length;
      if (setName) this.view.kitName.value = active < 0 ? '' : loadouts[active].name;
      setText(this.view.activeKit, active < 0 ? `当前备好 ${rig.rod.name} · ${rig.hook.name}` : `本次携带「${loadouts[active].name}」`);
    }

    prepareKit() {
      const sim = this.simulationForRig();
      if (!sim) return this.report('先将鱼线收回，再收起鱼竿。');
      const career = this.getCareer();
      const kits = savedLoadouts(career);
      const matching = kits.find(item => sameSetup(item.setup, this.gearDraft));
      const name = this.view.kitName.value.trim() || matching?.name || '常用钓组';
      const replacing = kits.some(item => item.name === name);
      if (!replacing && kits.length >= 6) return this.report('装备包有六套了。调入已有方案后，可用原名称覆盖。');
      if (!sim.setRig(this.gearDraft, this.gearBait)) return this.report('当前无法装配这套钓组。');
      if (career) {
        career.rigLoadouts = [{ name, setup: { ...sim.rig.setup } }, ...kits.filter(item => item.name !== name)];
        career.selectedLoadout = name;
      }
      this.onSave();
      this.refreshLoadouts(true);
      this.report(`「${name}」已装配。到钓位再取竿。`);
    }

    refreshGear() {
      const tackle = globalThis.FishingTackle;
      const rig = tackle.buildRig(this.gearDraft);
      const weak = tackle.weakPoint(rig);
      const scale = tackle.NEWTONS_PER_LOAD ?? globalThis.FishingAngler?.adult?.forceUnitN;
      const force = factor => Math.round(factor * scale) + ' N（约 ' + (factor * scale / 9.80665).toFixed(1) + ' 公斤力）';
      const baitFit = rig.hook.size === 1 ? this.gearBait.grain < .46 : rig.hook.size !== 3 || this.gearBait.grain > .30;
      const lineMode = rig.reel.capacity ? '渔轮出线' : `定长线 ${(rig.lineLength / tackle.UNITS_PER_METER).toFixed(1)} 米`;
      for (const { slot, select, hint } of this.view.gearRows) {
        if (select.value !== rig.setup[slot]) select.value = rig.setup[slot];
        setText(hint, rig[slot]?.description ?? '');
      }
      const checks = [
        { title: '钓组承载估算', copy: `${weak.name}最先达到上限${Number.isFinite(scale) ? ` · ${force(weak.limit)}` : ''}`,
          result: weak.id === 'leader' ? '注意' : '可用', warn: weak.id === 'leader' },
        { title: '钩型与饵料', copy: `${rig.hook.name} · ${this.gearBait.name}`, result: baitFit ? '匹配' : '需调整', warn: !baitFit },
        { title: '线长与水层', copy: `${lineMode} · ${rig.depth.name}`, result: '已配', warn: false },
      ];
      if (rig.reel?.capacity) {
        const limit = rig.reel.drag > weak.limit;
        const drag = Number.isFinite(scale) ? force(rig.reel.drag) : Math.round(rig.reel.drag * 100) + '%';
        checks.push({ title: '泄力与可放线长', copy: `初始泄力 ${drag} · 最多 ${(rig.reel.capacity / tackle.UNITS_PER_METER).toFixed(0)} 米`,
          result: limit ? '需卸力' : '可用', warn: limit });
      }
      const list = this.view.gearMessages;
      list.replaceChildren(...checks.map(check => {
        const row = element('div', `wb-check${check.warn ? ' wb-warn' : ''}`);
        const summary = element('div', 'wb-check-summary');
        summary.append(element('strong', '', check.title), element('small', '', check.copy));
        row.append(element('span', 'wb-check-mark', check.warn ? '!' : '✓'), summary, element('b', '', check.result));
        return row;
      }));
    }

    buildBait() {
      const sim = this.getSimulation();
      if (!sim) return;
      const current = sim.state.bait.recipe;
      this.mixDraft = { ...(current?.values ?? { corn: 60, loach: 30 }) };
      this.water = clamp(amount(current?.water, 10), 0, 45);
      const layout = element('div', 'wb-bait-grid');
      const material = element('section', 'wb-panel wb-library');
      material.append(element('h2', '', '原料库'));
      const materialCards = element('div', 'wb-materials');
      this.view.materials = [];
      for (const part of raw) {
        const card = element('article', 'wb-ingredient');
        const picture = art(8, ...part.crop);
        const add = button('＋', () => {
          this.mixDraft[part.id] = Math.min(100, amount(this.mixDraft[part.id]) + 10);
          this.refreshBait();
        }, 'material-add');
        add.setAttribute('aria-label', `增加${part.name}`);
        const name = element('h3', '', part.name);
        const role = element('small', '', part.note);
        const dial = element('input', 'wb-ingredient-range');
        dial.type = 'range';
        dial.min = 0;
        dial.max = 100;
        dial.step = 5;
        dial.setAttribute('aria-label', `${part.name}用量`);
        dial.addEventListener('input', () => {
          this.mixDraft[part.id] = dial.valueAsNumber;
          this.refreshBait();
        });
        const ratio = element('output', 'wb-ingredient-ratio');
        const scale = element('div', 'wb-ingredient-scale');
        scale.append(dial, ratio);
        card.append(picture, add, name, role, scale);
        materialCards.append(card);
        this.view.materials.push({ part, card, dial, ratio });
      }
      material.append(materialCards);
      const column = element('div', 'wb-bait-preview');
      const stock = element('section', 'wb-panel wb-bait-stock');
      stock.append(element('h2', '', '出钓饵盒'));
      const baitSelect = element('select', 'wb-ready-select');
      baitSelect.setAttribute('aria-label', '已备好的饵料');
      const carryButton = button('带上这款', () => this.chooseBait(), 'carry-bait');
      const baitStatus = element('output', 'wb-kit-status');
      const stockFields = element('div', 'wb-bait-fields');
      stockFields.append(baitSelect, carryButton);
      stock.append(stockFields, baitStatus);
      Object.assign(this.view, { baitSelect, carryButton, baitStatus });
      this.refreshBaitStock();
      const vessel = element('section', 'wb-panel wb-vessel');
      vessel.append(element('h2', '', '合成釜'));
      const bowl = element('div', 'wb-bowl');
      const batch = art(8, 1700, 237, 571, 465, '合成釜中的饵团');
      const leading = element('output', 'wb-component wb-component-left');
      const trailing = element('output', 'wb-component wb-component-right');
      bowl.append(leading, batch, trailing);
      const waterLabel = element('label', 'wb-water');
      const water = element('input');
      water.type = 'range';
      water.min = 0;
      water.max = 45;
      water.value = this.water;
      water.setAttribute('aria-label', '加水比例');
      water.addEventListener('input', () => { this.water = water.valueAsNumber; this.refreshBait(); });
      waterLabel.append(water, element('output'));
      vessel.append(bowl, waterLabel);
      const preview = element('section', 'wb-panel wb-mix-stats');
      const flavorTitle = element('h2', '', '成品预览');
      const chart = element('div', 'wb-flavors');
      this.view.flavors = Object.fromEntries([
        ['sweet', '甜香', ''], ['fishy', '腥味', 'wb-gold'], ['cloud', '雾化', ''], ['bind', '黏性', 'wb-gold'],
      ].map(([id, label, tone]) => {
        const track = metric(label, tone);
        chart.append(track.wrapper);
        return [id, track];
      }));
      const target = element('p', 'wb-fish-target');
      preview.append(flavorTitle, chart, target);

      const records = element('section', 'wb-panel wb-records');
      records.append(element('h2', '', '配方记录'));
      const saved = element('div', 'wb-recipe-list');
      const recipeName = element('input', 'wb-recipe-name');
      recipeName.placeholder = '为配方命名';
      recipeName.setAttribute('aria-label', '配方名称');
      recipeName.maxLength = 16;
      recipeName.value = current?.name ?? '';
      records.append(saved, recipeName);
      column.append(vessel, preview, records);
      layout.append(stock, material, column);
      this.view.content.append(layout);
      Object.assign(this.view, { bowl, leading, trailing, waterValue: waterLabel.lastChild, water, target, saved, recipeName });
      const compose = button('开始合成', () => this.mixCurrent(), 'primary');
      const actions = element('div', 'wb-inline-group');
      actions.append(button('装备搭配', () => this.open('gear')), button('保存配方', () => this.saveRecipe(), 'gold-action'));
      this.footer(compose, actions);
      this.view.compose = compose;
      this.refreshRecipes();
      this.refreshBait();
    }

    refreshRecipes() {
      const visible = this.recipes.length > 6 ? [...this.recipes.slice(0, 2), ...this.recipes.slice(-4)] : this.recipes;
      this.view.saved.replaceChildren(...visible.map(recipe => {
        const selection = button(recipe.name, () => {
          this.mixDraft = { ...recipe.values };
          this.water = recipe.water;
          this.view.water.value = this.water;
          this.view.recipeName.value = recipe.name;
          this.refreshBait();
          setText(this.view.notice, `已调入「${recipe.name}」。`);
        }, 'recipe');
        selection.setAttribute('aria-label', recipe.name);
        return selection;
      }));
    }

    refreshBaitStock() {
      const sim = this.getSimulation();
      const current = sim.state.bait;
      const options = preparedBaits(this.getCareer(), current);
      this.view.readyBaits = options;
      const selected = options.findIndex(bait => bait.id === current.id && bait.name === current.name);
      this.view.baitSelect.replaceChildren(...options.map((bait, index) => {
        const item = element('option', '', bait.name + (bait.id === 'mix' ? ' · 已调' : ' · 成品'));
        item.value = String(index);
        return item;
      }));
      this.view.baitSelect.value = String(Math.max(0, selected));
      setText(this.view.baitStatus, `本次带「${current.name}」· 到钓位再挂饵`);
    }

    chooseBait() {
      const bait = this.view.readyBaits[Number(this.view.baitSelect.value)];
      const sim = this.simulationForRig();
      if (!sim || !bait) return this.report('先将鱼线收回，再收起鱼竿。');
      const career = this.getCareer();
      const boxed = savedBaits(career, sim.state.bait);
      if (!sim.setRig(sim.state.rig.setup, bait)) return this.report('当前无法更换饵料。');
      if (career && boxed.length) career.preparedBaits = boxed;
      this.onSave();
      this.refreshBaitStock();
      this.report(`饵盒已备「${bait.name}」。到钓位再挂饵。`);
    }

    refreshBait() {
      const traits = recipeTraits(this.mixDraft, this.water);
      for (const { part, card, dial, ratio } of this.view.materials) {
        const value = amount(this.mixDraft[part.id]);
        if (dial.valueAsNumber !== value) dial.value = value;
        card.classList.toggle('wb-selected', value > 0);
        setText(ratio, `${Math.round((traits?.shares[part.id] ?? 0) * (100 - this.water))}%`);
      }
      const byAmount = raw.filter(part => amount(this.mixDraft[part.id]) > 0)
        .sort((a, b) => this.mixDraft[b.id] - this.mixDraft[a.id]);
      const label = part => part ? `${part.name} ${Math.round(traits.shares[part.id] * (100 - this.water))}%` : '—';
      setText(this.view.leading, label(byAmount[0]));
      setText(this.view.trailing, label(byAmount[1]));
      setText(this.view.waterValue, `水 ${this.water}%`);
      this.view.bowl.style.setProperty('--mix-tone', byAmount[0]?.color ?? '#789a87');
      this.view.bowl.classList.toggle('wb-empty-bowl', !traits);
      for (const [id, record] of Object.entries(this.view.flavors)) fillMetric(record, traits?.[id] ?? 0);
      const fish = !traits ? '先选择原料。' : traits.fishy >= .39 ? '适钓鱼种：鳜鱼 / 海鲈' : traits.sweet >= .33 ? '适钓鱼种：鲤鱼 / 草鱼' : '适钓鱼种：鲫鱼 / 马口';
      setText(this.view.target, fish);
      const cost = this.recipeCost();
      setText(this.view.compose, cost ? `开始合成 · ${cost} 金币` : '开始合成');
      this.view.compose.disabled = !traits || (!canPrepare(this.getSimulation()) && !terminal.has(this.getSimulation()?.state.phase));
    }

    currentRecipe() {
      const traits = recipeTraits(this.mixDraft, this.water);
      if (!traits) return null;
      const name = this.view.recipeName.value.trim() || '自制混合饵';
      const recipe = { name, values: { ...this.mixDraft }, water: this.water };
      return { traits, recipe };
    }

    mixCurrent() {
      const selection = this.currentRecipe();
      if (!selection) return this.report('至少选一种原料。');
      const sim = this.simulationForRig();
      if (!sim) return this.report('先将鱼线收回，再收起鱼竿。');
      const { recipe, traits } = selection;
      const animalFraction = traits.shares.loach + traits.shares.worm;
      const bait = {
        id: 'mix', name: recipe.name, recipe,
        flavor: traits.fishy > traits.sweet ? 'fishy' : traits.sweet > .27 ? 'sweet' : 'natural',
        animalFraction, cornFraction: traits.shares.corn,
        grain: traits.grain, sweetness: traits.sweet, atomization: traits.cloud, binding: traits.bind,
        scent: .72 + traits.cloud * .48 + traits.fishy * .35 + traits.sweet * .18,
        life: Math.round(clamp(28 + traits.bind * 64 - traits.cloud * 15, 13, 95)),
      };
      const cost = this.recipeCost();
      const career = this.getCareer();
      if (cost && career.coins < cost) return this.report('金币不足，无法合成这份饵料。');
      const previous = sim.state.bait;
      if (!sim.setRig(sim.state.rig.setup, bait)) return this.report('当前无法更换饵料。');
      if (cost && !this.spend(cost)) {
        sim.setRig(sim.state.rig.setup, previous);
        return this.report('金币不足，无法合成这份饵料。');
      }
      if (career) {
        career.preparedBaits = [bait, ...savedBaits(career, previous).filter(item => item.name !== bait.name)].slice(0, 7);
      }
      this.onSave();
      this.refreshBaitStock();
      this.report(`「${bait.name}」已合成并备在饵盒，挂钩后水中约能维持 ${bait.life} 秒。`);
      this.update();
    }

    recipeCost() {
      if (typeof this.spend !== 'function' || !Number.isFinite(this.getCareer()?.coins)) return 0;
      return 4 + Math.max(0, raw.filter(part => amount(this.mixDraft[part.id]) > 0).length - 1) * 2;
    }

    saveRecipe() {
      const selection = this.currentRecipe();
      if (!selection) return this.report('至少选一种原料。');
      if (!this.view.recipeName.value.trim()) {
        this.view.recipeName.focus();
        return this.report('填写名称后可保存秘方。');
      }
      const { recipe } = selection;
      const custom = this.recipes.slice(recipeDefaults.length).filter(item => item.name !== recipe.name);
      this.recipes = [...recipeDefaults, ...custom.slice(-11), recipe];
      save(storedRecipes, this.recipes.slice(recipeDefaults.length));
      this.onSave();
      this.refreshRecipes();
      this.report(`已保存「${recipe.name}」。`);
    }

    buildProfile() {
      const layout = element('div', 'wb-profile-grid');
      const portrait = element('section', 'wb-panel wb-portrait');
      const figure = art(12, 191, 346, 900, 780, '湖畔持竿的钓手');
      const badge = element('span', 'wb-portrait-badge');
      const bodyState = element('div', 'wb-body-state');
      const stamina = metric('当前体力');
      this.view.stamina = stamina;
      this.view.badge = badge;
      this.view.bodyMass = element('p', 'wb-kit-status');
      bodyState.append(stamina.wrapper, this.view.bodyMass);
      const rest = button('坐歇恢复', () => {
        const sim = this.getSimulation();
        if (!sim?.rest()) return this.report('收竿并回到岸上后可以休息。');
        this.onSave();
        this.update();
      });
      this.view.rest = rest;
      bodyState.append(rest);
      portrait.append(figure, badge, bodyState);
      const stats = element('div', 'wb-stat-list');
      this.view.stats = {};

      for (const [id, name] of [ ['strength', '力量'], ['endurance', '耐力'], ['skill', '控竿技术'], ['accuracy', '抛投精度'], ['knowledge', '鱼种知识'] ]) {
        const panel = element('section', 'wb-panel wb-stat');
        const header = element('div', 'wb-stat-head');
        const rank = element('span', 'wb-stat-rank');
        header.append(element('h2', '', name), rank);
        const track = metric(name);
        track.wrapper.classList.add('wb-stat-meter');
        panel.append(header, track.wrapper);
        this.view.stats[id] = { rank, track };
        if (id === 'strength' || id === 'endurance') {
          panel.append(button('＋', () => this.startTraining(id), 'train-plus'));
          panel.lastChild.setAttribute('aria-label', `训练${name}`);
        }
        stats.append(panel);
      }

      const training = element('section', 'wb-panel wb-training');
      training.append(element('h2', '', '训练项目'));
      this.view.trainingRows = {};
      for (const [id, sign, title, summary] of [
        ['strength', '◆', '握力训练', '力量 · 有效抗拉'],
        ['endurance', '➜', '耐力长跑', '耐力 · 持续控鱼'],
        ['skill', '◎', '控竿练习', '退进走位 · 张力控制'],
      ]) {
        const row = element('div', 'wb-training-row');
        const copy = element('div');
        copy.append(element('strong', '', title), element('small', '', summary));
        const start = button('训练', () => this.startTraining(id), 'training-action');
        row.append(element('span', 'wb-training-icon', sign), copy, start);
        training.append(row);
        this.view.trainingRows[id] = start;
      }
      stats.append(training);
      layout.append(portrait, stats);
      this.view.content.append(layout);
      this.footer(null, button('返回钓场', () => this.close(), 'primary'));
    }

    startTraining(track) {
      const sim = this.getSimulation();
      if (!sim) return;
      if (sim.state.phase !== 'ready') return this.report('收竿后可安排训练。');
      if (typeof this.train === 'function' && this.train(track)) {
        this.onSave();
        this.report('训练安排已更新。');
      } else if (track === 'skill') {
        this.report('完成渔获结算可获得训练点，用于提升控竿技术。');
      } else {
        if (sim.setTraining(track)) {
          this.onSave();
          this.report('已设定本竿训练目标。实战有效负荷在起鱼后结算。');
        }
      }
      this.update();
    }

    refreshProfile(sim, career) {
      const { profile } = sim;
      const { player } = sim.state;
      const maxRank = globalThis.FishingAngler.maximumRank;
      const level = amount(Number(career.level), 1);
      setText(this.view.badge, `钓手等级 ${level}`);
      const max = amount(player.staminaMax, 100);
      fillMetric(this.view.stamina, player.stamina / max, `${Math.round(player.stamina)} / ${max}`);
      this.view.bodyMass.hidden = !Number.isFinite(player.massKg);
      setText(this.view.bodyMass, `角色体重 ${player.massKg} kg · 支撑随脚下地面、姿势与体力变化`);
      setText(this.view.rest, player.resting ? '结束休息' : '坐歇恢复');
      this.view.rest.disabled = player.wet || !['ready', 'waiting'].includes(sim.state.phase);
      for (const key of ['strength', 'endurance']) {
        const rank = amount(profile[key]);
        const goal = globalThis.FishingAngler.goal(profile, key);
        const tick = amount(profile[key + 'Effort']);
        const stat = this.view.stats[key];
        setText(stat.rank, `Lv.${rank + 1}`);
        fillMetric(stat.track, rank >= maxRank ? 1 : tick / goal, rank >= maxRank ? '已到上限' : `${tick.toFixed(1)} / ${goal.toFixed(1)}`);
      }
      const caught = Array.isArray(career.catches) ? career.catches : Object.values(career.records ?? {});
      const distinct = new Set(caught.map(record => record?.species ?? record?.name).filter(Boolean)).size;
      const success = amount(career.catches, amount(career.totalCatches, caught.length));
      const casts = amount(career.casts, amount(career.successfulCasts, success));
      for (const [id, fallback] of [
        ['skill', success * 4], ['accuracy', casts * 3], ['knowledge', distinct * 8],
      ]) {
        const value = clamp(amount(career[id], fallback), 0, 100);
        const stat = this.view.stats[id];
        setText(stat.rank, `Lv.${Math.floor(value / 20) + 1}`);
        fillMetric(stat.track, value / 100, `${Math.round(value)} / 100`);
      }
      for (const [key, start] of Object.entries(this.view.trainingRows)) {
        const selected = key === 'skill' ? false : profile.track === key;
        setText(start, selected ? '已选' : '训练');
        start.disabled = sim.state.phase !== 'ready' || selected;
      }
    }

    buildSettings() {
      const panel = element('section', 'wb-panel wb-settings');
      panel.append(element('h2', '', '操作设置'));
      const sensitivity = element('input');
      sensitivity.type = 'range';
      sensitivity.min = .4;
      sensitivity.max = 2.2;
      sensitivity.step = .1;
      sensitivity.value = this.options.sensitivity;
      const row = element('label', 'wb-setting');
      const level = element('output', '', this.options.sensitivity.toFixed(1));
      row.append(element('span', '', '控竿与视角灵敏度'), sensitivity, level);
      panel.append(row);
      const toggles = Object.fromEntries([
        ['invertY', '反转上下控竿'], ['toggleBrace', '切换式原地硬顶'],
      ].map(([id, label]) => {
        const toggle = element('input');
        toggle.type = 'checkbox';
        toggle.checked = this.options[id];
        const line = element('label', 'wb-setting wb-toggle');
        line.append(element('span', '', label), toggle);
        panel.append(line);
        return [id, toggle];
      }));
      const apply = () => {
        this.options = { sensitivity: sensitivity.valueAsNumber, invertY: toggles.invertY.checked, toggleBrace: toggles.toggleBrace.checked };
        setText(level, this.options.sensitivity.toFixed(1));
        this.getInput()?.setOptions(this.options);
        save(storedControls, this.options);
        this.onSave();
      };
      sensitivity.addEventListener('input', apply);
      for (const toggle of Object.values(toggles)) toggle.addEventListener('change', apply);
      const guide = element('section', 'wb-panel wb-key-guide');
      guide.append(element('h2', '', '按键对照'));
      const touchGuide = element('section', 'wb-panel wb-touch-guide');
      touchGuide.append(element('h2', '', '触屏操作'));
      for (const [action, keys] of [
        ['走位', 'W A S D / 左摇杆'], ['转头', '鼠标 / 右摇杆'], ['控竿', '左键拖动 / RT＋右摇杆'],
        ['原地硬顶', '空格 / LT'], ['追视', 'Shift / LB'], ['取竿或换竿', 'E / X'], ['换备饵', 'R'],
        ['挂饵', 'H / 按下右摇杆'], ['抛竿与刺鱼', 'F / A'], ['抄网', '鼠标右击 / Y'],
        ['渔轮放线与收线', '滚轮前放、后收 / 方向键下放、上收'], ['结束本竿', 'Q / B'],
      ]) {
        const row = element('div', 'wb-key-row');
        row.append(element('span', '', action), element('kbd', '', keys));
        guide.append(row);
      }
      for (const [action, gesture] of [
        ['走位', '拖左下摇杆'], ['转头', '点「转头」再滑动右侧'], ['控竿', '点「控竿」再拖动右侧'],
        ['备钓', '左下取竿、换饵和挂饵'], ['放线与收线', '按住右侧「放线」或「收线」'],
        ['抛竿、提竿与抄网', '点右侧对应按钮'],
      ]) {
        const row = element('div', 'wb-key-row');
        row.append(element('span', '', action), element('kbd', '', gesture));
        touchGuide.append(row);
      }
      const layout = element('div', 'wb-settings-grid');
      layout.append(panel, guide, touchGuide);
      this.view.content.append(layout);
      const reset = button('恢复默认', () => {
        sensitivity.value = 1;
        toggles.invertY.checked = false;
        toggles.toggleBrace.checked = false;
        apply();
        this.report('已恢复默认操作。');
      });
      this.footer(reset, button('完成', () => this.close(), 'primary'));
    }

    update() {
      this.syncInput();
      if (!this.page) return;
      const sim = this.getSimulation();
      const career = this.getCareer() ?? {};
      if (this.page === 'profile') {
        setText(this.view.wallet, `训练点 ${amount(career.trainingPoints)}`);
        if (sim && this.view.stamina) this.refreshProfile(sim, career);
      } else {
        const coins = Number(career.coins);
        this.view.wallet.hidden = !Number.isFinite(coins);
        if (Number.isFinite(coins)) setText(this.view.wallet, `金币 ${Math.round(coins)}`);
      }
      if (this.page === 'gear' && this.view.commitGear) {
        this.view.commitGear.disabled = !canPrepare(sim) && !terminal.has(sim?.state.phase);
        if (this.view.commitGear.disabled) setText(this.view.notice, '先将鱼线收回，再收起鱼竿。');
      }
      if (this.page === 'bait' && this.view.carryButton) {
        this.view.carryButton.disabled = !canPrepare(sim) && !terminal.has(sim?.state.phase);
        if (this.view.carryButton.disabled) setText(this.view.notice, '先将鱼线收回，再收起鱼竿。');
      }
    }
  }

  globalThis.FishingWorkbench = { Workbench, preparedBaits, savedLoadouts };
})();
