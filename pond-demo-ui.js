(() => {
  'use strict';

  const siteColors = { shore: '#bfe18f', wade: '#efbc7e', branch: '#cdb8fa' };
  const siteNotes = {
    shore: '脚下硬，能退也能侧移。先把鱼带向明水。',
    wade: '站得近，脚下却滑。鱼往深坎冲时，先送竿，再向干地侧撤。',
    branch: '头顶的枝横过抛投路线。从枝下低位侧送，留意竿尖净空。',
  };

  function element(tag, name, text) {
    const node = document.createElement(tag);
    if (name) node.className = name;
    if (text) node.textContent = text;
    return node;
  }

  function drawSites(canvas, world, choice) {
    const context = canvas.getContext('2d');
    const { width, height } = canvas;
    const points = [world.comparison.target, ...Object.values(world.starts)];
    const minX = Math.min(...points.map(point => point.x)) - 50;
    const maxX = Math.max(...points.map(point => point.x)) + 45;
    const minY = Math.min(...points.map(point => point.y)) - 38;
    const maxY = Math.max(...points.map(point => point.y)) + 40;
    const xy = ({x, y}) => [26 + (x - minX) / (maxX - minX) * (width - 52), 20 + (y - minY) / (maxY - minY) * (height - 40)];
    const dot = (point, radius, color) => {
      context.fillStyle = color;
      context.beginPath();
      context.arc(...xy(point), radius, 0, Math.PI * 2);
      context.fill();
    };
    context.fillStyle = '#283a29';
    context.fillRect(0, 0, width, height);
    const water = context.createLinearGradient(80, 0, width, height);
    water.addColorStop(0, '#538673');
    water.addColorStop(1, '#163f40');
    context.beginPath();
    for (const [index, point] of world.pond.entries()) {
      if (index === 0) context.moveTo(...xy(point));
      else context.lineTo(...xy(point));
    }
    context.closePath();
    context.fillStyle = water;
    context.fill();
    context.strokeStyle = '#a5c58b';
    context.lineWidth = 1;
    context.stroke();
    const target = world.comparison.target;
    for (const [id, start] of Object.entries(world.starts)) {
      const color = siteColors[id];
      context.beginPath();
      context.setLineDash(id === choice ? [] : [4, 5]);
      context.strokeStyle = id === choice ? color : '#d3efc585';
      context.lineWidth = id === choice ? 2.2 : 1.1;
      context.moveTo(...xy(start));
      context.lineTo(...xy(target));
      context.stroke();
      dot(start, id === choice ? 7 : 5, color);
      const [x, y] = xy(start);
      context.font = id === choice ? 'bold 14px Microsoft YaHei, sans-serif' : '13px Microsoft YaHei, sans-serif';
      context.fillStyle = color;
      context.fillText(world.scenarios[id].name, Math.max(9, x - 36), y - 12);
    }
    context.setLineDash([]);
    dot(target, 11, '#f9de8e49');
    dot(target, 5, '#ffe3a0');
    const [x, y] = xy(target);
    context.fillStyle = '#ffe3a0';
    context.font = 'bold 13px Microsoft YaHei, sans-serif';
    context.textAlign = 'right';
    context.fillText('共同落点', x + 17, y - 14);
    context.textAlign = 'start';
  }

  function setup(world, choice, reports, select) {
    const host = document.getElementById('demo-stations');
    const items = Object.entries(world.scenarios).map(([id, station]) => {
      const tile = element('button', 'demo-station glass');
      tile.type = 'button';
      tile.dataset.demoStation = id;
      tile.setAttribute('aria-pressed', String(id === choice));
      tile.style.setProperty('--site-color', siteColors[id]);
      const key = element('span', 'demo-station-key');
      key.setAttribute('aria-hidden', 'true');
      tile.append(key, element('strong', '', station.name), element('span', '', siteNotes[id]));
      const start = world.starts[id];
      const target = world.comparison.target;
      const distance = Math.hypot(start.x - target.x, start.y - target.y) / 25;
      const footing = world.sample(start.x, start.y);
      tile.append(element('span', '', '离落点 ' + distance.toFixed(1) + ' 米 · ' +
        (footing.wet ? '脚下水深 ' + footing.depth.toFixed(2) + ' 米' : '干岸')));
      if (reports.has(id)) tile.append(element('small', '', '最近一竿 · ' + reports.get(id)));
      tile.addEventListener('click', () => {
        select(id);
        host.querySelector('[data-demo-station="' + id + '"]')?.focus({ preventScroll:true });
      });
      return tile;
    });
    host.replaceChildren(...items);
    document.getElementById('demo-enter').textContent = '到' + world.scenarios[choice].name;
    drawSites(document.getElementById('demo-map'), world, choice);
  }

  function play(state) {
    const course = document.getElementById('demo-course');
    const current = state.netMotion || state.canNet || state.phase === 'caught' ? 4 : state.phase === 'fight' ? 3 :
      ['waiting', 'bite'].includes(state.phase) ? 2 : state.phase === 'casting' || state.baited ? 1 : 0;
    for (const [index, item] of [...course.children].entries()) {
      item.setAttribute('aria-current', index === current ? 'step' : 'false');
    }
    const indicator = document.getElementById('demo-float');
    indicator.hidden = !state.bobber || !['waiting', 'bite'].includes(state.phase);
    if (!indicator.hidden) {
      indicator.style.setProperty('--float-dip', (Math.max(0, Math.min(1, state.bobber.signal)) * 23).toFixed(1) + 'px');
      indicator.dataset.take = String(state.phase === 'bite');
    }
  }

  function resultTitle(state) {
    if (state.phase === 'caught') return '抄鱼成功';
    if (state.phase === 'fallen') return state.player.drownCause === 'breath' ? '水下缺氧' : '水中耐力耗尽';
    return ({ tip:'断竿跑鱼', hook:'鱼钩拉开', leader:'子线断了', main:'主线断了', knot:'结节断了' })[state.line.failurePart] ?? '鱼跑了';
  }

  function report(host, { state, world, peak, trace, retry, choose }) {
    const card = element('article', 'demo-review glass');
    const header = element('header');
    const fish = state.comparison.fish;
    const station = world.scenarios[state.scenario];
    const outcome = state.outcome;
    const evidence = outcome?.evidence ?? {};
    const title = element('h1', '', resultTitle(state));
    title.id = 'result-title';
    const reason = element('p', '', outcome?.reason || state.reason || '鱼头进入网口，这一竿成功。');
    reason.id = 'demo-outcome';
    header.append(element('small', '', station.name + ' · ' + fish.name + ' ' + fish.tag + ' · ' + fish.weight.toFixed(2) + ' kg · 同一落点'), title, reason);
    card.append(header);

    const percent = value => Math.round(value * 100) + '%';
    const meters = value => value.toFixed(2) + ' m';
    const newtons = value => Math.round(value) + ' N';
    const peakRatio = percent(Math.max(peak, evidence.ratio ?? 0));
    const metrics = [
      ['瞬时张力峰值', Number.isFinite(evidence.peakNewtons) ? newtons(evidence.peakNewtons) + ' · ' + peakRatio : peakRatio],
      ['结算时耐力', Math.round(state.player.stamina) + ' / ' + state.player.staminaMax],
    ];
    if (Number.isFinite(evidence.depthBefore)) metrics.push([evidence.terrain ? '开始滑脚时水深' : '开始游泳时水深', meters(evidence.depthBefore)]);
    if (Number.isFinite(evidence.depthAfter)) metrics.push(['结算位置水深', meters(evidence.depthAfter)]);
    if (Number.isFinite(evidence.submergedDepth)) metrics.push(['头部沉入水下', meters(evidence.submergedDepth)]);
    if (Number.isFinite(evidence.waterSeconds)) metrics.push(['离底后经过', evidence.waterSeconds.toFixed(1) + ' 秒']);
    if (Number.isFinite(evidence.breathSeconds)) metrics.push(['结算时剩余憋气', evidence.breathSeconds.toFixed(1) + ' 秒']);
    if (Number.isFinite(evidence.horizontalNewtons) && Number.isFinite(evidence.supportNewtons)) {
      metrics.push(['失稳时水平拉力', newtons(evidence.horizontalNewtons)], ['当时脚下承托', newtons(evidence.supportNewtons)]);
    } else if (Number.isFinite(evidence.load) && Number.isFinite(evidence.support)) {
      const leverage = evidence.support > 0 ? (evidence.load / evidence.support).toFixed(2) + ' 倍' : '无有效承托';
      metrics.push(['水平拉力相比承托', leverage]);
    }
    if (Number.isFinite(evidence.wear)) metrics.push(['受损线段磨损', percent(evidence.wear)]);
    if (evidence.snappedOnShock) metrics.push(['失效前冲击需求', newtons(evidence.requestedNewtons)], ['当时部件承载上限', newtons(evidence.limitNewtons)]);
    if (Number.isFinite(evidence.rodMomentNm)) metrics.push(['结算前竿柄力矩', evidence.rodMomentNm.toFixed(1) + ' N·m']);
    if (evidence.castStyle) metrics.push(['本竿抛法', evidence.castStyle === 'side' ? '低位侧抛' : '正抛']);
    if (Number.isFinite(evidence.seconds)) metrics.push([outcome.code === 'slack' ? '松线时长' : '异常持续', evidence.seconds.toFixed(1) + ' 秒']);
    if (Number.isFinite(evidence.fightSeconds)) metrics.push(['搏鱼时间', evidence.fightSeconds.toFixed(1) + ' 秒']);
    if (Number.isFinite(evidence.fishDepth)) metrics.push(['入网时鱼的深度', meters(evidence.fishDepth)]);
    if (Number.isFinite(evidence.netDistance)) metrics.push(['入网时人与鱼的距离', meters(evidence.netDistance)]);
    const dl = element('dl', 'demo-review-metrics');
    for (const [name, value] of metrics) {
      const pair = element('div');
      pair.append(element('dt', '', name), element('dd', '', value));
      dl.append(pair);
    }
    card.append(dl);

    if (outcome?.next) card.append(element('p', 'demo-advice', outcome.next));
    const details = element('details');
    details.open = true;
    details.append(element('summary', '', '这一竿发生了什么'));
    const timeline = element('ol', 'demo-event-log');
    const excluded = new Set(['ready', 'hint']);
    const blocked = state.comparison.castBlocks.map(block => ({ time:block.time, text:block.reason }));
    const events = state.events.filter(event => !excluded.has(event.type) && event.type !== 'cast-blocked' && event.text);
    for (const event of [...blocked.slice(-2), ...events.slice(-14)].sort((a,b) => a.time - b.time)) {
      const row = element('li');
      row.append(element('time', '', event.time.toFixed(1) + ' 秒'), element('span', '', event.text));
      timeline.append(row);
    }
    details.append(timeline);
    card.append(details);
    if (trace.length > 1) {
      const plot = element('details');
      plot.append(element('summary', '', '查看搏鱼过程中的张力'));
      const graph = element('canvas', 'demo-review-chart');
      graph.width = 900;
      graph.height = 202;
      graph.setAttribute('aria-label', '本竿的实际张力变化曲线');
      plot.append(graph);
      globalThis.FishingReadouts.trace(graph, trace);
      card.append(plot);
    }
    const actions = element('div', 'demo-review-actions');
    const again = element('button', 'glass primary', '同一站重试');
    again.id = 'demo-retry';
    again.onclick = retry;
    const change = element('button', 'glass', '换个站位');
    change.id = 'demo-change-station';
    change.onclick = choose;
    actions.append(again, change);
    card.append(actions);
    host.replaceChildren(card);
    return title.textContent + ' · 峰值张力 ' + peakRatio;
  }

  globalThis.FishingPondDemoUI = { setup, play, report };
})();
