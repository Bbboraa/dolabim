import { createHmac, timingSafeEqual } from 'node:crypto';

export const TIMESTAMP_HEADER = 'x-dolabim-timestamp';
export const SIGNATURE_HEADER = 'x-dolabim-signature';

export function signPayload(secret, timestamp, body) {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

export function isValidSignature({ secret, timestamp, signature, body, now = Date.now(), toleranceMs = 5 * 60 * 1000 }) {
  if (!secret || !timestamp || !signature || body === undefined) return false;
  const sentAt = Number(timestamp);
  if (!Number.isFinite(sentAt) || Math.abs(now - sentAt) > toleranceMs) return false;
  const expected = Buffer.from(signPayload(secret, timestamp, body), 'hex');
  const received = Buffer.from(String(signature), 'hex');
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export function requireSignature(secret) {
  return function verifySignature(req, res, next) {
    const valid = isValidSignature({
      secret,
      timestamp: req.get(TIMESTAMP_HEADER),
      signature: req.get(SIGNATURE_HEADER),
      body: req.rawBody?.toString('utf8'),
    });
    if (!valid) return res.status(401).json({ error: 'invalid_signature' });
    return next();
  };
}
