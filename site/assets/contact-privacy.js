const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export async function generateContactStorageKey() {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

function associatedData(identityId, contactId) {
  return encoder.encode(`sealed-sms/contact/v1\0${identityId}\0${contactId}`);
}

export async function sealContact(contact, identity) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = encoder.encode(JSON.stringify(contact));
  try {
    const ciphertext = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: associatedData(identity.id, contact.id),
        tagLength: 128,
      },
      identity.contactStorageKey,
      plaintext,
    );
    return { id: contact.id, sealed: { version: 1, iv, ciphertext } };
  } finally {
    plaintext.fill(0);
  }
}

export async function openContact(record, identity) {
  if (!record.sealed) {
    return record;
  }
  let plaintext;
  try {
    if (record.sealed.version !== 1) {
      throw new Error('Unsupported contact record');
    }
    plaintext = new Uint8Array(
      await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: record.sealed.iv,
          additionalData: associatedData(identity.id, record.id),
          tagLength: 128,
        },
        identity.contactStorageKey,
        record.sealed.ciphertext,
      ),
    );
    const contact = JSON.parse(decoder.decode(plaintext));
    if (
      contact.id !== record.id ||
      typeof contact.name !== 'string' ||
      typeof contact.publicKeyText !== 'string'
    ) {
      throw new Error('Invalid contact record');
    }
    return contact;
  } catch {
    throw new Error(
      'This saved contact could not be opened. Your stored data has not been changed.',
    );
  } finally {
    plaintext?.fill(0);
  }
}
