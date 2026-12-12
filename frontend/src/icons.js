const SVG_NS = 'http://www.w3.org/2000/svg';

const ICONS = {
  arrow: ['M3 12h18m-7-7 7 7-7 7'],
  brand: ['M9.5 5.2a2.55 2.55 0 1 1 3.62 2.3C12.15 8 12 8.5 12 9.7L1.8 16.2c-1.2.8-.75 2.6.75 2.6h18.9c1.5 0 1.95-1.8.75-2.6L12 9.7', 'M6 13.6q6 5.2 12 0'],
  hanger: ['M10 6.5a2 2 0 1 1 2.8 1.84c-.48.2-.8.67-.8 1.19V10', 'M12 10 3.4 16.2A1.6 1.6 0 0 0 4.33 19h15.34a1.6 1.6 0 0 0 .93-2.8Z'],
  sparkles: ['M11 3.5 12.6 8l4.4 1.6-4.4 1.6L11 15.7l-1.6-4.5L5 9.6 9.4 8Z', 'M18.5 14.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7Z'],
  layers: ['M12 3.5 3 8.2l9 4.8 9-4.8Z', 'M3 12.4l9 4.8 9-4.8', 'M3 16.6l9 4.8 9-4.8'],
  chart: ['M4 20h16', 'M6.5 20v-6', 'M12 20V5', 'M17.5 20v-9.5'],
  camera: ['M4 8h3l1.6-2.2h6.8L17 8h3a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z', 'M12 16.6a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8Z'],
  palette: [
    'M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3Z',
    'M7.5 11.2h.01',
    'M9.8 7.4h.01',
    'M14.2 7.4h.01',
    'M16.6 10.8h.01',
  ],
  shirt: ['M8.5 3.5 4 5.8 2.6 10.2l3.1 1.4L7 10.3V20.5h10V10.3l1.3 1.3 3.1-1.4L20 5.8l-4.5-2.3a3.5 3.5 0 0 1-7 0Z'],
  coat: ['M8.5 3.5 12 6l3.5-2.5L20 6.2V20.5h-4.5v-9', 'M8.5 3.5 4 6.2V20.5h4.5v-9', 'M12 6v14.5', 'M14 14.5h.01'],
  lock: ['M6.5 11h11a1.5 1.5 0 0 1 1.5 1.5v6.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19v-6.5A1.5 1.5 0 0 1 6.5 11Z', 'M8.5 11V7.8a3.5 3.5 0 0 1 7 0V11'],
  plus: ['M12 5v14', 'M5 12h14'],
  close: ['M6.5 6.5l11 11', 'M17.5 6.5l-11 11'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  refresh: ['M19.5 10.5A7.7 7.7 0 0 0 5.8 7.3L4.5 8.8', 'M4.5 4.5v4.3h4.3', 'M4.5 13.5a7.7 7.7 0 0 0 13.7 3.2l1.3-1.5', 'M19.5 19.5v-4.3h-4.3'],
  bookmark: ['M7 3.5h10a1 1 0 0 1 1 1V20.5l-6-3.8-6 3.8V4.5a1 1 0 0 1 1-1Z'],
  trash: ['M4.5 7h15', 'M9.5 7V4.5h5V7', 'M6.5 7l.9 12.6a1 1 0 0 0 1 .9h7.2a1 1 0 0 0 1-.9L17.5 7', 'M10 11v6', 'M14 11v6'],
  sun: ['M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', 'M12 2.5v2', 'M12 19.5v2', 'M5.3 5.3l1.4 1.4', 'M17.3 17.3l1.4 1.4', 'M2.5 12h2', 'M19.5 12h2', 'M5.3 18.7l1.4-1.4', 'M17.3 6.7l1.4-1.4'],
  'cloud-sun': ['M8.5 3.5v1.3', 'M3.8 5.3l.9.9', 'M2.5 9.8h1.3', 'M13.2 5.3l-.9.9', 'M5.6 12.6A3.8 3.8 0 0 1 11.7 8', 'M8.6 20.5h9a3.6 3.6 0 0 0 .4-7.2 5.2 5.2 0 0 0-9.9 1.3 3 3 0 0 0 .5 5.9Z'],
  cloud: ['M7 19h10.2a4 4 0 0 0 .5-8A6 6 0 0 0 6.1 12 3.5 3.5 0 0 0 7 19Z'],
  rain: ['M7 15h10.2a4 4 0 0 0 .5-8A6 6 0 0 0 6.1 8 3.5 3.5 0 0 0 7 15Z', 'M8.5 18l-1 2.5', 'M12.5 18l-1 2.5', 'M16.5 18l-1 2.5'],
  snow: ['M12 3v18', 'M4.2 7.5l15.6 9', 'M4.2 16.5l15.6-9', 'M9.5 4.5 12 6l2.5-1.5', 'M9.5 19.5 12 18l2.5 1.5'],
  star: ['M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.6-5.1-2.7-5.1 2.7 1-5.6-4.1-4 5.7-.8Z'],
  moon: ['M19.8 14.6A8 8 0 1 1 9.4 4.2a6.4 6.4 0 0 0 10.4 10.4Z'],
  logout: ['M9.5 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h3', 'M15 8l4 4-4 4', 'M19 12H9.5'],
  upload: ['M12 15.5V4.5', 'M7.5 9 12 4.5 16.5 9', 'M4.5 15v3.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V15'],
  alert: ['M10.3 4.3 2.8 17.6A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-2.9L13.7 4.3a2 2 0 0 0-3.4 0Z', 'M12 9.5v4', 'M12 17h.01'],
  info: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 11v5', 'M12 7.8h.01'],
  'theme-dark': ['M19.8 14.6A8 8 0 1 1 9.4 4.2a6.4 6.4 0 0 0 10.4 10.4Z'],
  'theme-light': ['M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', 'M12 2.5v2', 'M12 19.5v2', 'M5.3 5.3l1.4 1.4', 'M17.3 17.3l1.4 1.4', 'M2.5 12h2', 'M19.5 12h2', 'M5.3 18.7l1.4-1.4', 'M17.3 6.7l1.4-1.4'],
};

export function icon(name, { size, label, className } = {}) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', className ? `icon ${className}` : 'icon');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  if (size) {
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
  }
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
  }
  for (const d of ICONS[name] || []) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

export function weatherIcon(code) {
  if (code >= 71 && code <= 77) return 'snow';
  if (code >= 51) return 'rain';
  if (code >= 45) return 'cloud';
  if (code >= 2) return 'cloud-sun';
  return 'sun';
}
