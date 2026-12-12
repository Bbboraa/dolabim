import { clear, h } from './dom.js';
import { icon } from './icons.js';
import { reducedMotion } from './motion.js';
import './landing.css';

const looks = [
  {
    file: 'askilar',
    alt: 'Ahşap askılarda haki ve keten gömlekler, taba ceket ve krem örgü kazak',
    colors: [
      ['Haki', '#767343', 'Gömlek', 41.5, 56],
      ['Taba', '#b47740', 'Ceket', 64, 71],
      ['Krem', '#f4e6cb', 'Kazak', 85, 47],
    ],
  },
  {
    file: 'denim',
    alt: 'Mavi çizgili gömlek, lacivert kot pantolon ve kahverengi deri kemer',
    colors: [
      ['Mavi', '#8ca4c0', 'Gömlek', 51, 43],
      ['Lacivert', '#23304a', 'Kot pantolon', 62, 77],
      ['Kahve', '#623820', 'Kemer', 86, 58],
    ],
  },
  {
    file: 'bordo',
    alt: 'Ahşap bankta bordo çanta, bej kazak ve antrasit pantolon',
    colors: [
      ['Bej', '#d6b590', 'Kazak', 47, 60],
      ['Antrasit', '#453d39', 'Pantolon', 69, 77],
      ['Bordo', '#721c27', 'Çanta', 75, 39],
    ],
  },
];

const steps = [
  ['Çek', 'Kıyafetini düz bir zeminde fotoğrafla ve dolabına ekle.', 1],
  ['Analiz', 'Dolabım fotoğraftaki ana renkleri bulur ve her birine Türkçe bir ad verir.', 0],
  ['Giy', 'Antalya’daki hava durumuna ve renk uyumuna göre önerilen kombini seç, kaydet ve giy.', 2],
];

export function wordmark() {
  return h('div', { class: 'brand' }, icon('brand'), 'Dolabım');
}

function photo({ file, alt }, cover = false) {
  return h('img', {
    alt,
    width: 1672,
    height: 941,
    decoding: 'async',
    fetchpriority: cover ? 'high' : 'low',
    loading: cover ? 'eager' : 'lazy',
    sizes: cover ? '(max-width: 760px) 100vw, 90vw' : '(max-width: 760px) 100vw, 55vw',
    srcset: `/looks/${file}-800.webp 800w, /looks/${file}-1672.webp 1672w`,
    src: `/looks/${file}-800.webp`,
  });
}

function marker([name, hex, garment, x, y], index) {
  const detail = h('span', { class: 'marker-detail', hidden: true }, garment, ' · ', hex.toLocaleUpperCase('tr'));
  const button = h(
    'button',
    {
      type: 'button',
      class: 'marker',
      'aria-expanded': 'false',
      'aria-label': `${name} · ${garment}`,
      style: { left: x + '%', top: y + '%', '--i': index },
    },
    h('span', { class: 'pin' }),
    h('span', { class: 'tag' }, h('i', { style: { backgroundColor: hex } }), name, detail),
  );
  const swatch = button.querySelector('i');
  const pin = button.querySelector('.pin');
  const expand = (open) => {
    detail.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (!open || reducedMotion() || !swatch.animate) return;
    const start = pin.getBoundingClientRect();
    const end = swatch.getBoundingClientRect();
    const x = start.left + start.width / 2 - end.left - end.width / 2;
    const y = start.top + start.height / 2 - end.top - end.height / 2;
    swatch.animate([
      { transform: `translate(${x}px, ${y}px) scale(0.6)` },
      { transform: `translate(${x / 2}px, ${y / 2 - 10}px) scale(1.3)` },
      { transform: 'none' },
    ], { duration: 450, easing: 'ease-out' });
  };
  button.addEventListener('click', () => expand(detail.hidden));
  button.addEventListener('blur', () => expand(false));
  button.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') expand(false);
  });
  return button;
}

function gallery() {
  const canvas = h('div', { class: 'photographs' });
  const number = h('span', {});
  const position = h('span', { class: 'visually-hidden', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const counter = h('span', { class: 'counter', style: { '--slides': looks.length }, 'aria-hidden': 'true' }, number, h('i'), String(looks.length).padStart(2, '0'));
  const images = [];
  let current = 0;
  async function show(index) {
    current = (index + looks.length) % looks.length;
    const look = looks[current];
    const image = images[current] ??= photo(look, true);
    if (canvas.childElementCount && !image.complete) {
      await image.decode().catch(() => {});
      if (look !== looks[current]) return;
    }
    const frame = h('div', { class: 'frame' }, image, look.colors.map(marker));
    clear(canvas, frame);
    number.textContent = String(current + 1).padStart(2, '0');
    counter.style.setProperty('--slide', current);
    position.textContent = `${current + 1} / ${looks.length}. ${look.alt}`;
  }
  show(0);
  const change = (direction, label) =>
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, onclick: () => show(current + direction) }, icon('arrow'));
  const controls = h('div', { class: 'controls' }, position, counter, change(-1, 'Önceki görünüm'), change(1, 'Sonraki görünüm'));
  return h('section', { class: 'gallery', 'aria-label': 'Örnek kombinler ve renkleri' }, canvas, controls);
}

function signInButton(signIn) {
  const button = h(
    'button',
    { type: 'button', class: 'btn btn-primary login', onclick: signIn },
    h('span', { class: 'ms-logo', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')),
    'Microsoft ile giriş yap',
    icon('arrow'),
  );
  button.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse' || reducedMotion()) return;
    const rect = button.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    button.style.translate = `${x * 10}px ${y * 6}px`;
  });
  button.addEventListener('pointerleave', () => button.style.removeProperty('translate'));
  return button;
}

function example(index) {
  if (index === 0) return h('div', { class: 'viewfinder' }, icon('camera'));
  if (index === 1) {
    return [
      h('span', { class: 'scan' }),
      h('div', { class: 'samples' }, looks[0].colors.map(([name, hex], i) =>
        h('span', { style: { '--i': i } }, h('i', { style: { backgroundColor: hex } }), name))),
    ];
  }
  return h('span', { class: 'forecast' }, icon('cloud-sun'), 'Antalya · 16 °C');
}

function story(signIn) {
  const articles = steps.map(([title, text, look], index) =>
    h('article', { class: 'chapter', style: { '--i': index } },
      h('div', { class: 'scene' }, photo(looks[look]), h('div', { class: 'example', 'aria-hidden': 'true' }, example(index))),
      h('h3', {}, h('span', {}, '0' + (index + 1)), title),
      h('p', {}, text),
    ));
  if (!reducedMotion() && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.2 });
    articles.forEach((article) => observer.observe(article));
  }
  return h('section', { class: 'story', id: 'adimlar', tabindex: '-1' },
    h('h2', {}, 'Nasıl çalışır?'), h('div', { class: 'chapters' }, articles), signInButton(signIn));
}

export function landing(theme, signIn, error) {
  return h('main', { class: 'landing', id: 'view', tabindex: '-1' },
    h('section', { class: 'cover', 'aria-labelledby': 'slogan' },
      h('header', { class: 'masthead' }, wordmark(), theme),
      h('div', { class: 'copy' },
        h('p', { class: 'kicker' }, 'Kişisel dijital gardırobun'.toLocaleUpperCase('tr')),
        h('h1', { id: 'slogan' }, 'Sabah ', h('em', {}, '“ne giysem?”'), ' derdine son.'),
        h('p', { class: 'lead' }, 'Kıyafetlerini fotoğrafla. Dolabım renklerini analiz etsin, hava durumuna ve renk uyumuna göre sana kombin önersin.'),
        signInButton(signIn),
        h('p', { class: 'secure' }, icon('lock'), 'Fotoğrafların yalnızca sende, kilitli depoda.'),
        error ? h('p', { class: 'form-error' }, error) : null,
      ),
      gallery(),
      h('a', { class: 'discover', href: '#adimlar' }, icon('arrow'), 'Nasıl çalışır?'),
    ),
    story(signIn),
  );
}
