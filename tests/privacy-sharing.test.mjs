import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateIdentity,
  encryptMessage,
  encodeMessage,
  encodeSharedMessage,
  decryptMessage,
  decodeMessage,
  ENCRYPTION_PROFILES,
  supportedProfiles,
  MAX_MESSAGE_BYTES,
} from '../site/assets/sms-crypto.js';
import {
  generateContactStorageKey,
  sealContact,
  openContact,
} from '../site/assets/contact-privacy.js';
import {
  androidSmsLink,
  encryptedShareText,
  isAndroid,
  normalizePhone,
  MAX_SMS_URI_LENGTH,
} from '../site/assets/sms-sharing.js';

const alice = await generateIdentity();
const bob = await generateIdentity();
const supported = await supportedProfiles();

test('all five profiles work with existing identities, both directions, Unicode, and every transport format', async () => {
  assert.deepEqual(new Set(supported), new Set(Object.keys(ENCRYPTION_PROFILES)));
  for (const [profile, settings] of Object.entries(ENCRYPTION_PROFILES)) {
    const text = 'سلام · مرحبًا · Bonjour · Merhaba · Hola · Привет 👋';
    const packet = await encryptMessage(alice, bob.publicKeyText, text, profile);
    assert.equal(packet.bytes[0], settings.version);
    assert.equal(
      packet.bytes.length,
      49 + settings.nonceLength + new TextEncoder().encode(text).length + 16,
    );
    for (const format of ['compact', 'english', 'persian']) {
      const encoded = encodeMessage(packet.bytes, format);
      assert.deepEqual(decodeMessage(encoded), packet.bytes);
      const received = await decryptMessage(bob, alice.publicKeyText, encoded);
      assert.equal(received.text, text);
      assert.equal(received.profile, profile);
      assert.equal((await decryptMessage(alice, bob.publicKeyText, encoded)).direction, 'outgoing');
    }
    const reply = await encryptMessage(bob, alice.publicKeyText, 'Reply', profile);
    assert.equal((await decryptMessage(alice, bob.publicKeyText, reply.compact)).text, 'Reply');
    const maximum = await encryptMessage(
      alice,
      bob.publicKeyText,
      'ب'.repeat(MAX_MESSAGE_BYTES / 2),
      profile,
    );
    assert.equal(
      (await decryptMessage(bob, alice.publicKeyText, maximum.compact)).text.length,
      MAX_MESSAGE_BYTES / 2,
    );
    const altered = packet.bytes.slice();
    altered[altered.length - 1] ^= 1;
    await assert.rejects(decryptMessage(bob, alice.publicKeyText, altered), /authenticated/);
    await assert.rejects(decryptMessage(bob, alice.publicKeyText, packet.bytes.slice(0, -1)));
  }
});

test('contact names and phones are encrypted with a non-exportable storage key and survive serialization', async () => {
  const owner = {
    ...alice,
    contactStorageKey: await generateContactStorageKey(),
  };
  const contact = {
    id: bob.id,
    name: 'Private Sara',
    phone: '+37412345678',
    publicKeyText: bob.publicKeyText,
    verifiedAt: null,
  };
  const sealed = await sealContact(contact, owner);
  assert.deepEqual(Object.keys(sealed).sort(), ['id', 'sealed']);
  assert.doesNotMatch(JSON.stringify(sealed), /Private Sara|37412345678|MJP1/);
  assert.equal(owner.contactStorageKey.extractable, false);
  await assert.rejects(crypto.subtle.exportKey('raw', owner.contactStorageKey));
  assert.deepEqual(await openContact(structuredClone(sealed), structuredClone(owner)), contact);
  assert.deepEqual(
    await openContact(contact, owner),
    contact,
    'Legacy records remain readable for migration',
  );
  const second = await sealContact(contact, owner);
  assert.notDeepEqual(second.sealed.iv, sealed.sealed.iv);
  await assert.rejects(
    openContact({ ...sealed, id: 'different-contact' }, owner),
    /could not be opened/,
  );
  await assert.rejects(
    openContact(sealed, { ...owner, id: 'different-identity' }),
    /could not be opened/,
  );
});

test('platform detection uses only browser hints and phone parsing accepts international numbers only', () => {
  assert.equal(isAndroid({ userAgentData: { platform: 'Android' } }), true);
  assert.equal(isAndroid({ userAgent: 'Mozilla/5.0 (Linux; Android 15)' }), true);
  assert.equal(
    isAndroid({
      userAgentData: { platform: 'Windows' },
      userAgent: 'Mozilla/5.0',
    }),
    false,
  );
  assert.equal(isAndroid({ userAgent: 'iPhone' }), false);
  assert.equal(normalizePhone('+1 (202) 555-0147'), '+12025550147');
  assert.equal(normalizePhone(''), '');
  for (const phone of [
    '2025550147',
    '+00001234567',
    '+1',
    '+1234567890123456',
    '+12345678?body=hello',
    '+12345678,999',
    123,
  ]) {
    assert.throws(() => normalizePhone(phone), /country code/);
  }
});

test('all export paths accept ciphertext only and Android receives a complete compact encrypted draft', async () => {
  const plaintext = 'Never send this plaintext!';
  const packet = await encryptMessage(alice, bob.publicKeyText, plaintext, 'xchacha20-poly1305');
  const words = encodeMessage(packet.bytes, 'persian');
  const link = androidSmsLink('+374 12 345678', words);
  assert.ok(link.length <= MAX_SMS_URI_LENGTH);
  assert.ok(link.startsWith('sms:+37412345678?body='));
  assert.equal(decodeURIComponent(link.split('?body=')[1]), encodeSharedMessage(packet.bytes));
  assert.ok(!link.includes(plaintext));
  assert.equal(encryptedShareText(words), encodeSharedMessage(packet.bytes));
  assert.equal(
    encryptedShareText(packet.compact, 'persian'),
    encodeSharedMessage(packet.bytes, 'persian'),
  );
  assert.throws(() => encryptedShareText(plaintext));
  assert.throws(() => androidSmsLink('+37412345678', plaintext));
  assert.throws(() => androidSmsLink('', packet.compact), /phone number/);
  const long = await encryptMessage(alice, bob.publicKeyText, 'x'.repeat(MAX_MESSAGE_BYTES));
  assert.throws(() => androidSmsLink('+37412345678', long.compact), /too long/);
});
