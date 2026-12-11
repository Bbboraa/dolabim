export const PALETTE = [
  { name: 'Siyah', hex: '#1c1c1c', neutral: true },
  { name: 'Antrasit', hex: '#3d3d3d', neutral: true },
  { name: 'Gri', hex: '#8c8c8c', neutral: true },
  { name: 'Beyaz', hex: '#f5f5f5', neutral: true },
  { name: 'Krem', hex: '#efe6d2', neutral: true },
  { name: 'Bej', hex: '#d8c3a5', neutral: true },
  { name: 'Camel', hex: '#c19a6b', neutral: true },
  { name: 'Kahverengi', hex: '#6b4226', neutral: true },
  { name: 'Lacivert', hex: '#1f2a44', neutral: true },
  { name: 'Kot mavisi', hex: '#4a6a8a', neutral: true },
  { name: 'Haki', hex: '#6b6b3a', neutral: true },
  { name: 'Mavi', hex: '#2f6fb5', neutral: false },
  { name: 'Açık mavi', hex: '#8fb8de', neutral: false },
  { name: 'Turkuaz', hex: '#30b5b0', neutral: false },
  { name: 'Yeşil', hex: '#2e8b57', neutral: false },
  { name: 'Zeytin yeşili', hex: '#556b2f', neutral: false },
  { name: 'Sarı', hex: '#e8c547', neutral: false },
  { name: 'Hardal', hex: '#c9a227', neutral: false },
  { name: 'Turuncu', hex: '#e07b39', neutral: false },
  { name: 'Kırmızı', hex: '#c0392b', neutral: false },
  { name: 'Bordo', hex: '#6d1a2a', neutral: false },
  { name: 'Pembe', hex: '#e48ea8', neutral: false },
  { name: 'Mor', hex: '#6a3d9a', neutral: false },
  { name: 'Lila', hex: '#b19cd9', neutral: false },
].map((color) => ({ ...color, hue: hexToHsl(color.hex).h, lab: hexToLab(color.hex) }));

export function isHexColor(value) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function hexToRgb(hex) {
  const value = parseInt(hex.slice(1), 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

export function hexToHsl(hex) {
  const { r, g, b } = hexToRgb(hex);
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h * 60, s, l };
}

function toLinear(channel) {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function hexToLab(hex) {
  const { r, g, b } = hexToRgb(hex);
  const [rl, gl, bl] = [toLinear(r), toLinear(g), toLinear(b)];
  const x = (rl * 0.4124 + gl * 0.3576 + bl * 0.1805) / 0.95047;
  const y = rl * 0.2126 + gl * 0.7152 + bl * 0.0722;
  const z = (rl * 0.0193 + gl * 0.1192 + bl * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return { L: 116 * f(y) - 16, a: 500 * (f(x) - f(y)), b: 200 * (f(y) - f(z)) };
}

function labDistance(first, second) {
  return Math.hypot(first.L - second.L, first.a - second.a, first.b - second.b);
}

export function nearestPaletteColor(hex) {
  const lab = hexToLab(hex);
  let best = PALETTE[0];
  let bestDistance = Infinity;
  for (const color of PALETTE) {
    const distance = labDistance(lab, color.lab);
    if (distance < bestDistance) {
      best = color;
      bestDistance = distance;
    }
  }
  return best;
}

export function findPaletteColor(name) {
  return PALETTE.find((color) => color.name.toLocaleLowerCase('tr') === String(name).toLocaleLowerCase('tr'));
}

export function describeColor(paletteColor) {
  return { name: paletteColor.name, hex: paletteColor.hex, neutral: paletteColor.neutral, hue: Math.round(paletteColor.hue) };
}

export function nameDetectedColors(detected) {
  const merged = new Map();
  for (const { hex, share } of detected) {
    if (!isHexColor(hex)) continue;
    const paletteColor = nearestPaletteColor(hex);
    const existing = merged.get(paletteColor.name);
    const amount = Number(share) || 0;
    if (existing) existing.share += amount;
    else merged.set(paletteColor.name, { ...describeColor(paletteColor), detectedHex: hex.toLowerCase(), share: amount });
  }
  return [...merged.values()]
    .sort((first, second) => second.share - first.share)
    .map((color) => ({ ...color, share: Math.round(color.share * 100) / 100 }));
}
