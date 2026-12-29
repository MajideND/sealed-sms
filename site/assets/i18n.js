import { catalogs } from './locales/index.js';

export const LANGUAGES = Object.freeze({
  en: 'English',
  fa: 'فارسی',
  fr: 'Français',
  ar: 'العربية',
  tr: 'Türkçe',
  es: 'Español',
  ru: 'Русский',
});
const LANGUAGE_KEY = `sealed-language:${new URL('../', import.meta.url).pathname}`;
let language = 'en';

export function detectLanguage(preferences = []) {
  for (const candidate of preferences) {
    const code = String(candidate).toLowerCase().split(/[-_]/)[0];
    if (Object.hasOwn(LANGUAGES, code)) {
      return code;
    }
  }
  return 'en';
}

export function getLanguage() {
  return language;
}

export function t(source, parameters = {}, locale = language) {
  const text = catalogs[locale]?.[source] ?? source;
  return text.replace(/\{([a-zA-Z]+)\}/g, (match, key) =>
    Object.hasOwn(parameters, key) ? String(parameters[key]) : match,
  );
}

export function number(value) {
  return new Intl.NumberFormat(language).format(value);
}

export function applyLanguage(root = document) {
  for (const element of root.querySelectorAll('[data-i18n]')) {
    element.textContent = t(element.dataset.i18n);
  }
  for (const attribute of ['aria-label', 'placeholder', 'title']) {
    for (const element of root.querySelectorAll(`[data-i18n-${attribute}]`)) {
      element.setAttribute(attribute, t(element.getAttribute(`data-i18n-${attribute}`)));
    }
  }
}

export function setLanguage(code, persist = true) {
  language = Object.hasOwn(LANGUAGES, code) ? code : 'en';
  if (typeof document !== 'undefined') {
    document.documentElement.lang = language;
    document.documentElement.dir = ['fa', 'ar'].includes(language) ? 'rtl' : 'ltr';
    applyLanguage();
    document.title = t('Sealed: End-to-End SMS Messages | Offline Encrypted Messenger');
    document.getElementById('language-choice').value = language;
  }
  if (persist) {
    try {
      localStorage.setItem(LANGUAGE_KEY, language);
    } catch {
      /* The interface still works without saved preferences. */
    }
  }
  return language;
}

export function initializeLanguage() {
  let saved;
  try {
    saved = localStorage.getItem(LANGUAGE_KEY);
  } catch {
    /* Use device languages when storage is unavailable. */
  }
  setLanguage(Object.hasOwn(LANGUAGES, saved) ? saved : detectLanguage(navigator.languages), false);
}

/** Returns a stable catalog key; report() translates it and can retranslate on language changes. */
export function errorText(error) {
  const message = error?.message || String(error);
  if (Object.hasOwn(catalogs.en, message)) return message;
  const categories = [
    [/HTTPS|Web Crypto/, 'Use HTTPS and a browser with Web Crypto support.'],
    [
      /changed in another tab|removed in another tab|keys changed/i,
      'Local data changed in another tab. Reload before continuing.',
    ],
    [
      /20 contacts|300 messages/,
      'The local limit is 20 contacts and 300 messages per conversation. Remove old data to make room.',
    ],
    [
      /saved contact|saved private key|local private key/,
      'Your saved data could not be opened. Keep this browser data; nothing has been changed.',
    ],
    [
      /storage|other copies of this tool/i,
      'Storage is unavailable. Check your browser permissions.',
    ],
    [
      /phone number with|country code/,
      'Enter an international phone number, for example +374 12 345678.',
    ],
    [/phone number to this contact/, 'Add a phone number in Edit contact to use SMS.'],
    [/too long for a reliable SMS/, 'Too long for an SMS link. Copy the encrypted text instead.'],
    [
      /QR image|megapixels|PNG, JPEG/,
      'Choose a clear PNG, JPEG or WebP QR image under 8 MB and 20 megapixels.',
    ],
    [
      /QR.*own key|own public key|not your own/,
      'Paste a valid MJP1 public key from the other person, not your own key.',
    ],
    [/QR|whole code/, 'Show one complete public-key QR code, or paste the public key.'],
    [/message you created/, 'Paste a message received from your contact, not one you created.'],
    [
      /different pair/,
      'This message belongs to different keys. Choose the correct contact and browser.',
    ],
    [
      /authenticated/,
      'Message authentication failed. Ask the sender for the complete original ciphertext.',
    ],
    [
      /encryption profile/,
      'This message uses a newer encryption profile. Update Sealed on both devices.',
    ],
    [/public key|MJP1/, 'Paste a valid MJP1 public key from the other person, not your own key.'],
    [
      /Write a message|Keep the message|Unicode character/,
      'Write a message within 2,048 UTF-8 bytes.',
    ],
    [
      /encoded|Word group|Paste.*message|incomplete|supported size|English words|supported format/,
      'Paste the complete original encrypted message. Do not edit its words or symbols.',
    ],
  ];
  return (
    categories.find(([pattern]) => pattern.test(message))?.[1] ||
    'The action could not be completed. Check your input and try again.'
  );
}
