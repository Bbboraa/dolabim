export const CATEGORIES = ['ust', 'alt', 'ayakkabi', 'dis-giyim', 'aksesuar'];
export const SEASONS = ['hepsi', 'yaz', 'kis', 'ara'];

export const COLD_LIMIT = 15;
export const HOT_LIMIT = 24;

export function seasonForTemperature(temperature) {
  if (typeof temperature !== 'number') return null;
  if (temperature < COLD_LIMIT) return 'kis';
  if (temperature >= HOT_LIMIT) return 'yaz';
  return 'ara';
}

function hueDistance(first, second) {
  const difference = Math.abs(first - second) % 360;
  return difference > 180 ? 360 - difference : difference;
}

export function pairHarmony(first, second) {
  if (!first || !second) return { score: 0, rule: null };
  if (first.name === second.name) return { score: 2, rule: 'Ton sür ton (monokrom)' };
  if (first.neutral && second.neutral) return { score: 1.5, rule: 'Nötr renkler birbirini tamamlar' };
  if (first.neutral || second.neutral) return { score: 1.5, rule: 'Nötr renk her renkle uyumludur' };
  const distance = hueDistance(first.hue, second.hue);
  if (distance <= 35) return { score: 1.5, rule: 'Komşu renkler (analog uyum)' };
  if (distance >= 150) return { score: 2, rule: 'Tamamlayıcı renkler (renk çarkında karşılıklı)' };
  if (distance >= 110) return { score: 0.5, rule: 'Üçlü renk uyumu' };
  return { score: -2, rule: null };
}

export function scoreOutfit(items) {
  const colors = items.map((item) => item.primaryColor).filter(Boolean);
  let score = 0;
  const rules = new Set();
  for (let i = 0; i < colors.length; i += 1) {
    for (let j = i + 1; j < colors.length; j += 1) {
      const harmony = pairHarmony(colors[i], colors[j]);
      score += harmony.score;
      if (harmony.rule) rules.add(harmony.rule);
    }
  }
  const accentColors = new Set(colors.filter((color) => !color.neutral).map((color) => color.name));
  if (accentColors.size > 2) score -= 3;
  if (accentColors.size === 1) rules.add('Tek bir canlı renk kombini öne çıkarır');
  return { score, rules: [...rules] };
}

function fitsSeason(item, season) {
  if (!season) return true;
  return item.season === 'hepsi' || item.season === season;
}

function byCategory(items, category, season) {
  const all = items.filter((item) => item.category === category && item.status === 'ready' && item.primaryColor);
  const inSeason = all.filter((item) => fitsSeason(item, season));
  return inSeason.length > 0 ? inSeason : all;
}

export function suggestOutfit(items, { temperature = null, random = Math.random, topChoices = 5 } = {}) {
  const season = seasonForTemperature(temperature);
  const tops = byCategory(items, 'ust', season);
  const bottoms = byCategory(items, 'alt', season);
  const shoes = byCategory(items, 'ayakkabi', season);
  const outerwear = byCategory(items, 'dis-giyim', season);

  const missing = [];
  if (tops.length === 0) missing.push('ust');
  if (bottoms.length === 0) missing.push('alt');
  if (shoes.length === 0) missing.push('ayakkabi');
  if (missing.length > 0) return { outfit: null, missing };

  const needsOuterwear = typeof temperature === 'number' && temperature < COLD_LIMIT && outerwear.length > 0;
  const candidates = [];
  for (const top of tops) {
    for (const bottom of bottoms) {
      for (const shoe of shoes) {
        const layers = needsOuterwear ? outerwear : [null];
        for (const coat of layers) {
          const pieces = [top, bottom, shoe, coat].filter(Boolean);
          const { score, rules } = scoreOutfit(pieces);
          candidates.push({ pieces, score: score + random() * 0.5, rules });
        }
      }
    }
  }

  candidates.sort((first, second) => second.score - first.score);
  const pool = candidates.slice(0, Math.max(1, topChoices));
  const chosen = pool[Math.floor(random() * pool.length)];
  return {
    outfit: {
      items: chosen.pieces,
      score: Math.round(chosen.score * 10) / 10,
      rules: chosen.rules,
      season,
      outerwearAdded: needsOuterwear,
    },
    missing: [],
  };
}
