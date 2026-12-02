import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.argv[2];
const { TokenBucket } = await import(pathToFileURL(join(dir, 'src/rate-limiter.js')));

const tb = new TokenBucket(2, 1);
assert.equal(tb.allow(1000), true);
assert.equal(tb.allow(1000), true);
assert.equal(tb.allow(1000), false, '耗尽后应拒绝');
assert.equal(tb.allow(1500), false, '0.5s 仅补充 0.5 令牌，仍不足 1');
assert.equal(tb.allow(2000), true, '1s 补充 1 令牌应放行');
assert.equal(tb.allow(9000, 2), true, '长时间补充不得超过容量 2，消耗 2 应成功');
assert.equal(tb.allow(9000, 1), false, '容量上限为 2，消耗 2 后应立即归零');
assert.equal(tb.allow(8000, 0), true, '时钟回拨且 cost=0 应放行');

console.log('l3-tdd-self-heal: OK');
