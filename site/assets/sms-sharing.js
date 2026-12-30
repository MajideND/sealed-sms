import { decodeMessage, encodeSharedMessage } from './sms-crypto.js';

export const MAX_SMS_URI_LENGTH = 1800;

export function isAndroid(navigatorData = globalThis.navigator) {
  return (
    navigatorData?.userAgentData?.platform === 'Android' ||
    /Android/i.test(navigatorData?.userAgent || '')
  );
}

export function normalizePhone(value = '') {
  if (typeof value !== 'string' || value.length > 40) {
    throw new Error('Enter a phone number with its country code, such as +374 12 345678.');
  }
  const phone = value.trim().replace(/[\s().-]/g, '');
  if (phone === '') {
    return '';
  }
  if (!/^\+[1-9][0-9]{6,14}$/.test(phone)) {
    throw new Error('Enter a phone number with its country code, such as +374 12 345678.');
  }
  return phone;
}

/** Accepts an encrypted envelope, never a message draft or a textarea value. */
export function encryptedShareText(envelope, format = 'compact') {
  return encodeSharedMessage(decodeMessage(envelope), format);
}

export function androidSmsLink(phone, envelope) {
  const recipient = normalizePhone(phone);
  if (!recipient) {
    throw new Error('Add a phone number to this contact first.');
  }
  const ciphertext = encryptedShareText(envelope, 'compact');
  const uri = `sms:${recipient}?body=${encodeURIComponent(ciphertext)}`;
  if (uri.length > MAX_SMS_URI_LENGTH) {
    throw new Error(
      'This message is too long for a reliable SMS link. Copy the encrypted text instead.',
    );
  }
  return uri;
}
