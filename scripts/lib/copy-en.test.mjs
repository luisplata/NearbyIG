import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { assertCopyEnParity } from './copy-en.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const copy = JSON.parse(readFileSync(join(ROOT, 'demo', 'shared', 'copy.json'), 'utf8'));
const copyEn = JSON.parse(readFileSync(join(ROOT, 'demo', 'shared', 'copy.en.json'), 'utf8'));

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

test('copy.en.json es paridad exacta del catálogo ES', () => {
  const summary = assertCopyEnParity(copy, copyEn);
  assert.equal(summary.base, Object.keys(copy).length);
  assert.ok(summary.total >= summary.base, 'EN debe incluir las variantes plurales');
});

test('una clave faltante rompe la paridad con el nombre exacto', () => {
  const broken = clone(copyEn);
  delete broken['about.title'];
  assert.throws(() => assertCopyEnParity(copy, broken), /falta la clave "about\.title"/);
});

test('una clave extra rompe la paridad', () => {
  const broken = clone(copyEn);
  broken['about.extra'] = 'Extra';
  assert.throws(() => assertCopyEnParity(copy, broken), /clave extra "about\.extra"/);
});

test('cambiar un placeholder rompe la paridad', () => {
  const broken = clone(copyEn);
  broken['a11y.profileDot'] = '{name}, near {place}';
  assert.throws(
    () => assertCopyEnParity(copy, broken),
    /placeholders distintos en "a11y\.profileDot"/,
  );
});

test('falta una variante plural de las seis superficies', () => {
  const broken = clone(copyEn);
  delete broken['discovery.count.one'];
  assert.throws(
    () => assertCopyEnParity(copy, broken),
    /falta la variante plural "discovery\.count\.one"/,
  );
});

test('un placeholder distinto en una variante plural rompe la paridad', () => {
  const broken = clone(copyEn);
  broken['notif.unread.one'] = '{n} unread';
  assert.throws(
    () => assertCopyEnParity(copy, broken),
    /placeholders distintos en "notif\.unread\.one"/,
  );
});
