import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express from 'express';
import { requireUser } from './auth.js';
import { requireSignature } from './hmac.js';
import { CATEGORIES, SEASONS, suggestOutfit } from './outfit.js';
import { PALETTE, describeColor, findPaletteColor, nameDetectedColors } from './palette.js';

const CONTENT_TYPES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);
const UPLOAD_KEY_PATTERN = /^uploads\/([A-Za-z0-9-]{3,64})\/([0-9a-f-]{36})\.(jpg|png|webp)$/;
const THUMBNAIL_KEY_PATTERN = /^thumbnails\/([A-Za-z0-9-]{3,64})\/([0-9a-f-]{36})\.webp$/;
const MAX_NAME_LENGTH = 60;
const MAX_OUTFIT_ITEMS = 5;

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

function cleanName(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new HttpError(400, 'invalid_name', 'İsim metin olmalı.');
  const trimmed = value.trim();
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw new HttpError(400, 'invalid_name', `İsim en fazla ${MAX_NAME_LENGTH} karakter olabilir.`);
  }
  return trimmed;
}

function checkCategory(value) {
  if (!CATEGORIES.includes(value)) throw new HttpError(400, 'invalid_category', 'Geçersiz kategori.');
  return value;
}

function checkSeason(value) {
  const season = value ?? 'hepsi';
  if (!SEASONS.includes(season)) throw new HttpError(400, 'invalid_season', 'Geçersiz mevsim.');
  return season;
}

export function createApp({ verifyAccessToken, store, storage, callbackSecret, currentWeather, allowedOrigins = [], now = () => new Date(), random = Math.random, logger = console }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  app.use(
    express.json({
      limit: '100kb',
      verify: (req, _res, buffer) => {
        req.rawBody = buffer;
      },
    }),
  );

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  app.post(
    '/internal/processed',
    requireSignature(callbackSecret),
    asyncRoute(async (req, res) => {
      const { key, thumbnailKey, colors, status, error, width, height } = req.body || {};
      const match = UPLOAD_KEY_PATTERN.exec(key || '');
      if (!match) throw new HttpError(400, 'invalid_key', 'Geçersiz dosya anahtarı.');
      const [, userId, itemId] = match;
      const item = await store.getItem(userId, itemId);
      if (!item) return res.status(404).json({ error: 'item_not_found' });

      if (status !== 'ready') {
        await store.updateItem(userId, itemId, {
          status: 'failed',
          error: typeof error === 'string' ? error.slice(0, 200) : 'İşlenemedi',
          updatedAt: now().toISOString(),
        });
        return res.json({ ok: true, status: 'failed' });
      }

      const thumbnailMatch = THUMBNAIL_KEY_PATTERN.exec(thumbnailKey || '');
      if (!thumbnailMatch || thumbnailMatch[1] !== userId || thumbnailMatch[2] !== itemId) {
        throw new HttpError(400, 'invalid_thumbnail', 'Geçersiz küçük resim anahtarı.');
      }
      const named = nameDetectedColors(Array.isArray(colors) ? colors.slice(0, 5) : []);
      if (named.length === 0) throw new HttpError(400, 'no_colors', 'Renk bilgisi yok.');

      const changes = {
        status: 'ready',
        thumbnailKey,
        colors: named,
        width: Number.isFinite(width) ? width : null,
        height: Number.isFinite(height) ? height : null,
        error: null,
        processedAt: now().toISOString(),
        updatedAt: now().toISOString(),
      };
      if (!item.colorOverridden) changes.primaryColor = describeColor(findPaletteColor(named[0].name));
      await store.updateItem(userId, itemId, changes);
      return res.json({ ok: true, status: 'ready' });
    }),
  );

  const api = express.Router();
  api.use(
    cors({
      origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin)),
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      allowedHeaders: ['Authorization', 'Content-Type'],
      maxAge: 600,
    }),
  );
  api.use(requireUser(verifyAccessToken));

  async function withUrls(item) {
    return {
      ...item,
      thumbnailUrl: item.thumbnailKey ? await storage.viewUrl(item.thumbnailKey) : null,
      imageUrl: item.originalKey ? await storage.viewUrl(item.originalKey) : null,
    };
  }

  async function loadItem(userId, itemId) {
    const item = await store.getItem(userId, itemId);
    if (!item) throw new HttpError(404, 'item_not_found', 'Kıyafet bulunamadı.');
    return item;
  }

  api.get('/me', (req, res) => res.json({ user: req.user }));

  api.get('/palette', (_req, res) => res.json({ colors: PALETTE.map(describeColor) }));

  api.get(
    '/items',
    asyncRoute(async (req, res) => {
      const { category } = req.query;
      if (category !== undefined) checkCategory(category);
      const items = (await store.listItems(req.user.id)).filter((item) => !category || item.category === category);
      res.json({ items: await Promise.all(items.map(withUrls)) });
    }),
  );

  api.get(
    '/items/:id',
    asyncRoute(async (req, res) => {
      res.json({ item: await withUrls(await loadItem(req.user.id, req.params.id)) });
    }),
  );

  api.post(
    '/items',
    asyncRoute(async (req, res) => {
      const { category, season, name, contentType } = req.body || {};
      const extension = CONTENT_TYPES.get(contentType);
      if (!extension) throw new HttpError(400, 'invalid_content_type', 'Sadece JPEG, PNG veya WEBP yüklenebilir.');
      const id = randomUUID();
      const timestamp = now().toISOString();
      const item = {
        id,
        name: cleanName(name),
        category: checkCategory(category),
        season: checkSeason(season),
        status: 'processing',
        originalKey: `uploads/${req.user.id}/${id}.${extension}`,
        thumbnailKey: null,
        colors: [],
        primaryColor: null,
        colorOverridden: false,
        wornCount: 0,
        lastWornAt: null,
        error: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      await store.createItem(req.user.id, item);
      const upload = await storage.createUpload(item.originalKey, contentType);
      res.status(201).json({ item, upload });
    }),
  );

  api.patch(
    '/items/:id',
    asyncRoute(async (req, res) => {
      await loadItem(req.user.id, req.params.id);
      const { name, category, season, colorName } = req.body || {};
      const changes = { updatedAt: now().toISOString() };
      if (name !== undefined) changes.name = cleanName(name);
      if (category !== undefined) changes.category = checkCategory(category);
      if (season !== undefined) changes.season = checkSeason(season);
      if (colorName !== undefined) {
        const color = findPaletteColor(colorName);
        if (!color) throw new HttpError(400, 'invalid_color', 'Geçersiz renk.');
        changes.primaryColor = describeColor(color);
        changes.colorOverridden = true;
      }
      const updated = await store.updateItem(req.user.id, req.params.id, changes);
      res.json({ item: await withUrls(updated) });
    }),
  );

  api.delete(
    '/items/:id',
    asyncRoute(async (req, res) => {
      const item = await loadItem(req.user.id, req.params.id);
      await storage.remove([item.originalKey, item.thumbnailKey]);
      await store.deleteItem(req.user.id, item.id);
      const outfits = await store.listOutfits(req.user.id);
      await Promise.all(
        outfits.filter((outfit) => outfit.itemIds.includes(item.id)).map((outfit) => store.deleteOutfit(req.user.id, outfit.id)),
      );
      res.status(204).end();
    }),
  );

  api.post(
    '/items/:id/worn',
    asyncRoute(async (req, res) => {
      const item = await loadItem(req.user.id, req.params.id);
      const timestamp = now().toISOString();
      const updated = await store.updateItem(req.user.id, item.id, {
        wornCount: (item.wornCount || 0) + 1,
        lastWornAt: timestamp,
        updatedAt: timestamp,
      });
      res.json({ item: await withUrls(updated) });
    }),
  );

  api.get(
    '/outfits/suggest',
    asyncRoute(async (req, res) => {
      const weather = await currentWeather();
      const items = await store.listItems(req.user.id);
      const { outfit, missing } = suggestOutfit(items, { temperature: weather?.temperature ?? null, random });
      if (!outfit) {
        return res.json({ outfit: null, missing, weather });
      }
      res.json({
        outfit: { ...outfit, items: await Promise.all(outfit.items.map(withUrls)) },
        missing: [],
        weather,
      });
    }),
  );

  api.get(
    '/outfits',
    asyncRoute(async (req, res) => {
      const [outfits, items] = await Promise.all([store.listOutfits(req.user.id), store.listItems(req.user.id)]);
      const byId = new Map(items.map((item) => [item.id, item]));
      const hydrated = await Promise.all(
        outfits.map(async (outfit) => ({
          ...outfit,
          items: await Promise.all(outfit.itemIds.filter((id) => byId.has(id)).map((id) => withUrls(byId.get(id)))),
        })),
      );
      res.json({ outfits: hydrated });
    }),
  );

  api.post(
    '/outfits',
    asyncRoute(async (req, res) => {
      const { itemIds, name } = req.body || {};
      if (!Array.isArray(itemIds) || itemIds.length < 2 || itemIds.length > MAX_OUTFIT_ITEMS) {
        throw new HttpError(400, 'invalid_outfit', `Kombin 2 ile ${MAX_OUTFIT_ITEMS} parça arasında olmalı.`);
      }
      const unique = [...new Set(itemIds.map(String))];
      for (const id of unique) await loadItem(req.user.id, id);
      const outfit = { id: randomUUID(), name: cleanName(name), itemIds: unique, createdAt: now().toISOString() };
      await store.createOutfit(req.user.id, outfit);
      res.status(201).json({ outfit });
    }),
  );

  api.delete(
    '/outfits/:id',
    asyncRoute(async (req, res) => {
      const deleted = await store.deleteOutfit(req.user.id, req.params.id);
      if (!deleted) throw new HttpError(404, 'outfit_not_found', 'Kombin bulunamadı.');
      res.status(204).end();
    }),
  );

  api.get(
    '/stats',
    asyncRoute(async (req, res) => {
      const items = (await store.listItems(req.user.id)).filter((item) => item.status === 'ready');
      const colorCounts = new Map();
      const categoryCounts = Object.fromEntries(CATEGORIES.map((category) => [category, 0]));
      for (const item of items) {
        categoryCounts[item.category] += 1;
        if (item.primaryColor) {
          const entry = colorCounts.get(item.primaryColor.name) || { ...item.primaryColor, count: 0 };
          entry.count += 1;
          colorCounts.set(item.primaryColor.name, entry);
        }
      }
      const colors = [...colorCounts.values()]
        .sort((first, second) => second.count - first.count)
        .map((entry) => ({ ...entry, percent: Math.round((entry.count / items.length) * 100) }));
      const summarize = (item) => ({ id: item.id, name: item.name, category: item.category, wornCount: item.wornCount || 0 });
      res.json({
        total: items.length,
        categories: categoryCounts,
        colors,
        neverWorn: items.filter((item) => !item.wornCount).map(summarize),
        mostWorn: items
          .filter((item) => item.wornCount > 0)
          .sort((first, second) => second.wornCount - first.wornCount)
          .slice(0, 3)
          .map(summarize),
      });
    }),
  );

  app.use('/api', api);

  app.use((_req, res) => res.status(404).json({ error: 'not_found' }));

  app.use((error, _req, res, _next) => {
    if (error instanceof HttpError) {
      return res.status(error.status).json({ error: error.code, message: error.message });
    }
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'invalid_json', message: 'Geçersiz JSON.' });
    }
    logger.error(error);
    return res.status(500).json({ error: 'internal_error', message: 'Beklenmeyen bir hata oluştu.' });
  });

  return app;
}
