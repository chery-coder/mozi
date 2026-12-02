export function createPaymentIntent(id, amountCents, currency = 'CNY') {
  return { id, amountCents, currency };
}
