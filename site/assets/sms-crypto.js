import {
  ENGLISH_MESSAGE_WORDS,
  PERSIAN_MESSAGE_WORDS,
  ENGLISH_MESSAGE_INDEX,
  PERSIAN_MESSAGE_INDEX,
} from './message-words.js';
import { chacha20poly1305, xchacha20poly1305 } from './vendor/noble-ciphers/chacha.js';

// Web Crypto handles keys and AES; the pinned Noble library handles authenticated ChaCha profiles.
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
export const MAX_MESSAGE_BYTES = 2048;
export const MAX_ENVELOPE_BYTES = 73 + 16 + MAX_MESSAGE_BYTES;
const KEY_PREFIX = 'MJP1.';
const TEXT_PREFIX = 'MJS1.';
const FIXED_HEADER_BYTES = 49;
export const ENCRYPTION_PROFILES = Object.freeze({
  'aes-256-gcm': Object.freeze({
    version: 1,
    family: 'aes',
    nonceLength: 12,
    length: 256,
    label: 'AES-256-GCM',
    context: 'majid.at/sms/message/v1\0',
  }),
  'aes-128-gcm': Object.freeze({
    version: 2,
    family: 'aes',
    nonceLength: 12,
    length: 128,
    label: 'AES-128-GCM',
    context: 'majid.at/sms/message/v2\0',
  }),
  'aes-192-gcm': Object.freeze({
    version: 3,
    family: 'aes',
    nonceLength: 12,
    length: 192,
    label: 'AES-192-GCM',
    context: 'sealed-sms/message/v3\0',
  }),
  'chacha20-poly1305': Object.freeze({
    version: 4,
    family: 'chacha',
    nonceLength: 12,
    length: 256,
    label: 'ChaCha20-Poly1305',
    context: 'sealed-sms/message/v4\0',
  }),
  'xchacha20-poly1305': Object.freeze({
    version: 5,
    family: 'xchacha',
    nonceLength: 24,
    length: 256,
    label: 'XChaCha20-Poly1305',
    context: 'sealed-sms/message/v5\0',
  }),
});
export function messageProfile(bytes) {
  const entry = Object.entries(ENCRYPTION_PROFILES).find(
    ([, profile]) => profile.version === bytes?.[0],
  );
  if (!entry)
    throw new Error(
      'This message uses an unsupported encryption profile. Update this page and try again.',
    );
  return { id: entry[0], ...entry[1] };
}
const EN_ADJECTIVES = ['red', 'blue', 'gold', 'calm', 'warm', 'soft', 'bold', 'cool'];
const EN_NOUNS = [
  'ant',
  'bay',
  'bird',
  'boat',
  'book',
  'cat',
  'cloud',
  'deer',
  'dove',
  'drum',
  'fern',
  'fish',
  'fox',
  'frog',
  'gate',
  'hill',
  'kite',
  'lake',
  'leaf',
  'lion',
  'moon',
  'nest',
  'oak',
  'owl',
  'path',
  'pine',
  'rain',
  'rose',
  'sand',
  'star',
  'sun',
  'wave',
];
const FA_ADJECTIVES = ['آرام', 'آبی', 'سبز', 'گرم', 'نرم', 'شاد', 'پاک', 'روشن'];
const FA_NOUNS = [
  'ابر',
  'باد',
  'باران',
  'برگ',
  'باغ',
  'ببر',
  'برف',
  'پل',
  'پر',
  'تاج',
  'چتر',
  'چوب',
  'خاک',
  'دریا',
  'درخت',
  'دشت',
  'رود',
  'راه',
  'روز',
  'روباه',
  'ریگ',
  'ستاره',
  'سرو',
  'سنگ',
  'سیب',
  'شب',
  'شیر',
  'گل',
  'ماه',
  'موج',
  'نور',
  'هوا',
];
export const EN_WORDS = EN_ADJECTIVES.flatMap((adjective) =>
  EN_NOUNS.map((noun) => `${adjective}-${noun}`),
);
export const FA_WORDS = FA_ADJECTIVES.flatMap((adjective) =>
  FA_NOUNS.map((noun) => `${noun}-${adjective}`),
);
const EN_INDEX = new Map(EN_WORDS.map((word, index) => [word, index]));
const FA_INDEX = new Map(FA_WORDS.map((word, index) => [word, index]));

function webCrypto() {
  if (!globalThis.crypto?.subtle || !globalThis.crypto?.getRandomValues)
    throw new Error('This tool needs HTTPS and a browser with Web Crypto support.');
  return globalThis.crypto;
}
function joinBytes(...parts) {
  const result = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}
function equalBytes(a, b) {
  return a.length === b.length && a.every((byte, index) => byte === b[index]);
}
export function base64url(bytes) {
  const parts = [];
  for (let i = 0; i < bytes.length; i += 8192)
    parts.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  return btoa(parts.join('')).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
function decodeBase64(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value) || value.length % 4 === 1)
    throw new Error('Invalid encoded text. Copy the complete text, including its prefix.');
  let bytes;
  try {
    bytes = Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (char) =>
      char.charCodeAt(0),
    );
  } catch {
    throw new Error('Invalid encoded text. Copy the complete text, including its prefix.');
  }
  if (base64url(bytes) !== value)
    throw new Error('The encoded text is incomplete or changed. Copy it again.');
  return bytes;
}
function withoutDirectionMarks(text) {
  return text.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
}
export async function digest(bytes) {
  return new Uint8Array(await webCrypto().subtle.digest('SHA-256', bytes));
}
export function fingerprintText(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
    .match(/.{1,8}/g)
    .join(' ');
}

export async function parsePublicKey(text) {
  if (typeof text !== 'string' || text.length > 500)
    throw new Error('Paste a public key beginning with MJP1.');
  const normalized = withoutDirectionMarks(text).replace(/\s/g, '');
  if (!normalized.startsWith(KEY_PREFIX))
    throw new Error(
      'Paste the other person’s public key beginning with MJP1. Never paste a private key.',
    );
  const bytes = decodeBase64(normalized.slice(KEY_PREFIX.length));
  if (bytes.length !== 65 || bytes[0] !== 4)
    throw new Error(
      'This is not a supported public key. Ask the other person to copy their public key again.',
    );
  let key;
  try {
    key = await webCrypto().subtle.importKey(
      'raw',
      bytes,
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      [],
    );
  } catch {
    throw new Error('This public key is invalid. Ask the other person to copy it again.');
  }
  const fingerprint = await digest(bytes);
  return {
    key,
    bytes,
    text: KEY_PREFIX + base64url(bytes),
    fingerprint,
    id: base64url(fingerprint),
  };
}

export async function generateIdentity() {
  const pair = await webCrypto().subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, [
    'deriveBits',
  ]);
  const bytes = new Uint8Array(await webCrypto().subtle.exportKey('raw', pair.publicKey));
  const fingerprint = await digest(bytes);
  return {
    privateKey: pair.privateKey,
    publicKeyText: KEY_PREFIX + base64url(bytes),
    id: base64url(fingerprint),
    createdAt: new Date().toISOString(),
  };
}

export async function verificationCode(ownText, peerText) {
  const own = await parsePublicKey(ownText),
    peer = await parsePublicKey(peerText);
  const ordered = own.text < peer.text ? [own.bytes, peer.bytes] : [peer.bytes, own.bytes];
  return fingerprintText(
    await digest(joinBytes(encoder.encode('majid.at/sms/verification/v1\0'), ...ordered)),
  );
}

async function messageKey(identity, peer, sender, recipient, salt, profile) {
  if (
    profile.family === 'aes' &&
    profile.length === 192 &&
    !(await supportedProfiles()).includes('aes-192-gcm')
  ) {
    throw new Error(
      'This browser cannot use AES-192-GCM. Ask your contact to use another profile.',
    );
  }
  if (
    identity.privateKey?.type !== 'private' ||
    identity.privateKey.algorithm?.name !== 'ECDH' ||
    identity.privateKey.extractable !== false
  )
    throw new Error(
      'The local private key is unavailable. Reopen this tool in the browser where you created your keys.',
    );
  const shared = new Uint8Array(
    await webCrypto().subtle.deriveBits(
      { name: 'ECDH', public: peer.key },
      identity.privateKey,
      256,
    ),
  );
  try {
    const material = await webCrypto().subtle.importKey('raw', shared, 'HKDF', false, [
      'deriveKey',
      'deriveBits',
    ]);
    const parameters = {
      name: 'HKDF',
      hash: 'SHA-256',
      salt,
      info: joinBytes(encoder.encode(profile.context), sender.bytes, recipient.bytes),
    };
    if (profile.family !== 'aes') {
      return new Uint8Array(await webCrypto().subtle.deriveBits(parameters, material, 256));
    }
    return await webCrypto().subtle.deriveKey(
      parameters,
      material,
      { name: 'AES-GCM', length: profile.length },
      false,
      ['encrypt', 'decrypt'],
    );
  } finally {
    shared.fill(0);
  }
}

export async function encryptMessage(identity, peerText, message, profileId = 'aes-256-gcm') {
  const profile = Object.hasOwn(ENCRYPTION_PROFILES, profileId)
    ? ENCRYPTION_PROFILES[profileId]
    : null;
  if (!profile) throw new Error('Choose a supported encryption profile in Settings.');
  if (typeof message !== 'string' || !message.trim()) throw new Error('Write a message first.');
  if (typeof message.isWellFormed === 'function' && !message.isWellFormed())
    throw new Error('The message contains an incomplete Unicode character.');
  const plaintext = encoder.encode(message);
  if (plaintext.length > MAX_MESSAGE_BYTES)
    throw new Error(
      `Keep the message within ${MAX_MESSAGE_BYTES.toLocaleString()} UTF-8 bytes. Short messages are easier to share.`,
    );
  const own = await parsePublicKey(identity.publicKeyText),
    peer = await parsePublicKey(peerText);
  if (own.id === peer.id) throw new Error('Use the other person’s public key, not your own.');
  const salt = webCrypto().getRandomValues(new Uint8Array(16));
  const iv = webCrypto().getRandomValues(new Uint8Array(profile.nonceLength));
  const header = joinBytes(
    new Uint8Array([profile.version]),
    own.fingerprint.subarray(0, 16),
    peer.fingerprint.subarray(0, 16),
    salt,
    iv,
  );
  const key = await messageKey(identity, peer, own, peer, salt, profile);
  try {
    const encrypted =
      profile.family === 'aes'
        ? new Uint8Array(
            await webCrypto().subtle.encrypt(
              { name: 'AES-GCM', iv, additionalData: header, tagLength: 128 },
              key,
              plaintext,
            ),
          )
        : (profile.family === 'xchacha' ? xchacha20poly1305 : chacha20poly1305)(
            key,
            iv,
            header,
          ).encrypt(plaintext);
    const bytes = joinBytes(header, encrypted);
    return {
      bytes,
      id: base64url(await digest(bytes)),
      compact: encodeMessage(bytes, 'compact'),
    };
  } finally {
    plaintext.fill(0);
    if (key instanceof Uint8Array) {
      key.fill(0);
    }
  }
}

export async function decryptMessage(identity, peerText, encoded) {
  const bytes = typeof encoded === 'string' ? decodeMessage(encoded) : encoded;
  if (
    !(bytes instanceof Uint8Array) ||
    bytes.length < FIXED_HEADER_BYTES + 12 + 17 ||
    bytes.length > MAX_ENVELOPE_BYTES
  )
    throw new Error('This message is incomplete or uses an unsupported format.');
  const profile = messageProfile(bytes);
  const headerLength = FIXED_HEADER_BYTES + profile.nonceLength;
  if (bytes.length < headerLength + 17 || bytes.length > headerLength + 16 + MAX_MESSAGE_BYTES) {
    throw new Error('This message is incomplete or uses an unsupported format.');
  }
  const own = await parsePublicKey(identity.publicKeyText),
    peer = await parsePublicKey(peerText);
  const senderId = bytes.subarray(1, 17),
    recipientId = bytes.subarray(17, 33);
  const incoming =
    equalBytes(senderId, peer.fingerprint.subarray(0, 16)) &&
    equalBytes(recipientId, own.fingerprint.subarray(0, 16));
  const outgoing =
    equalBytes(senderId, own.fingerprint.subarray(0, 16)) &&
    equalBytes(recipientId, peer.fingerprint.subarray(0, 16));
  if ((!incoming && !outgoing) || own.id === peer.id)
    throw new Error(
      'This message belongs to a different pair of public keys. Choose the correct contact and browser.',
    );
  const key = await messageKey(
    identity,
    peer,
    incoming ? peer : own,
    incoming ? own : peer,
    bytes.subarray(33, 49),
    profile,
  );
  let plaintext;
  try {
    const nonce = bytes.subarray(FIXED_HEADER_BYTES, headerLength);
    const header = bytes.subarray(0, headerLength);
    const ciphertext = bytes.subarray(headerLength);
    plaintext =
      profile.family === 'aes'
        ? new Uint8Array(
            await webCrypto().subtle.decrypt(
              {
                name: 'AES-GCM',
                iv: nonce,
                additionalData: header,
                tagLength: 128,
              },
              key,
              ciphertext,
            ),
          )
        : (profile.family === 'xchacha' ? xchacha20poly1305 : chacha20poly1305)(
            key,
            nonce,
            header,
          ).decrypt(ciphertext);
  } catch {
    throw new Error(
      'This message could not be authenticated. It may be incomplete or changed. Ask the sender to copy the complete encrypted message again.',
    );
  } finally {
    if (key instanceof Uint8Array) {
      key.fill(0);
    }
  }
  try {
    return {
      text: decoder.decode(plaintext),
      direction: incoming ? 'incoming' : 'outgoing',
      id: base64url(await digest(bytes)),
      compact: encodeMessage(bytes, 'compact'),
      profile: profile.id,
    };
  } finally {
    plaintext.fill(0);
  }
}

export function encodeMessage(bytes, mode = 'compact') {
  if (!(bytes instanceof Uint8Array) || bytes.length > MAX_ENVELOPE_BYTES)
    throw new Error('This message exceeds the supported size.');
  if (mode === 'compact') return TEXT_PREFIX + base64url(bytes);
  if (!['english', 'persian'].includes(mode))
    throw new Error('Choose compact text, English words or Persian words.');
  const words = mode === 'persian' ? FA_WORDS : EN_WORDS;
  const tokens = Array.from(bytes, (byte) => words[byte]);
  const lines = [];
  for (let i = 0; i < tokens.length; i += 8) lines.push(tokens.slice(i, i + 8).join(' '));
  return (mode === 'persian' ? 'پیام۱\n' : 'MJS1-EN\n') + lines.join('\n');
}

/** Prefix-free presentation. Internal stored envelopes remain canonical MJS1 for compatibility. */
export function encodeSharedMessage(bytes, mode = 'compact') {
  // Reuse the envelope validation before offering anything to a clipboard, file or SMS app.
  decodeMessage(encodeMessage(bytes, 'compact'));
  if (mode === 'compact') return base64url(bytes);
  if (!['english', 'persian'].includes(mode))
    throw new Error('Choose compact text, English words or Persian words.');
  const words = mode === 'persian' ? PERSIAN_MESSAGE_WORDS : ENGLISH_MESSAGE_WORDS;
  const tokens = Array.from(bytes, (byte) => words[byte]);
  const lines = [];
  for (let i = 0; i < tokens.length; i += 10) lines.push(tokens.slice(i, i + 10).join(' '));
  return lines.join('\n');
}

export function decodeMessage(input) {
  if (typeof input !== 'string' || input.length > 40000)
    throw new Error('Paste one encrypted message, up to 40,000 characters.');
  const text = withoutDirectionMarks(input).trim().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک');
  let bytes;
  if (text.startsWith(TEXT_PREFIX))
    bytes = decodeBase64(text.slice(TEXT_PREFIX.length).replace(/\s/g, ''));
  else {
    let words, body;
    if (/^MJS1-EN\s/i.test(text)) {
      words = EN_INDEX;
      body = text.replace(/^MJS1-EN\s+/i, '').toLowerCase();
    } else if (/^پیام[۱1١]\s/.test(text)) {
      words = FA_INDEX;
      body = text
        .replace(/^پیام[۱1١]\s+/, '')
        .normalize('NFKC')
        .replace(/[يى]/g, 'ی')
        .replace(/ك/g, 'ک')
        .replace(/[ـ\u064b-\u065f\u0670]/g, '');
    } else if (/^[A-Za-z0-9_-]+$/.test(text)) {
      bytes = decodeBase64(text);
    } else {
      const normalized = text
        .normalize('NFKC')
        .replace(/[ـ\u064b-\u065f\u0670]/g, '')
        .toLowerCase();
      const tokens = normalized.split(/\s+/);
      if (tokens.every((token) => ENGLISH_MESSAGE_INDEX.has(token))) words = ENGLISH_MESSAGE_INDEX;
      else if (tokens.every((token) => PERSIAN_MESSAGE_INDEX.has(token)))
        words = PERSIAN_MESSAGE_INDEX;
      else if (/^[A-Za-z0-9_\-\s]+$/.test(text)) bytes = decodeBase64(text.replace(/\s/g, ''));
      else
        throw new Error(
          'Paste the complete original encrypted message. Do not edit its words or symbols.',
        );
      body = normalized;
    }
    if (!bytes) {
      const tokens = body
        .replace(/[‐‑–—]/g, '-')
        .trim()
        .split(/\s+/);
      if (tokens.length > MAX_ENVELOPE_BYTES)
        throw new Error('This message exceeds the supported size.');
      bytes = new Uint8Array(tokens.length);
      for (let i = 0; i < tokens.length; i++) {
        const value = words.get(tokens[i]);
        if (value === undefined)
          throw new Error(
            `Word group ${i + 1} is not recognized. Copy the original message without changing its words.`,
          );
        bytes[i] = value;
      }
    }
  }
  if (bytes.length < FIXED_HEADER_BYTES + 12 + 17 || bytes.length > MAX_ENVELOPE_BYTES)
    throw new Error('This message is incomplete or uses an unsupported format.');
  const profile = messageProfile(bytes);
  const headerLength = FIXED_HEADER_BYTES + profile.nonceLength;
  if (bytes.length < headerLength + 17 || bytes.length > headerLength + 16 + MAX_MESSAGE_BYTES) {
    throw new Error('This message is incomplete or uses an unsupported format.');
  }
  return bytes;
}

export function smsEstimate(text, mode) {
  // Approximate common GSM-7 / UCS-2 concatenation limits, not carrier billing advice.
  const unicode = mode === 'persian';
  const single = unicode ? 70 : 160,
    joined = unicode ? 67 : 153;
  return {
    characters: text.length,
    segments: text.length <= single ? 1 : Math.ceil(text.length / joined),
    unicode,
  };
}

/** Checks API availability only; it does not rank or evaluate cryptographic strength. */
export async function supportedProfiles() {
  const entries = await Promise.all(
    Object.entries(ENCRYPTION_PROFILES).map(async ([id, profile]) => {
      if (profile.family !== 'aes') {
        return id;
      }
      try {
        await webCrypto().subtle.generateKey({ name: 'AES-GCM', length: profile.length }, false, [
          'encrypt',
        ]);
        return id;
      } catch {
        return null;
      }
    }),
  );
  return entries.filter(Boolean);
}
