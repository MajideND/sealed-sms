import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRecoverySecret,
  recoveryWords,
  secretFromWords,
  identityFromSecret,
  vaultDataKey,
  wrapSecret,
  unwrapSecret,
  sealVaultPayload,
  openVaultPayload,
  parseBackup,
  validatePayload,
  validatePassword,
  PASSWORD_ITERATIONS,
} from '../site/assets/vault-crypto.js';
import { generateIdentity, encryptMessage, decryptMessage } from '../site/assets/sms-crypto.js';

const password = 'Synthetic test passphrase only';

test('24 recovery words recreate the exact identity and open messages in both directions', async () => {
  const secret = createRecoverySecret();
  const words = recoveryWords(secret);
  assert.equal(words.split(' ').length, 24);
  const original = await identityFromSecret(secret);
  const recoveredSecret = secretFromWords(`  ${words.toUpperCase().replaceAll(' ', '\n')}  `);
  const recovered = await identityFromSecret(recoveredSecret);
  assert.equal(original.publicKeyText, recovered.publicKeyText);
  assert.equal(recovered.privateKey.extractable, false);
  await assert.rejects(crypto.subtle.exportKey('jwk', recovered.privateKey));
  const peer = await generateIdentity();
  for (const profile of [
    'aes-256-gcm',
    'aes-128-gcm',
    'aes-192-gcm',
    'chacha20-poly1305',
    'xchacha20-poly1305',
  ]) {
    const sent = await encryptMessage(
      original,
      peer.publicKeyText,
      'Recovery round trip سلام',
      profile,
    );
    assert.equal(
      (await decryptMessage(recovered, peer.publicKeyText, sent.compact)).text,
      'Recovery round trip سلام',
    );
    const reply = await encryptMessage(peer, original.publicKeyText, 'Reply', profile);
    assert.equal(
      (await decryptMessage(recovered, peer.publicKeyText, reply.compact)).text,
      'Reply',
    );
  }
  secret.fill(0);
  recoveredSecret.fill(0);
});

test('password wrapping and recovery open the same encrypted backup without storing readable details', async () => {
  const secret = createRecoverySecret(),
    identity = await identityFromSecret(secret),
    key = await vaultDataKey(secret);
  const peer = await generateIdentity();
  const packet = await encryptMessage(identity, peer.publicKeyText, 'Synthetic private message');
  const contact = {
    id: peer.id,
    name: 'Synthetic private contact',
    phone: '+37412345678',
    publicKeyText: peer.publicKeyText,
    createdAt: new Date().toISOString(),
    verifiedAt: null,
  };
  const payload = {
    version: 1,
    createdAt: identity.createdAt,
    contacts: [contact],
    messages: [
      {
        id: packet.id,
        contactId: peer.id,
        envelope: packet.compact,
        createdAt: identity.createdAt,
      },
    ],
  };
  const record = {
    format: 'sealed-vault',
    version: 1,
    revision: 1,
    owner: identity.publicKeyText,
    wrapped: await wrapSecret(secret, password, identity.publicKeyText),
    data: await sealVaultPayload(payload, key, identity.publicKeyText),
  };
  assert.equal(record.wrapped.iterations, PASSWORD_ITERATIONS);
  const text = JSON.stringify(record);
  for (const value of [
    password,
    recoveryWords(secret),
    contact.name,
    contact.phone,
    'Synthetic private message',
    packet.compact,
  ])
    assert.ok(!text.includes(value));
  const parsed = parseBackup(text),
    unwrapped = await unwrapSecret(parsed, password);
  assert.deepEqual(unwrapped, secret);
  assert.deepEqual(await openVaultPayload(parsed, await vaultDataKey(unwrapped)), payload);
  await validatePayload(payload, identity, true);
  const restored = await openVaultPayload(
    parsed,
    await vaultDataKey(secretFromWords(recoveryWords(secret))),
  );
  assert.equal(restored.contacts[0].name, contact.name);
  await assert.rejects(unwrapSecret(parsed, 'A different synthetic passphrase'), /incorrect/);
  const changed = structuredClone(parsed);
  changed.data.ciphertext =
    (changed.data.ciphertext[0] === 'A' ? 'B' : 'A') + changed.data.ciphertext.slice(1);
  await assert.rejects(openVaultPayload(changed, key), /incorrect/);
  const other = await identityFromSecret(createRecoverySecret());
  await assert.rejects(
    unwrapSecret({ ...parsed, owner: other.publicKeyText }, password),
    /incorrect/,
  );
  secret.fill(0);
  unwrapped.fill(0);
});

test('invalid recovery input and unsupported backup settings fail before altering any storage', () => {
  for (const words of [
    '',
    'abandon '.repeat(24),
    'test '.repeat(200),
    'abandon '.repeat(11) + 'about',
  ])
    assert.throws(() => secretFromWords(words), /24 recovery words/);
  for (const value of ['short', '', 'x'.repeat(1025)])
    assert.throws(() => validatePassword(value), /12 characters/);
  validatePassword('یک گذرواژه بلند آزمایشی');
  assert.throws(() => parseBackup('{'), /valid Sealed/);
  assert.throws(
    () => parseBackup(JSON.stringify({ format: 'sealed-vault', version: 99 })),
    /valid Sealed/,
  );
});

test('optional-password mode keeps a non-exportable device key and rejects that local record as a portable backup', async () => {
  const { wrapDeviceSecret, unwrapDeviceSecret, validateLocalRecord } =
    await import('../site/assets/vault-crypto.js');
  const secret = createRecoverySecret(),
    identity = await identityFromSecret(secret);
  const wrapping = await wrapDeviceSecret(secret, identity.publicKeyText);
  const record = {
    format: 'sealed-device-vault',
    version: 1,
    revision: 1,
    owner: identity.publicKeyText,
    ...wrapping,
    data: await sealVaultPayload(
      { version: 1, createdAt: identity.createdAt, contacts: [], messages: [] },
      await vaultDataKey(secret),
      identity.publicKeyText,
    ),
  };
  assert.equal(record.deviceKey.extractable, false);
  await assert.rejects(crypto.subtle.exportKey('raw', record.deviceKey));
  assert.deepEqual(await unwrapDeviceSecret(structuredClone(record)), secret);
  assert.equal(validateLocalRecord(record).format, 'sealed-device-vault');
  assert.throws(() => parseBackup(JSON.stringify(record)), /valid Sealed/);
  const noKey = { ...record, deviceKey: null };
  await assert.rejects(unwrapDeviceSecret(noKey));
  secret.fill(0);
});
