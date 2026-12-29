import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { catalogs } from '../site/assets/locales/index.js';
import { detectLanguage, setLanguage, getLanguage, t, errorText } from '../site/assets/i18n.js';

const placeholders = (text) => [...text.matchAll(/\{[a-zA-Z]+\}/g)].map((match) => match[0]).sort();

test('seven complete translation catalogs preserve every substitution and contain localized copy', () => {
  assert.deepEqual(Object.keys(catalogs), ['en', 'fa', 'fr', 'ar', 'tr', 'es', 'ru']);
  for (const [language, catalog] of Object.entries(catalogs)) {
    assert.deepEqual(Object.keys(catalog), Object.keys(catalogs.en), language);
    for (const [source, value] of Object.entries(catalog)) {
      assert.ok(value.trim(), `${language}: ${source}`);
      assert.deepEqual(placeholders(value), placeholders(source), `${language}: ${source}`);
    }
    if (language !== 'en') assert.notEqual(catalog['Settings'], 'Settings');
  }
});

test('device locale detection and explicit language selection handle regional variants and fallbacks', () => {
  assert.equal(detectLanguage(['de-DE', 'fa-IR']), 'fa');
  assert.equal(detectLanguage(['tr_TR']), 'tr');
  assert.equal(detectLanguage(['AR-SA']), 'ar');
  assert.equal(detectLanguage(['zz']), 'en');
  setLanguage('fa', false);
  assert.equal(getLanguage(), 'fa');
  assert.equal(t('Contact {count}', { count: 3 }), 'مخاطب 3');
  assert.equal(
    t('For {name}. Send this encrypted text through your messaging app.', {
      name: '<b>literal name</b>',
    }).includes('<b>literal name</b>'),
    true,
  );
  setLanguage('unknown', false);
  assert.equal(getLanguage(), 'en');
});

test('HTML translations and actionable error categories are present in every language', async () => {
  const html = await readFile(new URL('../site/index.html', import.meta.url), 'utf8');
  const decode = (value) =>
    value.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&#x27;', "'");
  for (const [, source] of html.matchAll(
    /data-i18n(?:-(?:aria-label|placeholder|title))?="([^"]+)"/g,
  )) {
    assert.ok(Object.hasOwn(catalogs.en, decode(source)), source);
  }
  for (const message of [
    'Enter a phone number with its country code, such as +374 12 345678.',
    'This message could not be authenticated.',
    'The local private key is unavailable.',
    'Your local keys changed in another tab. Reload this page.',
    'Unrecognized browser failure',
  ]) {
    const key = errorText(new Error(message));
    for (const catalog of Object.values(catalogs)) assert.ok(catalog[key], key);
  }
});
