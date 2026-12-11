import { createHmac } from 'node:crypto';
import { analyzeImage } from './analyze.js';

export const MAX_OBJECT_BYTES = 10 * 1024 * 1024;
const UPLOAD_KEY_PATTERN = /^uploads\/([A-Za-z0-9-]{3,64})\/([0-9a-f-]{36})\.(jpg|png|webp)$/;
const CALLBACK_ATTEMPTS = 3;

export function parseUploadKey(rawKey) {
  const key = decodeURIComponent(String(rawKey).replace(/\+/g, ' '));
  const match = UPLOAD_KEY_PATTERN.exec(key);
  if (!match) return null;
  return { key, userId: match[1], itemId: match[2], thumbnailKey: `thumbnails/${match[1]}/${match[2]}.webp` };
}

export function signPayload(secret, timestamp, body) {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

function log(severity, message, details = {}) {
  console.log(JSON.stringify({ severity, message, ...details }));
}

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export function createHandler({ s3, getSecret, apiUrl, fetchImpl = fetch, analyze = analyzeImage, now = Date.now, retryDelayMs = 500 }) {
  async function notifyApi(payload) {
    const secret = await getSecret();
    const body = JSON.stringify(payload);
    for (let attempt = 1; attempt <= CALLBACK_ATTEMPTS; attempt += 1) {
      const timestamp = String(now());
      try {
        const response = await fetchImpl(`${apiUrl.replace(/\/$/, '')}/internal/processed`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-dolabim-timestamp': timestamp,
            'x-dolabim-signature': signPayload(secret, timestamp, body),
          },
          body,
          signal: AbortSignal.timeout(5000),
        });
        if (response.ok || response.status === 404) return response.status;
        if (response.status < 500) throw Object.assign(new Error(`API rejected callback: ${response.status}`), { permanent: true });
        log('WARNING', 'Callback failed, retrying', { status: response.status, attempt });
      } catch (error) {
        if (error.permanent || attempt === CALLBACK_ATTEMPTS) throw error;
        log('WARNING', 'Callback error, retrying', { error: error.message, attempt });
      }
      await wait(retryDelayMs * attempt);
    }
    throw new Error('API callback failed');
  }

  async function processRecord(record) {
    const bucket = record.s3.bucket.name;
    const parsed = parseUploadKey(record.s3.object.key);
    if (!parsed) {
      log('WARNING', 'Ignoring unexpected key', { key: record.s3.object.key });
      return { skipped: true };
    }
    const { key, thumbnailKey, itemId } = parsed;
    const size = Number(record.s3.object.size || 0);

    if (size > MAX_OBJECT_BYTES) {
      await notifyApi({ key, status: 'failed', error: 'Dosya çok büyük (en fazla 10 MB).' });
      return { itemId, status: 'failed' };
    }

    let result;
    try {
      const buffer = await s3.getObject(bucket, key);
      result = await analyze(buffer);
    } catch (error) {
      log('ERROR', 'Image could not be analysed', { key, error: error.message });
      await notifyApi({ key, status: 'failed', error: 'Görsel okunamadı. JPEG, PNG veya WEBP bir fotoğraf deneyin.' });
      return { itemId, status: 'failed' };
    }

    await s3.putObject(bucket, thumbnailKey, result.thumbnail, 'image/webp');
    const callbackStatus = await notifyApi({
      key,
      thumbnailKey,
      status: 'ready',
      colors: result.colors,
      width: result.width,
      height: result.height,
    });
    log('INFO', 'Item analysed', { itemId, colors: result.colors, callbackStatus });
    return { itemId, status: 'ready', colors: result.colors };
  }

  return async function handler(event) {
    const records = event?.Records || [];
    const results = [];
    for (const record of records) {
      if (!record.s3) continue;
      results.push(await processRecord(record));
    }
    return { processed: results.length, results };
  };
}
