import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { buildTestApp, signedHeaders } from './helpers.js';

const USER = 'user-aaaa';
const OTHER = 'user-bbbb';
const auth = (user = USER) => ({ authorization: `Bearer ${user}` });

async function addItem(app, { category = 'ust', season = 'hepsi', name = 'Kazak', user = USER } = {}) {
  const response = await request(app)
    .post('/api/items')
    .set(auth(user))
    .send({ category, season, name, contentType: 'image/jpeg' });
  assert.equal(response.status, 201);
  return response.body.item;
}

async function process(app, item, colors, user = USER) {
  const body = {
    key: item.originalKey,
    thumbnailKey: `thumbnails/${user}/${item.id}.webp`,
    status: 'ready',
    colors,
    width: 300,
    height: 400,
  };
  const response = await request(app).post('/internal/processed').set(signedHeaders(body)).send(JSON.stringify(body));
  assert.equal(response.status, 200);
}

describe('authentication', () => {
  it('rejects requests without a token', async () => {
    const { app } = buildTestApp();
    const response = await request(app).get('/api/items');
    assert.equal(response.status, 401);
  });

  it('rejects malformed tokens', async () => {
    const { app } = buildTestApp();
    const response = await request(app).get('/api/items').set({ authorization: 'Bearer !!' });
    assert.equal(response.status, 401);
  });

  it('answers health checks without a token', async () => {
    const { app } = buildTestApp();
    const response = await request(app).get('/health');
    assert.equal(response.status, 200);
  });
});

describe('items', () => {
  it('creates an item and returns a presigned upload', async () => {
    const { app } = buildTestApp();
    const response = await request(app)
      .post('/api/items')
      .set(auth())
      .send({ category: 'ust', season: 'kis', name: 'Lacivert kazak', contentType: 'image/png' });
    assert.equal(response.status, 201);
    assert.equal(response.body.item.status, 'processing');
    assert.match(response.body.item.originalKey, new RegExp(`^uploads/${USER}/[0-9a-f-]{36}\\.png$`));
    assert.equal(response.body.upload.fields['Content-Type'], 'image/png');
  });

  it('validates category, season and content type', async () => {
    const { app } = buildTestApp();
    const bad = [
      { category: 'sapka', contentType: 'image/jpeg' },
      { category: 'ust', season: 'bahar', contentType: 'image/jpeg' },
      { category: 'ust', contentType: 'image/gif' },
      { category: 'ust', contentType: 'image/jpeg', name: 'x'.repeat(61) },
    ];
    for (const body of bad) {
      const response = await request(app).post('/api/items').set(auth()).send(body);
      assert.equal(response.status, 400, JSON.stringify(body));
    }
  });

  it('keeps every user wardrobe separate', async () => {
    const { app } = buildTestApp();
    const item = await addItem(app);
    const own = await request(app).get('/api/items').set(auth());
    const other = await request(app).get('/api/items').set(auth(OTHER));
    assert.equal(own.body.items.length, 1);
    assert.equal(other.body.items.length, 0);
    const stolen = await request(app).get(`/api/items/${item.id}`).set(auth(OTHER));
    assert.equal(stolen.status, 404);
  });

  it('lets the user correct the detected colour', async () => {
    const { app } = buildTestApp();
    const item = await addItem(app);
    await process(app, item, [{ hex: '#c0392b', share: 0.8 }]);
    const response = await request(app).patch(`/api/items/${item.id}`).set(auth()).send({ colorName: 'Bordo' });
    assert.equal(response.status, 200);
    assert.equal(response.body.item.primaryColor.name, 'Bordo');
    assert.equal(response.body.item.colorOverridden, true);
    const invalid = await request(app).patch(`/api/items/${item.id}`).set(auth()).send({ colorName: 'Gökkuşağı' });
    assert.equal(invalid.status, 400);
  });

  it('counts how often an item is worn', async () => {
    const { app } = buildTestApp();
    const item = await addItem(app);
    await request(app).post(`/api/items/${item.id}/worn`).set(auth());
    const response = await request(app).post(`/api/items/${item.id}/worn`).set(auth());
    assert.equal(response.body.item.wornCount, 2);
  });

  it('deletes the item and its files', async () => {
    const { app, storage } = buildTestApp();
    const item = await addItem(app);
    await process(app, item, [{ hex: '#1c1c1c', share: 1 }]);
    const response = await request(app).delete(`/api/items/${item.id}`).set(auth());
    assert.equal(response.status, 204);
    assert.deepEqual(storage.removed, [item.originalKey, `thumbnails/${USER}/${item.id}.webp`]);
    const after = await request(app).get(`/api/items/${item.id}`).set(auth());
    assert.equal(after.status, 404);
  });
});

describe('processing callback', () => {
  it('marks the item ready with Turkish colour names', async () => {
    const { app } = buildTestApp();
    const item = await addItem(app);
    await process(app, item, [
      { hex: '#20294a', share: 0.7 },
      { hex: '#f4f4f2', share: 0.2 },
    ]);
    const response = await request(app).get(`/api/items/${item.id}`).set(auth());
    assert.equal(response.body.item.status, 'ready');
    assert.equal(response.body.item.primaryColor.name, 'Lacivert');
    assert.deepEqual(
      response.body.item.colors.map((color) => color.name),
      ['Lacivert', 'Beyaz'],
    );
    assert.ok(response.body.item.thumbnailUrl);
  });

  it('rejects a wrong signature', async () => {
    const { app } = buildTestApp();
    const item = await addItem(app);
    const body = { key: item.originalKey, status: 'ready', colors: [] };
    const response = await request(app)
      .post('/internal/processed')
      .set(signedHeaders(body, { secret: 'wrong' }))
      .send(JSON.stringify(body));
    assert.equal(response.status, 401);
  });

  it('rejects an old timestamp', async () => {
    const { app } = buildTestApp();
    const item = await addItem(app);
    const body = { key: item.originalKey, status: 'ready', colors: [] };
    const response = await request(app)
      .post('/internal/processed')
      .set(signedHeaders(body, { timestamp: Date.now() - 10 * 60 * 1000 }))
      .send(JSON.stringify(body));
    assert.equal(response.status, 401);
  });

  it('rejects a thumbnail that belongs to another item', async () => {
    const { app } = buildTestApp();
    const item = await addItem(app);
    const body = {
      key: item.originalKey,
      thumbnailKey: `thumbnails/${OTHER}/${item.id}.webp`,
      status: 'ready',
      colors: [{ hex: '#000000', share: 1 }],
    };
    const response = await request(app).post('/internal/processed').set(signedHeaders(body)).send(JSON.stringify(body));
    assert.equal(response.status, 400);
  });

  it('records a processing failure', async () => {
    const { app } = buildTestApp();
    const item = await addItem(app);
    const body = { key: item.originalKey, status: 'failed', error: 'Desteklenmeyen görsel' };
    await request(app).post('/internal/processed').set(signedHeaders(body)).send(JSON.stringify(body));
    const response = await request(app).get(`/api/items/${item.id}`).set(auth());
    assert.equal(response.body.item.status, 'failed');
    assert.equal(response.body.item.error, 'Desteklenmeyen görsel');
  });

  it('keeps a colour the user chose by hand', async () => {
    const { app } = buildTestApp();
    const item = await addItem(app);
    await request(app).patch(`/api/items/${item.id}`).set(auth()).send({ colorName: 'Yeşil' });
    await process(app, item, [{ hex: '#c0392b', share: 1 }]);
    const response = await request(app).get(`/api/items/${item.id}`).set(auth());
    assert.equal(response.body.item.primaryColor.name, 'Yeşil');
  });
});

describe('outfits', () => {
  async function wardrobe(app) {
    const top = await addItem(app, { category: 'ust', name: 'Lacivert kazak' });
    const bottom = await addItem(app, { category: 'alt', name: 'Bej pantolon' });
    const shoes = await addItem(app, { category: 'ayakkabi', name: 'Beyaz ayakkabı' });
    const coat = await addItem(app, { category: 'dis-giyim', season: 'kis', name: 'Siyah mont' });
    await process(app, top, [{ hex: '#1f2a44', share: 1 }]);
    await process(app, bottom, [{ hex: '#d8c3a5', share: 1 }]);
    await process(app, shoes, [{ hex: '#f5f5f5', share: 1 }]);
    await process(app, coat, [{ hex: '#1c1c1c', share: 1 }]);
    return { top, bottom, shoes, coat };
  }

  it('says which categories are missing', async () => {
    const { app } = buildTestApp();
    await addItem(app);
    const response = await request(app).get('/api/outfits/suggest').set(auth());
    assert.equal(response.body.outfit, null);
    assert.deepEqual(response.body.missing, ['ust', 'alt', 'ayakkabi']);
  });

  it('suggests top, bottom and shoes on a mild day', async () => {
    const { app } = buildTestApp();
    await wardrobe(app);
    const response = await request(app).get('/api/outfits/suggest').set(auth());
    assert.equal(response.status, 200);
    assert.deepEqual(
      response.body.outfit.items.map((item) => item.category),
      ['ust', 'alt', 'ayakkabi'],
    );
    assert.equal(response.body.weather.temperature, 18);
  });

  it('adds outerwear when it is cold', async () => {
    const { app } = buildTestApp({ weather: { city: 'Antalya', temperature: 9, description: 'Yağmurlu', code: 63 } });
    await wardrobe(app);
    const response = await request(app).get('/api/outfits/suggest').set(auth());
    assert.equal(response.body.outfit.outerwearAdded, true);
    assert.ok(response.body.outfit.items.some((item) => item.category === 'dis-giyim'));
  });

  it('still suggests when the weather service is down', async () => {
    const { app } = buildTestApp({ weather: null });
    await wardrobe(app);
    const response = await request(app).get('/api/outfits/suggest').set(auth());
    assert.equal(response.body.outfit.items.length, 3);
    assert.equal(response.body.weather, null);
  });

  it('saves, lists and deletes outfits', async () => {
    const { app } = buildTestApp();
    const { top, bottom, shoes } = await wardrobe(app);
    const created = await request(app)
      .post('/api/outfits')
      .set(auth())
      .send({ name: 'Cuma', itemIds: [top.id, bottom.id, shoes.id] });
    assert.equal(created.status, 201);
    const listed = await request(app).get('/api/outfits').set(auth());
    assert.equal(listed.body.outfits[0].items.length, 3);
    const removed = await request(app).delete(`/api/outfits/${created.body.outfit.id}`).set(auth());
    assert.equal(removed.status, 204);
  });

  it('removes saved outfits that contain a deleted item', async () => {
    const { app } = buildTestApp();
    const { top, bottom, shoes, coat } = await wardrobe(app);
    await request(app).post('/api/outfits').set(auth()).send({ name: 'Kazaklı', itemIds: [top.id, bottom.id, shoes.id] });
    await request(app).post('/api/outfits').set(auth()).send({ name: 'Montlu', itemIds: [coat.id, bottom.id] });
    const removed = await request(app).delete(`/api/items/${top.id}`).set(auth());
    assert.equal(removed.status, 204);
    const listed = await request(app).get('/api/outfits').set(auth());
    assert.deepEqual(
      listed.body.outfits.map((outfit) => outfit.name),
      ['Montlu'],
    );
  });

  it('refuses outfits with items of another user', async () => {
    const { app } = buildTestApp();
    const { top } = await wardrobe(app);
    const foreign = await addItem(app, { user: OTHER, category: 'alt' });
    const response = await request(app)
      .post('/api/outfits')
      .set(auth())
      .send({ itemIds: [top.id, foreign.id] });
    assert.equal(response.status, 404);
  });
});

describe('stats', () => {
  it('reports colours and never-worn items', async () => {
    const { app } = buildTestApp();
    const first = await addItem(app, { name: 'Siyah tişört' });
    const second = await addItem(app, { name: 'Siyah gömlek' });
    const third = await addItem(app, { category: 'alt', name: 'Kırmızı etek' });
    await process(app, first, [{ hex: '#111111', share: 1 }]);
    await process(app, second, [{ hex: '#202020', share: 1 }]);
    await process(app, third, [{ hex: '#c0392b', share: 1 }]);
    await request(app).post(`/api/items/${third.id}/worn`).set(auth());
    const response = await request(app).get('/api/stats').set(auth());
    assert.equal(response.body.total, 3);
    assert.equal(response.body.colors[0].name, 'Siyah');
    assert.equal(response.body.colors[0].percent, 67);
    assert.equal(response.body.neverWorn.length, 2);
    assert.equal(response.body.mostWorn[0].name, 'Kırmızı etek');
  });
});

describe('cors', () => {
  it('allows the site origin and refuses others', async () => {
    const { app } = buildTestApp();
    const allowed = await request(app)
      .options('/api/items')
      .set({ origin: 'http://localhost:5173', 'access-control-request-method': 'GET' });
    assert.equal(allowed.headers['access-control-allow-origin'], 'http://localhost:5173');
    const refused = await request(app)
      .options('/api/items')
      .set({ origin: 'https://evil.example', 'access-control-request-method': 'GET' });
    assert.equal(refused.headers['access-control-allow-origin'], undefined);
  });
});
