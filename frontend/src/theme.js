const STORAGE_KEY = 'dolabim.theme';

export function currentTheme() {
  const explicit = document.documentElement.dataset.theme;
  if (explicit === 'light' || explicit === 'dark') return explicit;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    return next;
  }
  return next;
}

export function themeLabel() {
  return currentTheme() === 'dark' ? 'Açık tema' : 'Koyu tema';
}
