import './styles.css';
import { ApiError, createApi, uploadToStorage } from './api.js';
import { initAnalytics, track } from './analytics.js';
import { createAuth } from './auth.js';
import { clear, h } from './dom.js';
import { CATEGORY_LABELS, CATEGORY_ORDER, SEASON_LABELS, missingMessage, relativeDay, textColorFor } from './labels.js';

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const POLL_INTERVAL_MS = 2000;
const POLL_LIMIT = 45;
const VIEWS = [
  { id: 'wardrobe', label: 'Dolabım', icon: '👕' },
  { id: 'today', label: 'Bugün ne giysem?', icon: '✨' },
  { id: 'outfits', label: 'Kombinlerim', icon: '🗂️' },
  { id: 'stats', label: 'İstatistikler', icon: '📊' },
];

const auth = createAuth();
const api = createApi(() => auth.getToken());
const root = document.getElementById('app');
const dialog = document.getElementById('dialog');
const toastHost = document.getElementById('toast');

const state = {
  user: null,
  view: 'wardrobe',
  filter: 'all',
  items: [],
  itemsLoaded: false,
  palette: [],
  suggestion: null,
  suggesting: false,
  outfits: null,
  stats: null,
  polling: new Set(),
};

function toast(message, kind = 'info') {
  const node = h('div', { class: `toast toast-${kind}`, role: 'status' }, message);
  while (toastHost.children.length >= 3) toastHost.firstElementChild.remove();
  toastHost.append(node);
  setTimeout(() => node.classList.add('toast-hide'), 3200);
  setTimeout(() => node.remove(), 3700);
}

function handleError(error) {
  console.error(error);
  if (error instanceof ApiError && error.status === 401) {
    toast('Oturumun sona erdi, lütfen tekrar giriş yap.', 'error');
    return;
  }
  toast(error?.message || 'Bir şeyler ters gitti.', 'error');
}

function openDialog(content, { wide = false } = {}) {
  dialog.className = wide ? 'dialog dialog-wide' : 'dialog';
  clear(dialog, content);
  if (!dialog.open) dialog.showModal();
}

function closeDialog() {
  if (dialog.open) dialog.close();
}

dialog.addEventListener('click', (event) => {
  if (event.target === dialog) closeDialog();
});

function colorDot(color, size = 'md') {
  if (!color) return h('span', { class: `dot dot-${size} dot-unknown`, title: 'Renk bekleniyor' });
  return h('span', { class: `dot dot-${size}`, style: { background: color.hex }, title: color.name });
}

function colorChip(color, extra) {
  return h(
    'span',
    { class: 'chip color-chip', style: { background: color.hex, color: textColorFor(color.hex) } },
    color.name,
    extra ? h('small', {}, extra) : null,
  );
}

function setView(view) {
  state.view = view;
  renderShell();
}

function upsertItem(item) {
  const index = state.items.findIndex((existing) => existing.id === item.id);
  if (index === -1) state.items.unshift(item);
  else state.items[index] = { ...state.items[index], ...item };
  state.stats = null;
}

function removeItem(id) {
  state.items = state.items.filter((item) => item.id !== id);
  state.stats = null;
  state.outfits = null;
  state.suggestion = null;
}

async function pollItem(id) {
  if (state.polling.has(id)) return;
  state.polling.add(id);
  try {
    for (let attempt = 0; attempt < POLL_LIMIT; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      if (!state.items.some((item) => item.id === id)) return;
      const { item } = await api.getItem(id);
      if (item.status !== 'processing') {
        const local = state.items.find((existing) => existing.id === id);
        if (local?.localPreview) URL.revokeObjectURL(local.localPreview);
        upsertItem({ ...item, localPreview: null });
        if (item.status === 'ready') {
          toast(`${item.name || CATEGORY_LABELS[item.category]}: renk bulundu → ${item.primaryColor?.name}`, 'success');
        } else {
          toast(`Fotoğraf işlenemedi: ${item.error || 'bilinmeyen hata'}`, 'error');
        }
        if (state.view === 'wardrobe') renderView();
        return;
      }
    }
  } catch (error) {
    handleError(error);
  } finally {
    state.polling.delete(id);
  }
}

async function loadItems() {
  const { items } = await api.listItems();
  state.items = items;
  state.itemsLoaded = true;
  for (const item of items) if (item.status === 'processing') pollItem(item.id);
}

async function ensurePalette() {
  if (state.palette.length === 0) state.palette = (await api.palette()).colors;
  return state.palette;
}

function renderLanding(error) {
  clear(
    root,
    h(
      'main',
      { class: 'landing' },
      h(
        'section',
        { class: 'landing-card' },
        h('div', { class: 'brand brand-large' }, h('span', { class: 'brand-mark' }, 'D'), 'Dolabım'),
        h('h1', {}, 'Sabah “ne giysem?” derdine son.'),
        h(
          'p',
          { class: 'lead' },
          'Kıyafetlerinin fotoğrafını yükle; renkleri otomatik bulalım, havaya ve renk uyumuna göre sana kombin önerelim.',
        ),
        h(
          'ul',
          { class: 'features' },
          h('li', {}, h('strong', {}, '📸 Fotoğrafla ekle'), h('span', {}, 'Renk analizi birkaç saniyede bulutta yapılır.')),
          h('li', {}, h('strong', {}, '🌤️ Havaya göre öneri'), h('span', {}, 'Antalya’nın anlık hava durumuna göre kombin.')),
          h('li', {}, h('strong', {}, '📊 Dolap istatistikleri'), h('span', {}, 'Hiç giymediğin parçaları keşfet.')),
        ),
        h(
          'button',
          { class: 'btn btn-primary btn-large', onclick: () => auth.signIn().catch(handleError) },
          h('span', { class: 'ms-logo', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')),
          'Microsoft ile giriş yap',
        ),
        error ? h('p', { class: 'form-error' }, error) : null,
      ),
    ),
  );
}

function renderShell() {
  clear(
    root,
    h(
      'header',
      { class: 'topbar' },
      h('div', { class: 'brand' }, h('span', { class: 'brand-mark' }, 'D'), 'Dolabım'),
      h(
        'nav',
        { class: 'tabs', 'aria-label': 'Bölümler' },
        VIEWS.map((view) =>
          h(
            'button',
            {
              class: `tab ${state.view === view.id ? 'tab-active' : ''}`,
              'aria-current': state.view === view.id ? 'page' : null,
              onclick: () => setView(view.id),
            },
            h('span', { 'aria-hidden': 'true' }, view.icon),
            h('span', { class: 'tab-label' }, view.label),
          ),
        ),
      ),
      h(
        'div',
        { class: 'user' },
        h('span', { class: 'avatar', title: state.user?.username }, (state.user?.name || '?').trim().charAt(0).toLocaleUpperCase('tr')),
        h('span', { class: 'user-name' }, state.user?.name),
        h('button', { class: 'btn btn-ghost btn-small', onclick: () => auth.signOut().catch(handleError) }, 'Çıkış'),
      ),
    ),
    h('main', { id: 'view', class: 'view' }),
  );
  renderView();
}

function renderView() {
  const container = document.getElementById('view');
  if (!container) return;
  const renderers = { wardrobe: renderWardrobe, today: renderToday, outfits: renderOutfits, stats: renderStats };
  renderers[state.view](container);
}

function loading(text = 'Yükleniyor…') {
  return h('div', { class: 'loading' }, h('span', { class: 'spinner' }), text);
}

function renderWardrobe(container) {
  if (!state.itemsLoaded) {
    clear(container, loading());
    loadItems().then(renderView).catch(handleError);
    return;
  }
  const counts = Object.fromEntries(CATEGORY_ORDER.map((category) => [category, 0]));
  for (const item of state.items) counts[item.category] += 1;
  const visible = state.items.filter((item) => state.filter === 'all' || item.category === state.filter);
  const filterButton = (id, label, count) =>
    h(
      'button',
      {
        class: `filter ${state.filter === id ? 'filter-active' : ''}`,
        onclick: () => {
          state.filter = id;
          renderView();
        },
      },
      label,
      h('span', { class: 'count' }, count),
    );

  clear(
    container,
    h(
      'div',
      { class: 'view-head' },
      h('div', {}, h('h2', {}, 'Dolabım'), h('p', { class: 'muted' }, `${state.items.length} parça`)),
      h('button', { class: 'btn btn-primary', onclick: openUploadDialog }, '＋ Kıyafet ekle'),
    ),
    h(
      'div',
      { class: 'filters' },
      filterButton('all', 'Tümü', state.items.length),
      CATEGORY_ORDER.map((category) => filterButton(category, CATEGORY_LABELS[category], counts[category])),
    ),
    visible.length === 0
      ? h(
          'div',
          { class: 'empty' },
          h('div', { class: 'empty-icon' }, '🧺'),
          h('h3', {}, state.items.length === 0 ? 'Dolabın henüz boş' : 'Bu kategoride parça yok'),
          h('p', { class: 'muted' }, 'İpucu: Kıyafeti düz ve açık renkli bir zemine serip yukarıdan çek; renk daha doğru bulunur.'),
          h('button', { class: 'btn btn-primary', onclick: openUploadDialog }, 'İlk fotoğrafı ekle'),
        )
      : h('div', { class: 'grid' }, visible.map(itemCard)),
  );
}

function itemCard(item) {
  const image = item.thumbnailUrl || item.localPreview;
  const processing = item.status === 'processing';
  const failed = item.status === 'failed';
  return h(
    'button',
    { class: `card ${processing ? 'card-processing' : ''}`, onclick: () => openItemDialog(item.id) },
    h(
      'div',
      { class: 'card-image' },
      image ? h('img', { src: image, alt: item.name || CATEGORY_LABELS[item.category], loading: 'lazy' }) : h('div', { class: 'card-placeholder' }, '👕'),
      processing ? h('div', { class: 'card-overlay' }, h('span', { class: 'spinner' }), 'Renk analiz ediliyor…') : null,
      failed ? h('div', { class: 'card-overlay card-overlay-error' }, 'Görsel okunamadı') : null,
    ),
    h(
      'div',
      { class: 'card-body' },
      h('div', { class: 'card-title' }, item.name || CATEGORY_LABELS[item.category]),
      h(
        'div',
        { class: 'card-meta' },
        colorDot(item.primaryColor, 'sm'),
        h('span', {}, item.primaryColor?.name || (processing ? 'Bekleniyor' : '—')),
        h('span', { class: 'sep' }, '·'),
        h('span', {}, CATEGORY_LABELS[item.category]),
      ),
      h('div', { class: 'card-foot muted' }, item.wornCount ? `${item.wornCount} kez giyildi` : 'Hiç giyilmedi'),
    ),
  );
}

function selectField(name, label, options, value) {
  return h(
    'label',
    { class: 'field' },
    h('span', {}, label),
    h(
      'select',
      { name, required: true },
      Object.entries(options).map(([id, text]) => h('option', { value: id, selected: id === value }, text)),
    ),
  );
}

function openUploadDialog() {
  let file = null;
  let previewUrl = null;
  const preview = h('div', { class: 'drop-preview' }, h('div', { class: 'drop-hint' }, '📷', h('span', {}, 'Fotoğraf seç veya buraya sürükle'), h('small', {}, 'JPEG, PNG veya WEBP · en fazla 10 MB')));
  const input = h('input', { type: 'file', accept: ACCEPTED_TYPES.join(','), class: 'visually-hidden', id: 'upload-file' });
  const errorLine = h('p', { class: 'form-error', role: 'alert' });
  const submit = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Yükle ve analiz et');

  function choose(selected) {
    errorLine.textContent = '';
    if (!selected) return;
    if (!ACCEPTED_TYPES.includes(selected.type)) {
      errorLine.textContent = 'Sadece JPEG, PNG veya WEBP fotoğraf yükleyebilirsin.';
      return;
    }
    if (selected.size > 10 * 1024 * 1024) {
      errorLine.textContent = 'Fotoğraf en fazla 10 MB olabilir.';
      return;
    }
    file = selected;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    clear(preview, h('img', { src: previewUrl, alt: 'Seçilen fotoğraf' }));
  }

  input.addEventListener('change', () => choose(input.files[0]));
  const dropZone = h('label', { class: 'drop', for: 'upload-file' }, preview, input);
  dropZone.addEventListener('dragover', (event) => {
    event.preventDefault();
    dropZone.classList.add('drop-over');
  });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drop-over'));
  dropZone.addEventListener('drop', (event) => {
    event.preventDefault();
    dropZone.classList.remove('drop-over');
    choose(event.dataTransfer.files[0]);
  });

  const form = h(
    'form',
    { class: 'form', method: 'dialog' },
    h('div', { class: 'dialog-head' }, h('h3', {}, 'Kıyafet ekle'), h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Kapat', onclick: closeDialog }, '✕')),
    dropZone,
    h('label', { class: 'field' }, h('span', {}, 'İsim (isteğe bağlı)'), h('input', { name: 'name', maxlength: 60, placeholder: 'ör. Lacivert kazak' })),
    h('div', { class: 'field-row' }, selectField('category', 'Kategori', CATEGORY_LABELS, 'ust'), selectField('season', 'Mevsim', SEASON_LABELS, 'hepsi')),
    errorLine,
    h('div', { class: 'dialog-actions' }, h('button', { type: 'button', class: 'btn btn-ghost', onclick: closeDialog }, 'Vazgeç'), submit),
  );

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!file) {
      errorLine.textContent = 'Önce bir fotoğraf seç.';
      return;
    }
    const data = new FormData(form);
    submit.disabled = true;
    submit.textContent = 'Yükleniyor…';
    let created;
    try {
      created = await api.createItem({
        name: data.get('name'),
        category: data.get('category'),
        season: data.get('season'),
        contentType: file.type,
      });
      await uploadToStorage(created.upload, file);
      upsertItem({ ...created.item, localPreview: previewUrl });
      previewUrl = null;
      track('upload_item', {
        category: created.item.category,
        season: created.item.season,
        file_type: file.type.split('/')[1],
        file_size_kb: Math.round(file.size / 1024),
      });
      closeDialog();
      state.filter = 'all';
      if (state.view === 'wardrobe') renderView();
      else setView('wardrobe');
      toast('Fotoğraf yüklendi, renk analiz ediliyor…');
      pollItem(created.item.id);
    } catch (error) {
      if (created?.item) await api.deleteItem(created.item.id).catch(() => {});
      errorLine.textContent = error.message || 'Yükleme başarısız oldu.';
      submit.disabled = false;
      submit.textContent = 'Yükle ve analiz et';
    }
  });

  dialog.addEventListener(
    'close',
    () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    { once: true },
  );
  openDialog(form);
}

async function openItemDialog(id) {
  const item = state.items.find((existing) => existing.id === id);
  if (!item) return;
  let palette = [];
  try {
    palette = await ensurePalette();
  } catch (error) {
    handleError(error);
  }
  const errorLine = h('p', { class: 'form-error', role: 'alert' });
  const image = item.imageUrl || item.thumbnailUrl || item.localPreview;

  const form = h(
    'form',
    { class: 'form' },
    h('div', { class: 'dialog-head' }, h('h3', {}, item.name || CATEGORY_LABELS[item.category]), h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Kapat', onclick: closeDialog }, '✕')),
    h(
      'div',
      { class: 'detail' },
      h('div', { class: 'detail-image' }, image ? h('img', { src: image, alt: item.name || 'Kıyafet' }) : h('div', { class: 'card-placeholder' }, '👕')),
      h(
        'div',
        { class: 'detail-info' },
        h('h4', {}, 'Bulunan renkler'),
        item.colors?.length
          ? h('div', { class: 'chips' }, item.colors.map((color) => colorChip(color, `%${Math.round(color.share * 100)}`)))
          : h('p', { class: 'muted' }, item.status === 'processing' ? 'Analiz sürüyor…' : 'Renk bulunamadı.'),
        h(
          'label',
          { class: 'field' },
          h('span', {}, 'Ana renk', item.colorOverridden ? h('small', { class: 'muted' }, ' (elle düzeltildi)') : null),
          h(
            'select',
            { name: 'colorName', disabled: palette.length === 0 },
            h('option', { value: '' }, item.primaryColor ? `${item.primaryColor.name} (değiştirme)` : 'Seç'),
            palette.map((color) => h('option', { value: color.name }, color.name)),
          ),
        ),
        h('p', { class: 'muted small' }, relativeDay(item.lastWornAt), item.wornCount ? ` · toplam ${item.wornCount} kez` : ''),
      ),
    ),
    h('label', { class: 'field' }, h('span', {}, 'İsim'), h('input', { name: 'name', maxlength: 60, value: item.name || '' })),
    h('div', { class: 'field-row' }, selectField('category', 'Kategori', CATEGORY_LABELS, item.category), selectField('season', 'Mevsim', SEASON_LABELS, item.season)),
    errorLine,
    h(
      'div',
      { class: 'dialog-actions dialog-actions-split' },
      h('button', { type: 'button', class: 'btn btn-danger-ghost', onclick: () => deleteItem(item) }, 'Sil'),
      h(
        'div',
        { class: 'actions-right' },
        h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => markWorn([item.id]).then(closeDialog) }, '✓ Bugün giydim'),
        h('button', { type: 'submit', class: 'btn btn-primary' }, 'Kaydet'),
      ),
    ),
  );

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const changes = { name: data.get('name'), category: data.get('category'), season: data.get('season') };
    if (data.get('colorName')) changes.colorName = data.get('colorName');
    try {
      const { item: updated } = await api.updateItem(item.id, changes);
      upsertItem(updated);
      if (changes.colorName) track('correct_color', { color: changes.colorName });
      closeDialog();
      renderView();
      toast('Kaydedildi.', 'success');
    } catch (error) {
      errorLine.textContent = error.message;
    }
  });

  openDialog(form, { wide: true });
}

async function deleteItem(item) {
  if (!window.confirm(`“${item.name || CATEGORY_LABELS[item.category]}” silinsin mi? Fotoğraf da kalıcı olarak silinir.`)) return;
  try {
    await api.deleteItem(item.id);
    removeItem(item.id);
    closeDialog();
    renderView();
    toast('Silindi.');
  } catch (error) {
    handleError(error);
  }
}

async function markWorn(ids) {
  try {
    for (const id of ids) {
      const { item } = await api.markWorn(id);
      upsertItem(item);
    }
    toast(ids.length > 1 ? 'Kombin bugün giyildi olarak işaretlendi.' : 'Bugün giyildi olarak işaretlendi.', 'success');
    if (state.view !== 'today') renderView();
  } catch (error) {
    handleError(error);
  }
}

async function requestSuggestion() {
  state.suggesting = true;
  renderView();
  try {
    state.suggestion = await api.suggestOutfit();
    const { outfit, weather } = state.suggestion;
    if (outfit) {
      track('generate_outfit', {
        temperature: weather?.temperature ?? null,
        weather: weather?.description ?? 'bilinmiyor',
        season: outfit.season,
        item_count: outfit.items.length,
        score: Math.round(outfit.score * 10) / 10,
        outerwear_added: outfit.outerwearAdded,
      });
    }
  } catch (error) {
    handleError(error);
  } finally {
    state.suggesting = false;
    if (state.view === 'today') renderView();
  }
}

function weatherCard(weather) {
  if (!weather) return h('div', { class: 'weather weather-missing' }, 'Hava durumu alınamadı; mevsimden bağımsız öneri yapılıyor.');
  const emoji = weather.code >= 71 && weather.code <= 77 ? '❄️' : weather.code >= 51 ? '🌧️' : weather.code >= 2 ? '⛅' : '☀️';
  return h(
    'div',
    { class: 'weather' },
    h('span', { class: 'weather-icon', 'aria-hidden': 'true' }, emoji),
    h('div', {}, h('div', { class: 'weather-temp' }, `${weather.temperature}°C`), h('div', { class: 'muted' }, `${weather.city} · ${weather.description}`)),
  );
}

function outfitPiece(item) {
  return h(
    'div',
    { class: 'piece' },
    h('div', { class: 'piece-image' }, item.thumbnailUrl ? h('img', { src: item.thumbnailUrl, alt: item.name || CATEGORY_LABELS[item.category] }) : h('div', { class: 'card-placeholder' }, '👕')),
    h('div', { class: 'piece-label' }, h('small', { class: 'muted' }, CATEGORY_LABELS[item.category]), h('span', {}, item.name || item.primaryColor?.name || '')),
    item.primaryColor ? colorChip(item.primaryColor) : null,
  );
}

function renderToday(container) {
  if (!state.suggestion && !state.suggesting) {
    requestSuggestion();
    return;
  }
  if (state.suggesting && !state.suggestion) {
    clear(container, h('div', { class: 'view-head' }, h('h2', {}, 'Bugün ne giysem?')), loading('Kombin hazırlanıyor…'));
    return;
  }
  const { outfit, missing, weather } = state.suggestion;
  clear(
    container,
    h('div', { class: 'view-head' }, h('div', {}, h('h2', {}, 'Bugün ne giysem?'), h('p', { class: 'muted' }, 'Havaya ve renk uyumuna göre dolabından seçildi.')), weatherCard(weather)),
    outfit
      ? h(
          'section',
          { class: 'outfit' },
          outfit.outerwearAdded ? h('p', { class: 'note' }, '🧥 Hava serin, kombine dış giyim ekledim.') : null,
          h('div', { class: 'pieces' }, outfit.items.map(outfitPiece)),
          outfit.rules.length ? h('div', { class: 'rules' }, h('h4', {}, 'Neden bu kombin?'), h('ul', {}, outfit.rules.map((rule) => h('li', {}, rule)))) : null,
          h(
            'div',
            { class: 'outfit-actions' },
            h('button', { class: 'btn btn-ghost', disabled: state.suggesting, onclick: requestSuggestion }, state.suggesting ? 'Hazırlanıyor…' : '🔄 Başka öner'),
            h('button', { class: 'btn btn-ghost', onclick: () => openSaveOutfitDialog(outfit.items) }, '💾 Kombini kaydet'),
            h('button', { class: 'btn btn-primary', onclick: () => markWorn(outfit.items.map((item) => item.id)) }, '✓ Bugün bunu giydim'),
          ),
        )
      : h(
          'div',
          { class: 'empty' },
          h('div', { class: 'empty-icon' }, '🧩'),
          h('h3', {}, 'Kombin için parça eksik'),
          h('p', { class: 'muted' }, missingMessage(missing)),
          h('button', { class: 'btn btn-primary', onclick: () => setView('wardrobe') }, 'Dolabıma git'),
        ),
  );
}

function openSaveOutfitDialog(items) {
  const errorLine = h('p', { class: 'form-error', role: 'alert' });
  const defaultName = `${new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })} kombini`;
  const form = h(
    'form',
    { class: 'form' },
    h('div', { class: 'dialog-head' }, h('h3', {}, 'Kombini kaydet'), h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Kapat', onclick: closeDialog }, '✕')),
    h('div', { class: 'mini-pieces' }, items.map((item) => (item.thumbnailUrl ? h('img', { src: item.thumbnailUrl, alt: item.name || '' }) : null))),
    h('label', { class: 'field' }, h('span', {}, 'Kombin adı'), h('input', { name: 'name', maxlength: 60, value: defaultName, required: true })),
    errorLine,
    h('div', { class: 'dialog-actions' }, h('button', { type: 'button', class: 'btn btn-ghost', onclick: closeDialog }, 'Vazgeç'), h('button', { type: 'submit', class: 'btn btn-primary' }, 'Kaydet')),
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await api.saveOutfit({ name: new FormData(form).get('name'), itemIds: items.map((item) => item.id) });
      state.outfits = null;
      track('save_outfit', { item_count: items.length });
      closeDialog();
      toast('Kombin kaydedildi.', 'success');
    } catch (error) {
      errorLine.textContent = error.message;
    }
  });
  openDialog(form);
}

function renderOutfits(container) {
  if (!state.outfits) {
    clear(container, h('div', { class: 'view-head' }, h('h2', {}, 'Kombinlerim')), loading());
    api
      .listOutfits()
      .then(({ outfits }) => {
        state.outfits = outfits;
        if (state.view === 'outfits') renderView();
      })
      .catch(handleError);
    return;
  }
  clear(
    container,
    h('div', { class: 'view-head' }, h('div', {}, h('h2', {}, 'Kombinlerim'), h('p', { class: 'muted' }, `${state.outfits.length} kayıtlı kombin`))),
    state.outfits.length === 0
      ? h(
          'div',
          { class: 'empty' },
          h('div', { class: 'empty-icon' }, '🗂️'),
          h('h3', {}, 'Henüz kayıtlı kombinin yok'),
          h('p', { class: 'muted' }, 'Beğendiğin önerileri “Kombini kaydet” ile buraya ekleyebilirsin.'),
          h('button', { class: 'btn btn-primary', onclick: () => setView('today') }, 'Kombin öner'),
        )
      : h(
          'div',
          { class: 'outfit-list' },
          state.outfits.map((outfit) =>
            h(
              'article',
              { class: 'outfit-card' },
              h('div', { class: 'outfit-card-head' }, h('h3', {}, outfit.name || 'Kombin'), h('small', { class: 'muted' }, new Date(outfit.createdAt).toLocaleDateString('tr-TR'))),
              h('div', { class: 'mini-pieces' }, outfit.items.map((item) => (item.thumbnailUrl ? h('img', { src: item.thumbnailUrl, alt: item.name || CATEGORY_LABELS[item.category], title: item.name || CATEGORY_LABELS[item.category] }) : null))),
              h(
                'div',
                { class: 'chips' },
                outfit.items.filter((item) => item.primaryColor).map((item) => colorChip(item.primaryColor)),
              ),
              h(
                'div',
                { class: 'outfit-card-actions' },
                h('button', { class: 'btn btn-danger-ghost btn-small', onclick: () => deleteOutfit(outfit) }, 'Sil'),
                h('button', { class: 'btn btn-ghost btn-small', onclick: () => markWorn(outfit.items.map((item) => item.id)) }, '✓ Bugün giydim'),
              ),
            ),
          ),
        ),
  );
}

async function deleteOutfit(outfit) {
  if (!window.confirm(`“${outfit.name || 'Kombin'}” silinsin mi?`)) return;
  try {
    await api.deleteOutfit(outfit.id);
    state.outfits = state.outfits.filter((existing) => existing.id !== outfit.id);
    renderView();
  } catch (error) {
    handleError(error);
  }
}

function bar(label, value, max, color, caption) {
  const width = max && value ? Math.max(4, Math.round((value / max) * 100)) : 0;
  return h(
    'div',
    { class: 'bar-row' },
    h('span', { class: 'bar-label' }, label),
    h('span', { class: 'bar-track' }, h('span', { class: 'bar-fill', style: { width: `${width}%`, background: color } })),
    h('span', { class: 'bar-value' }, caption ?? value),
  );
}

function renderStats(container) {
  if (!state.stats) {
    clear(container, h('div', { class: 'view-head' }, h('h2', {}, 'İstatistikler')), loading());
    api
      .stats()
      .then((stats) => {
        state.stats = stats;
        if (state.view === 'stats') renderView();
      })
      .catch(handleError);
    return;
  }
  const stats = state.stats;
  const maxCategory = Math.max(1, ...Object.values(stats.categories));
  const maxColor = Math.max(1, ...stats.colors.map((color) => color.count));
  const wornShare = stats.total ? Math.round(((stats.total - stats.neverWorn.length) / stats.total) * 100) : 0;
  const nameOf = (item) => item.name || CATEGORY_LABELS[item.category];

  clear(
    container,
    h('div', { class: 'view-head' }, h('div', {}, h('h2', {}, 'İstatistikler'), h('p', { class: 'muted' }, 'Dolabını ne kadar verimli kullanıyorsun?'))),
    h(
      'div',
      { class: 'tiles' },
      h('div', { class: 'tile' }, h('span', { class: 'tile-value' }, stats.total), h('span', { class: 'muted' }, 'parça')),
      h('div', { class: 'tile' }, h('span', { class: 'tile-value' }, stats.colors.length), h('span', { class: 'muted' }, 'farklı renk')),
      h('div', { class: 'tile' }, h('span', { class: 'tile-value' }, `%${wornShare}`), h('span', { class: 'muted' }, 'en az bir kez giyildi')),
      h('div', { class: 'tile' }, h('span', { class: 'tile-value' }, stats.neverWorn.length), h('span', { class: 'muted' }, 'hiç giyilmedi')),
    ),
    stats.total === 0
      ? h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, '📊'), h('h3', {}, 'Henüz veri yok'), h('p', { class: 'muted' }, 'Fotoğraf ekledikçe istatistiklerin burada görünecek.'))
      : h(
          'div',
          { class: 'panels' },
          h('section', { class: 'panel' }, h('h3', {}, 'Renk dağılımı'), stats.colors.map((color) => bar(h('span', { class: 'bar-name' }, colorDot(color, 'sm'), color.name), color.count, maxColor, color.hex, `%${color.percent}`))),
          h('section', { class: 'panel' }, h('h3', {}, 'Kategoriler'), CATEGORY_ORDER.map((category) => bar(CATEGORY_LABELS[category], stats.categories[category], maxCategory, 'var(--accent)'))),
          h(
            'section',
            { class: 'panel' },
            h('h3', {}, '⭐ En çok giyilenler'),
            stats.mostWorn.length ? h('ol', { class: 'rank' }, stats.mostWorn.map((item) => h('li', {}, nameOf(item), h('span', { class: 'muted' }, `${item.wornCount} kez`)))) : h('p', { class: 'muted' }, 'Henüz “giydim” işaretlemedin.'),
          ),
          h(
            'section',
            { class: 'panel' },
            h('h3', {}, '💤 Hiç giyilmeyenler'),
            stats.neverWorn.length
              ? h('ul', { class: 'rank' }, stats.neverWorn.slice(0, 8).map((item) => h('li', {}, nameOf(item), h('span', { class: 'muted' }, CATEGORY_LABELS[item.category]))))
              : h('p', { class: 'muted' }, 'Harika, her parçayı en az bir kez giymişsin!'),
          ),
        ),
  );
}

async function start() {
  initAnalytics();
  clear(root, h('div', { class: 'boot' }, loading('Dolabım açılıyor…')));
  try {
    const { user, justSignedIn } = await auth.start();
    if (!user) {
      renderLanding();
      return;
    }
    state.user = user;
    if (justSignedIn) track('login', { method: 'Microsoft Entra ID' });
    renderShell();
  } catch (error) {
    console.error(error);
    renderLanding('Giriş sırasında bir sorun oluştu. Lütfen tekrar dene.');
  }
}

start();
