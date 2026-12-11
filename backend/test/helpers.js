import { createApp } from '../src/app.js';
import { createDevVerifier } from '../src/auth.js';
import { signPayload } from '../src/hmac.js';
import { createMemoryStorage } from '../src/storage/memory.js';
import { createMemoryStore } from '../src/store/memory.js';

export const SECRET = 'test-secret';

export function buildTestApp({ weather = { city: 'Antalya', temperature: 18, description: 'Açık', code: 0 }, random = () => 0 } = {}) {
  const store = createMemoryStore();
  const storage = createMemoryStorage();
  let clock = new Date('2026-12-11T10:00:00Z');
  const app = createApp({
    verifyAccessToken: createDevVerifier(),
    store,
    storage,
    callbackSecret: SECRET,
    currentWeather: async () => weather,
    allowedOrigins: ['http://localhost:5173'],
    now: () => {
      clock = new Date(clock.getTime() + 1000);
      return clock;
    },
    random,
    logger: { error() {} },
  });
  return { app, store, storage };
}

export function signedHeaders(body, { secret = SECRET, timestamp = Date.now() } = {}) {
  const text = JSON.stringify(body);
  return {
    'content-type': 'application/json',
    'x-dolabim-timestamp': String(timestamp),
    'x-dolabim-signature': signPayload(secret, String(timestamp), text),
  };
}
