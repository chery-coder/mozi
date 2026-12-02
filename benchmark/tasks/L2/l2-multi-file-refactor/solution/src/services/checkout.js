import { createPaymentIntent } from '../types.js';

export function checkout(id, yuan) {
  return createPaymentIntent(id, Math.round(yuan * 100));
}
