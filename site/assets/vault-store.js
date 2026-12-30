import {
  identityFromSecret,
  vaultDataKey,
  wrapSecret,
  unwrapSecret,
  openVaultPayload,
  sealVaultPayload,
  validatePayload,
  validateBackupRecord,
  VAULT_ERROR,
  wrapDeviceSecret,
  unwrapDeviceSecret,
  validateLocalRecord,
  recoveryWords,
} from './vault-crypto.js';

const DB_NAME = `sealed-sms-vault-v1:${new URL('../', import.meta.url).pathname}`;
const CHANGED = 'Local data changed in another tab. Reload before continuing.';
const LOCKED = 'Unlock your private space first.';
const requestResult = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(new Error('Storage is unavailable. Check your browser permissions.'));
  });

export async function openVaultStore(databaseName = DB_NAME) {
  const request = indexedDB.open(databaseName, 1);
  request.onupgradeneeded = () => request.result.createObjectStore('vault');
  const db = await requestResult(request);
  db.onversionchange = () => {
    lock();
    db.close();
  };
  let session = null,
    generation = 0,
    queue = Promise.resolve();
  const read = () => requestResult(db.transaction('vault').objectStore('vault').get('active'));
  let passwordProtected = (await read())?.format === 'sealed-vault';

  function lock() {
    generation++;
    session = null;
  }
  function requireSession() {
    if (!session) throw new Error(LOCKED);
    return session;
  }
  function write(record, expectedRevision, epoch) {
    if (epoch !== generation) throw new Error(LOCKED);
    return new Promise((resolve, reject) => {
      const tx = db.transaction('vault', 'readwrite');
      const store = tx.objectStore('vault');
      const request = store.get('active');
      let conflict = false;
      request.onsuccess = () => {
        if (epoch !== generation || (request.result?.revision ?? null) !== expectedRevision) {
          conflict = true;
          tx.abort();
          return;
        }
        if (record) store.put(record, 'active');
        else store.delete('active');
      };
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () =>
        reject(
          new Error(conflict ? CHANGED : 'Storage is unavailable. Check your browser permissions.'),
        );
    });
  }
  async function latest() {
    const active = requireSession();
    const record = await read();
    if (
      !record ||
      record.owner !== active.identity.publicKeyText ||
      JSON.stringify(record.wrapped) !== active.wrapper
    ) {
      passwordProtected = record?.format === 'sealed-vault';
      lock();
      throw new Error(CHANGED);
    }
    const payload = await openVaultPayload(record, active.key);
    if (session !== active) throw new Error(LOCKED);
    return { active, record, payload };
  }
  function mutate(change) {
    const epoch = generation;
    const operation = queue.then(async () => {
      if (epoch !== generation) throw new Error(LOCKED);
      const { active, record, payload } = await latest();
      const result = await change(payload, active.identity);
      await validatePayload(payload, active.identity);
      const updated = {
        ...record,
        revision: record.revision + 1,
        data: await sealVaultPayload(payload, active.key, record.owner),
      };
      await write(updated, record.revision, epoch);
      return result;
    });
    queue = operation.catch(() => {});
    return operation;
  }
  async function establish(secret, password, backup = null) {
    const epoch = generation;
    if (await read())
      throw new Error('A private space already exists. Unlock it before importing a backup.');
    const candidate = secret.slice();
    try {
      const identity = await identityFromSecret(candidate),
        key = await vaultDataKey(candidate);
      if (backup && backup.owner !== identity.publicKeyText) throw new Error(VAULT_ERROR);
      const payload = backup
        ? await openVaultPayload(validateBackupRecord(backup), key)
        : {
            version: 1,
            createdAt: identity.createdAt,
            contacts: [],
            messages: [],
          };
      await validatePayload(payload, identity, true);
      identity.createdAt = payload.createdAt;
      const wrapping =
        password == null
          ? await wrapDeviceSecret(candidate, identity.publicKeyText)
          : {
              wrapped: await wrapSecret(candidate, password, identity.publicKeyText),
            };
      const record = {
        format: password == null ? 'sealed-device-vault' : 'sealed-vault',
        version: 1,
        revision: 1,
        owner: identity.publicKeyText,
        ...wrapping,
        data: await sealVaultPayload(payload, key, identity.publicKeyText),
      };
      await write(record, null, epoch);
      passwordProtected = record.format === 'sealed-vault';
      session = { identity, key, wrapper: JSON.stringify(record.wrapped) };
      return identity;
    } finally {
      candidate?.fill(0);
    }
  }
  return {
    kind: 'vault',
    isPasswordProtected: () => passwordProtected,
    exists: async () => Boolean(await read()),
    isUnlocked: () => Boolean(session),
    lock,
    create: establish,
    async unlock(password) {
      const epoch = generation,
        record = validateLocalRecord(await read());
      const secret =
        record.format === 'sealed-device-vault'
          ? await unwrapDeviceSecret(record)
          : await unwrapSecret(record, password);
      try {
        const identity = await identityFromSecret(secret),
          key = await vaultDataKey(secret);
        const payload = await openVaultPayload(record, key);
        await validatePayload(payload, identity);
        identity.createdAt = payload.createdAt;
        if (epoch !== generation) throw new Error(LOCKED);
        passwordProtected = record.format === 'sealed-vault';
        session = { identity, key, wrapper: JSON.stringify(record.wrapped) };
        return identity;
      } finally {
        secret?.fill(0);
      }
    },
    async recover(secret, newPassword) {
      const epoch = generation,
        record = validateLocalRecord(await read());
      const candidate = secret.slice();
      try {
        const identity = await identityFromSecret(candidate),
          key = await vaultDataKey(candidate);
        if (identity.publicKeyText !== record.owner) throw new Error(VAULT_ERROR);
        const payload = await openVaultPayload(record, key);
        await validatePayload(payload, identity);
        const { deviceKey, ...portable } = record;
        const updated = {
          ...portable,
          format: 'sealed-vault',
          revision: record.revision + 1,
          wrapped: await wrapSecret(candidate, newPassword, record.owner),
        };
        await write(updated, record.revision, epoch);
        lock();
        identity.createdAt = payload.createdAt;
        passwordProtected = true;
        session = { identity, key, wrapper: JSON.stringify(updated.wrapped) };
        return identity;
      } finally {
        candidate?.fill(0);
      }
    },
    async changePassword(current, next) {
      const epoch = generation;
      const { record } = await latest();
      const secret =
        record.format === 'sealed-device-vault'
          ? await unwrapDeviceSecret(record)
          : await unwrapSecret(record, current);
      try {
        const { deviceKey, ...portable } = record;
        const updated = {
          ...portable,
          format: 'sealed-vault',
          revision: record.revision + 1,
          wrapped: await wrapSecret(secret, next, record.owner),
        };
        await write(updated, record.revision, epoch);
        passwordProtected = true;
        if (session) session.wrapper = JSON.stringify(updated.wrapped);
      } finally {
        secret.fill(0);
      }
    },
    async identity() {
      return session ? (await latest()).active.identity : null;
    },
    async contacts() {
      return (await latest()).payload.contacts;
    },
    async messages(contactId) {
      return (await latest()).payload.messages.filter((message) => message.contactId === contactId);
    },
    async saveContact(contact, expectedId) {
      return mutate((payload, identity) => {
        if (identity.id !== expectedId) throw new Error(CHANGED);
        const index = payload.contacts.findIndex((item) => item.id === contact.id);
        if (index < 0 && payload.contacts.length >= 20)
          throw new Error(
            'The local limit is 20 contacts and 300 messages per conversation. Remove old data to make room.',
          );
        if (index < 0) payload.contacts.push(contact);
        else payload.contacts[index] = contact;
      });
    },
    async addMessage(message, expectedId) {
      return mutate((payload, identity) => {
        if (
          identity.id !== expectedId ||
          !payload.contacts.some((contact) => contact.id === message.contactId)
        )
          throw new Error(CHANGED);
        if (payload.messages.some((item) => item.id === message.id)) return false;
        if (payload.messages.filter((item) => item.contactId === message.contactId).length >= 300)
          throw new Error(
            'The local limit is 20 contacts and 300 messages per conversation. Remove old data to make room.',
          );
        payload.messages.push(message);
        return true;
      });
    },
    async clearConversation(contactId, removeContact = false) {
      return mutate((payload) => {
        payload.messages = payload.messages.filter((message) => message.contactId !== contactId);
        if (removeContact)
          payload.contacts = payload.contacts.filter((contact) => contact.id !== contactId);
      });
    },
    async recoveryPhrase(password) {
      const { record } = await latest();
      const secret =
        record.format === 'sealed-device-vault'
          ? await unwrapDeviceSecret(record)
          : await unwrapSecret(record, password);
      try {
        return recoveryWords(secret);
      } finally {
        secret.fill(0);
      }
    },
    async exportBackup(password) {
      const { record } = await latest();
      if (record.format === 'sealed-vault') return JSON.stringify(record);
      const secret = await unwrapDeviceSecret(record);
      try {
        const { deviceKey, ...portable } = record;
        return JSON.stringify({
          ...portable,
          format: 'sealed-vault',
          wrapped: await wrapSecret(secret, password, record.owner),
        });
      } finally {
        secret.fill(0);
      }
    },
    async importBackup(backup) {
      validateBackupRecord(backup);
      return mutate(async (payload, identity) => {
        if (backup.owner !== identity.publicKeyText)
          throw new Error(
            'This backup belongs to a different identity. Use a separate browser profile to restore it.',
          );
        const imported = await openVaultPayload(backup, requireSession().key);
        await validatePayload(imported, identity, true);
        const contacts = new Map(payload.contacts.map((contact) => [contact.id, contact]));
        for (const contact of imported.contacts)
          if (!contacts.has(contact.id)) contacts.set(contact.id, contact);
        const messages = new Map(payload.messages.map((message) => [message.id, message]));
        for (const message of imported.messages)
          if (!messages.has(message.id)) messages.set(message.id, message);
        payload.contacts = [...contacts.values()];
        payload.messages = [...messages.values()];
      });
    },
    async erase() {
      const epoch = generation,
        { record } = await latest();
      await write(null, record.revision, epoch);
      lock();
    },
    close() {
      lock();
      db.close();
    },
  };
}
