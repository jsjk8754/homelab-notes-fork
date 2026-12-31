// Chooses how much to draw on a machine nobody has seen before. It is fed the
// time between frames and answers with a better tier, if there is one.
const SMOOTH = 23; // ms: anything quicker looks fluid

export class Pace {
  constructor(tier, ceiling = tier) {
    Object.assign(this, { tier, ceiling, goal: SMOOTH, fall: null, tried: -1, good: 0 });
    this.rest();
  }
  /** Forget a half-finished measurement, after a pause for instance. */
  rest() { this.sum = this.count = 0; }

  /** Returns true when `tier` has changed. */
  feed(gap, loaded = true) {
    if (gap > 1500) { this.rest(); return false; }
    this.sum += gap; this.count++;
    if (this.count < 45 && this.sum < 900) return false;
    const mean = this.sum / this.count, { tier } = this;
    this.rest();
    // Uploading the acts costs a few frames of its own; judge fairly after that.
    if (mean > Math.max(this.goal, loaded ? 0 : 45)) {
      this.good = 0;
      if (this.tried === tier) this.ceiling = tier - 1;
      this.fall ??= { tier, mean };
      const same = mean > this.fall.mean * .85 && mean < 70;
      if (same && this.fall.tier > tier && (this.fall.tier - tier >= 3 || !tier)) {
        // Far less work, no quicker: the browser is holding frames back, as
        // phones do to save power. Accept its rhythm and draw well again.
        this.goal = mean * 1.2;
        this.tier = Math.min(this.fall.tier, this.ceiling);
        this.fall = null;
      } else this.tier = Math.max(0, tier - (mean > 90 ? 5 : mean > 45 ? 2 : 1));
      return this.tier !== tier;
    }
    this.fall = null;
    if (mean < 19) this.goal = SMOOTH;
    if (mean < this.goal * .77 && tier < this.ceiling && ++this.good > 8) {
      this.good = 0;
      this.tried = this.tier = tier + 1;
      return true;
    }
    return false;
  }
}
