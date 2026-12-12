import { config } from './config.js';

let enabled = false;
const debug = new URLSearchParams(location.search).has('ga_debug');

function withDebug(params) {
  return debug ? { ...params, debug_mode: true } : params;
}

export function initAnalytics() {
  if (!config.gaMeasurementId || enabled) return;
  enabled = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', config.gaMeasurementId);
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(config.gaMeasurementId)}`;
  document.head.append(script);
}

export function track(name, params = {}) {
  if (enabled) window.gtag('event', name, withDebug(params));
}
