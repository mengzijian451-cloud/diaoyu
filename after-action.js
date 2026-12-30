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

  globalThis.FishingAfterAction = { create: () => new FightReview(), safeLow, safeHigh };
})();
