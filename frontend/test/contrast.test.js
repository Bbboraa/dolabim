import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../src/tokens.css', import.meta.url), 'utf8');

function block(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.notEqual(start, -1, `${selector} block missing`);
  const end = css.indexOf('}', start);
  return css.slice(start, end);
}

function tokens(text) {
  return Object.fromEntries([...text.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map(([, name, value]) => [name, value.toLowerCase()]));
}

function luminance(hex) {
  const channels = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255);
  const [red, green, blue] = channels.map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first, second) {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

const light = tokens(block(':root'));
const dark = tokens(block("[data-theme='dark']"));
const systemDark = tokens(block(":root:not([data-theme='light'])"));

const smallText = [
  ['text', 'bg'],
  ['text', 'surface'],
  ['text', 'surface-2'],
  ['muted', 'bg'],
  ['muted', 'surface'],
  ['muted', 'surface-2'],
  ['accent', 'bg'],
  ['accent', 'surface'],
  ['accent', 'accent-soft'],
  ['accent-text', 'bg'],
  ['accent-text', 'surface'],
  ['danger', 'surface'],
  ['danger', 'danger-soft'],
  ['success', 'surface'],
  ['success', 'success-soft'],
  ['warning', 'warning-soft'],
  ['info', 'info-soft'],
  ['on-inverse', 'inverse'],
  ['button-text', 'button-bg'],
  ['on-accent', 'grad-1'],
  ['on-accent', 'danger-solid'],
  ['on-accent', 'success-solid'],
  ['toast-text', 'surface-2'],
];

const largeText = [
  ['accent-2', 'bg'],
  ['accent-2', 'surface'],
];

for (const [name, theme] of [
  ['light', light],
  ['dark', dark],
]) {
  test(`${name} theme meets WCAG AA for normal text`, () => {
    for (const [foreground, background] of smallText) {
      const fg = foreground === 'toast-text' ? theme['toast-text'] || theme['on-inverse'] : theme[foreground];
      const bg = foreground === 'toast-text' ? theme['toast-bg'] || theme.inverse : theme[background];
      assert.ok(fg && bg, `${foreground}/${background} must be hex tokens`);
      const ratio = contrast(fg, bg);
      assert.ok(ratio >= 4.5, `${name}: ${foreground} on ${background} is ${ratio.toFixed(2)}:1`);
    }
  });

  test(`${name} theme meets WCAG AA for large text`, () => {
    for (const [foreground, background] of largeText) {
      const ratio = contrast(theme[foreground], theme[background]);
      assert.ok(ratio >= 3, `${name}: ${foreground} on ${background} is ${ratio.toFixed(2)}:1`);
    }
  });
}

test('system dark theme matches the explicit dark theme', () => {
  assert.deepEqual(systemDark, dark);
  assert.equal(block("[data-theme='dark']").replace(/\s+/g, ' ').split('{')[1], block(":root:not([data-theme='light'])").replace(/\s+/g, ' ').split('{')[1]);
});
