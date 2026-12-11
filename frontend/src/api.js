import { config } from './config.js';

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function createApi(getToken) {
  async function request(method, path, body) {
    const token = await getToken();
    const response = await fetch(`${config.apiUrl}/api${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 204) return null;
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new ApiError(response.status, data.error || 'request_failed', data.message || 'İstek başarısız oldu.');
    }
    return data;
  }

  return {
    me: () => request('GET', '/me'),
    palette: () => request('GET', '/palette'),
    listItems: () => request('GET', '/items'),
    getItem: (id) => request('GET', `/items/${encodeURIComponent(id)}`),
    createItem: (input) => request('POST', '/items', input),
    updateItem: (id, changes) => request('PATCH', `/items/${encodeURIComponent(id)}`, changes),
    deleteItem: (id) => request('DELETE', `/items/${encodeURIComponent(id)}`),
    markWorn: (id) => request('POST', `/items/${encodeURIComponent(id)}/worn`),
    suggestOutfit: () => request('GET', '/outfits/suggest'),
    listOutfits: () => request('GET', '/outfits'),
    saveOutfit: (input) => request('POST', '/outfits', input),
    deleteOutfit: (id) => request('DELETE', `/outfits/${encodeURIComponent(id)}`),
    stats: () => request('GET', '/stats'),
  };
}

export async function uploadToStorage(upload, file) {
  if (file.size > upload.maxBytes) {
    throw new ApiError(413, 'file_too_large', `Dosya en fazla ${Math.round(upload.maxBytes / 1024 / 1024)} MB olabilir.`);
  }
  const form = new FormData();
  for (const [name, value] of Object.entries(upload.fields)) form.append(name, value);
  form.append('file', file);
  const response = await fetch(upload.url, { method: 'POST', body: form });
  if (!response.ok) throw new ApiError(response.status, 'upload_failed', 'Fotoğraf yüklenemedi.');
}
