(() => {
  'use strict';

  const safeLow = .15;
  const safeHigh = .75;
  const dragGap = .60;
  const slackConfirm = .35;
  const slackRecovery = .18;

  class FightReview {
    constructor() {
      this.fightSeconds = 0;
      this.sampleSeconds = 0;
      this.safeSeconds = 0;
      this.newtonSeconds = 0;
      this.peakN = null;
      this.peakLimitN = null;
      this.peakRatio = null;
      this.minMarginN = null;
      this.lastRatio = 0;
      this.drag = null;
      this.dragEpisodes = 0;
      this.dragReliefs = 0;
      this.slackSeconds = 0;
      this.recoverySeconds = 0;
      this.slackActive = false;
      this.slackEpisodes = 0;
    }

    sample(state, dt, ending = null) {
      if (!Number.isFinite(dt) || dt <= 0 || (state?.phase !== 'fight' && !ending)) return;
      this.fightSeconds = Number.isFinite(ending?.fightSeconds) ? Math.max(this.fightSeconds, ending.fightSeconds) : this.fightSeconds + dt;
      if (state.netMotion?.capture || (state.phase === 'caught' && state.netFinish?.capture)) return;

      const line = state.line;
      const tension = ending?.tensionNewtons ?? line.tensionNewtons;
      const limit = ending?.limitNewtons ?? line.limitNewtons;
      if (!Number.isFinite(tension) || tension < 0 || !Number.isFinite(limit) || limit <= 0) return;
      const ratio = tension / limit;
      if (this.peakN === null || tension > this.peakN) {
        this.peakN = tension;
        this.peakLimitN = limit;
      }
      this.peakRatio = Math.max(this.peakRatio ?? 0, ratio);
      this.minMarginN = Math.min(this.minMarginN ?? Infinity, limit - tension);
      this.sampleSeconds += dt;
      this.newtonSeconds += tension * dt;
      if (ratio >= safeLow && ratio <= safeHigh) this.safeSeconds += dt;

      const automaticPayout = line.capacity > 0 && (line.payingOut || line.reelMode === 'drag');
      if (!ending) {
        this.observeDrag(automaticPayout, ratio, dt);
        this.observeSlack(line, tension, dt);
      }
      this.lastRatio = ratio;
    }

    observeDrag(payingOut, ratio, dt) {
      if (!this.drag && payingOut) {
        this.drag = { gap: 0, peak: this.lastRatio, recovering: 0, relieved: false };
        this.dragEpisodes++;
      }
      if (!this.drag) return;
      const episode = this.drag;
      episode.peak = Math.max(episode.peak, ratio);
      episode.gap = payingOut ? 0 : episode.gap + dt;
      if (episode.gap > dragGap) {
        this.drag = null;
        return;
      }
      if (episode.relieved) return;
      const easing = episode.peak >= safeHigh && ratio <= safeHigh && episode.peak - ratio >= .08;
      episode.recovering = easing ? episode.recovering + dt : 0;
      if (episode.recovering >= .08) {
        this.dragReliefs++;
        episode.relieved = true;
      }
    }

    observeSlack(line, tension, dt) {
      // The land-and-line model gives a newly seated hook a short settling period.
      const tackle = globalThis.FishingTackle;
      const limp = this.fightSeconds > 1.20 && tension <= (tackle?.NEWTONS_PER_LOAD ?? 95) * .012
        && line.slackLength >= (tackle?.UNITS_PER_METER ?? 25) * .035;
      if (limp) {
        this.recoverySeconds = 0;
        this.slackSeconds += dt;
        if (!this.slackActive && this.slackSeconds >= slackConfirm) {
          this.slackActive = true;
          this.slackEpisodes++;
        }
      } else {
        this.recoverySeconds += dt;
        if (this.recoverySeconds >= slackRecovery) {
          this.slackActive = false;
          this.slackSeconds = 0;
        }
      }
    }

    report() {
      const { fightSeconds, sampleSeconds, peakN, peakLimitN, peakRatio, minMarginN, dragEpisodes, dragReliefs, slackEpisodes } = this;
      return { fightSeconds, sampleSeconds, peakN, peakLimitN, peakRatio, minMarginN,
        minMargin: peakRatio === null ? null : 1 - peakRatio,
        averageN: sampleSeconds ? this.newtonSeconds / sampleSeconds : null,
        safeShare: sampleSeconds ? this.safeSeconds / sampleSeconds : null,
        dragEpisodes, dragReliefs, slackEpisodes,
      };
    }
  }

  const stageNames = {
    cast: '钩饵落水', tap: '试饵轻点', bite: '真口', miss: '错过鱼口',
    'early-strike': '提前提竿', 'short-strike': '提竿行程不足', 'strike-short': '未能钩定', hook: '提竿中鱼',
    'fish-charge': '鱼蓄势', run: '鱼冲刺', return: '鱼回游', reeds: '鱼进障碍区', hold: '鱼打桩',
    tiring: '鱼力衰减', jump: '鱼跃出水', contact: '钓线擦碰', 'contact-clear': '钓线脱离障碍',
    slip: '脚下失稳', 'swim-enter': '离底游泳', 'footing-regained': '重新踩底', 'rod-drop': '松竿自救',
    'rod-pickup': '取回钓组', net: '抄网出手', 'net-miss': '抄网落空', lost: '跑鱼', fallen: '水中失去行动能力',
  };

  function failureTimeline(events) {
    const stages = events.filter(event => Object.hasOwn(stageNames, event.type) && Number.isFinite(event.time));
    if (!stages.length) return [];
    const strike = stages.findIndex(event => event.type === 'hook');
    const beforeStrike = strike < 0 ? stages : stages.slice(0, strike);
    const anchors = [stages.find(event => event.type === 'cast'), beforeStrike.findLast(event => event.type === 'bite'),
      stages[strike], stages.findLast(event => event.type === 'contact'), stages.findLast(event => event.type === 'swim-enter')];
    const visible = new Set([...anchors, ...stages.slice(-6)]);
    return stages.filter(event => visible.has(event)).map(event => {
      let text = event.text;
      if (event.type === 'swim-enter') text = event.pulled ? '鱼线的牵引使双脚离开浅滩。' : '双脚离开水底，开始游泳。';
      if (event.type === 'slip') text = '鱼线的水平拉力超过了脚下的承托。';
      if (Number.isFinite(event.forceN)) text += ` 钩定张力 ${event.forceN.toFixed(1)} N。`;
      return { type: event.type, seconds: Math.max(0, event.time - stages[0].time), label: stageNames[event.type], text };
    });
  }

  function failureReport(state) {
    const outcome = state.outcome;
    if (!outcome) return null;
    const { code, next, evidence = {} } = outcome;
    const facts = [];
    const reading = (label, value, unit, decimals = 1) => {
      if (Number.isFinite(value)) facts.push([label, `${value.toFixed(decimals)} ${unit}`]);
    };
    const seconds = (label, value) => reading(label, value, '秒', value < .1 ? 2 : 1);
    const failure = (cause, title, advice = next) => ({ cause, title, advice, facts, timeline: failureTimeline(state.events ?? []) });

    if (code === 'drowned') {
      reading('结算位置水深', evidence.depthAfter, 'm', 2);
      seconds('离底后经过', evidence.waterSeconds);
      seconds('剩余憋气', evidence.breathSeconds);
      reading('剩余耐力', state.player.stamina, `/ ${state.player.staminaMax}`, 0);
      if (Number.isFinite(evidence.horizontalNewtons) && Number.isFinite(evidence.supportNewtons)) {
        facts.push(['滑脚时水平拉力 / 承托', `${evidence.horizontalNewtons.toFixed(1)} / ${evidence.supportNewtons.toFixed(1)} N`]);
      }
      if (evidence.drownCause === 'breath') {
        reading('头部沉入水下', evidence.submergedDepth, 'm', 2);
        return failure('breath', '水下缺氧', '憋气接近耗尽时停止下潜，等口鼻浮出水面后换气。');
      }
      const pulled = state.events?.some(event => event.type === 'swim-enter' && event.pulled);
      return failure('stamina', '水中耐力耗尽', pulled
        ? '被鱼拉下水时先送竿卸力，必要时松竿，双手游向浅处。'
        : '下水前留出回岸的耐力。体力开始吃紧时转回浅处，上岸休息后再下水。');
    }
    if (code === 'slack') {
      if (evidence.jumped) return failure('jump', '鱼跃甩钩', '鱼跃出水面时压低竿梢，落回水里后再补线。');
      seconds('松线风险累计', evidence.seconds);
      return failure('slack', '持续松线跑鱼');
    }
    if (code === 'exhaustion') {
      seconds('耐力耗尽后仍被拉拽', evidence.seconds);
      return failure('exhaustion', '体力耗尽脱手');
    }
    if (code !== 'abrasion' && code !== 'overload') return null;

    if (evidence.partName) facts.push(['失效部件', evidence.partName]);
    if (evidence.snappedOnShock) {
      reading('瞬间拉力需求', evidence.requestedNewtons, 'N');
      reading('当时钓组承载上限', evidence.limitNewtons, 'N');
      reading('本竿张力峰值', evidence.peakNewtons, 'N');
    } else if (evidence.seconds > 0) {
      reading('失效时张力', evidence.tensionNewtons, 'N');
      reading('当时钓组承载上限', evidence.limitNewtons, 'N');
      seconds('末段连续超限', evidence.seconds);
    }
    if (code === 'abrasion') {
      if (evidence.abrasionName) facts.push(['末次磨线位置', evidence.abrasionName]);
      if (Number.isFinite(evidence.wear)) facts.push(['失效部件磨损', `${Math.round(evidence.wear * 100)}%`]);
      reading('末次接触压力', evidence.abrasion?.pressureN, 'N');
      reading('末次擦过速度', evidence.abrasion?.slideMps, 'm/s', 2);
    }
    if (evidence.trigger === 'wear') return failure('abrasion', '钓线磨损失效');
    if (evidence.snappedOnShock) return failure('shock', '瞬时冲击跑鱼', code === 'abrasion' ? next : state.line.capacity
      ? '鱼急冲时顺势压竿，让渔轮及时出线，避免猛提或反向硬拽。'
      : '鱼急冲时先送竿，脚下稳时顺鱼方向跟一步，缓冲冲击。');
    return code === 'abrasion' ? failure('abrasion', '磨损后超载跑鱼') : failure('overload', '持续超载跑鱼');
  }

  globalThis.FishingAfterAction = { create: () => new FightReview(), failureReport, safeLow, safeHigh };
})();
