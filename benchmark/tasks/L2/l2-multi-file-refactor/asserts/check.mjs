import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.argv[2];
for (const rel of ['src/types.js', 'src/services/checkout.js', 'src/services/invoice.js']) {
  const src = readFileSync(join(dir, rel), 'utf8');
  assert.ok(!src.includes('createBillingOrder'), `${rel} 不得再残留旧名 createBillingOrder`);
}

const types = await import(pathToFileURL(join(dir, 'src/types.js')));
assert.equal(typeof types.createPaymentIntent, 'function');
assert.deepEqual(types.createPaymentIntent('o1', 500, 'USD'), {
  id: 'o1',
  amountCents: 500,
  currency: 'USD',
});

const checkout = await import(pathToFileURL(join(dir, 'src/services/checkout.js')));
assert.deepEqual(checkout.checkout('o2', 12.5), { id: 'o2', amountCents: 1250, currency: 'CNY' });

const invoice = await import(pathToFileURL(join(dir, 'src/services/invoice.js')));
assert.equal(invoice.draftInvoice('o3', 990), 'INV-o3:990');

console.log('l2-multi-file-refactor: OK');
