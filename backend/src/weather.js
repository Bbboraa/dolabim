const WEATHER_CODES = new Map([
  [0, 'Açık'],
  [1, 'Az bulutlu'],
  [2, 'Parçalı bulutlu'],
  [3, 'Kapalı'],
  [45, 'Sisli'],
  [48, 'Sisli'],
  [51, 'Çisenti'],
  [53, 'Çisenti'],
  [55, 'Çisenti'],
  [61, 'Hafif yağmurlu'],
  [63, 'Yağmurlu'],
  [65, 'Şiddetli yağmur'],
  [71, 'Hafif kar'],
  [73, 'Karlı'],
  [75, 'Yoğun kar'],
  [80, 'Sağanak'],
  [81, 'Sağanak'],
  [82, 'Şiddetli sağanak'],
  [95, 'Gök gürültülü fırtına'],
]);

export function createWeatherService({ latitude, longitude, city, fetchImpl = fetch, ttlMs = 30 * 60 * 1000, now = Date.now }) {
  let cached = null;

  return async function currentWeather() {
    if (cached && now() - cached.fetchedAt < ttlMs) return cached.value;
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.search = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
      current: 'temperature_2m,weather_code',
      timezone: 'Europe/Istanbul',
    }).toString();
    try {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(3000) });
      if (!response.ok) throw new Error(`Weather service returned ${response.status}`);
      const data = await response.json();
      const temperature = Math.round(data.current.temperature_2m);
      const code = data.current.weather_code;
      const value = { city, temperature, description: WEATHER_CODES.get(code) || 'Bilinmiyor', code };
      cached = { value, fetchedAt: now() };
      return value;
    } catch {
      return cached ? cached.value : null;
    }
  };
}
