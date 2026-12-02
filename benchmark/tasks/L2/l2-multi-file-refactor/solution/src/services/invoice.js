import { createPaymentIntent } from '../types.js';

export function draftInvoice(id, cents) {
  const intent = createPaymentIntent(id, cents);
  return `INV-${intent.id}:${intent.amountCents}`;
}
