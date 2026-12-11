import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import { nearestPaletteColor } from '../../../backend/src/palette.js';
import { analyzeImage } from '../src/analyze.js';
import { dominantColors, kMeans, toHex } from '../src/colors.js';
import { createHandler, parseUploadKey, signPayload } from '../src/handler.js';

const USER = 'aaaaaaaa-0000-0000-0000-000000000001';
const ITEM = '3f2c1d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f';

async function garmentPhoto({ garment, background, width = 800, height = 1000, format = 'jpeg', stripe = null }) {
  const layers = [
    {
      input: await sharp({ create: { width: 440, height: 600, channels: 3, background: garment } }).png().toBuffer(),
      left: 180,
      top: 200,
    },
  ];
  if (stripe) {
    layers.push({
      input: await sharp({ create: { width: 440, height: 120, channels: 3, background: stripe } }).png().toBuffer(),
      left: 180,
      top: 440,
    });
  }
  return sharp({ create: { width, height, channels: 3, background } }).composite(layers)[format]().toBuffer();
}

describe('colour clustering', () => {
  it('finds two clear clusters', () => {
    const pixels = [...Array(60).fill([10, 10, 10]), ...Array(40).fill([250, 250, 250])];
    const clusters = kMeans(pixels, 2);
    assert.deepEqual(clusters.map((cluster) => toHex(cluster.rgb)), ['#0a0a0a', '#fafafa']);
    assert.equal(clusters[0].share, 0.6);
  });

  it('ignores the background colour', () => {
    const centerPixels = [...Array(70).fill([200, 30, 40]), ...Array(30).fill([245, 245, 245])];
    const colors = dominantColors({ centerPixels, background: [246, 246, 246] });
    assert.equal(colors.length, 1);
    assert.equal(colors[0].hex, '#c81e28');
    assert.equal(colors[0].share, 1);
  });

  it('keeps the only colour even if it matches the background', () => {
    const centerPixels = Array(50).fill([240, 240, 240]);
    const colors = dominantColors({ centerPixels, background: [240, 240, 240] });
    assert.equal(colors.length, 1);
  });
});

describe('image analysis', () => {
  it('detects a navy sweater on a white wall', async () => {
    const photo = await garmentPhoto({ garment: { r: 31, g: 42, b: 68 }, background: { r: 245, g: 245, b: 245 } });
    const result = await analyzeImage(photo);
    assert.equal(nearestPaletteColor(result.colors[0].hex).name, 'Lacivert');
    assert.ok(result.colors[0].share > 0.8);
    const thumbnail = await sharp(result.thumbnail).metadata();
    assert.equal(thumbnail.format, 'webp');
    assert.equal(thumbnail.width, 300);
    assert.equal(thumbnail.height, 375);
    assert.equal(result.width, 800);
  });

  it('detects a red T-shirt on a wooden floor', async () => {
    const photo = await garmentPhoto({ garment: { r: 192, g: 40, b: 40 }, background: { r: 150, g: 110, b: 70 }, format: 'png' });
    const result = await analyzeImage(photo);
    assert.equal(nearestPaletteColor(result.colors[0].hex).name, 'Kırmızı');
  });

  it('reports a striped shirt with two colours', async () => {
    const photo = await garmentPhoto({
      garment: { r: 245, g: 245, b: 245 },
      stripe: { r: 31, g: 42, b: 68 },
      background: { r: 120, g: 120, b: 120 },
    });
    const result = await analyzeImage(photo);
    const names = result.colors.map((color) => nearestPaletteColor(color.hex).name);
    assert.ok(names.includes('Beyaz'), names.join(','));
    assert.ok(names.includes('Lacivert'), names.join(','));
  });

  it('keeps small images at their size', async () => {
    const photo = await sharp({ create: { width: 120, height: 160, channels: 3, background: '#2e8b57' } }).webp().toBuffer();
    const result = await analyzeImage(photo);
    const thumbnail = await sharp(result.thumbnail).metadata();
    assert.equal(thumbnail.width, 120);
    assert.equal(nearestPaletteColor(result.colors[0].hex).name, 'Yeşil');
  });

  it('fails on a file that is not an image', async () => {
    await assert.rejects(analyzeImage(Buffer.from('not an image')));
  });
});

describe('upload keys', () => {
  it('parses valid keys and builds the thumbnail key', () => {
    assert.deepEqual(parseUploadKey(`uploads/${USER}/${ITEM}.jpg`), {
      key: `uploads/${USER}/${ITEM}.jpg`,
      userId: USER,
      itemId: ITEM,
      thumbnailKey: `thumbnails/${USER}/${ITEM}.webp`,
    });
  });

  it('rejects other keys', () => {
    for (const key of [`thumbnails/${USER}/${ITEM}.webp`, `uploads/${USER}/../x.jpg`, `uploads/${USER}/${ITEM}.gif`, 'uploads/a+b/c.jpg']) {
      assert.equal(parseUploadKey(key), null, key);
    }
  });
});

function s3Event(key, size = 1000) {
  return { Records: [{ s3: { bucket: { name: 'dolabim-test' }, object: { key, size } } }] };
}

function fakes({ responses = [200], analyze } = {}) {
  const stored = new Map();
  const calls = [];
  const s3 = {
    async getObject(bucket, key) {
      return Buffer.from(`${bucket}/${key}`);
    },
    async putObject(bucket, key, body, contentType) {
      stored.set(key, { body, contentType });
    },
  };
  const queue = [...responses];
  const fetchImpl = async (url, options) => {
    calls.push({ url, ...options });
    const status = queue.length > 1 ? queue.shift() : queue[0];
    return { ok: status >= 200 && status < 300, status };
  };
  const handler = createHandler({
    s3,
    getSecret: async () => 'secret',
    apiUrl: 'https://api.example/',
    fetchImpl,
    analyze: analyze || (async () => ({ thumbnail: Buffer.from('thumb'), width: 800, height: 1000, colors: [{ hex: '#1f2a44', share: 1 }] })),
    now: () => 1_700_000_000_000,
    retryDelayMs: 1,
  });
  return { handler, stored, calls };
}

describe('S3 event handler', () => {
  it('stores the thumbnail and sends a signed callback', async () => {
    const { handler, stored, calls } = fakes();
    const result = await handler(s3Event(`uploads/${USER}/${ITEM}.jpg`));
    assert.equal(result.processed, 1);
    assert.equal(stored.get(`thumbnails/${USER}/${ITEM}.webp`).contentType, 'image/webp');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.example/internal/processed');
    const body = JSON.parse(calls[0].body);
    assert.equal(body.status, 'ready');
    assert.equal(body.thumbnailKey, `thumbnails/${USER}/${ITEM}.webp`);
    assert.equal(calls[0].headers['x-dolabim-signature'], signPayload('secret', '1700000000000', calls[0].body));
  });

  it('decodes URL-encoded keys', async () => {
    const { handler, calls } = fakes();
    await handler(s3Event(`uploads/${USER}/${ITEM}.jpg`.replace(/\//g, '%2F')));
    assert.equal(JSON.parse(calls[0].body).key, `uploads/${USER}/${ITEM}.jpg`);
  });

  it('ignores keys outside uploads/', async () => {
    const { handler, calls } = fakes();
    const result = await handler(s3Event(`thumbnails/${USER}/${ITEM}.webp`));
    assert.equal(result.results[0].skipped, true);
    assert.equal(calls.length, 0);
  });

  it('reports files that are too large without downloading them', async () => {
    let analysed = false;
    const { handler, calls } = fakes({
      analyze: async () => {
        analysed = true;
      },
    });
    await handler(s3Event(`uploads/${USER}/${ITEM}.jpg`, 20 * 1024 * 1024));
    assert.equal(analysed, false);
    assert.equal(JSON.parse(calls[0].body).status, 'failed');
  });

  it('reports images that cannot be read', async () => {
    const { handler, calls, stored } = fakes({
      analyze: async () => {
        throw new Error('bad image');
      },
    });
    const result = await handler(s3Event(`uploads/${USER}/${ITEM}.png`));
    assert.equal(result.results[0].status, 'failed');
    assert.equal(stored.size, 0);
    assert.equal(JSON.parse(calls[0].body).status, 'failed');
  });

  it('retries when the API is temporarily down', async () => {
    const { handler, calls } = fakes({ responses: [503, 502, 200] });
    await handler(s3Event(`uploads/${USER}/${ITEM}.jpg`));
    assert.equal(calls.length, 3);
  });

  it('accepts a deleted item without failing', async () => {
    const { handler, calls } = fakes({ responses: [404] });
    const result = await handler(s3Event(`uploads/${USER}/${ITEM}.jpg`));
    assert.equal(result.results[0].status, 'ready');
    assert.equal(calls.length, 1);
  });

  it('fails when the API rejects the signature', async () => {
    const { handler } = fakes({ responses: [401] });
    await assert.rejects(handler(s3Event(`uploads/${USER}/${ITEM}.jpg`)), /401/);
  });
});
