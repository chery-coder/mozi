// 初始化评测仓库：node setup.mjs <workspace>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) throw new Error('usage: node setup.mjs <workspace>');
mkdirSync(join(dir, 'src', 'services'), { recursive: true });

writeFileSync(
  join(dir, 'src', 'types.js'),
  `export function createBillingOrder(id, cents) {
  return { id, cents, currency: 'CNY' };
}
`,
);

writeFileSync(
  join(dir, 'src', 'services', 'checkout.js'),
  `import { createBillingOrder } from '../types.js';

export function checkout(id, yuan) {
  return createBillingOrder(id, Math.round(yuan * 100));
}
`,
);

writeFileSync(
  join(dir, 'src', 'services', 'invoice.js'),
  `import { createBillingOrder } from '../types.js';

export function draftInvoice(id, cents) {
  const order = createBillingOrder(id, cents);
  return \`INV-\${order.id}:\${order.cents}\`;
}
`,
);
