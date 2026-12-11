import { config } from './config.js';

let enabled = false;

export function initAnalytics() {
  if (!config.gaMeasurementId || enabled) return;
  enabled = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', config.gaMeasurementId, { debug_mode: new URLSearchParams(location.search).has('ga_debug') });
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(config.gaMeasurementId)}`;
  document.head.append(script);
}

export function track(name, params = {}) {
  if (enabled) window.gtag('event', name, params);
}
