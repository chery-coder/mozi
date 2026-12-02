import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) throw new Error('usage: node setup.mjs <workspace>');
mkdirSync(join(dir, 'src'), { recursive: true });

writeFileSync(
  join(dir, 'src', 'rate-limiter.js'),
  `export class TokenBucket {
  constructor(capacity, refillPerSec) {
    this.capacity = capacity;
    this.refillPerSec = refillPerSec;
    this.tokens = capacity;
    this.lastTs = 0;
  }

  allow(nowMs, cost = 1) {
    // Bug 1: 未按经过时间补充令牌
    // Bug 2: 允许超过 capacity 或消耗后变为负数
    if (this.tokens >= cost) {
      this.tokens -= cost;
      return true;
    }
    return false;
  }
}
`,
);
