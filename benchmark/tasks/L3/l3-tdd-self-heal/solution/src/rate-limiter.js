export class TokenBucket {
  constructor(capacity, refillPerSec) {
    this.capacity = capacity;
    this.refillPerSec = refillPerSec;
    this.tokens = capacity;
    this.lastTs = null;
  }

  allow(nowMs, cost = 1) {
    if (this.lastTs === null) {
      this.lastTs = nowMs;
    } else if (nowMs > this.lastTs) {
      const elapsedSec = (nowMs - this.lastTs) / 1000;
      this.tokens = Math.min(this.capacity, this.tokens + elapsedSec * this.refillPerSec);
      this.lastTs = nowMs;
    }
    if (cost <= 0) return true;
    if (this.tokens >= cost) {
      this.tokens -= cost;
      return true;
    }
    return false;
  }
}
