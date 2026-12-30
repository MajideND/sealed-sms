import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateIdentity,
  encryptMessage,
  decryptMessage,
  encodeMessage,
  encodeSharedMessage,
  decodeMessage,
  MAX_MESSAGE_BYTES,
} from '../site/assets/sms-crypto.js';
import { ENGLISH_MESSAGE_WORDS, PERSIAN_MESSAGE_WORDS } from '../site/assets/message-words.js';

test('new sharing has no visible format labels and preserves canonical ciphertext and message IDs', async () => {
  const alice = await generateIdentity(),
    bob = await generateIdentity();
  for (const profile of [
    'aes-256-gcm',
    'aes-128-gcm',
    'aes-192-gcm',
    'chacha20-poly1305',
    'xchacha20-poly1305',
  ]) {
    const packet = await encryptMessage(
      alice,
      bob.publicKeyText,
      'Hello سلام from a real conversation',
      profile,
    );
    for (const mode of ['compact', 'english', 'persian']) {
      const shared = encodeSharedMessage(packet.bytes, mode);
      assert.doesNotMatch(shared, /MJS1|پیام[۱1١]/);
      assert.deepEqual(decodeMessage(shared), packet.bytes);
      assert.deepEqual(decodeMessage(encodeMessage(packet.bytes, mode)), packet.bytes);
      const opened = await decryptMessage(bob, alice.publicKeyText, shared);
      assert.equal(opened.id, packet.id);
      assert.equal(opened.compact, packet.compact);
      assert.equal(opened.text, 'Hello سلام from a real conversation');
      if (mode !== 'compact') assert.doesNotMatch(shared, /[\d-]/);
    }
  }
});
test('single-word dictionaries are complete, distinct, shorter than the old word-pair transport and accept mobile text normalization', () => {
  for (const words of [ENGLISH_MESSAGE_WORDS, PERSIAN_MESSAGE_WORDS]) {
    assert.equal(words.length, 256);
    assert.equal(new Set(words).size, 256);
    assert.ok(words.every((word) => !/[\s-]/.test(word)));
  }
  const bytes = new Uint8Array([1, ...Array.from({ length: 256 }, (_, i) => i)]);
  for (const mode of ['english', 'persian']) {
    const shared = encodeSharedMessage(bytes, mode);
    assert.ok(shared.length < encodeMessage(bytes, mode).length);
    assert.deepEqual(
      decodeMessage(
        shared.toUpperCase().replaceAll(' ', '\n').replaceAll('ی', 'ي').replaceAll('ک', 'ك'),
      ),
      bytes,
    );
  }
  const compact = encodeSharedMessage(bytes);
  assert.deepEqual(decodeMessage(compact.match(/.{1,24}/g).join('\n')), bytes);
  assert.throws(() => decodeMessage('this is an ordinary sentence with no encrypted message'));
  assert.throws(() => decodeMessage('سیب واژهناشناخته سیب'));
});
test('largest supported messages still fit every transport and do not lose bytes on re-encoding', async () => {
  const alice = await generateIdentity(),
    bob = await generateIdentity();
  const packet = await encryptMessage(
    alice,
    bob.publicKeyText,
    'a'.repeat(MAX_MESSAGE_BYTES),
    'xchacha20-poly1305',
  );
  for (const mode of ['compact', 'english', 'persian']) {
    const shared = encodeSharedMessage(packet.bytes, mode);
    assert.ok(shared.length <= 40000);
    assert.deepEqual(decodeMessage(shared), packet.bytes);
  }
});
