export const CATEGORY_LABELS = {
  ust: 'Üst',
  alt: 'Alt',
  ayakkabi: 'Ayakkabı',
  'dis-giyim': 'Dış giyim',
  aksesuar: 'Aksesuar',
};

export const SEASON_LABELS = {
  hepsi: 'Her mevsim',
  yaz: 'Yaz',
  kis: 'Kış',
  ara: 'Bahar / Sonbahar',
};

export const CATEGORY_ORDER = ['ust', 'alt', 'ayakkabi', 'dis-giyim', 'aksesuar'];

export function relativeDay(iso, now = new Date()) {
  if (!iso) return 'Hiç giyilmedi';
  const startOf = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(new Date(iso))) / 86400000);
  if (days <= 0) return 'Bugün giyildi';
  if (days === 1) return 'Dün giyildi';
  if (days < 7) return `${days} gün önce giyildi`;
  if (days < 30) return `${Math.floor(days / 7)} hafta önce giyildi`;
  return `${Math.floor(days / 30)} ay önce giyildi`;
}

export function missingMessage(missing) {
  const names = missing.map((category) => CATEGORY_LABELS[category]?.toLocaleLowerCase('tr') || category);
  if (names.length === 0) return '';
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} ve ${names.at(-1)}`;
  return `Kombin için en az bir ${list} parçası eklemelisin.`;
}

export function textColorFor(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return red * 0.299 + green * 0.587 + blue * 0.114 > 150 ? '#1f1a17' : '#ffffff';
}
