import { generateContactStorageKey, sealContact, openContact } from './contact-privacy.js';

const DB_NAME = `sealed-sms-v1:${new URL('../', import.meta.url).pathname}`;
const MAX_CONTACTS = 20;
const MAX_MESSAGES = 300;

function completed(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = transaction.onabort = () =>
      reject(
        new Error(
          'Browser storage could not save this change. Check available space and storage permissions.',
        ),
      );
  });
}
function result(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Browser storage could not be read.'));
  });
}
export async function openSmsStore(databaseName = DB_NAME) {
  if (!globalThis.indexedDB)
    throw new Error(
      'This browser does not support local key storage. Use a current browser with site storage enabled.',
    );
  const request = indexedDB.open(databaseName, 1);
  request.onupgradeneeded = () => {
    const db = request.result;
    db.createObjectStore('identity');
    db.createObjectStore('contacts', { keyPath: 'id' });
    const messages = db.createObjectStore('messages', { keyPath: 'id' });
    messages.createIndex('contactId', 'contactId');
  };
  const db = await new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new Error('Local storage is unavailable. Enable browser storage before creating keys.'),
      );
    request.onblocked = () =>
      reject(new Error('Close other copies of this tool and reload to open local storage.'));
  });
  db.onversionchange = () => db.close();
  const rawIdentity = () =>
    result(db.transaction('identity').objectStore('identity').get('active'));
  const rawContacts = () => result(db.transaction('contacts').objectStore('contacts').getAll());
  const identity = async () => {
    const existing = await rawIdentity();
    if (!existing || existing.contactStorageKey) {
      return existing;
    }
    const candidate = await generateContactStorageKey();
    const transaction = db.transaction('identity', 'readwrite');
    const done = completed(transaction);
    let saved;
    const store = transaction.objectStore('identity');
    const request = store.get('active');
    request.onsuccess = () => {
      if (request.result?.id !== existing.id) {
        transaction.abort();
        return;
      }
      saved = request.result;
      if (!saved.contactStorageKey) {
        saved = { ...saved, contactStorageKey: candidate };
        store.put(saved, 'active');
      }
    };
    await done;
    return saved;
  };
  const contacts = async () => {
    const owner = await identity();
    if (!owner) {
      return [];
    }
    const records = await rawContacts();
    const legacy = records.filter((record) => !record.sealed);
    if (legacy.length) {
      const replacements = await Promise.all(
        legacy.map(async (record) => ({
          original: record,
          encrypted: await sealContact(record, owner),
        })),
      );
      const transaction = db.transaction(['identity', 'contacts'], 'readwrite');
      const done = completed(transaction);
      const check = transaction.objectStore('identity').get('active');
      check.onsuccess = () => {
        if (check.result?.id !== owner.id) {
          transaction.abort();
          return;
        }
        const store = transaction.objectStore('contacts');
        for (const { original, encrypted } of replacements) {
          const current = store.get(original.id);
          current.onsuccess = () => {
            if (
              current.result &&
              !current.result.sealed &&
              JSON.stringify(current.result) === JSON.stringify(original)
            ) {
              store.put(encrypted);
            }
          };
        }
      };
      await done;
    }
    return Promise.all((await rawContacts()).map((record) => openContact(record, owner)));
  };
  return {
    identity,
    contacts,
    messages(contactId) {
      return result(
        db.transaction('messages').objectStore('messages').index('contactId').getAll(contactId),
      );
    },
    async createIdentity(candidate) {
      candidate = { ...candidate, contactStorageKey: await generateContactStorageKey() };
      const transaction = db.transaction('identity', 'readwrite');
      const done = completed(transaction);
      const store = transaction.objectStore('identity');
      let saved;
      const read = store.get('active');
      read.onsuccess = () => {
        saved = read.result || candidate;
        if (!read.result) store.add(candidate, 'active');
      };
      await done;
      return identity();
    },
    async saveContact(contact, expectedIdentityId) {
      const owner = await identity();
      if (owner?.id !== expectedIdentityId) {
        throw new Error('Your local keys changed in another tab. Reload this page.');
      }
      const encrypted = await sealContact(contact, owner);
      const transaction = db.transaction(['identity', 'contacts'], 'readwrite');
      const done = completed(transaction);
      let problem;
      const check = transaction.objectStore('identity').get('active');
      check.onsuccess = () => {
        if (check.result?.id !== expectedIdentityId) {
          problem = 'Your local keys changed in another tab. Reload this page.';
          transaction.abort();
          return;
        }
        const store = transaction.objectStore('contacts');
        const list = store.getAll();
        list.onsuccess = () => {
          if (
            !list.result.some((item) => item.id === contact.id) &&
            list.result.length >= MAX_CONTACTS
          ) {
            problem =
              'This browser stores up to 20 contacts. Remove a contact before adding another.';
            transaction.abort();
            return;
          }
          store.put(encrypted);
        };
      };
      try {
        await done;
      } catch (error) {
        throw new Error(problem || error.message);
      }
    },
    async addMessage(message, expectedIdentityId) {
      const transaction = db.transaction(['identity', 'contacts', 'messages'], 'readwrite');
      const done = completed(transaction);
      let problem,
        duplicate = false;
      const check = transaction.objectStore('identity').get('active');
      check.onsuccess = () => {
        if (check.result?.id !== expectedIdentityId) {
          problem = 'Your keys changed in another tab. Reload before continuing.';
          transaction.abort();
          return;
        }
        const contact = transaction.objectStore('contacts').get(message.contactId);
        contact.onsuccess = () => {
          if (!contact.result) {
            problem = 'This contact was removed in another tab. Reload before continuing.';
            transaction.abort();
            return;
          }
          const store = transaction.objectStore('messages');
          const existing = store.get(message.id);
          existing.onsuccess = () => {
            if (existing.result) {
              duplicate = true;
              return;
            }
            const count = store.index('contactId').count(message.contactId);
            count.onsuccess = () => {
              if (count.result >= MAX_MESSAGES) {
                problem =
                  'This conversation has reached 300 messages. Clear its history to make room; keys will be kept.';
                transaction.abort();
                return;
              }
              store.add(message);
            };
          };
        };
      };
      try {
        await done;
      } catch (error) {
        throw new Error(problem || error.message);
      }
      return !duplicate;
    },
    async clearConversation(contactId, removeContact = false) {
      const transaction = db.transaction(['messages', 'contacts'], 'readwrite');
      const done = completed(transaction);
      const cursor = transaction
        .objectStore('messages')
        .index('contactId')
        .openKeyCursor(IDBKeyRange.only(contactId));
      cursor.onsuccess = () => {
        const current = cursor.result;
        if (current) {
          transaction.objectStore('messages').delete(current.primaryKey);
          current.continue();
        }
      };
      if (removeContact) transaction.objectStore('contacts').delete(contactId);
      await done;
    },
    async erase() {
      const transaction = db.transaction(['identity', 'contacts', 'messages'], 'readwrite');
      const done = completed(transaction);
      for (const name of ['identity', 'contacts', 'messages'])
        transaction.objectStore(name).clear();
      await done;
    },
    close() {
      db.close();
    },
  };
}
