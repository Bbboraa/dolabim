import '@fontsource-variable/inter';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/fraunces/wght-italic.css';
import './tokens.css';
import './styles.css';
import { ApiError, createApi, uploadToStorage } from './api.js';
import { initAnalytics, track } from './analytics.js';
import { createAuth } from './auth.js';
import { clear, h } from './dom.js';
import { icon, weatherIcon } from './icons.js';
import { CATEGORY_LABELS, CATEGORY_ORDER, SEASON_LABELS, missingMessage, relativeDay, textColorFor } from './labels.js';
import { burst, countUp, enableParallax, enableTilt, enter, moveIndicator, playIntro } from './motion.js';
import { currentTheme, themeLabel, toggleTheme } from './theme.js';

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const POLL_INTERVAL_MS = 2000;
const POLL_LIMIT = 45;
const VIEWS = [
  { id: 'wardrobe', label: 'Dolabım', short: 'Dolabım', icon: 'hanger' },
  { id: 'today', label: 'Bugün ne giysem?', short: 'Bugün', icon: 'sparkles' },
  { id: 'outfits', label: 'Kombinlerim', short: 'Kombinler', icon: 'layers' },
  { id: 'stats', label: 'İstatistikler', short: 'İstatistik', icon: 'chart' },
];

const auth = createAuth();
const api = createApi(() => auth.getToken());
const root = document.getElementById('app');
const dialog = document.getElementById('dialog');
const toastHost = document.getElementById('toast');
const confirmHost = document.getElementById('confirm');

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
  justReady: new Set(),
};

function toast(message, kind = 'info') {
  const glyph = kind === 'success' ? 'check' : kind === 'error' ? 'alert' : 'info';
  const node = h(
    'div',
    { class: `toast toast-${kind}`, role: kind === 'error' ? 'alert' : 'status' },
    icon(glyph, { className: 'toast-icon' }),
    h('span', {}, message),
  );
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

confirmHost.addEventListener('click', (event) => {
  if (event.target === confirmHost) confirmHost.close();
});

function dialogHead(title) {
  return h(
    'div',
    { class: 'dialog-head' },
    h('h3', { id: 'dialog-title' }, title),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Kapat', onclick: closeDialog }, icon('close')),
  );
}

function confirmDialog({ title, message, confirmLabel = 'Sil' }) {
  return new Promise((resolve) => {
    let confirmed = false;
    const cancel = h('button', { type: 'button', class: 'btn btn-ghost', autofocus: true, onclick: () => confirmHost.close() }, 'Vazgeç');
    clear(
      confirmHost,
      h(
        'div',
        { class: 'confirm' },
        h('span', { class: 'confirm-icon' }, icon('trash')),
        h('h3', { id: 'confirm-title' }, title),
        h('p', { id: 'confirm-text', class: 'muted' }, message),
        h(
          'div',
          { class: 'dialog-actions' },
          cancel,
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-danger',
              onclick: () => {
                confirmed = true;
                confirmHost.close();
              },
            },
            icon('trash'),
            confirmLabel,
          ),
        ),
      ),
    );
    confirmHost.addEventListener('close', () => resolve(confirmed), { once: true });
    confirmHost.showModal();
    cancel.focus();
  });
}

function hexLabel(hex) {
  return hex.toLocaleUpperCase('tr');
}

function isLight(hex) {
  return textColorFor(hex) !== '#ffffff';
}

function themeButton(extraClass = '') {
  const button = h('button', { type: 'button', class: `icon-btn ${extraClass}`.trim() });
  const paint = () => {
    const label = themeLabel();
    button.setAttribute('aria-label', label);
    button.title = label;
    clear(button, icon(currentTheme() === 'dark' ? 'theme-light' : 'theme-dark'));
  };
  button.addEventListener('click', () => {
    toggleTheme();
    paint();
  });
  paint();
  return button;
}

function setMenu(open) {
  const menu = document.getElementById('user-menu');
  const trigger = document.querySelector('.avatar-btn');
  if (!menu || !trigger) return;
  menu.hidden = !open;
  trigger.setAttribute('aria-expanded', String(open));
  if (open) menu.querySelector('[role="menuitem"]')?.focus();
}

document.addEventListener('click', (event) => {
  if (!event.target.closest?.('.user')) setMenu(false);
});

document.addEventListener('keydown', (event) => {
  const menu = document.getElementById('user-menu');
  if (event.key !== 'Escape' || !menu || menu.hidden) return;
  setMenu(false);
  document.querySelector('.avatar-btn')?.focus();
});

function colorDot(color, size = 'md') {
  if (!color) return h('span', { class: `dot dot-${size} dot-unknown`, title: 'Renk bekleniyor', 'aria-hidden': 'true' });
  return h('span', { class: `dot dot-${size} ${isLight(color.hex) ? 'dot-light' : ''}`, style: { background: color.hex }, title: color.name, 'aria-hidden': 'true' });
}

function colorChip(color, extra) {
  return h(
    'span',
    { class: `swatch ${isLight(color.hex) ? 'swatch-light' : ''}` },
    h('span', { class: 'swatch-color', style: { background: color.hex }, 'aria-hidden': 'true' }),
    h('span', { class: 'swatch-text' }, h('strong', {}, color.name), h('small', {}, [hexLabel(color.hex), extra].filter(Boolean).join(' · '))),
  );
}

function setView(view) {
  if (state.view === view) return;
  state.view = view;
  const nav = document.querySelector('.tabs');
  if (!nav) {
    renderShell();
    return;
  }
  for (const tab of nav.querySelectorAll('.tab')) {
    const active = tab.dataset.view === view;
    tab.classList.toggle('tab-active', active);
    if (active) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  moveIndicator(nav);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  renderView();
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
          state.justReady.add(id);
          setTimeout(() => state.justReady.delete(id), 2500);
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

const STAGE_PIECES = [
  { shape: 'top', name: 'Lacivert', hex: '#25314f', label: 'Kazak', tone: 'dark' },
  { shape: 'bottom', name: 'Bej', hex: '#d6bf9b', label: 'Pantolon', tone: 'light' },
  { shape: 'shoe', name: 'Beyaz', hex: '#f3efe6', label: 'Ayakkabı', tone: 'light' },
];

const GARMENT_PATHS = {
  top: 'M31 16 L42 10 Q50 19 58 10 L69 16 L88 33 L77 46 L69 40 L69 90 L31 90 L31 40 L23 46 L12 33 Z',
  bottom: 'M30 8 L70 8 L75 92 L56 92 L50 38 L44 92 L25 92 Z',
  shoe: 'M10 64 Q12 49 25 47 L40 45 Q48 56 62 58 L82 62 Q91 64 91 74 L91 78 L10 78 Z',
};

function garment(shape, fill) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('class', 'garment');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', GARMENT_PATHS[shape]);
  path.setAttribute('fill', fill);
  path.setAttribute('stroke', 'rgb(0 0 0 / 14%)');
  path.setAttribute('stroke-width', '1.2');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

function landingStage() {
  const stage = h(
    'div',
    { class: 'stage', 'aria-hidden': 'true' },
    h('div', { class: 'stage-glow' }),
    STAGE_PIECES.map((piece, index) =>
      h(
        'div',
        { class: `look look-${index + 1}`, style: { '--i': index } },
        h('div', { class: `look-photo look-photo-${piece.tone}` }, garment(piece.shape, piece.hex), h('span', { class: 'scan' })),
        h('div', { class: 'look-chip' }, h('span', { class: 'dot dot-sm', style: { background: piece.hex } }), h('strong', {}, piece.name), h('small', {}, hexLabel(piece.hex))),
        h('span', { class: 'look-label' }, piece.label),
      ),
    ),
    h('div', { class: 'float-pill pill-weather' }, h('span', { class: 'pill-icon' }, icon('cloud-sun')), h('div', {}, h('strong', {}, '18°C'), h('small', {}, 'Antalya'))),
    h('div', { class: 'float-pill pill-match' }, h('span', { class: 'pill-icon' }, icon('sparkles')), h('div', {}, h('strong', {}, 'Renk uyumu'), h('small', {}, 'Lacivert + Bej + Beyaz'))),
  );
  return stage;
}

function renderLanding(error) {
  const words = ['Sabah', '“ne giysem?”', 'derdine', 'son.'];
  const stage = landingStage();
  clear(
    root,
    h(
      'main',
      { class: 'landing' },
      themeButton('landing-theme'),
      h('div', { class: 'aurora', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
      h('div', { class: 'grain', 'aria-hidden': 'true' }),
      h(
        'section',
        { class: 'hero' },
        h(
          'div',
          { class: 'hero-copy' },
          h('div', { class: 'brand brand-large reveal', style: { '--i': 0 } }, h('span', { class: 'brand-mark' }, 'D'), 'Dolabım'),
          h('p', { class: 'eyebrow reveal', style: { '--i': 1 } }, 'Kişisel dijital gardırobun'),
          h(
            'h1',
            { class: 'headline' },
            words.map((word, index) => [h(index === 1 ? 'em' : 'span', { class: 'word', style: { '--i': index + 2 } }, word), ' ']),
          ),
          h(
            'p',
            { class: 'lead reveal', style: { '--i': 6 } },
            'Kıyafetlerinin fotoğrafını yükle; renklerini bulutta saniyeler içinde bulalım, havaya ve renk uyumuna göre sana kombin önerelim.',
          ),
          h(
            'div',
            { class: 'cta reveal', style: { '--i': 7 } },
            h(
              'button',
              { class: 'btn btn-primary btn-large btn-shine', onclick: () => auth.signIn().catch(handleError) },
              h('span', { class: 'ms-logo', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')),
              'Microsoft ile giriş yap',
            ),
            h('span', { class: 'secure muted small' }, icon('lock'), 'Fotoğrafların yalnızca sende, kilitli depoda.'),
          ),
          error ? h('p', { class: 'form-error' }, error) : null,
          h(
            'ol',
            { class: 'steps' },
            [
              ['camera', 'Çek', 'Kıyafetini fotoğrafla'],
              ['palette', 'Analiz', 'Renk bulutta bulunur'],
              ['shirt', 'Giy', 'Havaya göre kombin'],
            ].map(([glyph, title, text], index) =>
              h('li', { class: 'reveal', style: { '--i': 8 + index } }, h('span', { class: 'step-icon' }, icon(glyph)), h('div', {}, h('strong', {}, title), h('span', {}, text))),
            ),
          ),
        ),
        stage,
      ),
    ),
  );
  enableParallax(stage);
}

function renderShell() {
  const name = state.user?.name || '';
  const initial = (name || '?').trim().charAt(0).toLocaleUpperCase('tr');
  const signOut = () => auth.signOut().catch(handleError);
  const themeItem = h('button', { type: 'button', class: 'menu-item', role: 'menuitem' });
  const paintThemeItem = () => clear(themeItem, icon(currentTheme() === 'dark' ? 'theme-light' : 'theme-dark'), themeLabel());
  themeItem.addEventListener('click', () => {
    toggleTheme();
    paintThemeItem();
  });
  paintThemeItem();
  clear(
    root,
    h(
      'header',
      { class: 'topbar' },
      h('div', { class: 'brand' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, 'D'), 'Dolabım'),
      h(
        'nav',
        { class: 'tabs', 'aria-label': 'Bölümler' },
        h('span', { class: 'tab-indicator', 'aria-hidden': 'true' }),
        VIEWS.map((view) =>
          h(
            'button',
            {
              type: 'button',
              class: `tab ${state.view === view.id ? 'tab-active' : ''}`,
              'aria-current': state.view === view.id ? 'page' : null,
              'aria-label': view.label,
              dataset: { view: view.id },
              onclick: () => setView(view.id),
            },
            icon(view.icon, { className: 'tab-icon' }),
            h('span', { class: 'tab-label' }, view.label),
            h('span', { class: 'tab-label-short' }, view.short),
          ),
        ),
      ),
      h(
        'div',
        { class: 'user' },
        h(
          'button',
          {
            type: 'button',
            class: 'avatar-btn',
            'aria-haspopup': 'menu',
            'aria-expanded': 'false',
            'aria-controls': 'user-menu',
            'aria-label': name ? `Hesap menüsü: ${name}` : 'Hesap menüsü',
            onclick: () => setMenu(document.getElementById('user-menu')?.hidden),
          },
          h('span', { class: 'avatar', 'aria-hidden': 'true' }, initial),
        ),
        h('button', { type: 'button', class: 'btn btn-ghost btn-small signout-inline', onclick: signOut }, 'Çıkış'),
        h(
          'div',
          { class: 'menu', id: 'user-menu', role: 'menu', 'aria-label': 'Hesap', hidden: true },
          h(
            'div',
            { class: 'menu-head' },
            h('span', { class: 'avatar avatar-lg', 'aria-hidden': 'true' }, initial),
            h('div', {}, h('strong', {}, name), h('small', { class: 'muted' }, state.user?.username || '')),
          ),
          themeItem,
          h('button', { type: 'button', class: 'menu-item menu-item-danger', role: 'menuitem', onclick: signOut }, icon('logout'), 'Çıkış'),
        ),
      ),
    ),
    h('main', { id: 'view', class: 'view', tabindex: '-1' }),
  );
  renderView();
  requestAnimationFrame(() => moveIndicator(document.querySelector('.tabs')));
}

window.addEventListener('resize', () => moveIndicator(document.querySelector('.tabs')));

function renderView() {
  const container = document.getElementById('view');
  if (!container) return;
  const renderers = { wardrobe: renderWardrobe, today: renderToday, outfits: renderOutfits, stats: renderStats };
  renderers[state.view](container);
}

function loading(text = 'Yükleniyor…') {
  return h('div', { class: 'loading' }, h('span', { class: 'spinner' }), text);
}

function skeletonGrid(count = 6) {
  return h(
    'div',
    { class: 'grid' },
    Array.from({ length: count }, () => h('div', { class: 'card skeleton' }, h('div', { class: 'card-image shimmer' }), h('div', { class: 'card-body' }, h('span', { class: 'line shimmer' }), h('span', { class: 'line line-short shimmer' })))),
  );
}

function renderWardrobe(container) {
  if (!state.itemsLoaded) {
    clear(container, h('div', { class: 'view-head' }, h('div', {}, h('h2', {}, 'Dolabım'), h('p', { class: 'muted' }, 'Yükleniyor…'))), skeletonGrid());
    enter(container, 'wardrobe-loading');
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
        type: 'button',
        class: `filter ${state.filter === id ? 'filter-active' : ''}`,
        'aria-pressed': String(state.filter === id),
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
      h('button', { type: 'button', class: 'btn btn-primary', onclick: openUploadDialog }, icon('plus'), 'Kıyafet ekle'),
    ),
    h(
      'div',
      { class: 'filters', role: 'group', 'aria-label': 'Kategoriye göre süz' },
      filterButton('all', 'Tümü', state.items.length),
      CATEGORY_ORDER.map((category) => filterButton(category, CATEGORY_LABELS[category], counts[category])),
    ),
    visible.length === 0
      ? h(
          'div',
          { class: 'empty' },
          h('div', { class: 'empty-icon' }, icon('hanger')),
          h('h3', {}, state.items.length === 0 ? 'Dolabın henüz boş' : 'Bu kategoride parça yok'),
          h('p', { class: 'muted' }, 'İpucu: Kıyafeti düz ve açık renkli bir zemine serip yukarıdan çek; renk daha doğru bulunur.'),
          h('button', { type: 'button', class: 'btn btn-primary', onclick: openUploadDialog }, icon('plus'), 'İlk fotoğrafı ekle'),
        )
      : h('div', { class: 'grid' }, visible.map((item, index) => itemCard(item, index))),
  );
  enter(container, `wardrobe-${state.filter}`);
}

function itemCard(item, index = 0) {
  const image = item.thumbnailUrl || item.localPreview;
  const processing = item.status === 'processing';
  const failed = item.status === 'failed';
  const revealed = state.justReady.has(item.id);
  const label = item.name || CATEGORY_LABELS[item.category];
  return h(
    'button',
    {
      type: 'button',
      class: `card ${processing ? 'card-processing' : ''} ${revealed ? 'card-reveal' : ''}`,
      style: { '--i': Math.min(index, 12), '--tint': item.primaryColor?.hex || 'transparent' },
      dataset: { tilt: '' },
      onclick: () => openItemDialog(item.id),
    },
    h(
      'div',
      { class: 'card-image' },
      image
        ? h('img', { src: image, alt: label, loading: 'lazy', decoding: 'async', width: 400, height: 500 })
        : h('div', { class: 'card-placeholder' }, icon('shirt')),
      processing ? h('span', { class: 'scan' }) : null,
      revealed ? h('span', { class: 'reveal-ring' }) : null,
      h('span', { class: 'glare' }),
      processing ? h('div', { class: 'card-overlay' }, h('span', { class: 'pulse-dot' }), 'Renk analiz ediliyor…') : null,
      failed ? h('div', { class: 'card-overlay card-overlay-error' }, icon('alert'), 'Görsel okunamadı') : null,
    ),
    h(
      'div',
      { class: 'card-body' },
      h('div', { class: 'card-title' }, label),
      item.name ? h('div', { class: 'card-sub' }, CATEGORY_LABELS[item.category]) : null,
      h(
        'div',
        { class: 'card-meta' },
        colorDot(item.primaryColor, 'sm'),
        h('span', { class: 'card-color' }, item.primaryColor?.name || (processing ? 'Bekleniyor' : '—')),
        item.primaryColor ? h('span', { class: 'hex' }, hexLabel(item.primaryColor.hex)) : null,
      ),
      h('div', { class: `card-foot ${item.lastWornAt ? '' : 'card-foot-idle'}` }, relativeDay(item.lastWornAt)),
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
  const preview = h(
    'div',
    { class: 'drop-preview' },
    h('div', { class: 'drop-hint' }, h('span', { class: 'drop-icon' }, icon('camera')), h('span', {}, 'Fotoğraf seç veya buraya sürükle'), h('small', {}, 'JPEG, PNG veya WEBP · en fazla 10 MB')),
  );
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
    dialogHead('Kıyafet ekle'),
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
    submit.setAttribute('aria-busy', 'true');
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
      submit.removeAttribute('aria-busy');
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
  const label = item.name || CATEGORY_LABELS[item.category];

  const form = h(
    'form',
    { class: 'form' },
    dialogHead(label),
    h(
      'div',
      { class: 'detail' },
      h('div', { class: 'detail-image' }, image ? h('img', { src: image, alt: label, decoding: 'async', width: 800, height: 1000 }) : h('div', { class: 'card-placeholder' }, icon('shirt'))),
      h(
        'div',
        { class: 'detail-info' },
        h('h4', {}, 'Bulunan renkler'),
        item.colors?.length
          ? h('div', { class: 'chips' }, item.colors.map((color) => colorChip(color, `%${Math.round(color.share * 100)}`)))
          : item.status === 'processing'
            ? h('div', { class: 'analysing' }, h('div', { class: 'swatch-skeletons', 'aria-hidden': 'true' }, h('span'), h('span'), h('span')), h('p', { class: 'muted' }, 'Analiz sürüyor…'))
            : h('p', { class: 'muted' }, 'Renk bulunamadı.'),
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
      h('button', { type: 'button', class: 'btn btn-danger-ghost', onclick: () => deleteItem(item) }, icon('trash'), 'Sil'),
      h(
        'div',
        { class: 'actions-right' },
        h('button', { type: 'button', class: 'btn btn-ghost', onclick: (event) => markWorn([item.id], event.currentTarget).then(closeDialog) }, icon('check'), 'Bugün giydim'),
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
  const confirmed = await confirmDialog({
    title: 'Parçayı sil',
    message: `“${item.name || CATEGORY_LABELS[item.category]}” silinsin mi? Fotoğraf da kalıcı olarak silinir.`,
  });
  if (!confirmed) return;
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

async function markWorn(ids, origin) {
  burst(origin);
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
  if (!weather) {
    return h('div', { class: 'banner banner-warning', role: 'status' }, icon('alert'), h('span', {}, 'Hava durumu alınamadı; mevsimden bağımsız öneri yapılıyor.'));
  }
  return h(
    'div',
    { class: 'weather' },
    h('span', { class: 'weather-icon' }, icon(weatherIcon(weather.code))),
    h('div', {}, h('div', { class: 'weather-temp' }, `${weather.temperature}°C`), h('div', { class: 'muted' }, `${weather.city} · ${weather.description}`)),
  );
}

function outfitPiece(item, index = 0) {
  return h(
    'div',
    { class: 'piece', style: { '--i': index }, dataset: { tilt: '' } },
    h(
      'div',
      { class: 'piece-image' },
      item.thumbnailUrl
        ? h('img', { src: item.thumbnailUrl, alt: item.name || CATEGORY_LABELS[item.category], loading: 'lazy', decoding: 'async', width: 400, height: 500 })
        : h('div', { class: 'card-placeholder' }, icon('shirt')),
    ),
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
    clear(container, h('div', { class: 'view-head' }, h('h2', {}, 'Bugün ne giysem?')), h('div', { class: 'thinking' }, h('div', { class: 'thinking-orbs' }, h('i'), h('i'), h('i')), h('p', {}, 'Hava durumuna bakılıyor, renkler eşleştiriliyor…')));
    enter(container, 'today-loading');
    return;
  }
  const { outfit, missing, weather } = state.suggestion;
  clear(
    container,
    h('div', { class: 'view-head' }, h('div', {}, h('h2', {}, 'Bugün ne giysem?'), h('p', { class: 'muted' }, 'Havaya ve renk uyumuna göre dolabından seçildi.')), weather ? weatherCard(weather) : null),
    weather ? null : weatherCard(null),
    outfit
      ? h(
          'section',
          { class: `outfit ${state.suggesting ? 'outfit-busy' : ''}` },
          outfit.outerwearAdded ? h('p', { class: 'note' }, icon('coat'), h('span', {}, 'Hava serin, kombine dış giyim ekledim.')) : null,
          h('div', { class: 'pieces' }, outfit.items.map((item, index) => outfitPiece(item, index))),
          outfit.rules.length ? h('div', { class: 'rules' }, h('h4', {}, 'Neden bu kombin?'), h('ul', {}, outfit.rules.map((rule) => h('li', {}, rule)))) : null,
          h(
            'div',
            { class: 'outfit-actions' },
            h('button', { type: 'button', class: 'btn btn-ghost', disabled: state.suggesting, 'aria-busy': state.suggesting ? 'true' : null, onclick: requestSuggestion }, state.suggesting ? 'Hazırlanıyor…' : [icon('refresh'), 'Başka öner']),
            h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => openSaveOutfitDialog(outfit.items) }, icon('bookmark'), 'Kombini kaydet'),
            h('button', { type: 'button', class: 'btn btn-primary', onclick: (event) => markWorn(outfit.items.map((item) => item.id), event.currentTarget) }, icon('check'), 'Bugün bunu giydim'),
          ),
        )
      : h(
          'div',
          { class: 'empty' },
          h('div', { class: 'empty-icon' }, icon('hanger')),
          h('h3', {}, 'Kombin için parça eksik'),
          h('p', { class: 'muted' }, missingMessage(missing)),
          h('button', { type: 'button', class: 'btn btn-primary', onclick: () => setView('wardrobe') }, 'Dolabıma git'),
        ),
  );
  enter(container, `today-${outfit ? outfit.items.map((item) => item.id).join('-') : 'missing'}`);
}

function openSaveOutfitDialog(items) {
  const errorLine = h('p', { class: 'form-error', role: 'alert' });
  const defaultName = `${new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })} kombini`;
  const form = h(
    'form',
    { class: 'form' },
    dialogHead('Kombini kaydet'),
    h('div', { class: 'mini-pieces' }, items.map((item) => (item.thumbnailUrl ? h('img', { src: item.thumbnailUrl, alt: item.name || CATEGORY_LABELS[item.category], decoding: 'async', width: 56, height: 70 }) : null))),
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
    enter(container, 'outfits-loading');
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
          h('div', { class: 'empty-icon' }, icon('layers')),
          h('h3', {}, 'Henüz kayıtlı kombinin yok'),
          h('p', { class: 'muted' }, 'Beğendiğin önerileri “Kombini kaydet” ile buraya ekleyebilirsin.'),
          h('button', { type: 'button', class: 'btn btn-primary', onclick: () => setView('today') }, icon('sparkles'), 'Kombin öner'),
        )
      : h(
          'div',
          { class: 'outfit-list' },
          state.outfits.map((outfit, index) =>
            h(
              'article',
              { class: 'outfit-card', style: { '--i': Math.min(index, 12) } },
              h('div', { class: 'outfit-card-head' }, h('h3', {}, outfit.name || 'Kombin'), h('small', { class: 'muted' }, new Date(outfit.createdAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }))),
              h('div', { class: 'mini-pieces' }, outfit.items.map((item) => (item.thumbnailUrl ? h('img', { src: item.thumbnailUrl, alt: item.name || CATEGORY_LABELS[item.category], title: item.name || CATEGORY_LABELS[item.category], loading: 'lazy', decoding: 'async', width: 56, height: 70 }) : null))),
              h(
                'div',
                { class: 'chips' },
                outfit.items.filter((item) => item.primaryColor).map((item) => colorChip(item.primaryColor)),
              ),
              h(
                'div',
                { class: 'outfit-card-actions' },
                h('button', { type: 'button', class: 'btn btn-danger-ghost btn-small', onclick: () => deleteOutfit(outfit) }, icon('trash'), 'Sil'),
                h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: (event) => markWorn(outfit.items.map((item) => item.id), event.currentTarget) }, icon('check'), 'Bugün giydim'),
              ),
            ),
          ),
        ),
  );
  enter(container, `outfits-${state.outfits.length}`);
}

async function deleteOutfit(outfit) {
  const confirmed = await confirmDialog({ title: 'Kombini sil', message: `“${outfit.name || 'Kombin'}” silinsin mi?` });
  if (!confirmed) return;
  try {
    await api.deleteOutfit(outfit.id);
    state.outfits = state.outfits.filter((existing) => existing.id !== outfit.id);
    renderView();
  } catch (error) {
    handleError(error);
  }
}

function bar(label, value, max, color, caption, index = 0) {
  const width = max && value ? Math.max(4, Math.round((value / max) * 100)) : 0;
  return h(
    'div',
    { class: 'bar-row', style: { '--i': Math.min(index, 12) } },
    h('span', { class: 'bar-label' }, label),
    h('span', { class: 'bar-track' }, h('span', { class: 'bar-fill', style: { width: `${width}%`, background: color } })),
    h('span', { class: 'bar-value' }, caption ?? value),
  );
}

function renderStats(container) {
  if (!state.stats) {
    clear(container, h('div', { class: 'view-head' }, h('h2', {}, 'İstatistikler')), loading());
    enter(container, 'stats-loading');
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
      [
        [stats.total, '', 'parça'],
        [stats.colors.length, '', 'farklı renk'],
        [wornShare, '%', 'en az bir kez giyildi'],
        [stats.neverWorn.length, '', 'hiç giyilmedi'],
      ].map(([value, prefix, caption], index) =>
        h('div', { class: 'tile', style: { '--i': index } }, h('span', { class: 'tile-value', dataset: { count: value, prefix } }, `${prefix}${value}`), h('span', { class: 'muted' }, caption)),
      ),
    ),
    stats.total === 0
      ? h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, icon('chart')), h('h3', {}, 'Henüz veri yok'), h('p', { class: 'muted' }, 'Fotoğraf ekledikçe istatistiklerin burada görünecek.'))
      : h(
          'div',
          { class: 'panels' },
          h('section', { class: 'panel' }, h('h3', {}, icon('palette'), 'Renk dağılımı'), stats.colors.map((color, index) => bar(h('span', { class: 'bar-name' }, colorDot(color, 'sm'), color.name), color.count, maxColor, color.hex, `%${color.percent}`, index))),
          h('section', { class: 'panel' }, h('h3', {}, icon('hanger'), 'Kategoriler'), CATEGORY_ORDER.map((category, index) => bar(CATEGORY_LABELS[category], stats.categories[category], maxCategory, 'var(--accent-gradient)', undefined, index))),
          h(
            'section',
            { class: 'panel' },
            h('h3', {}, icon('star'), 'En çok giyilenler'),
            stats.mostWorn.length ? h('ol', { class: 'rank' }, stats.mostWorn.map((item) => h('li', {}, nameOf(item), h('span', { class: 'muted' }, `${item.wornCount} kez`)))) : h('p', { class: 'muted' }, 'Henüz “giydim” işaretlemedin.'),
          ),
          h(
            'section',
            { class: 'panel' },
            h('h3', {}, icon('moon'), 'Hiç giyilmeyenler'),
            stats.neverWorn.length
              ? h('ul', { class: 'rank' }, stats.neverWorn.slice(0, 8).map((item) => h('li', {}, nameOf(item), h('span', { class: 'muted' }, CATEGORY_LABELS[item.category]))))
              : h('p', { class: 'muted' }, 'Harika, her parçayı en az bir kez giymişsin!'),
          ),
        ),
  );
  if (enter(container, 'stats')) countUp(container);
}

async function start() {
  initAnalytics();
  enableTilt(root);
  playIntro();
  clear(root, h('div', { class: 'boot' }, h('span', { class: 'brand-mark brand-pulse' }, 'D'), h('span', {}, 'Dolabım açılıyor…')));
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
