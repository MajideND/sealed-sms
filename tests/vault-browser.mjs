import { openVaultStore } from '/sealed-sms/assets/vault-store.js';
import {
  createRecoverySecret,
  recoveryWords,
  secretFromWords,
  parseBackup,
  unwrapSecret,
} from '/sealed-sms/assets/vault-crypto.js';
import { generateIdentity, encryptMessage, decryptMessage } from '/sealed-sms/assets/sms-crypto.js';
const output = document.getElementById('results'),
  lines = [];
const pass = (message) => {
  lines.push(`PASS ${message}`);
  output.textContent = lines.join('\n');
};
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
const rejects = async (action) => {
  let failed = false;
  try {
    await action();
  } catch {
    failed = true;
  }
  assert(failed, 'Expected operation to reject');
};
const prefix = `sealed-vault-test-${crypto.randomUUID()}`,
  names = [prefix, `${prefix}-restore`, `${prefix}-words`];
let first, second, restored, wordsOnly;
const password = 'Synthetic vault test passphrase';
try {
  first = await openVaultStore(names[0]);
  second = await openVaultStore(names[0]);
  const secret = createRecoverySecret(),
    phrase = recoveryWords(secret);
  const alice = await first.create(secret, password);
  secret.fill(0);
  const bob = await generateIdentity();
  const contact = {
    id: bob.id,
    name: 'Synthetic contact',
    phone: '+37412345678',
    publicKeyText: bob.publicKeyText,
    createdAt: new Date().toISOString(),
    verifiedAt: null,
  };
  await first.saveContact(contact, alice.id);
  const packet = await encryptMessage(bob, alice.publicKeyText, 'Synthetic recovery message سلام');
  const message = {
    id: packet.id,
    contactId: bob.id,
    envelope: packet.compact,
    createdAt: new Date().toISOString(),
  };
  await first.addMessage(message, alice.id);
  const exported = await first.exportBackup();
  assert(
    !exported.includes(contact.name) &&
      !exported.includes(contact.phone) &&
      !exported.includes(packet.compact) &&
      !exported.includes(phrase),
    'Readable private data in export',
  );
  first.lock();
  assert(!(await first.identity()), 'Locked identity exposed');
  for (const action of [
    () => first.contacts(),
    () => first.messages(bob.id),
    () => first.exportBackup(),
    () => first.saveContact(contact, alice.id),
  ])
    await rejects(action);
  await rejects(() => first.unlock('Incorrect synthetic password'));
  await first.unlock(password);
  assert((await first.identity()).privateKey.extractable === false, 'Private CryptoKey exportable');
  assert((await first.messages(bob.id)).length === 1, 'Unlock lost history');
  pass('Password lock protects keys, contact data and history; wrong password leaves data intact');
  await rejects(() => second.create(createRecoverySecret(), password));
  await second.unlock(password);
  assert((await second.contacts())[0].phone === contact.phone, 'Cross-tab read lost phone');
  assert(!(await second.addMessage(message, alice.id)), 'Duplicate history');
  // Cross-tab revisions either serialize safely or reject; no lost successful writes.
  const other = await generateIdentity();
  const otherContact = {
    ...contact,
    id: other.id,
    publicKeyText: other.publicKeyText,
    name: 'Other synthetic contact',
  };
  const writes = await Promise.allSettled([
    first.saveContact({ ...contact, name: 'Renamed fixture' }, alice.id),
    second.saveContact(otherContact, alice.id),
  ]);
  const contacts = await first.contacts();
  if (writes[0].status === 'fulfilled')
    assert(
      contacts.find((c) => c.id === contact.id)?.name === 'Renamed fixture',
      'Lost successful rename',
    );
  if (writes[1].status === 'fulfilled')
    assert(
      contacts.some((c) => c.id === otherContact.id),
      'Lost successful add',
    );
  pass(
    'Cross-tab creation, deduplication and concurrent revision checks preserve successful changes',
  );
  const backup = parseBackup(exported);
  restored = await openVaultStore(names[1]);
  const unlocked = await unwrapSecret(backup, password);
  await restored.create(unlocked, 'New synthetic backup password', backup);
  unlocked.fill(0);
  const restoredIdentity = await restored.identity();
  assert(restoredIdentity.id === alice.id, 'Restore changed identity');
  assert(
    (
      await decryptMessage(
        restoredIdentity,
        bob.publicKeyText,
        (await restored.messages(bob.id))[0].envelope,
      )
    ).text === 'Synthetic recovery message سلام',
    'Restored history unreadable',
  );
  await restored.importBackup(backup);
  assert((await restored.messages(bob.id)).length === 1, 'Backup merge duplicated history');
  pass(
    'Encrypted file restores identity, contacts and readable messages; repeat import is idempotent',
  );
  wordsOnly = await openVaultStore(names[2]);
  const fromWords = secretFromWords(phrase);
  await wordsOnly.create(fromWords, password);
  fromWords.fill(0);
  assert(
    (await wordsOnly.identity()).publicKeyText === alice.publicKeyText,
    'Words changed public key',
  );
  assert((await wordsOnly.contacts()).length === 0, 'Words invented history');
  await wordsOnly.importBackup(backup);
  assert((await wordsOnly.messages(bob.id)).length === 1, 'Words plus file lost history');
  await first.changePassword(password, 'Changed synthetic test passphrase');
  await rejects(() => second.contacts());
  assert(!second.isUnlocked(), 'Stale password session not locked');
  first.lock();
  await rejects(() => first.unlock(password));
  await first.unlock('Changed synthetic test passphrase');
  const recoverySecret = secretFromWords(phrase);
  first.lock();
  await first.recover(recoverySecret, 'Recovered synthetic test passphrase');
  recoverySecret.fill(0);
  assert((await first.messages(bob.id)).length === 1, 'Password recovery lost data');
  pass(
    'Words restore the same identity; password changes invalidate other sessions and recovery keeps history',
  );
  await first.clearConversation(bob.id, true);
  assert(!(await first.contacts()).some((c) => c.id === bob.id), 'Contact not removed');
  await first.erase();
  assert(!(await first.exists()), 'Erase left vault behind');
  await first.create(createRecoverySecret(), password);
  await rejects(() => first.importBackup(backup));
  pass('Removal boundaries and different-identity import are handled without overwriting data');
  await first.erase();
  const fastSecret = createRecoverySecret();
  const fastIdentity = await first.create(fastSecret, null);
  fastSecret.fill(0);
  assert(!first.isPasswordProtected(), 'Quick start enabled a password');
  await first.saveContact(contact, fastIdentity.id);
  const quickMessage = await encryptMessage(fastIdentity, bob.publicKeyText, 'Quick chat fixture');
  await first.addMessage(
    { ...message, id: quickMessage.id, envelope: quickMessage.compact },
    fastIdentity.id,
  );
  first.close();
  first = await openVaultStore(names[0]);
  assert(!first.isPasswordProtected(), 'Reload unexpectedly requires a password');
  await first.unlock();
  assert((await first.identity()).id === fastIdentity.id, 'Device reopen changed identity');
  const quickWords = await first.recoveryPhrase();
  assert(quickWords.split(' ').length === 24, 'Optional words unavailable');
  await rejects(() => first.exportBackup());
  const portable = parseBackup(await first.exportBackup('Synthetic optional backup password'));
  assert(!('deviceKey' in portable), 'Local unlocking key exported');
  assert(!first.isPasswordProtected(), 'Export added an app password');
  await first.changePassword('', 'Synthetic optional app password');
  assert(first.isPasswordProtected(), 'Password upgrade not enabled');
  assert((await first.identity()).id === fastIdentity.id, 'Password upgrade changed identity');
  first.lock();
  await rejects(() => first.unlock());
  await first.unlock('Synthetic optional app password');
  assert((await first.messages(bob.id)).length === 1, 'Password upgrade lost history');
  assert(
    (await first.recoveryPhrase('Synthetic optional app password')) === quickWords,
    'Upgrade changed recovery words',
  );
  pass(
    'Quick start skips passwords/backups; later password and portable backup preserve keys and chats',
  );
  document.title = 'PASS — Sealed vault tests';
} catch (error) {
  output.textContent = `${lines.join('\n')}\nFAIL ${error.message}`;
  document.title = 'FAIL — Sealed vault tests';
} finally {
  for (const store of [first, second, restored, wordsOnly]) store?.close();
  for (const name of names) indexedDB.deleteDatabase(name);
  output.textContent += '\nIsolated synthetic databases scheduled for removal.';
}
