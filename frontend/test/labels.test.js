import assert from 'node:assert/strict';
import { test } from 'node:test';
import { missingMessage, relativeDay, textColorFor } from '../src/labels.js';

test('missingMessage lists missing categories in Turkish', () => {
  assert.equal(missingMessage(['ayakkabi']), 'Kombin için en az bir ayakkabı parçası eklemelisin.');
  assert.equal(missingMessage(['ust', 'alt', 'ayakkabi']), 'Kombin için en az bir üst, alt ve ayakkabı parçası eklemelisin.');
  assert.equal(missingMessage([]), '');
});

test('relativeDay describes when an item was last worn', () => {
  const now = new Date('2026-12-12T10:00:00');
  assert.equal(relativeDay(null, now), 'Hiç giyilmedi');
  assert.equal(relativeDay('2026-12-12T08:00:00', now), 'Bugün giyildi');
  assert.equal(relativeDay('2026-12-11T22:00:00', now), 'Dün giyildi');
  assert.equal(relativeDay('2026-12-08T09:00:00', now), '4 gün önce giyildi');
  assert.equal(relativeDay('2026-11-20T09:00:00', now), '3 hafta önce giyildi');
  assert.equal(relativeDay('2026-09-01T09:00:00', now), '3 ay önce giyildi');
});

test('textColorFor picks a readable text colour', () => {
  assert.equal(textColorFor('#ffffff'), '#1f1a17');
  assert.equal(textColorFor('#1b2a4a'), '#ffffff');
  assert.equal(textColorFor('#f5d76e'), '#1f1a17');
});
