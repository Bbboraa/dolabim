import { h } from './dom.js';

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function playIntro() {
  let seen = false;
  try {
    seen = Boolean(localStorage.getItem('dolabim.intro'));
    if (!seen) localStorage.setItem('dolabim.intro', '1');
  } catch {
    seen = true;
  }
  if (seen || reducedMotion()) return;
  const overlay = h(
    'div',
    { class: 'intro', 'aria-hidden': 'true' },
    h('div', { class: 'door door-left' }, h('span', { class: 'door-handle' })),
    h('div', { class: 'door door-right' }, h('span', { class: 'door-handle' })),
    h('div', { class: 'intro-brand' }, h('span', { class: 'brand-mark' }, 'D'), h('span', {}, 'Dolabım')),
  );
  document.body.append(overlay);
  requestAnimationFrame(() => requestAnimationFrame(() => overlay.classList.add('intro-open')));
  setTimeout(() => overlay.remove(), 1200);
}

export function enter(container, key) {
  if (container.dataset.key === key) return false;
  container.dataset.key = key;
  container.classList.remove('enter');
  void container.offsetWidth;
  container.classList.add('enter');
  clearTimeout(Number(container.dataset.enterTimer));
  container.dataset.enterTimer = String(setTimeout(() => container.classList.remove('enter'), 2000));
  return true;
}

export function countUp(scope) {
  for (const node of scope.querySelectorAll('[data-count]')) {
    const target = Number(node.dataset.count);
    const prefix = node.dataset.prefix || '';
    if (reducedMotion() || !target) {
      node.textContent = `${prefix}${target}`;
      continue;
    }
    const started = performance.now();
    const duration = 900;
    const step = (now) => {
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - (1 - progress) ** 3;
      node.textContent = `${prefix}${Math.round(target * eased)}`;
      if (progress < 1) requestAnimationFrame(step);
    };
    node.textContent = `${prefix}0`;
    requestAnimationFrame(step);
  }
}

export function moveIndicator(nav) {
  const indicator = nav?.querySelector('.tab-indicator');
  const active = nav?.querySelector('.tab-active');
  if (!indicator || !active) return;
  indicator.style.width = `${active.offsetWidth}px`;
  indicator.style.transform = `translateX(${active.offsetLeft}px)`;
  indicator.style.opacity = '1';
}

export function burst(origin) {
  if (!origin || reducedMotion()) return;
  const rect = origin.getBoundingClientRect();
  const layer = h('div', { class: 'burst', 'aria-hidden': 'true' });
  layer.style.left = `${rect.left + rect.width / 2}px`;
  layer.style.top = `${rect.top + rect.height / 2}px`;
  const shapes = ['spark', 'dot', 'diamond', 'dot', 'spark', 'diamond', 'dot', 'spark', 'diamond', 'dot', 'spark', 'dot'];
  shapes.forEach((shape, index) => {
    const angle = (index / shapes.length) * Math.PI * 2 + Math.random() * 0.4;
    const distance = 70 + Math.random() * 70;
    layer.append(
      h('span', {
        class: `burst-${shape} burst-tone-${index % 3}`,
        style: {
          '--dx': `${Math.cos(angle) * distance}px`,
          '--dy': `${Math.sin(angle) * distance - 30}px`,
          '--rot': `${Math.round(Math.random() * 120 - 60)}deg`,
          '--delay': `${Math.round(Math.random() * 120)}ms`,
        },
      }),
    );
  });
  document.body.append(layer);
  setTimeout(() => layer.remove(), 1400);
}

export function enableTilt(root) {
  if (reducedMotion() || !window.matchMedia('(hover: hover)').matches) return;
  let current = null;
  const reset = (card) => {
    card.style.removeProperty('--rx');
    card.style.removeProperty('--ry');
    card.classList.remove('tilting');
  };
  root.addEventListener('pointermove', (event) => {
    const card = event.target.closest?.('[data-tilt]');
    if (current && current !== card) reset(current);
    current = card;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    card.classList.add('tilting');
    card.style.setProperty('--rx', `${((0.5 - y) * 10).toFixed(2)}deg`);
    card.style.setProperty('--ry', `${((x - 0.5) * 12).toFixed(2)}deg`);
    card.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    card.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
  });
  root.addEventListener('pointerleave', () => {
    if (current) reset(current);
    current = null;
  });
}

export function enableParallax(stage) {
  if (!stage || reducedMotion() || !window.matchMedia('(hover: hover)').matches) return;
  const host = stage.closest('.landing') || document;
  host.addEventListener('pointermove', (event) => {
    const x = event.clientX / window.innerWidth - 0.5;
    const y = event.clientY / window.innerHeight - 0.5;
    stage.style.setProperty('--px', x.toFixed(3));
    stage.style.setProperty('--py', y.toFixed(3));
  });
}
