import { entropyToMnemonic, mnemonicToEntropy, wordlist, p256 } from './vendor/recovery/index.js';
import { base64url, parsePublicKey, decodeMessage, decryptMessage } from './sms-crypto.js';
import { normalizePhone } from './sms-sharing.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
export const PASSWORD_ITERATIONS = 600000;
export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;
export const VAULT_ERROR =
  'The password or recovery words are incorrect, or this backup is damaged.';
export const INVALID_WORDS = 'Enter all 24 recovery words in the original order.';

function bytes(value, maximum = MAX_BACKUP_BYTES) {
  if (typeof value !== 'string' || value.length > maximum * 1.4 || !/^[A-Za-z0-9_-]+$/.test(value))
    throw new Error(VAULT_ERROR);
  const result = Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
    c.charCodeAt(0),
  );
  if (result.length > maximum || base64url(result) !== value) throw new Error(VAULT_ERROR);
  return result;
}

export function validatePassword(password) {
  if (typeof password !== 'string' || [...password].length < 12 || password.length > 1024) {
    throw new Error('Use a password of at least 12 characters. A long, unique passphrase is best.');
  }
}

export function createRecoverySecret() {
  // The standard library generates a valid P-256 secret; BIP39 encodes those same 32 bytes.
  return p256.utils.randomSecretKey();
}
export function recoveryWords(secret) {
  return entropyToMnemonic(secret, wordlist);
}
export function secretFromWords(input) {
  let secret;
  try {
    if (typeof input !== 'string' || input.length > 512) throw new Error();
    const phrase = input.normalize('NFKD').trim().toLowerCase().split(/\s+/).join(' ');
    if (phrase.split(' ').length !== 24) throw new Error();
    secret = mnemonicToEntropy(phrase, wordlist);
    if (!p256.utils.isValidSecretKey(secret)) throw new Error();
    return secret;
  } catch {
    secret?.fill(0);
    throw new Error(INVALID_WORDS);
  }
}
export async function identityFromSecret(secret, createdAt = new Date().toISOString()) {
  const publicBytes = p256.getPublicKey(secret, false);
  const publicKey = await parsePublicKey(`MJP1.${base64url(publicBytes)}`);
  const privateKey = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      d: base64url(secret),
      x: base64url(publicBytes.slice(1, 33)),
      y: base64url(publicBytes.slice(33)),
      ext: false,
      key_ops: ['deriveBits'],
    },
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits'],
  );
  return {
    privateKey,
    publicKeyText: publicKey.text,
    id: publicKey.id,
    createdAt,
  };
}
export async function vaultDataKey(secret) {
  const material = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(32),
      info: encoder.encode('sealed-sms/vault/data/v1'),
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
async function passwordKey(password, salt) {
  const materialBytes = encoder.encode(password);
  try {
    const material = await crypto.subtle.importKey('raw', materialBytes, 'PBKDF2', false, [
      'deriveKey',
    ]);
    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt,
        iterations: PASSWORD_ITERATIONS,
      },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
  } finally {
    materialBytes.fill(0);
  }
}
async function encryptBytes(plaintext, key, context) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(context) },
    key,
    plaintext,
  );
  return {
    iv: base64url(iv),
    ciphertext: base64url(new Uint8Array(ciphertext)),
  };
}
async function decryptBytes(encrypted, key, context) {
  const iv = bytes(encrypted.iv, 12);
  if (iv.length !== 12) throw new Error(VAULT_ERROR);
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: encoder.encode(context) },
      key,
      bytes(encrypted.ciphertext),
    ),
  );
}
export async function wrapSecret(secret, password, owner) {
  validatePassword(password);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await passwordKey(password, salt);
  return {
    kdf: 'PBKDF2-SHA256',
    iterations: PASSWORD_ITERATIONS,
    salt: base64url(salt),
    ...(await encryptBytes(secret, key, `sealed-sms/vault/secret/v1\0${owner}`)),
  };
}
export async function unwrapSecret(record, password) {
  let secret;
  try {
    if (typeof password !== 'string' || password.length > 1024) throw new Error();
    const wrapped = record.wrapped;
    if (wrapped.kdf !== 'PBKDF2-SHA256' || wrapped.iterations !== PASSWORD_ITERATIONS)
      throw new Error();
    const salt = bytes(wrapped.salt, 16);
    if (salt.length !== 16) throw new Error();
    secret = await decryptBytes(
      wrapped,
      await passwordKey(password, salt),
      `sealed-sms/vault/secret/v1\0${record.owner}`,
    );
    const identity = await identityFromSecret(secret);
    if (identity.publicKeyText !== record.owner) throw new Error();
    return secret;
  } catch {
    secret?.fill(0);
    throw new Error(VAULT_ERROR);
  }
}
export async function sealVaultPayload(payload, key, owner) {
  const plaintext = encoder.encode(JSON.stringify(payload));
  try {
    return await encryptBytes(plaintext, key, `sealed-sms/vault/payload/v1\0${owner}`);
  } finally {
    plaintext.fill(0);
  }
}
export async function openVaultPayload(record, key) {
  let plaintext;
  try {
    plaintext = await decryptBytes(
      record.data,
      key,
      `sealed-sms/vault/payload/v1\0${record.owner}`,
    );
    return JSON.parse(decoder.decode(plaintext));
  } catch {
    throw new Error(VAULT_ERROR);
  } finally {
    plaintext?.fill(0);
  }
}

export function validateBackupRecord(record) {
  if (
    !record ||
    record.format !== 'sealed-vault' ||
    record.version !== 1 ||
    typeof record.owner !== 'string' ||
    record.owner.length > 200 ||
    !record.wrapped ||
    !record.data ||
    !Number.isSafeInteger(record.revision) ||
    record.revision < 1
  )
    throw new Error(VAULT_ERROR);
  // Bound untrusted fields before doing any expensive derivation.
  if (
    record.wrapped.kdf !== 'PBKDF2-SHA256' ||
    record.wrapped.iterations !== PASSWORD_ITERATIONS ||
    bytes(record.wrapped.salt, 16).length !== 16 ||
    bytes(record.wrapped.iv, 12).length !== 12 ||
    bytes(record.wrapped.ciphertext, 48).length !== 48 ||
    bytes(record.data.iv, 12).length !== 12
  )
    throw new Error(VAULT_ERROR);
  bytes(record.data.ciphertext);
  return record;
}
export function parseBackup(text) {
  try {
    if (typeof text !== 'string' || encoder.encode(text).length > MAX_BACKUP_BYTES)
      throw new Error();
    return validateBackupRecord(JSON.parse(text));
  } catch {
    throw new Error('Choose a valid Sealed encrypted backup file under 32 MB.');
  }
}
export async function validatePayload(payload, identity, authenticateMessages = false) {
  if (
    payload?.version !== 1 ||
    !Array.isArray(payload.contacts) ||
    payload.contacts.length > 20 ||
    !Array.isArray(payload.messages) ||
    payload.messages.length > 6000 ||
    !Number.isFinite(Date.parse(payload.createdAt))
  )
    throw new Error(VAULT_ERROR);
  const contacts = new Map();
  for (const contact of payload.contacts) {
    const peer = await parsePublicKey(contact.publicKeyText);
    if (
      peer.id !== contact.id ||
      peer.id === identity.id ||
      contacts.has(peer.id) ||
      typeof contact.name !== 'string' ||
      !contact.name.trim() ||
      contact.name.length > 80 ||
      (contact.phone && normalizePhone(contact.phone) !== contact.phone) ||
      !Number.isFinite(Date.parse(contact.createdAt)) ||
      (contact.verifiedAt && !Number.isFinite(Date.parse(contact.verifiedAt)))
    )
      throw new Error(VAULT_ERROR);
    contacts.set(peer.id, contact);
  }
  const ids = new Set(),
    counts = new Map();
  for (const message of payload.messages) {
    if (
      !contacts.has(message.contactId) ||
      typeof message.id !== 'string' ||
      ids.has(message.id) ||
      !Number.isFinite(Date.parse(message.createdAt)) ||
      typeof message.envelope !== 'string' ||
      !message.envelope.startsWith('MJS1.')
    )
      throw new Error(VAULT_ERROR);
    decodeMessage(message.envelope);
    const count = (counts.get(message.contactId) || 0) + 1;
    if (count > 300) throw new Error(VAULT_ERROR);
    counts.set(message.contactId, count);
    ids.add(message.id);
    if (authenticateMessages) {
      const opened = await decryptMessage(
        identity,
        contacts.get(message.contactId).publicKeyText,
        message.envelope,
      );
      if (opened.id !== message.id) throw new Error(VAULT_ERROR);
    }
  }
}

/** Optional app password: device mode still encrypts data, but unlocks with a local CryptoKey. */
export async function wrapDeviceSecret(secret, owner) {
  const deviceKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  return {
    deviceKey,
    wrapped: {
      kdf: 'device-key-v1',
      ...(await encryptBytes(secret, deviceKey, `sealed-sms/device-secret/v1\0${owner}`)),
    },
  };
}
export function validateLocalRecord(record) {
  if (record?.format !== 'sealed-device-vault') return validateBackupRecord(record);
  if (
    record.version !== 1 ||
    !Number.isSafeInteger(record.revision) ||
    record.revision < 1 ||
    typeof record.owner !== 'string' ||
    record.owner.length > 200 ||
    record.wrapped?.kdf !== 'device-key-v1' ||
    record.deviceKey?.type !== 'secret' ||
    record.deviceKey.extractable !== false ||
    record.deviceKey.algorithm?.name !== 'AES-GCM' ||
    record.deviceKey.algorithm.length !== 256 ||
    bytes(record.wrapped.iv, 12).length !== 12 ||
    bytes(record.wrapped.ciphertext, 48).length !== 48 ||
    bytes(record.data?.iv, 12).length !== 12
  )
    throw new Error(VAULT_ERROR);
  bytes(record.data.ciphertext);
  return record;
}
export async function unwrapDeviceSecret(record) {
  let secret;
  try {
    validateLocalRecord(record);
    if (record.format !== 'sealed-device-vault') throw new Error();
    secret = await decryptBytes(
      record.wrapped,
      record.deviceKey,
      `sealed-sms/device-secret/v1\0${record.owner}`,
    );
    if ((await identityFromSecret(secret)).publicKeyText !== record.owner) throw new Error();
    return secret;
  } catch {
    secret?.fill(0);
    throw new Error(VAULT_ERROR);
  }
}
