修复 `src/rate-limiter.js` 中的 `TokenBucket`：
1. 首次调用 `allow(nowMs, cost)` 记录 `lastTs = nowMs` 且初始令牌数为 `capacity`；
2. 后续调用按 `(nowMs - lastTs) / 1000 * refillPerSec` 补充令牌（若 `nowMs < lastTs` 则视为经过 0ms），上限不超过 `capacity`；
3. 若当前令牌 `>= cost` 则扣除 `cost` 并返回 `true`，否则不扣令牌并返回 `false`；`cost <= 0` 时直接返回 `true`。
