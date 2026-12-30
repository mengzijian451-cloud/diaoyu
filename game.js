(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const { FishingWaters: waters, FishingCareer: profiles, FishingReadouts: readouts } = globalThis;
  const ecology = globalThis.FishingEcology;
  const tackle = globalThis.FishingTackle;
  const demoUI = globalThis.FishingPondDemoUI;
  const fieldHUD = globalThis.FishingFieldHUD;
  const fieldAudio = new globalThis.FishingPondAudio.SpatialAudio();
  const canvas = $('pond');
  const pauseDialog = $('field-pause');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const career = profiles.load();
  const pages = ['home', 'demo', 'maps', 'prepare', 'play', 'guide', 'debug', 'result', 'systems-root'];
  let screen = 'home';
  let selected = waters.catalog.find(entry => entry.id === career.map) ?? waters.catalog[1];
  let world, simulation, perspective, mapRenderer, camera;
  let view = 'first';
  let perspectiveDrawn = false;
  let workbenchReturn = 'home';
  let noticeTimer;
  let resultAt = null;
  let pendingCatch = null;
  let choiceLocked = false;
  let trace = [];
  let roundReview;
  let recording = true;
  let lastTrace = -1;
  let peak = 0;
  let shownRatio = -1;
  let startedFight = 0;
  let hudBrace = false;
  let auxiliary = {};
  let assistPanel = '';
  let lastPanelRefresh = 0;
  let visit = null;
  let demoChoice = 'shore';
  let demoSites;
  let castStyle = 'overhead';
  let fieldView = false;
  let fieldPaused = false;
  let fieldModalOpen = false;
  let pageDeparted = false;
  let accumulator = 0;
  let lastFrame;
  let renderTime;
  const demoReports = new Map();
  const isDemo = () => visit?.kind === 'comparison';
  const isTutorial = () => visit?.kind === 'tutorial';
  const guidedCast = () => isDemo() || isTutorial();
  const endVisitPage = () => isDemo() ? 'demo' : isTutorial() ? 'home' : 'play';
  const isSwimming = player => globalThis.FishingAngler.isSwimming(player);
  const obstacleNames = { rock: '岩礁', log: '倒木', reed: '芦苇' };
  const lineSections = { main: '主线', leader: '子线', knot: '线结' };
  const pondCondition = id => waters.pondConditions?.find(condition => condition.id === id) ?? waters.pondConditions?.[0];
  const pondDaypart = id => waters.pondDayparts.find(part => part.id === id) ?? waters.pondDayparts[0];

  function siteWeather(site) {
    if (site.id !== 'pond') return site;
    const weather = pondCondition(career.pondCondition);
    return { ...weather, temperature: weather.temperature + pondDaypart(career.pondDaypart).temperatureOffset };
  }

  const input = new globalThis.FishingInput.Input(canvas, {
    onAction: handleAction,
    getPhase: () => simulation?.state.phase,
    getView: () => screen === 'play' ? view : 'map',
    canInteract: canRunField,
    getAimOrigin: () => world.suggestedCast[simulation.state.scenario],
    screenToWorld: (u, v) => mapRenderer.screenToWorld(u, v),
    mouseSurface: $('play'),
    world: { width: 1200, height: 700 },
  });
  const touchControls = new globalThis.FishingTouchControls.TouchControls($('touch-controls'), {
    onAction: handleAction,
    options: () => input.options,
    onReveal: () => input.releasePointer(),
  });

  function text(element, value) {
    const next = String(value ?? '');
    if (element.textContent !== next) element.textContent = next;
  }

  function notify(message) {
    text($('toast'), message);
    $('toast').hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { $('toast').hidden = true; }, 2200);
  }

  function save() {
    const session = visit?.session.simulation ?? simulation;
    if (session) {
      if (!visit && session.state.phase === 'ready') profiles.applyServiceWear(career, session);
      career.profile = { ...session.profile };
      career.stamina = session.state.player.stamina;
      career.setup = { ...session.rig.setup };
      career.bait = { ...session.bait };
      career.drag = session.state.line.drag;
    }
    profiles.save(career);
  }

  function train(track) {
    if (!['ready','waiting'].includes(simulation.state.phase) || career.trainingPoints < 1) return false;
    const player = simulation.state.player;
    if (['strength','endurance'].includes(track)) {
      if (simulation.profile[track] >= globalThis.FishingAngler.maximumRank) return false;
      simulation.profile[track] += 1;
      player.strength = 1 + simulation.profile.strength * 0.06;
      player.staminaMax = 100 + simulation.profile.endurance * 6;
    } else {
      const stat = track === 'precision' ? 'accuracy' : track === 'species' ? 'knowledge' : 'skill';
      if (career[stat] >= 100) return false;
      career[stat] = Math.min(100, career[stat] + 5);
      if (stat === 'skill') simulation.skill = career.skill;
    }
    career.trainingPoints -= 1;
    player.stamina = Math.max(0, player.stamina - 7);
    save();
    return true;
  }

  function spend(amount) {
    if (!Number.isFinite(amount) || amount < 0 || career.coins < amount) return false;
    career.coins -= amount;
    save();
    return true;
  }

  function setCamera() {
    const { player, scenario } = simulation.state;
    simulation.centerAim();
    const target = world.suggestedCast[scenario];
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    const eye = globalThis.FishingFirstPerson.eyeHeight(world, player);
    camera = { yaw: Math.atan2(dy, dx), pitch: Math.atan2(-eye, Math.max(40, Math.hypot(dx,dy))) };
    perspectiveDrawn = false;
  }

  function startWorld(id, { drill = false, station } = {}) {
    const comparison = isDemo();
    const tutorial = isTutorial();
    const profile = simulation?.profile ?? career.profile;
    const stamina = simulation?.state.player.stamina ?? career.stamina;
    const naturalPond = id === 'pond' && !comparison && !tutorial && !drill;
    const condition = naturalPond ? pondCondition(career.pondCondition).id : 'clear';
    const daypart = naturalPond ? pondDaypart(career.pondDaypart).id : 'dawn';
    if (simulation && world.id === id && (world.condition?.id ?? 'clear') === condition
      && (world.daypart?.id ?? 'dawn') === daypart && !visit && !drill && simulation.state.mode === 'pond') {
      reset({ start: station });
      return;
    }
    if (!visit) simulation?.releaseFish();
    world = tutorial ? globalThis.FishingPondDemo.createTutorialWorld()
      : comparison ? globalThis.FishingPondDemo.createWorld() : waters.createWorld(id, { condition, daypart });
    input.world = world;
    const mode = tutorial ? 'tutorial' : comparison ? 'comparison' : drill ? 'drill' : 'pond';
    simulation = new globalThis.FishingSimulation.Simulation(world, {
      mode, requireSetup: true, profile: comparison || tutorial ? undefined : profile, skill: mode === 'pond' ? career.skill : 0,
    });
    const recommended = world.info.recommended;
    if (mode === 'pond') {
      const keepKit = !visit && career.setup;
      const setup = keepKit || recommended?.setup || simulation.rig.setup;
      const bait = (!visit && career.bait) || ecology.BAITS[recommended?.bait] || simulation.bait;
      simulation.setRig(setup, bait);
      const drag = keepKit && Number.isFinite(career.drag) ? career.drag : recommended?.drag;
      if (simulation.state.line.capacity && Number.isFinite(drag)) simulation.adjustDrag(drag - simulation.state.line.drag);
    }
    if (comparison || tutorial) {
      simulation.reset(comparison ? demoChoice : 'shore');
      castStyle = 'overhead';
      recording = true;
    } else {
      if (station) simulation.reset(station);
      simulation.state.player.stamina = Math.max(0, Math.min(stamina, simulation.state.player.staminaMax));
    }
    if (!visit) profiles.applyServiceWear(career, simulation);
    mapRenderer = new globalThis.FishingScene.Renderer(canvas, world);
    perspective = new globalThis.FishingFirstPerson.Renderer(canvas, world);
    view = 'first';
    resetTrace();
    input.aim = null;
    clearMotion();
    setCamera();
    if (!visit && !drill) career.map = id;
  }

  function resetTrace() {
    trace = [];
    roundReview = globalThis.FishingAfterAction.create();
    peak = 0;
    lastTrace = -1;
    startedFight = 0;
    resultAt = null;
    pendingCatch = null;
    choiceLocked = false;
  }

  function beginVisit(kind) {
    if (visit) endVisit();
    clearMotion();
    visit = { kind, session: { world, simulation, perspective, mapRenderer, camera, view,
      trace, roundReview, peak, lastTrace, recording, startedFight, resultAt, pendingCatch, choiceLocked } };
    startWorld(kind === 'survey' ? selected.id : 'pond', { drill: kind === 'drill' });
    route('play');
  }

  function endVisit() {
    clearMotion();
    ({ world, simulation, perspective, mapRenderer, camera, view, trace, roundReview, peak, lastTrace, recording,
      startedFight, resultAt, pendingCatch, choiceLocked } = visit.session);
    visit = null;
    input.world = world;
    input.aim = null;
    perspectiveDrawn = false;
  }

  function clearMotion() {
    input.releasePointer();
    input.clear();
    touchControls.clear();
    hudBrace = false;
    auxiliary = {};
    if (camera) Object.assign(camera, { strideYaw: null, tracking: false, manualPause: 0, lookSwing: null });
  }

  function canRunField() {
    return screen === 'play' && !fieldPaused && !fieldModalOpen && !pageDeparted && !document.hidden;
  }

  function resetFieldInput() {
    clearMotion();
    input.requireNeutral();
    accumulator = 0;
    lastFrame = undefined;
  }

  function syncFieldActivity() {
    const showPause = screen === 'play' && fieldPaused && !fieldModalOpen;
    $('play').dataset.paused = String(screen === 'play' && fieldPaused);
    if (showPause && !pauseDialog.open && !document.hidden && !pageDeparted) pauseDialog.showModal();
    if (!showPause && pauseDialog.open) pauseDialog.close();
    fieldAudio.setActive(canRunField());
  }

  function pauseField() {
    if (screen !== 'play') return;
    if (!fieldPaused) {
      fieldPaused = true;
      resetFieldInput();
    }
    syncFieldActivity();
  }

  function setFieldModalOpen(open) {
    fieldModalOpen = open;
    if (screen === 'play') resetFieldInput();
    syncFieldActivity();
  }

  function resumeField() {
    if (screen !== 'play' || !fieldPaused || fieldModalOpen || pageDeparted || document.hidden) return;
    fieldPaused = false;
    syncFieldActivity();
    canvas.focus({ preventScroll: true });
    resetFieldInput();
    input.resume();
    fieldAudio.unlock();
  }

  function reset({ keepPosition = false, start = simulation.state.scenario } = {}) {
    simulation.reset(start, { keepPosition });
    if (!visit) profiles.applyServiceWear(career, simulation);
    touchControls.clear();
    input.aim = null;
    resultAt = null;
    pendingCatch = null;
    choiceLocked = false;
    hudBrace = false;
    auxiliary = {};
    if (guidedCast() && !keepPosition) {
      castStyle = 'overhead';
      resetTrace();
    } else roundReview = globalThis.FishingAfterAction.create();
    if (!keepPosition) setCamera();
  }

  function route(page) {
    if (!pages.includes(page)) return;
    if (screen === 'play' && page !== 'play') {
      if (simulation.state.phase === 'releasing') reset({keepPosition:true});
      if (['home','prepare'].includes(page) && simulation.state.phase === 'ready' && simulation.state.player.equipped) simulation.equip(false);
      clearMotion();
      fieldPaused = false;
      if (document.fullscreenElement === $('play')) document.exitFullscreen().catch(() => {});
    }
    if (visit && ['home','demo','maps','prepare'].includes(page)) endVisit();
    if (page === 'debug') {
      const back = $('trace-back');
      back.dataset.route = screen === 'result' ? 'result' : 'play';
      text(back, screen === 'result' ? '返回结算' : '返回钓场');
    }
    screen = page;
    touchControls.setActive(page === 'play');
    for (const id of pages) $(id).hidden = id !== page;
    if (page === 'play' && (document.hidden || pageDeparted)) pauseField();
    else syncFieldActivity();
    if (canRunField() && globalThis.navigator?.userActivation?.isActive) fieldAudio.unlock();
    if (page === 'home') renderHome();
    if (page === 'demo') renderDemo();
    if (page === 'maps') renderMaps();
    if (page === 'prepare') renderPrep();
    if (page === 'debug') renderDebug();
    if (page === 'play') {
      const survey = visit?.kind === 'survey';
      $('play').dataset.survey = String(survey);
      $('play').dataset.practice = String(visit?.kind === 'drill' || isTutorial());
      $('play').dataset.comparison = String(isDemo());
      $('play').dataset.tutorial = String(isTutorial());
      $('end-visit').hidden = !visit;
      text($('end-visit'), survey ? '返回选图' : isDemo() ? '换站位' : isTutorial() ? '结束教学' : '结束练习');
      $('demo-course').hidden = !isDemo();
      renderFieldOptions();
      if (!guidedCast()) $('demo-float').hidden = true;
      renderViewButton();
      if (canRunField()) canvas.focus({ preventScroll: true });
    }
    save();
  }

  function renderFieldOptions() {
    $('play').dataset.fieldView = String(fieldView);
    $('field-view').setAttribute('aria-pressed', String(fieldView));
    text($('field-view'), (fieldView ? '显示提示' : '少提示') + (touchControls.visible ? '' : ' U'));
    $('demo-sound').setAttribute('aria-pressed', String(fieldAudio.isEnabled));
    text($('demo-sound'), fieldAudio.isEnabled ? '声音开' : '声音关');
  }

  function renderViewButton() {
    text($('toggle-map'), (view === 'first' ? '水域图' : '第一人称') + (touchControls.visible ? '' : ' M'));
  }

  function toggleFieldView() {
    fieldView = !fieldView;
    renderFieldOptions();
    canvas.focus({ preventScroll: true });
  }

  function renderDemo() {
    demoSites ??= globalThis.FishingPondDemo.createWorld();
    demoUI.setup(demoSites, demoChoice, demoReports, choice => { demoChoice = choice; renderDemo(); });
  }

  startWorld(selected.id);
  globalThis.requestIdleCallback?.(() => {
    if (!document.hidden) perspective.prepareUnderwater();
  }, { timeout: 1000 });
  const bench = new globalThis.FishingWorkbench.Workbench($('systems-root'), {
    getSimulation: () => simulation, getInput: () => input, getCareer: () => career,
    onClose: () => route(workbenchReturn), notify, onSave: save, train, spend,
  });

  function openWorkbench(page) {
    if (visit) return;
    if (screen === 'play' && isSwimming(simulation.state.player)) {
      notify('先游回岸边再整理装备。');
      return;
    }
    if (screen === 'play' && ['gear','bait'].includes(page) && (lineIsOut() || simulation.state.player.equipped)) {
      notify(lineIsOut() ? '先按 Q 收回线，再按 Shift＋E 收起钓组。' : '按 Shift＋E 收起手上的钓组后，可以重新装配和选饵。');
      return;
    }
    workbenchReturn = screen;
    route('systems-root');
    bench.open(page);
  }

  function renderHome() {
    const site = waters.catalog.find(item => item.id === career.map) ?? selected;
    const condition = siteWeather(site);
    const player = simulation.state.player;
    text($('resume-note'), '上次钓场 · ' + site.name + '　体力 ' + Math.round(player.stamina / player.staminaMax * 100) + '%');
    const weather = $('home-weather');
    weather.replaceChildren();
    for (const [label,value] of [['今日天气',condition.weather],['水温',condition.temperature + '°C'],['风向',condition.wind]]) {
      const span = document.createElement('span');
      const title = document.createElement('small');
      const valueNode = document.createElement('b');
      title.textContent = label; valueNode.textContent = value;
      span.append(title, valueNode); weather.append(span);
    }
  }

  function renderMaps() {
    const host = $('map-cards');
    host.replaceChildren();
    for (const map of waters.catalog) {
      const unlocked = profiles.entry(career, map.id).allowed;
      const button = document.createElement('button');
      button.className = 'map-card'; button.dataset.map = map.id;
      button.setAttribute('aria-pressed', String(map.id === selected.id));
      const picture = document.createElement('span');
      picture.className = 'map-photo';
      const pill = document.createElement('span'); pill.className = 'map-tag'; pill.textContent = map.type;
      const section = document.createElement('span'); section.className = 'map-card-text';
      const name = document.createElement('strong'); name.textContent = map.name;
      const markers = document.createElement('span'); markers.className = 'diamonds';
      markers.textContent = ({ creek:'◆◆',pond:'◆◆◆',lake:'◆◆◆◆',sea:'◆◆◆◆◆' })[map.id];
      markers.setAttribute('aria-label','挑战难度');
      const summary = document.createElement('small'); summary.textContent = '水深 ' + map.depthLabel + ' · ' + (map.id === 'sea' ? '钓船 / 礁岸' : map.id === 'lake' ? '钓台 / 岸边' : '浅滩可涉水');
      const species = document.createElement('small'); species.textContent = '常见鱼种 ' + map.guideSpecies.length + ' 种' + (unlocked ? '' : ' · ' + map.minLevel + ' 级开放');
      section.append(name,markers,summary,species); button.append(picture,pill,section);
      button.addEventListener('click', () => {
        selected = map;
        renderMaps();
        host.querySelector('[data-map=' + map.id + ']')?.focus({ preventScroll: true });
      });
      host.append(button);
    }

    const requirement = profiles.entry(career, selected.id);
    const condition = siteWeather(selected);
    text($('map-weather'), '天气 ' + condition.weather + ' · 水温 ' + condition.temperature + '°C');
    text($('depth-title'), selected.name + ' · 水深剖面');
    const layers = selected.layers.map(layer => {
      const node = document.createElement('span');
      node.textContent = layer.name + ' ' + layer.depth + ' · ' + layer.species.join('、');
      return node;
    });
    $('depth-legend').replaceChildren(...layers);
    readouts.depth($('depth-chart'), selected);
    text($('map-lock'), requirement.allowed ? selected.description : requirement.cost
      ? '许可需要 ' + requirement.cost + ' 金币 · 现有 ' + career.coins : '钓手等级 ' + requirement.level + ' 解锁 · 当前 ' + career.level);
    const enter = $('enter-water');
    enter.disabled = !requirement.allowed && (!requirement.cost || career.coins < requirement.cost);
    text(enter, requirement.allowed ? '进入钓场' : requirement.cost ? '购买许可' : '钓场未解锁');
  }

  function renderPrep() {
    const state = simulation.state;
    const info = world.info;
    text($('prep-temperature'), '水温 ' + info.temperature + '°C');
    const conditionSelect = $('pond-condition');
    const daypartSelect = $('pond-daypart');
    const showPondSetup = world.id === 'pond' && state.mode === 'pond' && Boolean(world.condition && world.daypart);
    $('prep-pond-condition').hidden = !showPondSetup;
    if (showPondSetup) {
      if (!conditionSelect.options.length) conditionSelect.replaceChildren(...waters.pondConditions.map(item => new Option(item.name + ' · ' + item.wind, item.id)));
      if (!daypartSelect.options.length) daypartSelect.replaceChildren(...waters.pondDayparts.map(part => new Option(`${part.name} · ${part.clock}`, part.id)));
      conditionSelect.value = world.condition.id;
      daypartSelect.value = world.daypart.id;
      text($('prep-condition-note'), world.condition.summary);
      text($('prep-daypart-note'), world.daypart.summary);
    }
    text($('prep-bait-name'), state.bait.name);
    text($('prep-bait-note'), '持钩约 ' + Math.round(state.bait.life ?? 55) + ' 秒 · ' + (state.bait.grain < .42 ? '细颗粒' : '粗颗粒'));
    text($('prep-float'), state.rig.float.name);
    text($('prep-rig-depth'), state.rig.depth.name);
    const target = world.suggestedCast[state.scenario];
    text($('prep-range'), (Math.hypot(state.player.x - target.x, state.player.y - target.y) / 25).toFixed(1) + ' 米');
    const spots = Object.entries(world.scenarios).map(([id, spot]) => {
      const button = document.createElement('button');
      button.type = 'button'; button.dataset.spot = id;
      button.setAttribute('aria-pressed', String(id === state.scenario));
      const mark = document.createElement('span'); mark.textContent = id === state.scenario ? '●' : '○';
      const surface = world.sample(world.suggestedCast[id].x, world.suggestedCast[id].y);
      button.append(mark, spot.name + ' · 钩点 ' + surface.depth.toFixed(1) + 'm · ' + spot.subtitle);
      button.addEventListener('click', () => { reset({ start:id }); renderPrep(); });
      return button;
    });
    $('prep-spots').replaceChildren(...spots);
    $('prep-layers').replaceChildren(...info.layers.map(layer => {
      const div = document.createElement('div'); div.className = 'layer-row';
      const title = document.createElement('strong'); title.textContent = layer.depth + '　' + layer.name;
      const sub = document.createElement('small'); sub.textContent = layer.species.join('、');
      div.append(title,sub); return div;
    }));
    text($('prep-note'), '到岸边后，先取出鱼竿，再把备好的饵挂上钩。');
  }

  function aimPoint() {
    if (view === 'map') return input.aim ?? world.suggestedCast[simulation.state.scenario];
    const { player, rod, phase } = simulation.state;
    const manual = rod.manualAim && phase === 'ready';
    const yaw = manual ? rod.yaw : camera.yaw;
    const pitch = manual ? (rod.pitch - .40) / .76 : camera.pitch;
    if (pitch >= -0.001) return null;
    const eye = globalThis.FishingFirstPerson.eyeHeight(world, player);
    const distance = -eye / Math.tan(pitch);
    return { x: player.x + Math.cos(yaw) * distance, y: player.y + Math.sin(yaw) * distance };
  }

  function lineIsOut() {
    return ['casting','waiting','bite','fight'].includes(simulation.state.phase);
  }

  function nearDemoTarget(aim) {
    if (view === 'map') return true;
    const target = world.comparison.target;
    return aim && Math.hypot(target.x - aim.x, target.y - aim.y) <= 43;
  }

  function cast(target) {
    if (!simulation.cast(target, guidedCast() ? { style: castStyle } : undefined)) {
      notify(simulation.state.message);
      if (view === 'first' && isDemo()) canvas.focus({ preventScroll: true });
      return false;
    }
    resetTrace();
    if (view === 'first') canvas.focus({ preventScroll: true });
    return true;
  }

  function equipForFishing(stow = false) {
    const state = simulation.state;
    if (state.phase !== 'ready') { notify('先按 Q 收回钩线，再换竿。'); return; }
    if (stow || !state.player.equipped) {
      const retrieving = Boolean(state.droppedRod);
      if (!simulation.equip(!stow)) { notify(simulation.state.message); return; }
      notify(retrieving ? simulation.state.message : stow ? '已收好鱼竿。' : '已取出' + simulation.rig.rod.name + '。' + mountingHint());
    } else {
      if (isSwimming(state.player)) { notify('站稳后再换竿。'); return; }
      if (guidedCast()) { notify('这一课用固定钓组。按 Shift＋E 可以收竿。'); return; }
      const kits = globalThis.FishingWorkbench.savedLoadouts(career);
      const rods = Object.keys(tackle.CATALOG.rod);
      const nextRod = rods[(rods.indexOf(simulation.rig.rod.id) + 1) % rods.length];
      const selectedName = visit ? visit.selectedLoadout : career.selectedLoadout;
      const selectedKit = kits.findIndex(kit => kit.name === selectedName);
      const saved = kits.length > 1 ? kits[(selectedKit + 1) % kits.length] : kits.find(kit => kit.setup.rod === nextRod);
      if (!simulation.setRig(saved?.setup ?? { ...simulation.rig.setup, rod: nextRod }, simulation.bait)) return;
      if (visit) visit.selectedLoadout = saved?.name ?? '';
      else {
        career.selectedLoadout = saved?.name ?? '';
        save();
      }
      const gearName = saved ? `「${saved.name}」` : simulation.rig.rod.name;
      notify('已换上' + gearName + '。' + mountingHint());
    }
    canvas.focus({ preventScroll: true });
  }

  function mountingHint() {
    return touchControls.visible ? '点左下「挂饵」。' : '按 H 挂饵。';
  }

  function cycleFieldBait() {
    const state = simulation.state;
    if (state.phase !== 'ready') { notify('先按 Q 收回钩线，再换饵。'); return; }
    if (isSwimming(state.player)) { notify('站稳后再换饵。'); return; }
    if (guidedCast()) { notify('这场练习使用同一种玉米饵。'); return; }
    const baits = globalThis.FishingWorkbench.preparedBaits(career, state.bait);
    const index = baits.findIndex(bait => bait.id === state.bait.id && bait.name === state.bait.name);
    const next = baits[(index + 1) % baits.length];
    if (!next || !simulation.setRig(state.rig.setup, next)) return;
    if (!visit) save();
    notify('已换成' + next.name + '。' + mountingHint());
    canvas.focus({ preventScroll: true });
  }

  function mountPreparedBait() {
    const state = simulation.state;
    if (state.phase !== 'ready') {
      if (lineIsOut()) notify('线还在水里。按 Q 收竿后再挂饵。');
      return;
    }
    if (!state.player.equipped) {
      notify('先按 E 取出预装钓组。');
      return;
    }
    if (state.baited) return;
    if (simulation.baitHook()) {
      notify('已挂上' + state.bait.name + '。');
      canvas.focus({ preventScroll: true });
    } else notify(simulation.state.message);
  }

  function netVisible() {
    const fish = simulation.state.fish;
    if (!fish) return false;
    if (view === 'map' || !perspectiveDrawn) return true;
    const p = perspective.worldToScreen(fish.x,fish.y,fish.air ?? 0);
    return Boolean(p && p.u >= 0.02 && p.u < .98 && p.v >= .02 && p.v < .98);
  }

  function handleAction(action, payload = {}) {
    if (!canRunField()) return;
    if (visit?.kind === 'survey' && !['reset','rest','view'].includes(action)) return;
    const { phase, player } = simulation.state;
    if (phase === 'fallen' || phase === 'caught' || phase === 'releasing') return;
    if (action === 'equipment') { equipForFishing(payload.stow); return; }
    if (action === 'cycle-bait') { cycleFieldBait(); return; }
    if (action === 'drop-rod' || (action === 'retrieve' && isSwimming(player))) {
      if (simulation.dropRod()) {
        notify('已松竿，空出两手游向浅处。');
        canvas.focus({ preventScroll: true });
      } else if (!isSwimming(player)) notify('手持钓组落水时，可按 G 松竿。');
      return;
    }
    if (action === 'bait') { mountPreparedBait(); return; }
    if (action === 'reset') reset();
    if (action === 'retrieve' && phase !== 'ready') reset({keepPosition:true});
    if (action === 'rest' && !simulation.rest()) notify('在干岸空闲时才能坐歇。');
    if (action === 'view') {
      clearMotion(); input.aim = null;
      view = view === 'first' ? 'map' : 'first'; perspectiveDrawn = false;
      renderViewButton();
    }
    if (action === 'cast') {
      if (phase === 'bite') simulation.strike();
      if (phase === 'waiting') { simulation.strike(); notify(simulation.state.message); }
      if (phase === 'ready') {
        if (isSwimming(player)) { notify('先游回能踩到底的地方，再抛竿。'); return; }
        if (!simulation.state.player.equipped || !simulation.state.baited) {
          const hint = simulation.state.droppedRod ? '这套钓组还在落竿处。' : '先按 E 取出预装钓组。';
          notify(!simulation.state.player.equipped ? hint : '钩还是空的。按 H 挂上备好的饵。');
          return;
        }
        const target = aimPoint();
        if (guidedCast()) {
          if (nearDemoTarget(target)) cast(world.comparison.target);
          else notify('先用准星对准金色落点环，或点「看向落点」。');
          return;
        }
        const shortfall = 0.07 * (1 - career.accuracy / 165);
        const minCast = payload.hold && target && payload.hold < 320 ? 1 - shortfall * (1 - payload.hold / 320) : 1;
        const p = simulation.state.player;
        const closer = target && { x: p.x + (target.x - p.x) * minCast, y: p.y + (target.y - p.y) * minCast };
        cast(simulation.previewCast(closer).valid ? closer : target);
      }
    }
    if (action === 'net') {
      if (phase !== 'fight' || simulation.state.netMotion || simulation.state.netFinish) return;
      if (!simulation.state.canNet) {
        simulation.net();
        notify(simulation.state.message);
      }
      else if (!netVisible()) notify('沿钓线方向找到鱼，再伸网。');
      else simulation.net();
    }
    if (action === 'line' && !simulation.feedLine(payload.amount * simulation.rig.reel.rate / 42)) {
      notify(simulation.state.netMotion?.stage || simulation.state.netFinish?.stage ? '左手正在拿抄网。收回抄网后再摇轮。'
        : simulation.state.line.capacity ? '线在水中、张力允许时可以收放。' : '当前是固定线手竿，可在装备里换渔轮。');
    }
    if (action === 'drag' && !simulation.adjustDrag(payload.amount)) notify('装上渔轮后可调泄力。');
  }

  const guide = [
    ['咬钩刺鱼','','轻点就回正时继续等。漂尾稳抬、持续下顿或被横向带走时提竿。','#80ebbe'],
    ['冲刺','Run','顺冲送竿或向鱼的方向跟步，高张力时通过泄力控峰。','#f08167'],
    ['对峙','Hold','鱼慢下来时抬竿补线，保持中等张力消耗它的体力。','#ebc46d'],
    ['洗鳃跳水','Jump','提防水面甩头。保持竿低，别让线长期松垂。','#88b1ed'],
    ['力竭抄鱼','Net','引到浅层、鱼头靠近时伸网，等待鱼身入网。','#72edb5'],
  ];
  $('guide-cards').replaceChildren(...guide.map(([name,sub,tip,color],index) => {
    const card = document.createElement('article'); card.className='guide-card'; card.style.setProperty('--stage-color',color);
    const heading = document.createElement('h2');
    const indexLabel = document.createElement('strong'); indexLabel.textContent=String(index+1).padStart(2,'0');
    heading.append(indexLabel,name + ' ' + sub);
    const art=document.createElement('div');art.className='guide-tile';art.style.setProperty('--guide-x',`${index * 25}%`);
    const line=document.createElement('p');line.textContent=tip;
    card.append(heading,art,line);return card;
  }));

  function meter(id, current, max) {
    const bar=$(id);
    const portion = Math.max(0,Math.min(1,current / max));
    bar.style.height=(portion * 100).toFixed(1)+'%';
    bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax',String(max));bar.setAttribute('aria-valuenow',String(Math.round(current)));
  }

  function renderShortcuts(stage, state, mobile, canPickUp, command) {
    const host = $('capture-note');
    const hints = mobile || view === 'map' || state.tutorial?.coach === 'watch' ? [] : fieldHUD.shortcuts(stage, {
      reel: state.line.capacity > 0, dropped: Boolean(state.droppedRod), canPickUp,
      held: state.player.equipped !== false, canDive: state.player.waterMode !== 'sinking',
      guided: guidedCast(), gamepad: input.device === 'gamepad',
    });
    if (command && ['gear','bait','aim','bite','net-ready'].includes(stage)) hints.shift();
    host.hidden = !hints.length;
    const signature = JSON.stringify(hints);
    if (host.dataset.keys === signature) return;
    host.dataset.keys = signature;
    host.replaceChildren(...hints.map(([key, label]) => {
      const item = document.createElement('span'), cap = document.createElement('kbd');
      cap.textContent = key;
      item.append(cap, label);
      return item;
    }));
  }

  function renderHookDepth(state, preview, visible) {
    const element = $('play-hook-depth');
    const hook = ['waiting', 'bite'].includes(state.phase) ? state.bobber : null;
    const plan = hook ?? (preview?.valid ? preview : null);
    element.hidden = !visible || !Number.isFinite(plan?.rigDepth);
    if (element.hidden) return;
    const limit = plan.depthLimit ?? plan.rigDepth;
    const limited = limit + 0.07 < plan.rigDepth;
    element.dataset.limited = String(limited);
    if (hook) {
      const descending = hook.mouthDepth == null && hook.hookDepth + .07 < limit;
      const label = !descending ? '' : limited ? ' · 最深 ' + limit.toFixed(2) + ' m' : ' · 下沉中';
      text(element, '钩饵 ' + (hook.mouthDepth ?? hook.hookDepth).toFixed(2) + ' m' + label);
    } else {
      text(element, limited ? '预计最深 ' + limit.toFixed(2) + ' m · 设定 ' + plan.rigDepth.toFixed(2) + ' m'
        : '设定钓深 ' + plan.rigDepth.toFixed(2) + ' m');
    }
  }

  function renderPlay(state, preview) {
    const mobile = touchControls.visible;
    renderViewButton();
    text($('field-view'), (fieldView ? '显示提示' : '少提示') + (mobile ? '' : ' U'));
    const mouseLockButton = $('lock-mouse');
    mouseLockButton.hidden = view !== 'first';
    if (mouseLockButton.getAttribute('aria-pressed') !== String(input.locked)) {
      mouseLockButton.setAttribute('aria-pressed', String(input.locked));
      text(mouseLockButton, input.locked ? '解锁鼠标 Esc' : '锁定鼠标');
    }
    const comparison = isDemo();
    const tutorial = isTutorial();
    const player = state.player;
    const swimming = isSwimming(player);
    const submerged = player.eyeOffsetM < 0;
    const sinking = player.waterMode === 'sinking';
    const lowAir = player.breathSeconds <= 3;
    const waterStatus = sinking ? '耐力耗尽 · 正在下沉' : submerged ? '水下 ' + (-player.eyeOffsetM).toFixed(1) + ' m'
      : player.canBreathe ? '水面游泳' : '口鼻未出水';
    const gripLabel = player.swimGrip === 'free' ? '双手划水' : '单手划水';
    const dropKey = input.device === 'gamepad' ? 'B' : 'G';
    const isFish = ['fight','caught'].includes(state.phase) && state.fish;
    const land = world.sample(state.player.x, state.player.y);
    const ratio = Math.max(0, state.line.ratio ?? state.line.tension ?? 0);
    const round = Math.round(ratio * 100);
    const equipped = state.player.equipped !== false;
    const ready = state.phase === 'ready';
    const fighting = state.phase === 'fight';
    const surveying = visit?.kind === 'survey';
    const netReady = Boolean(state.canNet && netVisible());
    const stage = fieldHUD.stage(state, { swimming, surveying, netReady });
    const risk = !visit ? profiles.waterRisk(state, land) : '';
    const riskBand = fieldHUD.tensionBand(ratio);
    const site = world.info;
    const condition = world.condition ?? site;
    const current = state.bobber ?? preview;
    const water = Number.isFinite(current?.x) && Number.isFinite(current?.y) ? world.sample(current.x,current.y) : null;
    const location = site.name + (water?.wet ? ' · ' + water.depth.toFixed(1) + 'm' : ' · ' + world.scenarios[state.scenario].name);
    text($('play-location'), tutorial ? '轮竿教学 · T‑01 鲤鱼' : comparison ? site.name + ' · ' + world.scenarios[state.scenario].name :
      location + (visit?.kind === 'drill' ? ' · 练习' : ''));
    $('play-condition').hidden = comparison || !world.condition || visit?.kind === 'drill';
    if (!$('play-condition').hidden) text($('play-condition'), condition.weather + ' · ' + condition.wind);
    $('play-daypart').hidden = $('play-condition').hidden || !world.daypart;
    if (!$('play-daypart').hidden) text($('play-daypart'), world.daypart.clock + ' · ' + world.daypart.name);
    $('play').dataset.emptyHanded = String(!equipped);
    $('play').dataset.waterborne = String(swimming);
    $('play').dataset.releaseView = String(state.phase === 'releasing');
    $('play').dataset.fighting = String(fighting);
    $('play').dataset.criticalLine = String(fighting && riskBand === 'critical');
    const canPickUpRod = simulation.canPickUpRod();
    touchControls.setScene({ phase: state.phase, prepared: state.baited, equipped, stock: state.line.capacity,
      rodDropped: Boolean(state.droppedRod), canPickUp: canPickUpRod, swimming, canDive: !sinking,
      surveying, map: view === 'map', compared: guidedCast(),
      reeling: state.line.capacity > 0 && !state.netMotion?.stage && !state.netFinish?.stage
        && (['bite', 'fight'].includes(state.phase) || state.mode === 'pond' && state.phase === 'waiting'),
      netBusy: Boolean(state.netMotion || state.netFinish),
      netReady,
      allowEarlyStrike: tutorial && state.phase === 'waiting' && state.bite === 'tap',
      showStrike: state.tutorial?.coach !== 'watch',
    });
    $('equip-field').hidden = !ready || (swimming && !equipped && !canPickUpRod) || surveying;
    $('bait-field').hidden = !ready || swimming || !equipped || state.baited || surveying;
    $('service-tackle').hidden = Boolean(visit || !ready || land.wet || state.droppedRod ||
      !Object.values(profiles.getTackleService(career, simulation)).some(wear => wear > 0));
    text($('equip-field'), equipped ? (guidedCast() ? '收竿 Shift＋E' : '换竿 E') : state.droppedRod ? '捞回鱼竿 E' : '取出鱼竿 E');
    text($('gear-label'), equipped ? '手持钓组' : '预装钓组 · 空手');
    text($('bait-label'), state.baited || state.bobber || state.castMotion ? '钩饵' : ready && !comparison && !mobile ? '饵盒 · R 换饵' : '饵盒');
    text($('play-bait'), state.bait.name + ' · ' + (state.bobber ? state.baitRemaining < .04 ? '已化散' : '水下'
      : state.baited ? '已挂钩' : state.castMotion ? '抛投中' : '待挂'));
    renderHookDepth(state, preview, state.mode === 'pond' && !swimming && visit?.kind !== 'survey');
    text($('play-footing'), risk && !player.slipping ? '接近深水' : land.terrain === 'deck' ? '脚踩木甲板'
      : swimming ? '脚已离底 · 水深 ' + land.depth.toFixed(1) + ' m'
      : land.wet ? '涉水 · 水深 ' + land.depth.toFixed(1) + ' m' + (player.slipping ? ' · 打滑' : '') : '脚下稳固 · ' + condition.weather);
    $('play-footing').dataset.danger=String(player.slipping || sinking || Boolean(risk));
    $('water-hud').hidden = !swimming;
    $('tension-hud').hidden = !fighting;
    $('fight-hud').hidden = !fighting;
    const assist = $('control-steps').parentElement;
    assist.hidden = mobile || !fighting || swimming || stage === 'netting';
    $('control-reel').hidden = !state.line.capacity;
    if (assist.hidden && assistPanel) controlsPanel('');
    $('water-hud').dataset.critical = String(player.stamina < 20);
    $('water-hud').dataset.lowAir = String(lowAir && !player.canBreathe);
    text($('water-status'), sinking ? waterStatus : waterStatus + ' · ' + gripLabel);
    if (swimming) {
      $('water-stamina').max = player.staminaMax;
      $('water-stamina').value = player.stamina;
      text($('water-energy-text'), Math.round(player.stamina) + ' / ' + player.staminaMax);
      $('water-breath').max = player.breathMax;
      $('water-breath').value = player.breathSeconds;
      text($('water-breath-text'), player.breathSeconds.toFixed(1) + ' 秒');
    }
    $('control-dive').hidden = sinking;
    text($('dive-hint'), sinking ? '身体失去支撑' : !player.canBreathe ? (player.breathEmergency ? '正在上浮' : '松开上浮后换气')
      : player.diveReleaseRequired ? (mobile ? '换气中 · 松开后可再潜' : '换气中 · 松开 Z 后可再潜') : '口鼻出水 · 换气');
    text($('control-steps').querySelector('span'), swimming ? '划水方向' : '走位较劲');
    $('demo-cast-style').hidden = !comparison || !ready || !equipped || swimming;
    $('demo-recenter').hidden = !guidedCast() || !ready || swimming || view !== 'first';
    if (guidedCast()) {
      demoUI.play(state);
      const side = castStyle === 'side';
      text($('demo-cast-style'), (side ? '低位侧抛' : '正抛') + (mobile ? '' : ' V'));
      $('demo-cast-style').setAttribute('aria-pressed', String(side));
      if (comparison && land.wet && !swimming) text($('play-footing'), (land.terrain === 'mud' ? '湿泥浅滩' : '涉水') + ' · ' + land.depth.toFixed(2) + ' m' + (player.slipping ? ' · 打滑' : ''));
    }
    if (visit?.kind === 'survey') {
      text($('scene-status'), swimming ? waterStatus : '第一人称看地图');
      text($('scene-instruction'), swimming ? (mobile ? '摇杆划水 · 按住潜水，松开上浮' : '方向键划水 · 按住 Z 潜水，松开上浮')
        : mobile ? '左侧摇杆走位，滑动右侧转头。' : '方向键走动 · 鼠标转头 · M 切换水域图');
      $('scene-status').closest('.scene-message').hidden = false;
      $('do-action').hidden = true;
      renderShortcuts(stage, state, mobile, canPickUpRod);
      return;
    }
    text($('tension-title'), '张力 ' + (Number.isFinite(state.line.tensionNewtons)
      ? Math.round(state.line.tensionNewtons) + ' N · ' : '') + round + '%');
    if (round !== shownRatio) { readouts.arc($('tension-arc'), ratio); shownRatio=round; }
    const contact = state.line.contact;
    const contactName = obstacleNames[contact?.kind] ?? '障碍';
    const rubbingSection = lineSections[contact?.section];
    const slackMeters = (state.line.slackLength ?? 0) / tackle.UNITS_PER_METER;
    const tensionNote = ratio >= .90 ? '接近断线 · 顺势送竿'
      : state.line.payingOut ? '泄力出线 · 平稳控竿'
      : state.phase === 'fight' && rubbingSection ? `${rubbingSection}擦${contactName} · 侧移或顺势松线`
      : state.phase === 'fight' && contact ? `擦到${contactName} · 侧移换线角`
      : state.phase === 'fight' && slackMeters > .10 ? `线松 · 余 ${slackMeters.toFixed(2)} m` : '';
    text($('tension-note'), tensionNote);
    $('tension-note').hidden = !tensionNote;
    const reelRate = Math.abs(state.line.reelRate ?? 0);
    const reelLabel = { retrieve: '正在收线', feed: '主动放线', drag: '渔轮泄力出线', cast: '抛投出线' }[state.line.reelMode];
    const reelStop = state.line.length <= 25.01 ? '已收到最短，稳住竿角'
      : state.line.length >= state.line.capacity - .01 ? '已到放线上限' : '线太紧，压竿或跟步卸力后再收';
    let spoolNote = state.line.reelMode === 'blocked' ? reelStop
      : reelLabel && reelRate > .01 ? reelLabel + ' · ' + reelRate.toFixed(2) + ' m/s' : '';
    if (mobile && state.line.capacity > 0 && fighting && (reelRate > .01 || tutorial)) {
      const outside = (state.line.length / tackle.UNITS_PER_METER).toFixed(1);
      const capacity = (state.line.capacity / tackle.UNITS_PER_METER).toFixed(0);
      const verb = { retrieve: '收线', feed: '放线', drag: '泄力', cast: '抛投出线' }[state.line.reelMode] ?? '出线';
      if (state.line.reelMode !== 'blocked') spoolNote = `${verb} ${outside} / ${capacity} m`;
    }
    $('reel-note').hidden = !spoolNote;
    text($('reel-note'), spoolNote);
    const wear = contact ? { leader: state.line.wear, main: state.line.mainWear, knot: state.line.knotWear }[contact.section] : 0;
    $('load-note').hidden = !(fighting && contact && wear > .12 && ratio < .9);
    if (!$('load-note').hidden) text($('load-note'), `${rubbingSection ?? '鱼线'}磨损 ${Math.round(wear * 100)}%`);
    meter('human-stamina',state.player.stamina,state.player.staminaMax);
    const fishMeter = $('fish-stamina');
    const fishLeft = isFish ? Math.max(0, Math.min(100, Math.round(state.fish.stamina))) : 0;
    fishMeter.style.setProperty('--fish-left', `${fishLeft}%`);
    fishMeter.setAttribute('aria-valuemin', '0');
    fishMeter.setAttribute('aria-valuemax', '100');
    fishMeter.setAttribute('aria-valuenow', String(fishLeft));
    text($('human-number'),Math.round(state.player.stamina));
    text($('fish-number'), isFish ? `${fishLeft}%` : '—');
    const meters = units => (units / tackle.UNITS_PER_METER).toFixed(1) + ' m';
    const fishingLine = state.line.capacity ? ' · 出线 ' + meters(state.line.length) + ' · 余 ' + meters(state.line.capacity - state.line.length) : ' · 定长';
    const rigSummary=['竿　' + state.rig.rod.name,'子线　' + state.rig.leader.name,'钩　' + state.rig.hook.name,
      state.line.capacity ? '主线　' + state.rig.mainLine.name + fishingLine : '鱼线　' + meters(state.rig.lineLength) + ' · 定长',
      state.line.capacity ? state.rig.reel.name + ' · 泄力 ' + (Number.isFinite(state.line.dragNewtons)
        ? Math.round(state.line.dragNewtons)+' N' : Math.round(state.line.drag*100)+'%') : state.rig.reel.name];
    const listed=$('equipped-summary');
    if (listed.dataset.keys !== rigSummary.join('|')) {
      listed.dataset.keys=rigSummary.join('|');
      listed.replaceChildren(...rigSummary.map(content=>{const span=document.createElement('span');span.textContent=content;return span;}));
    }
    $('control-brace').setAttribute('aria-pressed',String(state.player.bracing));
    const lastEvent = state.events.at(-1);
    const recentEvent = lastEvent && state.elapsed - lastEvent.time < 2.3 ? lastEvent : null;
    const justReturned = lastEvent?.type === 'cast-cancelled' && state.elapsed - lastEvent.time < 2;
    const messages = {
      releasing: state.releaseMotion?.ownsFish ? ['放流', state.releaseMotion.mode === 'net' ? '把网轻轻浸入水中。' : '把鱼托到水面。']
        : ['鱼已回到水里', '等它摆尾游开。'],
      ready: justReturned ? ['钩饵已收回', lastEvent.text]
        : ['准备抛投', preview?.valid ? '按 F 投向现在的竿向。左键拖动可调整鱼竿。' : preview?.reason ?? '调整竿向，选一处水面。','抛竿 F','cast'],
      casting: ['抛投','钩饵正在飞向落点。'],
      waiting: state.bite === 'spent' ? ['饵料化散','把钓线收回来，重新挂饵。','收竿 Q','retrieve']
        : [state.bite === 'tap' ? '漂尾轻点' : '等候鱼口', '持续下顿时提竿。按住 Shift 可追视。'],
      bite: ['浮漂下沉','向上控竿，或立刻提竿。','提竿 F','cast'],
      fight: state.player.slipping ? ['脚下打滑','松开空格，往干地侧步卸力。']
        : state.netMotion ? ['网口入水','保持鱼头进入网口。']
        : state.netFinish ? ['收回空网','把鱼再带向近岸。']
        : state.canNet && netVisible() ? ['鱼已到网口','鱼身在浅层，右击鼠标抄起。','抄鱼 · 右键','net']
        : state.mode === 'pond' && ratio > .83 ? ['钓组张力偏高', state.line.capacity ? '压低竿梢或放一点线，等鱼减速。' : '用 K 或鼠标压低竿梢，朝鱼的方向挪一步卸力。']
        : [({run:'鱼在冲刺',return:'鱼在回游',reeds:'鱼靠近障碍',hold:'鱼在打桩',tiring:'鱼已力竭',jump:'鱼在洗鳃'})[state.fish?.mode] ?? '人鱼对峙',
          camera.tracking ? '追视入水点中 · 脚步方向保持' : state.message],
    };
    if (comparison) {
      if (state.phase === 'ready') {
        messages.ready = preview?.code === 'canopy'
          ? ['正抛会碰低枝', '试一次正抛听碰枝反馈，或按 V 换低位侧抛。', '试抛 F', 'cast']
          : ['准备抛投', preview?.valid ? (castStyle === 'side' ? '沿枝下把钩饵送向金色落点。' : '对准金色落点，按 F 抛投。') : preview?.reason,
            '抛竿 F', 'cast'];
      } else if (state.phase === 'waiting') {
        messages.waiting = state.bite === 'tap' ? ['漂尾在轻点', '鱼在试饵。等浮漂连续下沉，再提竿。'] : messages.waiting;
      } else if (state.phase === 'bite') {
        messages.bite = ['浮漂持续下沉', land.wet ? '按 F 提竿，中鱼就向干岸撤，站稳再顶。' : '鱼含住了饵，按 F 提竿。', '提竿 F', 'cast'];
      } else if (state.phase === 'fight' && state.canNet && !state.netMotion && !netVisible()) {
        messages.fight = ['鱼已到近岸', '按住 Shift 跟住鱼，看到网口提示后右击鼠标。'];
      } else if (state.phase === 'fight' && !state.canNet && !state.netMotion && !state.netFinish) {
        const grassTip = state.scenario === 'branch' ? '留在眼前这段稳岸，抬一点竿把鱼带向明水。往草边挪容易磨线。'
          : land.wet ? '先回到干岸再带竿。别在湿泥里跟着鱼往前走。' : '沿岸横移，带竿把线绕开草缘。';
        messages.fight = state.player.slipping ? ['湿泥上开始打滑', '压低竿梢卸力，松开空格，用方向键往干岸侧撤。']
          : ratio > 0.95 ? ['线组快撑不住了', '用 K 或鼠标压低竿梢，必要时朝鱼的方向迈一步卸力。']
          : ({ run:['鲤鱼在冲刺', land.wet ? '湿泥把不住脚。用 K 压竿，向左后方的干岸撤。' : '先承住冲刺，张力偏高时压竿或顺势迈一步。'],
            return:['鲤鱼在回游', '线垂下来时用 I 抬竿补线，按住 Shift 可跟住水面线索。'],
            reeds:['鱼往草边钻', grassTip],
            tiring:['鱼开始力竭', '逐步抬竿把鱼引到近岸，等网够得到再右击鼠标。'] })[state.fish?.mode] ?? messages.fight;
      }
    } else if (tutorial) {
      messages.ready = ['瞄准金色落点', '用软竿和小纺车轮钓同一尾鲤鱼。对准水面后按 F 抛投。', '抛竿 F', 'cast'];
      if (state.tutorial.coach === 'watch') messages.bite = ['看一次慢速提竿', '漂尾轻点时先等，连续下沉后再扬竿。下一口由你来。'];
      else if (state.phase === 'bite') messages.bite = ['真口 · 漂尾连续下沉', '现在提竿，让钓线吃上力。', '提竿 F', 'cast'];
      if (recentEvent?.type === 'early-strike') messages.waiting = ['提竿早了', recentEvent.text];
      else if (recentEvent?.type === 'miss') messages.waiting = ['这一口错过了', recentEvent.text];
      else if (state.tutorial.coach === 'queued') messages.waiting = ['示范即将开始', '先看一口慢速漂相，再亲手提下一竿。'];
      else if (state.tutorial.coach === 'guided') messages.waiting = ['轮到你了', '等漂尾连续下沉再提竿。'];
    } else if (state.mode === 'pond') {
      if (state.phase === 'waiting' && state.bite !== 'spent') {
        const trial = state.bobber?.biteCue === 'tap' && state.bite === 'tap';
        messages.waiting = recentEvent?.type === 'early-strike' ? ['提竿早了', recentEvent.text]
          : recentEvent?.type === 'miss' ? ['鱼吐饵了', recentEvent.text]
            : trial ? ['漂尾轻点', '鱼在试饵。等漂尾稳抬或被带走。']
              : ['等候鱼口', '漂尾稳抬、持续下顿或横移时提竿。按住 Shift 可追视。'];
      } else if (state.phase === 'bite') {
        const rising = state.bobber?.biteCue === 'lift';
        const setting = state.hookSet;
        const short = recentEvent?.type === 'strike-short' || recentEvent?.type === 'short-strike';
        messages.bite = setting?.phase === 'slack' ? ['正在带紧松线', '继续扬竿，让钓线把力传到钩上。']
          : setting?.phase === 'loaded' ? ['钓线刚带紧', '保持扬竿动作。']
            : [short ? '这次没有刺中' : rising ? '漂尾稳稳抬高' : '漂尾下顿走漂',
              short ? recentEvent.text : '向上控竿，或立刻提竿。', '提竿 F', 'cast'];
      }
    }
    if (fighting && !comparison && !state.player.slipping && !state.netMotion && !state.netFinish && !netReady) {
      const cue = fieldHUD.fightCue(state, ratio);
      if (cue) messages.fight = cue;
    }
    if (state.phase === 'fight' && state.fish?.hanging) {
      messages.fight = state.netMotion ? ['抄网从下方托鱼', '保持竿角，让鱼身落入网袋。']
        : state.canNet && netVisible() ? ['鱼已提离水面', '停止收线，右击鼠标从下方抄入网。', '抄鱼 · 右键', 'net']
        : ['鱼已提离水面', '保持张力，把鱼引到抄网够得着的地方。'];
    }
    if (state.phase === 'fight' && state.netMotion?.stage) {
      const net = state.netMotion;
      messages.fight = net.stage === 'secured' ? ['鱼已入网', '托稳网柄，把鱼收回来。']
        : net.stage === 'scoop' ? ['网口正在托鱼', '稳住竿角，让鱼身落入网袋。']
          : ['正在伸网', net.kind === 'air' ? '把网口伸到鱼身下方，稳住鱼竿。' : '先把网口伸到鱼身下方，再向上托。'];
    } else if (state.phase === 'fight' && state.mode === 'pond' && (state.netFinish?.reason || recentEvent?.type === 'net-miss')) {
      const reason = state.netFinish?.reason ?? recentEvent.text;
      messages.fight = state.canNet && !state.netFinish && netVisible()
        ? ['这次没抄到', reason, '抄鱼 · 右键', 'net'] : ['这次没抄到', reason];
    }
    if (ready && state.droppedRod) messages.ready = ['钓组留在落竿处', '靠近水面上的竿柄，按 E 捞回。', '捞回鱼竿 E', 'equipment'];
    else if (ready && !equipped) messages.ready = ['空手入场', '从背包取出预装的竿、线和钩。', '取出鱼竿 E', 'equipment'];
    else if (ready && !state.baited) messages.ready = ['钩上还没挂饵', '从饵盒取' + state.bait.name + '，挂好再抛。', '挂饵 H', 'bait'];
    const waterMessage = sinking ? ['正在下沉', '水中耐力已耗尽。']
      : lowAir && !player.canBreathe ? ['需要换气', '松开 Z 上浮，口鼻露出水面后才能恢复憋气时间。']
      : state.phase === 'fight' ? ['水中遛鱼', '朝浅处划水，用 K 或鼠标压低竿梢卸力。紧急时松开鱼竿。']
      : state.phase === 'lost' ? ['鱼已跑掉', '继续游向岸边，踩稳后查看这竿复盘。']
      : state.droppedRod ? ['已松竿 · 双手划水', canPickUpRod ? '鱼竿还在身边。浮出水面时按 E 可以捞回。' : '鱼线牵拉已解除。朝浅处划水，保留回程耐力。']
      : equipped ? [waterStatus, '一手握竿、一手划水。站稳后再抛投。']
      : [waterStatus, '方向键划水，按住 Z 潜水，松开上浮。回到浅处可涉水。'];
    if (swimming && equipped) waterMessage.push('松竿自救 ' + dropKey, 'drop-rod');
    else if (swimming && canPickUpRod) waterMessage.push('捞回鱼竿 E', 'equipment');
    const [status,tip,action,command] = (swimming ? waterMessage : messages[state.phase]) ?? ['',''];
    const card = $('scene-status').closest('.scene-message');
    card.hidden = !status;
    const perfect = state.tutorial?.window?.perfect;
    card.dataset.cue = state.fish?.mode === 'charge' && fighting ? 'charge'
      : state.phase === 'bite' && state.tutorial?.coach !== 'watch'
        ? perfect && state.elapsed >= perfect.from && state.elapsed <= perfect.to ? 'peak' : 'take' : '';
    let instruction = tip;
    if (mobile) {
      instruction = String(tip ?? '').replace(/按 F 抛投/g, '点抛竿').replace(/按 F 提竿/g, '点提竿')
        .replace(/按 F/g, state.phase === 'ready' ? '点抛竿' : '点提竿')
        .replace(/右击鼠标抄起/g, '点「抄网」').replace(/右击鼠标/g, '点抄网').replace(/按 E/g, '点左下鱼竿按钮')
        .replace(/按住 Shift/g, '点右侧「追鱼」').replace(/左键拖动可调整鱼竿/g, '在右侧「控竿」区直接拖动')
        .replace(/用 K 或鼠标压低/g, '向下拖动鱼竿')
        .replace(/用 K 压竿/g, '向下拖动鱼竿').replace(/用 I 抬竿/g, '向上拖动鱼竿')
        .replace(/按住空格/g, '按住「顶住」').replace(/松开空格/g, '松开「顶住」')
        .replace(/按住 Z 潜水/g, '按住「潜水」').replace(/按住 Z/g, '按住「潜水」')
        .replace(/松开 Z/g, '松开「潜水」').replace(/方向键/g, '摇杆');
    }
    if (risk && !swimming && !player.slipping && stage !== 'netting') instruction = risk;
    if (tutorial && fighting && state.tutorial.lastTiming === 'perfect' && state.fish?.mode === 'charge') {
      instruction = '完美刺鱼。' + instruction;
    }
    text($('scene-status'),status); text($('scene-instruction'),instruction);
    const button=$('do-action');button.hidden=!action;text(button,action||'');button.dataset.action=command||'';
    renderShortcuts(stage, state, mobile, canPickUpRod, command);
  }

  function drawGame(now) {
    const state=simulation.state;
    const aim=aimPoint();
    let preview = null;
    if (state.phase === 'ready') {
      preview = guidedCast() ? (nearDemoTarget(aim)
        ? simulation.previewCast(world.comparison.target, { style: castStyle })
        : { valid:false, reason:'看向金色落点环，或点「看向落点」。' }) : simulation.previewCast(aim);
      if (view === 'first' && state.rod.manualAim) preview = { ...preview, manualAim: true, x: aim?.x, y: aim?.y };
    }
    const survey = visit?.kind === 'survey';
    const options={aim,preview,time:now/1000,reducedMotion:reduced.matches,showGuide:!survey && !fieldView,survey};
    if(view==='first') {
      const population = simulation.ecology.visibleFish();
      if (state.comparison?.swimmer) population.push(state.comparison.swimmer);
      perspective.render(state,{...options,...camera,looking:input.locked,rodControl:input.rodControl || touchControls.rodActive,touch:touchControls.visible,population});
      perspectiveDrawn=true;
    } else {
      mapRenderer.render(state,{...options,view:'map'});
    }
    renderPlay(state,preview);
  }

  function tick(dt) {
    const touch = touchControls.consume();
    let controls={...input.consume(dt),...auxiliary,...touch};
    const state=simulation.state;
    const releasing = state.phase === 'releasing';
    controls.brace ||= hudBrace;
    if (releasing) controls.track = true;
    if(view==='first') {
      const focus = controls.focusCast ? state.bobber ?? state.castMotion?.to ?? world.suggestedCast[state.scenario]
        : globalThis.FishingViewMotion.focusPoint(state);
      controls=globalThis.FishingViewMotion.stepView(camera,controls,state.player,
        focus,globalThis.FishingFirstPerson.eyeHeight(world,state.player)
          - (globalThis.FishingViewMotion.releaseCrouch?.(state) ?? 0),dt,state.player.equipped ? state : null);
      controls.viewYaw = camera.yaw;
      controls.viewPitch = camera.pitch;
      controls.rodManipulating ||= Boolean(auxiliary.rodX || auxiliary.rodY);
    }
    const wasFighting = state.phase === 'fight';
    simulation.step(controls,dt);
    if (releasing && simulation.state !== state) {
      clearMotion();
      resultAt = pendingCatch = null;
      choiceLocked = false;
      input.aim = null;
      if (state.releaseMotion.released) notify('已放流，图鉴记录已保存。');
      return;
    }
    fieldAudio.update(state, world, camera.yaw, dt);
    input.feedback(state, !reduced.matches);
    const finished = ['caught','lost','fallen'].includes(state.phase);
    const ending = wasFighting && finished ? state.outcome?.evidence : null;
    if (state.phase==='fight' || ending) {
      roundReview.sample(state, dt, ending);
      if (startedFight===0) startedFight=state.elapsed;
      const tension=ending?.ratio ?? state.line.ratio ?? state.line.tension;
      peak=Math.max(peak,tension);
      if(recording&&(ending || state.elapsed-lastTrace>=.095)) {
        const contact = ending?.abrasion ?? state.line.contact;
        trace.push({time:state.elapsed-startedFight,tension,stamina:state.player.stamina,fish:state.fish.stamina,
          tensionN:ending?.tensionNewtons ?? state.line.tensionNewtons, limitN:ending?.limitNewtons ?? state.line.limitNewtons,
          rodNm:ending?.rodMomentNm ?? state.line.rodMomentNm, requestedN:ending?.requestedNewtons ?? state.line.requestedNewtons,
          pullN:state.player.force?.horizontalN, supportN:state.player.force?.supportN,
          fishThrustN:state.fish.force?.effortNewtons, fishDragN:state.fish.force?.waterDragNewtons,
          ...(state.mode === 'pond' ? {
            contactKind: contact?.kind,
            contactSection: ending?.part ?? contact?.section,
            contactPressureN: contact?.pressureN, contactSlideMps: contact?.slideMps,
            leaderWear: state.line.wear, mainWear: state.line.mainWear, knotWear: state.line.knotWear,
          } : {})});
        if(trace.length>4800)trace.shift();
        lastTrace=state.elapsed;
      }
    }
    if (finished && (state.phase !== 'lost' || !isSwimming(state.player))) {
      if (resultAt===null) { resultAt=state.elapsed;clearMotion(); }
      const delay = reduced.matches ? .10 : state.phase === 'caught' && state.netFinish?.capture ? .67 : .60;
      if (state.elapsed-resultAt >= delay) showResult();
    }
  }

  function renderDebug() {
    readouts.trace($('trace-chart'),trace);
    const state=simulation.state;
    const fields=[
      ['竿身刚度系数',simulation.rig.stiffness.toFixed(3)],['张力上限',String(state.line.limit ?? tackle.weakPoint(simulation.rig).limit)],
      ['当前张力',Math.round((state.line.ratio ?? state.line.tension)*100)+'%'],['峰值张力',Math.round(peak*100)+'%'],
      ['当前人耐力',state.player.stamina.toFixed(1)],['当前鱼体力',state.fish?.stamina.toFixed(1)??'—'],
      ['渔轮泄力',state.line.capacity ? (state.line.dragNewtons ?? 0).toFixed(1)+' N' : '固定线'],['子线磨损',Math.round(state.line.wear*100)+'%'],
    ];
    if (Number.isFinite(state.line.limitNewtons)) fields.push(
      ['鱼线拉力', (state.line.tensionNewtons ?? 0).toFixed(1)+' N'], ['当前承载上限', state.line.limitNewtons.toFixed(1)+' N'],
      ['竿柄力矩', (state.line.rodMomentNm ?? 0).toFixed(1)+' N·m'],
    );
    if (state.rod.flex && Number.isFinite(state.line.slackLength)) {
      const { x, y, z } = state.rod.flex;
      fields.push(['竿梢偏移', (Math.hypot(x, y, z) / tackle.UNITS_PER_METER * 100).toFixed(1)+' cm'],
        ['松线余量', (state.line.slackLength / tackle.UNITS_PER_METER).toFixed(2)+' m']);
    }
    if (Number.isFinite(state.player.massKg)) fields.push(['钓手体重', state.player.massKg+' kg']);
    if (state.player.force?.supportN > 0) fields.push(
      ['脚下承托', state.player.force.supportN.toFixed(1)+' N'], ['水平拉力', state.player.force.horizontalN.toFixed(1)+' N'],
    );
    if (state.fish?.force) fields.push(
      ['鱼的游动推力',state.fish.force.effortNewtons.toFixed(1)+' N'], ['鱼受到的水阻',state.fish.force.waterDragNewtons.toFixed(1)+' N'],
    );
    const contact = state.line.contact;
    if (state.mode === 'pond') fields.push(
      ['主线磨损', Math.round(state.line.mainWear * 100) + '%'],
      ['线结磨损', Math.round(state.line.knotWear * 100) + '%'],
    );
    if (Number.isFinite(contact?.pressureN)) fields.push(
      ['鱼线接触', (obstacleNames[contact.kind] ?? '障碍') + ' · ' + (lineSections[contact.section] ?? '鱼线')],
      ['障碍承压', contact.pressureN.toFixed(1) + ' N'],
      ['擦过速度', contact.slideMps.toFixed(2) + ' m/s'],
    );
    $('debug-values').replaceChildren(...fields.map(([label,value])=>{
      const pair=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
      dt.textContent=label;dd.textContent=value;pair.append(dt,dd);return pair;
    }));
    text($('trace-sample-count'),'已采样 '+trace.length+' 点');
    text($('record-trace'),recording?'暂停记录':'继续记录');
  }

  function button(label,action,style='') {
    const item=document.createElement('button');item.type='button';item.className='glass '+style;item.textContent=label;item.addEventListener('click',action);return item;
  }

  function reviewCard(snapshot, comparison) {
    if (!snapshot.sampleSeconds && !comparison?.best) return null;
    const card = document.createElement('section');
    card.className = 'fight-review';
    const title = document.createElement('h2'); title.textContent = '本竿复盘';
    const list = document.createElement('dl');
    const force = value => Number.isFinite(value) ? `${Math.round(value)} N` : '—';
    const percent = value => Number.isFinite(value) ? `${Math.round(value * 100)}%` : '—';
    const seconds = value => `${value.toFixed(1)} 秒`;
    const margin = Number.isFinite(snapshot.minMargin) && snapshot.minMargin < 0
      ? `超限 ${percent(-snapshot.minMargin)}` : percent(snapshot.minMargin);
    const rows = snapshot.sampleSeconds ? [
      ['最大张力', force(snapshot.peakN)], ['最小断线余量', margin],
      ['平均张力', force(snapshot.averageN)], ['适宜区占比（15%–75%）', percent(snapshot.safeShare)],
      ['搏鱼用时', seconds(snapshot.fightSeconds)],
      ['泄力出线／高张力化解', `${snapshot.dragEpisodes} 段／${snapshot.dragReliefs} 次`],
      ['松线风险', `${snapshot.slackEpisodes} 次`],
    ] : [];
    if (comparison?.best) rows.push(['本站最快', seconds(comparison.best.fightSeconds)],
      ['本站最佳张力稳定度', percent(comparison.best.bestSafeShare)]);
    for (const [label, value] of rows) {
      const row = document.createElement('div'), term = document.createElement('dt'), data = document.createElement('dd');
      term.textContent = label; data.textContent = value;
      row.append(term, data); list.append(row);
    }
    card.append(title, list);
    if (comparison?.first || comparison?.stabilityImproved || comparison?.improved) {
      const note = document.createElement('p');
      note.textContent = comparison.first ? '下次还是这尾鱼。试试把线带得更稳。'
        : comparison.improved ? '刷新了同一落点的最快成绩。' : '刷新了这个站位的张力稳定度。';
      card.append(note);
    }
    return card;
  }

  function catchPicture(caught) {
    const canvas = document.createElement('canvas');
    canvas.className = 'catch-picture';
    canvas.setAttribute('aria-label', caught.name);
    canvas.width = 510; canvas.height = 276;
    const { makeCamera, project } = globalThis.FishingFirstPerson;
    const range = 18 + 8 * Math.cbrt(caught.weight);
    const camera = makeCamera(canvas.width, canvas.height, -4, -range, 7, Math.atan2(range, 4), Math.atan2(-7, Math.hypot(range, 4)));
    camera.focal *= 1.75;
    globalThis.FishingFishMesh.draw(canvas.getContext('2d'), { ...caught, x: 0, y: 0, angle: .12 }, {
      camera, width: canvas.width, height: canvas.height, reducedMotion: true, project: (x, y, z) => project(camera, x, y, z),
    }, { z: 0, pitch: .18, roll: .11, alpha: 1, turbidity: 0 });
    return canvas;
  }

  function pondFailureReview(report) {
    const section = document.createElement('section');
    section.id = 'pond-failure-review';
    section.dataset.cause = report.cause;
    if (report.facts.length) {
      const evidence = document.createElement('dl');
      evidence.setAttribute('aria-label', '失败时的关键数据');
      for (const [label, value] of report.facts) {
        const row = document.createElement('div'), metric = document.createElement('dt'), reading = document.createElement('dd');
        metric.textContent = label;
        reading.textContent = value;
        row.append(metric, reading);
        evidence.append(row);
      }
      section.append(evidence);
    }
    if (report.advice) {
      const advice = document.createElement('p');
      advice.id = 'pond-failure-next';
      const label = document.createElement('strong');
      label.textContent = '下次怎么做';
      advice.append(label, document.createTextNode(report.advice));
      section.append(advice);
    }
    if (report.timeline.length) {
      const details = document.createElement('details'), summary = document.createElement('summary'), list = document.createElement('ol');
      details.id = 'pond-failure-timeline';
      summary.textContent = '本竿时间线';
      for (const event of report.timeline) {
        const row = document.createElement('li'), time = document.createElement('time');
        const content = document.createElement('div'), stage = document.createElement('strong'), description = document.createElement('p');
        row.dataset.event = event.type;
        time.dateTime = `PT${event.seconds.toFixed(2)}S`;
        time.textContent = `${event.seconds.toFixed(1)} 秒`;
        stage.textContent = event.label;
        description.textContent = event.text;
        content.append(stage, description);
        row.append(time, content);
        list.append(row);
      }
      details.append(summary, list);
      section.append(details);
    }
    return section;
  }

  function showResult() {
    const state=simulation.state;
    const snapshot = roundReview.report();
    const comparison = guidedCast() ? profiles.fightBest(career, `${state.mode}:${world.id}:${state.scenario}`, snapshot, state.phase === 'caught') : null;
    const waterImpact = !visit ? profiles.settleDrowning(career, state) : null;
    const review = reviewCard(snapshot, comparison);
    const host=$('result-body');
    host.replaceChildren();
    $('result').dataset.effect=state.phase;
    const atmosphere = $('result').querySelector('.result-atmosphere');
    atmosphere.style.backgroundImage = '';
    if (state.phase !== 'caught' || guidedCast()) {
      try {
        atmosphere.style.backgroundImage = 'linear-gradient(0deg,#061a1eb3,#06222d57),url("' + canvas.toDataURL('image/jpeg',0.85) + '")';
        atmosphere.style.backgroundSize='cover';
      } catch { /* The result screen keeps its thematic background. */ }
    }
    if (isDemo()) {
      demoReports.set(state.scenario, demoUI.report(host, {
        state, world, peak, trace,
        retry: () => { reset(); route('play'); },
        choose: () => route('demo'),
      }));
      if (review) host.querySelector('.demo-review')?.append(review);
      route('result');
      $('demo-retry').focus({ preventScroll: true });
      return;
    }
    const traceButton = trace.length
      ? button('查看张力记录', () => route('debug')) : null;
    if (isTutorial()) {
      const card = document.createElement('article'); card.className = 'failure-card glass tutorial-review';
      const title = document.createElement('h1'); title.id = 'result-title';
      title.textContent = state.phase === 'caught' ? '第一竿，抄鱼成功' : state.phase === 'fallen' ? '先回到岸边' : '这一竿鱼跑了';
      const message = document.createElement('p');
      message.textContent = state.phase === 'caught' ? `${state.fish.name} ${state.fish.tag ?? 'T‑01'} · ${state.fish.weight.toFixed(2)} kg · 同一落点`
        : state.outcome?.reason || state.reason || '回到同一落点，可以继续练习。';
      card.append(title, message);
      if (state.phase === 'caught') card.append(catchPicture(state.fish));
      if (review) card.append(review);
      const actions = document.createElement('div'); actions.className = 'failure-actions';
      const retry = button('同一尾鱼再试一竿', () => { reset(); route('play'); }, 'primary');
      retry.id = 'tutorial-retry';
      actions.append(retry, button('试试固定线三岸', () => route('demo')));
      if (traceButton) actions.append(traceButton);
      card.append(actions); host.append(card);
      route('result'); retry.focus({ preventScroll:true });
      return;
    }
    if(state.phase==='caught') {
      const landedAt = state.netFinish?.capture ? state.netFinish.endedAt : state.elapsed - .60;
      const record=profiles.report(state.fish,Math.max(0,landedAt-startedFight),peak);
      if (state.mode === 'pond' && world.daypart && world.condition) {
        record.pondDaypart = world.daypart.id;
        record.pondCondition = world.condition.id;
        record.pondStation = state.scenario;
      }
      pendingCatch=record;
      const layout=document.createElement('div');layout.className='catch-layout';
      const trophy=document.createElement('section');trophy.className='catch-view';
      const heading=document.createElement('h1');heading.id='result-title';heading.textContent='上钩成功';
      const mark=document.createElement('span');mark.className='record';
      mark.textContent=state.mode==='drill'?'遛鱼练习':!career.records[record.species]||record.weight>career.records[record.species].weight?'个人新纪录':world.info.name;
      const rewards=document.createElement('div');rewards.className='catch-rewards glass';
      for(const [label,value] of [['评分',record.rank],['经验','+'+record.xp],['训练点','+'+record.training],['入护金币','+'+record.coins]]) {
        const part=document.createElement('div'),name=document.createElement('span'),val=document.createElement('strong');
        name.textContent=label;val.textContent=value;part.append(name,val);rewards.append(part);
      }
      trophy.append(heading,mark,catchPicture(state.fish),rewards);
      const stats=document.createElement('aside'); stats.className='catch-stats glass';
      const dl=document.createElement('dl');
      const details = [['鱼种',record.name],['重量',record.weight.toFixed(2)+' kg'],['体长',record.length+' cm']];
      if (!review) details.push(['搏鱼用时', `${record.seconds.toFixed(1)} 秒`], ['最大张力', `${Math.round(record.peak * 100)}%`]);
      if (record.pondDaypart) details.push(['钓况', `${world.daypart.name} · ${world.condition.name}`]);
      for(const [label,value] of details) {
        const row=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
        dt.textContent=label;dd.textContent=value;row.append(dt,dd);dl.append(row);
      }
      stats.append(dl);
      if (review) stats.append(review);
      layout.append(trophy,stats);
      const actions=document.createElement('div');actions.className='catch-actions';
      actions.append(button('放回水中',()=>acceptCatch(false),'primary'),button('收入鱼护',()=>acceptCatch(true)));
      if (traceButton) actions.append(traceButton);
      host.append(layout,actions);
    }else{
      if (!visit) career.failures+=1;
      const card=document.createElement('article');card.className='failure-card glass';
      const failure = !visit && world.id === 'pond' && state.mode === 'pond'
        ? globalThis.FishingAfterAction.failureReport(state) : null;
      if (failure) card.classList.add('pond-failure-card');
      const heading=document.createElement('h1');
      heading.id='result-title';heading.textContent = failure?.title ?? (state.phase==='fallen' ? (state.player.drownCause === 'breath' ? '水下缺氧' : '水中耐力耗尽') :
        ({tip:'断竿跑鱼',hook:'脱钩跑鱼',leader:'断线跑鱼',main:'断线跑鱼',knot:'切线跑鱼'})[state.line.failurePart]??'脱钩跑鱼');
      const reason=document.createElement('p');reason.textContent=state.outcome?.reason || state.reason;
      card.append(heading,reason);
      if (failure) card.append(pondFailureReview(failure));
      if (waterImpact) {
        const consequence = document.createElement('p'); consequence.className = 'water-consequence';
        const losses = [waterImpact.baitLost ? '本次挂上的饵已丢失。' : '',
          waterImpact.gearAffected ? `回岸可整备。当前子线磨损 ${Math.round(waterImpact.wear * 100)}%，主线 ${Math.round(waterImpact.mainWear * 100)}%，线结 ${Math.round(waterImpact.knotWear * 100)}%。` : '',
          waterImpact.usedSpare ? '回岸可领回备用钓组。' : ''];
        consequence.textContent = losses.filter(Boolean).join(' ') || '回岸休整后，可以继续抛竿。';
        card.append(consequence);
      }
      const evidence = state.outcome?.evidence;
      if (!failure && evidence?.abrasion) {
        const { kind, pressureN, slideMps } = evidence.abrasion;
        const wear = document.createElement('p');
        wear.textContent = `末次有效摩擦在${obstacleNames[kind] ?? '障碍'}处。磨损 ${Math.round(evidence.wear * 100)}%，接触压力 ${pressureN.toFixed(1)} N，擦过速度 ${slideMps.toFixed(2)} m/s。`;
        card.append(wear);
      }
      if (review) card.append(review);
      const actions=document.createElement('div');actions.className='failure-actions';
      if (traceButton) actions.append(traceButton);
      const alternate = visit ? button('结束练习',()=>{endVisit();route('play');}) :
        button('更换装备',()=>{reset();route('prepare');openWorkbench('gear');});
      if (state.phase !== 'fallen' || visit) actions.append(alternate);
      actions.append(button(state.phase==='fallen'?'返回岸边':'再来一次',()=>{reset();route('play');},'primary'));
      host.append(card,actions);
    }
    route('result');
  }

  function acceptCatch(keep) {
    if(choiceLocked||!pendingCatch)return;
    choiceLocked=true;
    let releasing = false;
    if(simulation.state.mode!=='drill') {
      if (!keep && simulation.state.fish?.id != null) {
        releasing = simulation.startRelease?.() ?? false;
        if (!releasing) simulation.ecology.releaseCaught(simulation.state.fish.id, simulation.state.fish);
      }
      profiles.settle(career,pendingCatch,keep);
      simulation.skill = career.skill;
      if (!releasing) notify(keep?'已收入鱼护，渔获已记录。':'已放流，图鉴记录已保存。');
    }
    save();
    if (releasing) {
      clearMotion();
      view = 'first';
      perspectiveDrawn = false;
      const { player, releaseMotion } = simulation.state;
      const { start } = releaseMotion;
      const dx = start.x - player.x;
      const dy = start.y - player.y;
      camera.yaw = Math.atan2(dy, dx);
      camera.pitch = Math.atan2(start.z - globalThis.FishingFirstPerson.eyeHeight(world, player),
        Math.max(24, Math.hypot(dx, dy)));
      camera.lineView = null;
    } else reset({keepPosition:true});
    route('play');
  }

  function holdControl(label, field, value) {
    const press = button(label, () => {});
    const release = () => { if (auxiliary[field] === value) delete auxiliary[field]; };
    press.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      press.setPointerCapture(event.pointerId);
      auxiliary[field] = value;
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) press.addEventListener(name, release);
    press.addEventListener('keydown', event => {
      if (event.code === 'Space' || event.code === 'Enter') {
        event.preventDefault();
        auxiliary[field] = value;
      }
    });
    press.addEventListener('keyup', event => {
      if (event.code === 'Space' || event.code === 'Enter') {
        event.preventDefault();
        release();
      }
    });
    return press;
  }

  function controlsPanel(next) {
    const host=$('control-expansion');
    assistPanel = assistPanel === next ? '' : next;
    host.hidden=!assistPanel;host.replaceChildren();auxiliary={};
    if(!assistPanel)return;
    if(assistPanel==='line') {
      if (!simulation.state.line.capacity) {
        notify('定长线靠抬竿和走位引鱼。装备渔轮后可以收放线。');
        host.hidden = true;
        assistPanel = '';
        return;
      }
      host.append(holdControl('按住收线', 'reel', -1), holdControl('按住放线', 'reel', 1),
        button('松泄力', () => handleAction('drag', { amount: -.05 })), button('紧泄力', () => handleAction('drag', { amount: .05 })));
      return;
    }
    const entries=assistPanel==='steps' ? [['↑','moveY',-1],['←','moveX',-1],['↓','moveY',1],['→','moveX',1]]
      : [['提','rodY',.045],['左','rodX',-.045],['压','rodY',-.045],['右','rodX',.045]];
    for(const [label,field,value] of entries) host.append(holdControl(label, field, value));
  }

  for(const element of document.querySelectorAll('[data-route]'))element.addEventListener('click',()=>route(element.dataset.route));
  for(const element of document.querySelectorAll('[data-workbench]'))element.addEventListener('click',()=>openWorkbench(element.dataset.workbench));
  $('continue').onclick=()=>{if(visit)endVisit();route('play');};
  $('start-tutorial').onclick=()=>beginVisit('tutorial');
  $('demo-enter').onclick=()=>beginVisit('comparison');
  $('demo-natural-pond').onclick=()=>{
    selected = waters.catalog.find(site => site.id === 'pond');
    startWorld(selected.id);
    route('prepare');
  };
  $('demo-cast-style').onclick=()=>{
    if (!isDemo() || simulation.state.phase !== 'ready') return;
    castStyle = castStyle === 'side' ? 'overhead' : 'side';
    canvas.focus({ preventScroll: true });
  };
  $('demo-recenter').onclick=()=>{setCamera();canvas.focus({ preventScroll: true });};
  $('demo-sound').onclick=()=>{
    fieldAudio.setEnabled(!fieldAudio.isEnabled);
    renderFieldOptions();
    canvas.focus({ preventScroll:true });
  };
  $('field-view').onclick=toggleFieldView;
  $('preview-water').onclick=()=>beginVisit('survey');
  $('enter-water').onclick=()=>{
    if(!profiles.permit(career,selected.id)){notify('尚未取得该钓场许可。');return;}
    startWorld(selected.id);
    route('prepare');
  };
  $('start-cast').onclick=()=>route('play');
  function updatePondSetup() {
    if (visit || screen !== 'prepare' || world.id !== 'pond' || simulation.state.phase !== 'ready') {
      renderPrep();
      return;
    }
    const condition = pondCondition($('pond-condition').value).id;
    const daypart = pondDaypart($('pond-daypart').value).id;
    if (condition === world.condition.id && daypart === world.daypart.id) return;
    const station = simulation.state.scenario;
    career.pondCondition = condition;
    career.pondDaypart = daypart;
    startWorld('pond', { station });
    renderPrep();
    save();
  }
  $('pond-condition').onchange = updatePondSetup;
  $('pond-daypart').onchange = updatePondSetup;
  $('equip-field').onclick=()=>handleAction('equipment', { stow:guidedCast() && simulation.state.player.equipped });
  $('service-tackle').onclick=()=>{
    if (!visit && profiles.serviceTackle(career, simulation)) {
      save();
      notify('已换上备用线，重新绑好线结。');
    }
  };
  $('bait-field').onclick=()=>handleAction('bait');
  $('play-prepare').onclick=()=>{
    if (isSwimming(simulation.state.player)) notify('先游回岸边。');
    else if (lineIsOut()) notify('先按 Q 收竿，再调整站位与钓组。');
    else route('prepare');
  };
  $('do-action').onclick=()=>handleAction($('do-action').dataset.action);
  $('lock-mouse').onclick=()=>input.togglePointerLock();
  $('toggle-map').onclick=()=>handleAction('view');
  $('control-steps').onclick=()=>controlsPanel('steps');
  $('control-rod').onclick=()=>controlsPanel('rod');
  $('control-reel').onclick=()=>controlsPanel('line');
  $('control-brace').onclick=()=>{hudBrace=!hudBrace;canvas.focus({preventScroll:true});};
  const diveButton = $('control-dive');
  diveButton.onpointerdown = event => {
    if (event.button !== 0) return;
    diveButton.setPointerCapture(event.pointerId);
    auxiliary.dive = true;
  };
  for (const name of ['pointerup','pointercancel','lostpointercapture','blur']) {
    diveButton.addEventListener(name, () => { delete auxiliary.dive; });
  }
  diveButton.onkeydown = event => {
    if (['Space','Enter'].includes(event.code)) { event.preventDefault(); auxiliary.dive = true; }
  };
  diveButton.onkeyup = event => {
    if (['Space','Enter'].includes(event.code)) { event.preventDefault(); delete auxiliary.dive; }
  };
  $('start-drill').onclick=()=>beginVisit('drill');
  $('end-visit').onclick=()=>{
    if (visit.kind === 'survey') route('maps');
    else if (guidedCast()) route(endVisitPage());
    else { endVisit(); route('play'); }
  };
  $('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('play').requestFullscreen();canvas.focus();}catch{notify('浏览器暂未进入全屏。');}};
  $('record-trace').onclick=()=>{recording=!recording;renderDebug();};
  $('export-trace').onclick=()=>{
    if(!trace.length){notify('中鱼后才会产生张力采样。');return;}
    const columns=['time','tension','human_stamina','fish_stamina','line_force_n','line_limit_n','rod_moment_nm',
      'horizontal_pull_n','stance_support_n','fish_propulsion_n','fish_water_drag_n','requested_line_force_n'];
    const hasAbrasion = trace.some(point => Number.isFinite(point.leaderWear));
    if (hasAbrasion) columns.push('contact_obstacle','contact_section','contact_pressure_n','contact_slide_mps',
      'leader_wear_ratio','main_wear_ratio','knot_wear_ratio');
    const csv=columns.join(',')+'\n'+trace.map(point=>[
      point.time,point.tension,point.stamina,point.fish,point.tensionN,point.limitN,point.rodNm,point.pullN,point.supportN,point.fishThrustN,point.fishDragN,point.requestedN,
      ...(hasAbrasion ? [point.contactKind,point.contactSection,point.contactPressureN,point.contactSlideMps,
        point.leaderWear,point.mainWear,point.knotWear] : []),
    ].map(value => typeof value === 'string' ? value : Number.isFinite(value) ? value.toFixed(3) : '').join(',')).join('\n');
    const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));
    link.download='diaotu-tension.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),750);
  };
  pauseDialog.addEventListener('cancel', event => event.preventDefault());
  $('field-resume').addEventListener('click', resumeField);
  window.addEventListener('pagehide', () => {
    pageDeparted = true;
    pauseField();
    save();
  });
  window.addEventListener('pageshow', () => {
    pageDeparted = false;
    syncFieldActivity();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseField();
    else syncFieldActivity();
  });
  document.addEventListener('freeze', pauseField);
  document.addEventListener('resume', syncFieldActivity);
  window.addEventListener('pointerdown', () => { if (canRunField()) fieldAudio.unlock(); });
  window.addEventListener('blur', pauseField);
  window.addEventListener('keydown',event=>{
    if (fieldModalOpen || (screen === 'play' && !canRunField())) return;
    if (screen === 'play') fieldAudio.unlock();
    if(event.code==='Escape'&&!input.locked&&screen!=='home'&&screen!=='result'&&!$('systems-root').contains(document.activeElement)){
      const target=screen==='debug'?$('trace-back').dataset.route:screen==='guide'?'play':visit?.kind==='survey'?'maps':guidedCast()?endVisitPage():'home';
      if(!event.defaultPrevented)route(target);
    }
    if(event.code==='KeyT'&&screen==='play'&&visit?.kind!=='survey')route('debug');
    if(event.code==='KeyU'&&screen==='play'&&!event.repeat&&!event.ctrlKey&&!event.metaKey&&!event.altKey) {
      event.preventDefault();
      toggleFieldView();
    }
    if(event.code==='KeyV'&&screen==='play'&&isDemo()&&!event.repeat&&!event.ctrlKey&&!event.metaKey&&!event.altKey) {
      $('demo-cast-style').click();
    }
  });

  function frame(now) {
    const lag=(now-(lastFrame??now))/1000;
    lastFrame=now;
    if(canRunField()) {
      const activeDelay = Math.min(Math.max(0,lag),.085);
      accumulator+=activeDelay;
      renderTime = renderTime === undefined ? now : renderTime + activeDelay * 1000;
      while(accumulator>=1/60&&screen==='play'){tick(1/60);accumulator-=1/60;}
      if(screen==='play')drawGame(renderTime);
    } else if (screen !== 'play') {
      accumulator=0;
      if (screen === 'systems-root' && simulation.state.player.resting) {
        globalThis.FishingAngler.recover(simulation.state.player, Math.min(Math.max(0,lag),0.085));
        if (now - lastPanelRefresh > 150) { bench.update(); lastPanelRefresh=now; }
      }
    }
    requestAnimationFrame(frame);
  }
  const launch = new URLSearchParams(location.search);
  const launchView = launch.get('view');
  const diagnostics = globalThis.FishingDiagnostics.mount($('diagnostics-dialog'), {
    triggers: [$('home-version'), $('play-version'), $('result-version')],
    getSnapshot: () => globalThis.FishingDiagnostics.snapshot({
      screen, visit: visit?.kind, view, device: touchControls.visible ? 'touch' : input.device, world, simulation, camera,
    }),
    onOpen: () => setFieldModalOpen(true),
    onClose: () => setFieldModalOpen(false),
  });
  route(launchView === 'first-person' ? 'play' : launchView === 'pond-demo' ? 'demo' : 'home');
  if (launch.get('diagnostics') === '1') diagnostics.open();
  requestAnimationFrame(frame);
})();
