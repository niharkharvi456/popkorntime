import { createHmac, timingSafeEqual } from 'node:crypto'

function verifySignature(message, signature, secret) {
  if (typeof secret !== 'string' || !secret || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) {
    return false
  }
  const expected = createHmac('sha256', secret).update(message).digest()
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'))
}

export function verifyCheckoutSignature({ orderId, paymentId, signature }, secret) {
  return typeof orderId === 'string' && typeof paymentId === 'string'
    && /^order_[a-z0-9]+$/i.test(orderId) && /^pay_[a-z0-9]+$/i.test(paymentId)
    && verifySignature(`${orderId}|${paymentId}`, signature, secret)
}

export function verifyWebhookSignature(rawBody, signature, webhookSecret) {
  return Buffer.isBuffer(rawBody) && verifySignature(rawBody, signature, webhookSecret)
}
