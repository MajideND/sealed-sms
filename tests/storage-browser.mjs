import { openSmsStore } from '/sealed-sms/assets/sms-store.js';
import { generateIdentity, encryptMessage, decryptMessage } from '/sealed-sms/assets/sms-crypto.js';

const databaseName = `sealed-integration-test-${crypto.randomUUID()}`;
const output = document.getElementById('results');
const lines = [];
let db, first, second;
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
const pass = (message) => {
  lines.push(`PASS ${message}`);
  output.textContent = lines.join('\n');
};
const done = (transaction) =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = transaction.onabort = () =>
      reject(transaction.error || new Error('Transaction failed'));
  });
const result = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
try {
  const alice = await generateIdentity(),
    bob = await generateIdentity();
  const original = {
    id: bob.id,
    name: 'Migration fixture',
    publicKeyText: bob.publicKeyText,
    createdAt: new Date().toISOString(),
    verifiedAt: null,
  };
  const message = await encryptMessage(alice, bob.publicKeyText, 'Existing history fixture');
  const request = indexedDB.open(databaseName, 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('identity');
    request.result.createObjectStore('contacts', { keyPath: 'id' });
    request.result
      .createObjectStore('messages', { keyPath: 'id' })
      .createIndex('contactId', 'contactId');
  };
  db = await result(request);
  let transaction = db.transaction(['identity', 'contacts', 'messages'], 'readwrite');
  let completion = done(transaction);
  transaction.objectStore('identity').put(alice, 'active');
  transaction.objectStore('contacts').put(original);
  transaction
    .objectStore('messages')
    .put({
      id: message.id,
      contactId: bob.id,
      envelope: message.compact,
      createdAt: new Date().toISOString(),
    });
  await completion;
  first = await openSmsStore(databaseName);
  second = await openSmsStore(databaseName);
  const [owner, otherOwner] = await Promise.all([first.identity(), second.identity()]);
  assert(owner.id === alice.id && otherOwner.id === alice.id, 'Identity changed');
  assert(
    owner.privateKey.extractable === false && owner.contactStorageKey.extractable === false,
    'Exportable key',
  );
  const lists = await Promise.all([first.contacts(), second.contacts()]);
  assert(
    lists.every((list) => list[0].name === original.name),
    'Concurrent migration lost contact',
  );
  const raw = await result(db.transaction('contacts').objectStore('contacts').get(bob.id));
  assert(raw.sealed && !raw.name && !raw.phone && !raw.publicKeyText, 'Unencrypted contact fields');
  pass('Legacy contacts migrate concurrently without replacing the identity');
  const saved = await first.messages(bob.id);
  assert(saved[0].envelope === message.compact, 'History changed during migration');
  assert(
    (await decryptMessage(owner, bob.publicKeyText, saved[0].envelope)).text ===
      'Existing history fixture',
    'Old history unreadable',
  );
  pass('Existing ciphertext and non-exportable keys remain usable');
  await first.saveContact(
    { ...original, name: 'Renamed fixture', phone: '+37412345678' },
    alice.id,
  );
  assert(
    (await second.contacts())[0].phone === '+37412345678',
    'Saved phone unavailable across tabs',
  );
  first.close();
  first = await openSmsStore(databaseName);
  assert((await first.contacts())[0].name === 'Renamed fixture', 'Contact lost on reload');
  pass('Encrypted names and phones survive reload and cross-tab access');
  const same = await second.createIdentity(await generateIdentity());
  assert(same.id === alice.id, 'Concurrent create overwrote existing identity');
  assert(!(await first.addMessage(saved[0], alice.id)), 'Duplicate message inserted');
  let rejected = false;
  try {
    await first.saveContact(original, 'wrong-identity');
  } catch {
    rejected = true;
  }
  assert(rejected, 'Stale identity accepted');
  pass('Identity races, duplicate history, and stale writes are handled');
  await first.clearConversation(bob.id, true);
  assert(
    (await first.contacts()).length === 0 && (await first.messages(bob.id)).length === 0,
    'Contact deletion incomplete',
  );
  assert((await first.identity()).id === alice.id, 'Deleting contact erased identity');
  await first.erase();
  assert(!(await first.identity()), 'Erase left identity behind');
  const fresh = await first.createIdentity(await generateIdentity());
  await first.saveContact(original, fresh.id);
  assert((await first.contacts())[0].name === original.name, 'Fresh identity failed');
  pass('Delete and erase preserve their intended boundaries; fresh identities work');
  document.title = 'PASS — Sealed browser storage tests';
} catch (error) {
  output.textContent = `${lines.join('\n')}\nFAIL ${error.message}`;
  document.title = 'FAIL — Sealed browser storage tests';
} finally {
  first?.close();
  second?.close();
  db?.close();
  const remove = indexedDB.deleteDatabase(databaseName);
  remove.onsuccess = () => {
    output.textContent += '\nIsolated test database removed.';
  };
}
