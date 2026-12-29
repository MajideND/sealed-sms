import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateIdentity,
  parsePublicKey,
  fingerprintText,
  verificationCode,
  encryptMessage,
  decryptMessage,
  encodeMessage,
  decodeMessage,
  messageProfile,
  EN_WORDS,
  FA_WORDS,
  smsEstimate,
  MAX_MESSAGE_BYTES,
} from '../site/assets/sms-crypto.js';
import { QrCode } from '../site/assets/qrcodegen-1.8.0.js';
import {
  DEFAULT_PREFERENCES,
  normalizePreferences,
  readPreferences,
  savePreferences,
} from '../site/assets/sms-preferences.js';
import {
  createQrReader,
  readPublicKeyQr,
  readQrImage,
  stopCameraStream,
} from '../site/assets/sms-qr.js';

const alice = await generateIdentity();
const bob = await generateIdentity();
const charlie = await generateIdentity();

test('private keys are non-exportable and public keys survive text sharing', async () => {
  assert.equal(alice.privateKey.extractable, false);
  await assert.rejects(crypto.subtle.exportKey('jwk', alice.privateKey));
  const parsed = await parsePublicKey(
    `  ${alice.publicKeyText.slice(0, 40)}\n${alice.publicKeyText.slice(40)} `,
  );
  assert.equal(parsed.text, alice.publicKeyText);
  assert.equal(parsed.id, alice.id);
  assert.equal(parsed.bytes.length, 65);
  assert.equal(parsed.key.algorithm.namedCurve, 'P-256');
  assert.match(fingerprintText(parsed.fingerprint), /^(?:[A-F0-9]{8} ){7}[A-F0-9]{8}$/);
  const cloned = structuredClone(alice);
  assert.equal(cloned.privateKey.extractable, false);
  const packet = await encryptMessage(cloned, bob.publicKeyText, 'Stored key handle works.');
  assert.equal(
    (await decryptMessage(bob, alice.publicKeyText, packet.compact)).text,
    'Stored key handle works.',
  );
});
test('public-key parsing rejects private keys, URLs and malformed key material', async () => {
  for (const value of [
    '-----BEGIN PRIVATE KEY-----',
    'https://example.com/#key=x',
    'MJP1.abc',
    'MJP1.' + 'A'.repeat(87),
    alice.publicKeyText + '=',
    'x'.repeat(501),
  ])
    await assert.rejects(parsePublicKey(value));
});
test('two peers decrypt Unicode in both directions and can reopen their own saved outgoing message', async () => {
  const message = 'Hello Sara! سلام دنیا 👋\nLine two: <script>not executable</script>';
  const packet = await encryptMessage(alice, bob.publicKeyText, message);
  const received = await decryptMessage(bob, alice.publicKeyText, packet.compact);
  assert.equal(received.text, message);
  assert.equal(received.direction, 'incoming');
  assert.equal(received.id, packet.id);
  const reopened = await decryptMessage(alice, bob.publicKeyText, packet.compact);
  assert.equal(reopened.text, message);
  assert.equal(reopened.direction, 'outgoing');
  const reply = await encryptMessage(bob, alice.publicKeyText, 'سلام، پیام رسید.');
  assert.equal(
    (await decryptMessage(alice, bob.publicKeyText, reply.compact)).text,
    'سلام، پیام رسید.',
  );
});
test('English and Persian word formats carry identical bytes and accept line wrapping', async () => {
  assert.equal(new Set(EN_WORDS).size, 256);
  assert.equal(new Set(FA_WORDS).size, 256);
  const packet = await encryptMessage(alice, bob.publicKeyText, 'Format test / آزمایش');
  for (const mode of ['compact', 'english', 'persian']) {
    const encoded = encodeMessage(packet.bytes, mode);
    assert.deepEqual(decodeMessage(encoded), packet.bytes);
    assert.equal((await decryptMessage(bob, alice.publicKeyText, encoded)).id, packet.id);
  }
  const persian = encodeMessage(packet.bytes, 'persian')
    .replaceAll('ی', 'ي')
    .replaceAll('ک', 'ك')
    .replaceAll('\n', '\n\n');
  assert.deepEqual(decodeMessage(persian), packet.bytes);
  const english = encodeMessage(packet.bytes, 'english').toUpperCase().replaceAll(' ', '\n');
  assert.deepEqual(decodeMessage(english), packet.bytes);
  const allBytes = new Uint8Array([1, ...Array.from({ length: 256 }, (_, i) => i)]);
  for (const mode of ['english', 'persian'])
    assert.deepEqual(decodeMessage(encodeMessage(allBytes, mode)), allBytes);
});
test('each encrypted message gets fresh salt and IV while maintaining compatibility', async () => {
  const first = await encryptMessage(alice, bob.publicKeyText, 'same message');
  const second = await encryptMessage(alice, bob.publicKeyText, 'same message');
  assert.notEqual(first.compact, second.compact);
  assert.notDeepEqual(first.bytes.slice(33, 49), second.bytes.slice(33, 49));
  assert.notDeepEqual(first.bytes.slice(49, 61), second.bytes.slice(49, 61));
  assert.equal(
    (await decryptMessage(bob, alice.publicKeyText, second.compact)).text,
    'same message',
  );
});
test('wrong recipients and altered envelopes are rejected without returning plaintext', async () => {
  const packet = await encryptMessage(alice, bob.publicKeyText, 'Only this pair.');
  await assert.rejects(
    decryptMessage(charlie, alice.publicKeyText, packet.compact),
    /different pair/,
  );
  await assert.rejects(
    decryptMessage(bob, charlie.publicKeyText, packet.compact),
    /different pair/,
  );
  for (const offset of [1, 17, 33, 49, 61, packet.bytes.length - 1]) {
    const altered = packet.bytes.slice();
    altered[offset] ^= 1;
    await assert.rejects(decryptMessage(bob, alice.publicKeyText, altered));
  }
  await assert.rejects(decryptMessage(bob, alice.publicKeyText, packet.bytes.slice(0, -1)));
  const unsupported = packet.bytes.slice();
  unsupported[0] = 99;
  await assert.rejects(decryptMessage(bob, alice.publicKeyText, unsupported), /unsupported/);
});
test('shared verification code matches both ways and changes with a new peer', async () => {
  const ab = await verificationCode(alice.publicKeyText, bob.publicKeyText);
  assert.equal(ab, await verificationCode(bob.publicKeyText, alice.publicKeyText));
  assert.notEqual(ab, await verificationCode(alice.publicKeyText, charlie.publicKeyText));
});
test('size limits use UTF-8 bytes and invalid word input is rejected', async () => {
  await assert.rejects(encryptMessage(alice, alice.publicKeyText, 'self'), /other person/);
  await assert.rejects(encryptMessage(alice, bob.publicKeyText, '  '));
  await assert.rejects(encryptMessage(alice, bob.publicKeyText, 'ب'.repeat(1025)), /UTF-8/);
  const packet = await encryptMessage(alice, bob.publicKeyText, 'a'.repeat(MAX_MESSAGE_BYTES));
  assert.equal(
    (await decryptMessage(bob, alice.publicKeyText, packet.compact)).text.length,
    MAX_MESSAGE_BYTES,
  );
  assert.throws(() => decodeMessage('x'.repeat(40001)), /40,000/);
  assert.throws(() => decodeMessage('MJS1-EN\nunknown-word'), /not recognized/);
  assert.throws(() => decodeMessage('پیام۱\nابر-unknown'), /not recognized/);
  assert.throws(() => decodeMessage('MJS1.abc$'), /Invalid/);
});
test('SMS estimates distinguish compact ASCII from longer Persian text', () => {
  assert.equal(smsEstimate('x'.repeat(160), 'compact').segments, 1);
  assert.equal(smsEstimate('x'.repeat(161), 'compact').segments, 2);
  assert.equal(smsEstimate('ب'.repeat(71), 'persian').segments, 2);
});
test('approved QR library generates a public-key symbol with a quiet-zone-ready matrix', () => {
  const qr = QrCode.encodeText(alice.publicKeyText, QrCode.Ecc.MEDIUM);
  assert.ok(qr.size >= 21 && qr.size <= 177);
  assert.equal((qr.size - 17) % 4, 0);
  assert.equal(qr.getModule(0, 0), true);
  assert.equal(qr.getModule(-1, -1), false);
  assert.equal(qr.getModule(qr.size, qr.size), false);
});

test('both authenticated profiles round-trip using existing keys and all sharing formats', async () => {
  for (const profile of ['aes-256-gcm', 'aes-128-gcm']) {
    const packet = await encryptMessage(
      alice,
      bob.publicKeyText,
      'New preference, same contacts. سلام!',
      profile,
    );
    assert.equal(messageProfile(packet.bytes).id, profile);
    for (const format of ['compact', 'english', 'persian']) {
      const result = await decryptMessage(
        bob,
        alice.publicKeyText,
        encodeMessage(packet.bytes, format),
      );
      assert.equal(result.text, 'New preference, same contacts. سلام!');
      assert.equal(result.profile, profile);
    }
    const incorrectProfile = packet.bytes.slice();
    incorrectProfile[0] = profile === 'aes-256-gcm' ? 2 : 1;
    await assert.rejects(
      decryptMessage(bob, alice.publicKeyText, incorrectProfile),
      /authenticated/,
    );
  }
  await assert.rejects(
    encryptMessage(alice, bob.publicKeyText, 'hello', 'unsupported'),
    /supported encryption profile/,
  );
  await assert.rejects(
    encryptMessage(alice, bob.publicKeyText, 'hello', '__proto__'),
    /supported encryption profile/,
  );
});

test('default messages retain the original v1 header and key derivation for existing recipients', async () => {
  const packet = await encryptMessage(
    alice,
    bob.publicKeyText,
    'Legacy recipient interoperability.',
  );
  assert.equal(packet.bytes[0], 1);
  const sender = await parsePublicKey(alice.publicKeyText),
    recipient = await parsePublicKey(bob.publicKeyText);
  const secret = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: sender.key },
    bob.privateKey,
    256,
  );
  const material = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  const prefix = new TextEncoder().encode('majid.at/sms/message/v1\0');
  const info = new Uint8Array([...prefix, ...sender.bytes, ...recipient.bytes]);
  const legacyKey = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: packet.bytes.slice(33, 49), info },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );
  const plaintext = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: packet.bytes.slice(49, 61),
      additionalData: packet.bytes.slice(0, 61),
      tagLength: 128,
    },
    legacyKey,
    packet.bytes.slice(61),
  );
  assert.equal(new TextDecoder().decode(plaintext), 'Legacy recipient interoperability.');
});

test('local preferences persist only supported values and recover from unavailable or malformed storage', () => {
  assert.deepEqual(
    normalizePreferences({
      algorithm: 'bad',
      format: 'html',
      requireVerified: 'true',
      compactChat: true,
      extra: 'ignored',
    }),
    { ...DEFAULT_PREFERENCES, compactChat: true },
  );
  const data = new Map(),
    storage = { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) };
  const result = savePreferences(storage, {
    algorithm: 'aes-128-gcm',
    format: 'persian',
    showTimestamps: false,
    requireVerified: true,
  });
  assert.deepEqual(readPreferences(storage), result);
  assert.deepEqual(readPreferences({ getItem: () => '{bad json' }), DEFAULT_PREFERENCES);
  assert.deepEqual(
    readPreferences({
      getItem: () => {
        throw new Error('blocked');
      },
    }),
    DEFAULT_PREFERENCES,
  );
  assert.throws(
    () =>
      savePreferences(
        {
          setItem: () => {
            throw new Error('full');
          },
        },
        result,
      ),
    /full/,
  );
});

test('QR import uses native support only and validates public keys rather than opening arbitrary contents', async () => {
  await assert.rejects(createQrReader(undefined), /no native QR reader/);
  await assert.rejects(
    createQrReader(
      class {
        static async getSupportedFormats() {
          return ['ean_13'];
        }
      },
    ),
    /no native QR reader/,
  );
  class Detector {
    static async getSupportedFormats() {
      return ['qr_code'];
    }
    constructor(options) {
      assert.deepEqual(options.formats, ['qr_code']);
    }
    async detect() {
      return [{ rawValue: bob.publicKeyText }];
    }
  }
  const reader = await createQrReader(Detector);
  assert.equal((await readPublicKeyQr(reader, {})).text, bob.publicKeyText);
  await assert.rejects(
    readPublicKeyQr({ detect: async () => [{ rawValue: 'https://example.com' }] }, {}),
    /does not contain/,
  );
  await assert.rejects(readPublicKeyQr({ detect: async () => [] }, {}), /No public-key QR/);
  await assert.rejects(
    readPublicKeyQr(
      {
        detect: async () => [{ rawValue: bob.publicKeyText }, { rawValue: charlie.publicKeyText }],
      },
      {},
    ),
    /More than one/,
  );
  assert.equal(
    (
      await readPublicKeyQr(
        { detect: async () => [{ rawValue: bob.publicKeyText }, { rawValue: bob.publicKeyText }] },
        {},
      )
    ).id,
    bob.id,
  );
});

test('QR image import rejects unsupported or oversized input and releases image resources', async () => {
  const reader = { detect: async () => [{ rawValue: bob.publicKeyText }] };
  await assert.rejects(
    readQrImage(reader, { type: 'image/svg+xml', size: 100 }),
    /PNG, JPEG or WebP/,
  );
  await assert.rejects(readQrImage(reader, { type: 'image/png', size: 9000000 }), /8 MB/);
  let closed = 0;
  const image = {
    width: 400,
    height: 400,
    close() {
      closed++;
    },
  };
  const result = await readQrImage(reader, { type: 'image/png', size: 1000 }, async () => image);
  assert.equal(result.id, bob.id);
  assert.equal(closed, 1);
  await assert.rejects(
    readQrImage({ detect: async () => [] }, { type: 'image/png', size: 1000 }, async () => image),
    /No public-key QR/,
  );
  assert.equal(closed, 2);
  await assert.rejects(
    readQrImage(reader, { type: 'image/png', size: 1000 }, async () => ({
      ...image,
      width: 10000,
      height: 10000,
    })),
    /20 megapixels/,
  );
  assert.equal(closed, 3);
  let stopped = 0;
  stopCameraStream({
    getTracks: () => [
      {
        stop() {
          stopped++;
        },
      },
      {
        stop() {
          stopped++;
        },
      },
    ],
  });
  stopCameraStream(null);
  assert.equal(stopped, 2);
});
