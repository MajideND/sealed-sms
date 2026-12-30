import {
  parsePublicKey,
  fingerprintText,
  verificationCode,
  encryptMessage,
  decryptMessage,
  decodeMessage,
  messageProfile,
  ENCRYPTION_PROFILES,
  supportedProfiles,
  smsEstimate,
  MAX_MESSAGE_BYTES,
} from './sms-crypto.js';
import {
  smsPlatform,
  normalizePhone,
  encryptedShareText,
  outgoingSmsDraft,
} from './sms-sharing.js';
import { openWorkspaceStore } from './workspace-store.js';
import { setupVault } from './vault-controller.js';
import { setupPwa } from './pwa-controller.js';
import { setupEmojiPicker } from './emoji-picker.js';
import { QrCode } from './qrcodegen-1.8.0.js';
import {
  DEFAULT_PREFERENCES,
  SETTINGS_KEY,
  readPreferences,
  savePreferences,
} from './sms-preferences.js';
import { setupQrScanner } from './qr-controller.js';
import { initializeLanguage, setLanguage, getLanguage, t, number, errorText } from './i18n.js';

initializeLanguage();

const $ = (id) => document.getElementById(id);
const phone = matchMedia('(max-width: 760px)');
const platform = smsPlatform();
const state = {
  store: null,
  identity: null,
  contacts: [],
  active: null,
  outbox: null,
  render: 0,
  busy: false,
};
let preferences;
try {
  preferences = readPreferences(localStorage);
} catch {
  preferences = { ...DEFAULT_PREFERENCES };
}
const channel =
  typeof BroadcastChannel === 'function'
    ? new BroadcastChannel(
        `sealed-sms-local-changes-v1:${new URL('../', import.meta.url).pathname}`,
      )
    : null;
const announceChange = (message = 'changed') => channel?.postMessage(message);
const node = (tag, className = '', text = '') => {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
};
const statusTimers = new Map();
function report(message, error = false, target = 'sms-status') {
  const element = $(target);
  element.textContent = t(message);
  element.dataset.message = message;
  element.dataset.state = error ? 'error' : 'ok';
  if (target === 'sms-status' || target === 'chat-status') {
    clearTimeout(statusTimers.get(target));
    statusTimers.delete(target);
    if (state.identity && message && !error) {
      statusTimers.set(
        target,
        setTimeout(() => report('', false, target), 5500),
      );
    }
  }
}
function openDialog(id) {
  if (!$(id).open) $(id).showModal();
}
function resetWorkspace() {
  showThread(false);
  state.identity = null;
  state.contacts = [];
  state.active = null;
  state.outbox = null;
  state.render++;
  $('chat-log').replaceChildren();
  $('contact-list').replaceChildren();
  $('contact-title').textContent = '';
  $('contact-avatar').textContent = '';
  $('rename-input').value = '';
  $('rename-phone').value = '';
  $('plain-message').value = '';
  $('received-message').value = '';
  $('encrypted-output').value = '';
  $('my-public-key').value = '';
  $('active-chat').hidden = true;
  $('empty-chat').hidden = false;
  $('outbox').close();
  document.body.classList.remove('has-identity', 'privacy-curtain');
  arrangeChat();
  $('identity-panel').hidden = true;
  $('sidebar-intro').hidden = false;
  $('hide-workspace').hidden = true;
  $('contact-form').reset();
  $('verify-own-key').value = '';
  $('verify-peer-key').value = '';
  $('verification-code').textContent = '';
  $('welcome-panel').hidden = false;
  $('sms-workspace').hidden = true;
  $('contact-search').value = '';
  $('no-contact-matches').hidden = true;
  $('create-keys').disabled = false;
  document.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close());
}
async function clipboard(text, button, statusTarget = 'sms-status', field = null) {
  const label = button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = t('Copied ✓');
    report('Copied to clipboard.', false, statusTarget);
  } catch {
    field?.focus();
    field?.select();
    report('Use your device’s Copy action on the selected text.', false, statusTarget);
  }
  setTimeout(() => {
    button.textContent = button.dataset.i18n ? t(button.dataset.i18n) : label;
  }, 1800);
}
function showTheme() {
  const preference = $('sms-theme').value;
  document.documentElement.dataset.theme =
    preference === 'system'
      ? matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : preference;
}
try {
  const stored = localStorage.getItem(`${SETTINGS_KEY}:theme`);
  if (['system', 'light', 'dark'].includes(stored)) $('sms-theme').value = stored;
} catch {}
showTheme();
$('sms-theme').addEventListener('change', () => {
  try {
    localStorage.setItem(`${SETTINGS_KEY}:theme`, $('sms-theme').value);
  } catch {}
  showTheme();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', showTheme);
document
  .querySelectorAll('[data-close-dialog]')
  .forEach((button) => button.addEventListener('click', () => button.closest('dialog').close()));

function applyPreferences() {
  document.body.classList.toggle('compact-chat', preferences.compactChat);
  $('composer-algorithm').textContent = t('{algorithm} · on your device', {
    algorithm: ENCRYPTION_PROFILES[preferences.algorithm].label,
  });
  $('compose-shortcut').textContent = t(
    preferences.enterToEncrypt
      ? 'Enter to encrypt · Shift + Enter for a line'
      : 'Ctrl / ⌘ + Enter to encrypt',
  );
}
function fillSettings() {
  $('setting-algorithm').value = preferences.algorithm;
  $('setting-format').value = preferences.format;
  $('setting-timestamps').checked = preferences.showTimestamps;
  $('setting-compact').checked = preferences.compactChat;
  $('setting-enter').checked = preferences.enterToEncrypt;
  $('setting-hide').checked = state.store?.kind === 'vault' || preferences.hideOnLeave;
  $('setting-hide').disabled = state.store?.kind === 'vault';
  $('setting-verified').checked = preferences.requireVerified;
}
function openSettings() {
  fillSettings();
  report('', false, 'settings-status');
  vaultController.openSettings();
}
$('open-settings').addEventListener('click', openSettings);
$('settings-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    preferences = savePreferences(localStorage, {
      algorithm: $('setting-algorithm').value,
      format: $('setting-format').value,
      showTimestamps: $('setting-timestamps').checked,
      compactChat: $('setting-compact').checked,
      enterToEncrypt: $('setting-enter').checked,
      requireVerified: $('setting-verified').checked,
      hideOnLeave: $('setting-hide').checked,
    });
    applyPreferences();
    await renderConversation();
    $('settings-dialog').close();
    report('Settings saved.');
  } catch {
    report('Storage is unavailable. Check your browser permissions.', true, 'settings-status');
  }
});
$('reset-settings').addEventListener('click', () => {
  const saved = preferences;
  preferences = { ...DEFAULT_PREFERENCES };
  fillSettings();
  preferences = saved;
  report('Defaults selected. Save to apply.', false, 'settings-status');
});
window.addEventListener('storage', (event) => {
  if (event.key === SETTINGS_KEY) {
    preferences = readPreferences(localStorage);
    applyPreferences();
    renderConversation().catch((error) => report(errorText(error), true));
  }
});
applyPreferences();

async function initialize() {
  try {
    if (!isSecureContext || !crypto?.subtle)
      throw new Error(
        'Open this tool over HTTPS in a current browser. No keys can be created without Web Crypto.',
      );
    const supported = await supportedProfiles();
    for (const option of $('setting-algorithm').options) {
      option.disabled = !supported.includes(option.value);
    }
    if (!supported.includes(preferences.algorithm)) {
      preferences.algorithm = 'aes-256-gcm';
      applyPreferences();
    }
    state.store = await openWorkspaceStore();
    $('open-erase').disabled = false;
    state.identity = await state.store.identity();
    if (!state.identity) {
      resetWorkspace();
      report('');
      await vaultController.startup();
      return;
    }
    if (
      state.identity.privateKey?.type !== 'private' ||
      state.identity.privateKey?.extractable !== false
    )
      throw new Error(
        'The saved private key cannot be opened in this browser. Your existing data has not been changed.',
      );
    await activateIdentity();
    report('');
  } catch (error) {
    report(errorText(error), true);
  }
}
async function activateIdentity() {
  const publicKey = await parsePublicKey(state.identity.publicKeyText);
  $('identity-short').textContent = fingerprintText(publicKey.fingerprint)
    .split(' ')
    .slice(0, 2)
    .join(' ');
  $('welcome-panel').hidden = true;
  $('sms-workspace').hidden = false;
  document.body.classList.add('has-identity');
  arrangeChat();
  $('identity-panel').hidden = false;
  $('sidebar-intro').hidden = true;
  $('hide-workspace').hidden = false;
  await refreshContacts();
  if (!phone.matches && !state.active && state.contacts.length)
    await chooseContact(state.contacts[0].id);
}
async function refreshContacts() {
  state.contacts = (await state.store.contacts()).sort((a, b) => a.name.localeCompare(b.name));
  const list = $('contact-list');
  list.replaceChildren();
  for (const contact of state.contacts) {
    const button = node('button', 'contact-row');
    button.type = 'button';
    button.dataset.contact = contact.id;
    button.setAttribute('aria-pressed', String(state.active?.id === contact.id));
    const avatar = node(
      'span',
      'contact-avatar',
      Array.from(contact.name)[0]?.toUpperCase() || '•',
    );
    avatar.setAttribute('aria-hidden', 'true');
    avatar.dataset.tone = String(contact.id.charCodeAt(0) % 6);
    const text = node('span', 'contact-row-text');
    const name = node('strong', '', contact.name);
    name.dir = 'auto';
    text.append(
      name,
      node('small', '', t(contact.verifiedAt ? 'Code compared' : 'Not verified yet')),
    );
    button.append(avatar, text);
    button.addEventListener('click', () => {
      if (state.active?.id === contact.id && phone.matches) {
        showThread(true);
        $('chat-log').scrollTop = $('chat-log').scrollHeight;
        return;
      }
      chooseContact(contact.id).catch((error) => report(errorText(error), true));
    });
    list.append(button);
  }
  $('no-contacts').hidden = state.contacts.length > 0;
  filterContacts();
}
async function chooseContact(id) {
  state.active = state.contacts.find((contact) => contact.id === id) || null;
  state.outbox = null;
  $('outbox').close();
  $('encrypted-output').value = '';
  $('plain-message').value = '';
  $('received-message').value = '';
  updateMessageSize();
  report('', false, 'chat-status');
  $('active-chat').hidden = !state.active;
  showThread(Boolean(state.active));
  $('empty-chat').hidden = Boolean(state.active);
  if (!state.active) {
    state.render++;
    $('chat-log').replaceChildren();
    return;
  }
  refreshContactHeader();
  document
    .querySelectorAll('.contact-row')
    .forEach((button) =>
      button.setAttribute('aria-pressed', String(button.dataset.contact === id)),
    );
  setComposer('compose');
  setSidebar(false);
  await renderConversation();
}
function refreshContactHeader() {
  if (!state.active) return;
  const canText = Boolean(platform && state.active.phone);
  $('seal-only').hidden = !canText;
  const action = canText ? 'Encrypt and open SMS draft' : 'Seal message';
  const send = $('encrypt-message');
  send.dataset.i18nAriaLabel = action;
  send.dataset.i18nTitle = action;
  send.setAttribute('aria-label', t(action));
  send.title = t(action);
  $('contact-title').textContent = state.active.name;
  $('contact-title').dir = 'auto';
  $('contact-avatar').textContent = Array.from(state.active.name)[0]?.toUpperCase() || '•';
  $('contact-avatar').dataset.tone = String(state.active.id.charCodeAt(0) % 6);
  $('verify-contact').textContent = t(
    state.active.verifiedAt ? '✓ Verification code compared' : '◇ Compare verification code',
  );
  $('verify-contact').dataset.verified = state.active.verifiedAt ? 'true' : 'false';
}
async function renderConversation() {
  const contact = state.active,
    identity = state.identity,
    version = ++state.render;
  if (!contact || !identity) return;
  const records = (await state.store.messages(contact.id)).sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  const messages = await Promise.all(
    records.map(async (record) => {
      try {
        return {
          record,
          decrypted: await decryptMessage(identity, contact.publicKeyText, record.envelope),
        };
      } catch {
        return { record, error: true };
      }
    }),
  );
  if (version !== state.render || state.active?.id !== contact.id) return;
  const log = $('chat-log');
  log.replaceChildren();
  $('chat-count').textContent = t('{count} / {limit} messages', {
    count: number(records.length),
    limit: number(300),
  });
  if (!records.length) {
    const empty = node('div', 'chat-empty');
    empty.append(
      node('span', '', '↔'),
      node('h3', '', t('Your conversation starts here.')),
      node(
        'p',
        '',
        t(
          'Write a message to encrypt, or paste one they sent you. Nothing is delivered automatically.',
        ),
      ),
    );
    log.append(empty);
  }
  let lastDate = '';
  for (const { record, decrypted, error } of messages) {
    const date = new Date(record.createdAt);
    const day = date.toLocaleDateString(getLanguage(), { dateStyle: 'medium' });
    if (preferences.showTimestamps && day !== lastDate) {
      log.append(node('time', 'chat-day', day));
      lastDate = day;
    }
    const bubble = node(
      'article',
      `message-bubble ${error ? 'message-error' : decrypted.direction}`,
    );
    if (error) {
      bubble.append(
        node('p', '', t('This stored message could not be opened with the current keys.')),
      );
      log.append(bubble);
      continue;
    }
    const content = node('p', 'message-text', decrypted.text);
    content.dir = 'auto';
    const footer = node('div', 'message-meta');
    const time = new Date(record.createdAt).toLocaleString(getLanguage(), {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    footer.append(
      node(
        'span',
        '',
        `${t(decrypted.direction === 'outgoing' ? 'Created here' : 'Added here')}${preferences.showTimestamps ? ` · ${time}` : ''}`,
      ),
    );
    if (preferences.showTimestamps) {
      footer.append(
        node(
          'time',
          'chat-time',
          date.toLocaleTimeString(getLanguage(), { hour: '2-digit', minute: '2-digit' }),
        ),
      );
    }
    const share = node('button', 'text-button');
    share.append(node('span', '', t('View encrypted text')));
    share.append($('seal-only').querySelector('svg').cloneNode(true));
    share.title = t('View encrypted text');
    share.setAttribute('aria-label', t('View encrypted text'));
    share.type = 'button';
    share.addEventListener('click', () =>
      showOutbox(record.envelope, contact.id, decrypted.direction),
    );
    footer.append(share);
    bubble.append(content, footer);
    log.append(bubble);
  }
  log.scrollTop = log.scrollHeight;
}
function setComposer(mode) {
  emojiPicker.close();
  for (const key of ['compose', 'receive']) {
    const selected = key === mode;
    $(`${key}-panel`).hidden = !selected;
    $(`${key}-tab`).setAttribute('aria-selected', String(selected));
    $(`${key}-tab`).tabIndex = selected ? 0 : -1;
  }
  if (mode === 'compose') resizeComposer();
}
for (const mode of ['compose', 'receive']) {
  $(`${mode}-tab`).addEventListener('click', () => setComposer(mode));
  $(`${mode}-tab`).addEventListener('keydown', (event) => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next =
        event.key === 'Home'
          ? 'compose'
          : event.key === 'End'
            ? 'receive'
            : mode === 'compose'
              ? 'receive'
              : 'compose';
      setComposer(next);
      $(`${next}-tab`).focus();
    }
  });
}
function updateMessageSize() {
  const bytes = new TextEncoder().encode($('plain-message').value).length;
  $('message-size').textContent = t('{count} / {limit} UTF-8 bytes', {
    count: number(bytes),
    limit: number(MAX_MESSAGE_BYTES),
  });
  $('message-size').dataset.over = String(bytes > MAX_MESSAGE_BYTES);
  $('message-size').classList.toggle('near-limit', bytes >= MAX_MESSAGE_BYTES - 256);
  resizeComposer();
}
function resizeComposer() {
  const field = $('plain-message');
  if (!field.clientWidth) return;
  field.style.height = 'auto';
  field.style.height = field.scrollHeight + 'px';
}
$('plain-message').addEventListener('input', updateMessageSize);
$('plain-message').addEventListener('keydown', (event) => {
  if (
    event.key === 'Enter' &&
    !event.isComposing &&
    !event.shiftKey &&
    !event.altKey &&
    (event.ctrlKey || event.metaKey || preferences.enterToEncrypt)
  ) {
    event.preventDefault();
    $('compose-panel').requestSubmit($('encrypt-message'));
  }
});

$('create-keys').addEventListener('click', () => {
  if (!state.busy && state.store) vaultController.create();
});
async function showPublicKey() {
  if (!state.identity) return;
  const publicKey = await parsePublicKey(state.identity.publicKeyText);
  $('my-public-key').value = publicKey.text;
  $('own-fingerprint').textContent = fingerprintText(publicKey.fingerprint);
  report('', false, 'key-status');
  const qr = QrCode.encodeText(publicKey.text, QrCode.Ecc.MEDIUM),
    canvas = $('public-key-qr');
  const border = 4,
    scale = 8;
  canvas.width = canvas.height = (qr.size + border * 2) * scale;
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#101820';
  for (let y = 0; y < qr.size; y++)
    for (let x = 0; x < qr.size; x++)
      if (qr.getModule(x, y))
        context.fillRect((x + border) * scale, (y + border) * scale, scale, scale);
  openDialog('key-dialog');
}
for (const button of [$('show-my-key'), $('mobile-key')]) {
  button.addEventListener('click', () =>
    showPublicKey().catch((error) => report(errorText(error), true)),
  );
}
$('copy-public-key').addEventListener('click', (event) =>
  clipboard($('my-public-key').value, event.currentTarget, 'key-status', $('my-public-key')),
);
$('download-qr').addEventListener('click', () => {
  $('public-key-qr').toBlob((blob) => {
    if (!blob) return report('Could not save QR. Copy the public key instead.', true, 'key-status');
    const url = URL.createObjectURL(blob),
      link = node('a');
    link.href = url;
    link.download = 'my-public-key-qr.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
});
function newContact() {
  if (!state.identity) return;
  stopQrCamera();
  $('contact-form').reset();
  $('contact-qr-file').value = '';
  report('', false, 'qr-status');
  report('', false, 'contact-status');
  openDialog('contact-dialog');
}
$('new-contact').addEventListener('click', newContact);
$('empty-add-contact').addEventListener('click', newContact);
$('contact-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (state.busy || !state.identity || !event.currentTarget.reportValidity()) return;
  state.busy = true;
  const button = event.currentTarget.querySelector('button[type=submit]');
  button.disabled = true;
  try {
    const key = await parsePublicKey($('contact-public-key').value);
    if (key.id === state.identity.id)
      throw new Error('That is your own public key. Ask the other person to share theirs.');
    const existing = state.contacts.find((contact) => contact.id === key.id);
    const name =
      $('contact-name').value.trim().slice(0, 60) ||
      existing?.name ||
      t('Contact {count}', { count: number(state.contacts.length + 1) });
    const phone = normalizePhone($('contact-phone').value) || existing?.phone || '';
    const contact = {
      id: key.id,
      name,
      phone,
      publicKeyText: key.text,
      createdAt: existing?.createdAt || new Date().toISOString(),
      verifiedAt: existing?.verifiedAt || null,
    };
    await state.store.saveContact(contact, state.identity.id);
    await refreshContacts();
    await chooseContact(key.id);
    $('contact-dialog').close();
    announceChange();
    report(
      existing ? 'Opened the existing contact.' : 'Contact saved. Compare your verification codes.',
    );
  } catch (error) {
    report(errorText(error), true, 'contact-status');
  } finally {
    state.busy = false;
    button.disabled = false;
  }
});
async function showVerification() {
  if (!state.active || !state.identity) return;
  const contact = state.active,
    identity = state.identity;
  $('verification-code').textContent = await verificationCode(
    identity.publicKeyText,
    contact.publicKeyText,
  );
  $('verify-own-key').value = identity.publicKeyText;
  $('verify-peer-key').value = contact.publicKeyText;
  $('verified-checkbox').checked = false;
  $('save-verification').disabled = true;
  report(contact.verifiedAt ? 'You already compared this key pair.' : '', false, 'verify-status');
  $('verify-dialog').dataset.contact = contact.id;
  openDialog('verify-dialog');
}
$('verify-contact').addEventListener('click', () =>
  showVerification().catch((error) => report(errorText(error), true)),
);
$('show-contact-key').addEventListener('click', () => {
  document.querySelector('.chat-menu').open = false;
  showVerification().catch((error) => report(errorText(error), true));
});
$('verified-checkbox').addEventListener('change', () => {
  $('save-verification').disabled = !$('verified-checkbox').checked;
});
$('copy-verification').addEventListener('click', (event) =>
  clipboard($('verification-code').textContent, event.currentTarget, 'verify-status'),
);
$('save-verification').addEventListener('click', async () => {
  if (!$('verified-checkbox').checked || state.active?.id !== $('verify-dialog').dataset.contact)
    return;
  try {
    const contact = { ...state.active, verifiedAt: new Date().toISOString() };
    await state.store.saveContact(contact, state.identity.id);
    state.active = contact;
    await refreshContacts();
    $('verify-contact').textContent = t('✓ Verification code compared');
    $('verify-contact').dataset.verified = 'true';
    $('verify-dialog').close();
    announceChange();
    report('Verification saved.');
  } catch (error) {
    report(errorText(error), true, 'verify-status');
  }
});
$('compose-panel').addEventListener('submit', async (event) => {
  event.preventDefault();
  emojiPicker.close();
  if (state.busy || !state.active || !event.currentTarget.reportValidity()) return;
  const contact = state.active,
    identity = state.identity,
    text = $('plain-message').value;
  const openDraft = event.submitter === $('encrypt-message') && Boolean(platform && contact.phone);
  if (preferences.requireVerified && !contact.verifiedAt) {
    report('Verify this contact before encrypting, as required in Settings.', true, 'chat-status');
    return;
  }
  state.busy = true;
  $('encrypt-message').disabled = true;
  $('seal-only').disabled = true;
  report('Encrypting on this device…', false, 'chat-status');
  try {
    const packet = await encryptMessage(
      identity,
      contact.publicKeyText,
      text,
      preferences.algorithm,
    );
    await state.store.addMessage(
      {
        id: packet.id,
        contactId: contact.id,
        envelope: packet.compact,
        createdAt: new Date().toISOString(),
      },
      identity.id,
    );
    if (
      state.active?.id === contact.id &&
      state.identity === identity &&
      !document.hidden &&
      !$('curtain-dialog').open
    ) {
      if ($('plain-message').value === text) $('plain-message').value = '';
      updateMessageSize();
      showOutbox(packet.compact, contact.id);
      if (
        openDraft &&
        state.active.phone === contact.phone &&
        !$('open-sms').hidden &&
        document.body.classList.contains('thread-open')
      ) {
        report('', false, 'chat-status');
        $('open-sms').click();
      } else {
        report('Encrypted and saved locally. Copy and send it yourself.', false, 'chat-status');
      }
      await renderConversation();
    }
    announceChange();
  } catch (error) {
    report(errorText(error), true, 'chat-status');
  } finally {
    state.busy = false;
    $('encrypt-message').disabled = false;
    $('seal-only').disabled = false;
    if (document.hidden && (preferences.hideOnLeave || state.store?.kind === 'vault'))
      hideWorkspace();
  }
});
$('receive-panel').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (state.busy || !state.active || !event.currentTarget.reportValidity()) return;
  const contact = state.active,
    identity = state.identity,
    input = $('received-message').value;
  state.busy = true;
  $('decrypt-message').disabled = true;
  report('Opening on this device…', false, 'chat-status');
  try {
    const message = await decryptMessage(identity, contact.publicKeyText, input);
    if (message.direction !== 'incoming')
      throw new Error(
        'This is a message you created for this contact. Paste a message they created for you.',
      );
    const added = await state.store.addMessage(
      {
        id: message.id,
        contactId: contact.id,
        envelope: message.compact,
        createdAt: new Date().toISOString(),
      },
      identity.id,
    );
    if (state.active?.id === contact.id) {
      if ($('received-message').value === input) $('received-message').value = '';
      await renderConversation();
      report(
        added ? 'Message opened and saved locally.' : 'This message is already in your chat.',
        false,
        'chat-status',
      );
    }
    announceChange();
  } catch (error) {
    report(errorText(error), true, 'chat-status');
  } finally {
    state.busy = false;
    $('decrypt-message').disabled = false;
  }
});
function showOutbox(compact, contactId, direction = 'outgoing') {
  if (state.active?.id !== contactId) return;
  state.outbox = { compact, contactId, direction };
  $('share-format').value = preferences.format;
  updateOutboxRecipient();
  $('outbox-algorithm').textContent = messageProfile(decodeMessage(compact)).label;
  report('', false, 'outbox-status');
  updateOutbox();
  openDialog('outbox');
  $('copy-encrypted').focus();
}
function updateOutbox() {
  if (!state.outbox) return;
  const mode = $('share-format').value,
    text = encryptedShareText(state.outbox.compact, mode);
  $('encrypted-output').value = text;
  $('encrypted-output').dir = mode === 'persian' ? 'rtl' : 'ltr';
  $('encrypted-output').lang = mode === 'persian' ? 'fa' : 'en';
  const estimate = smsEstimate(text, mode);
  $('encoded-size').textContent = t('{count} characters · estimated SMS parts: {parts}', {
    count: number(estimate.characters),
    parts: number(estimate.segments),
  });
  updateSmsLink();
}
$('share-format').addEventListener('change', updateOutbox);
$('copy-encrypted').addEventListener('click', (event) => {
  if (!state.outbox) return;
  clipboard(
    encryptedShareText(state.outbox.compact, $('share-format').value),
    event.currentTarget,
    'outbox-status',
    $('encrypted-output'),
  );
});

function updateSmsLink() {
  const link = $('open-sms');
  link.hidden = true;
  link.removeAttribute('href');
  $('sms-link-help').hidden = true;
  report('', false, 'sms-link-status');
  try {
    const uri = outgoingSmsDraft(state.active, state.outbox, platform);
    if (!uri) return;
    $('sms-link-help').hidden = false;
    link.href = uri;
    link.hidden = false;
    report('If the draft is empty, copy and paste the encrypted text.', false, 'sms-link-status');
  } catch (error) {
    report(errorText(error), true, 'sms-link-status');
  }
}
$('outbox').addEventListener('close', () => {
  if ($('outbox').open) return;
  state.outbox = null;
  $('encrypted-output').value = '';
  $('open-sms').removeAttribute('href');
});
$('request-persistence').addEventListener('click', async () => {
  try {
    const granted = await navigator.storage?.persist?.();
    report(
      granted
        ? 'Storage retention granted. This is not a backup.'
        : 'Storage retention was not granted. Browser cleanup may remove your data.',
      false,
      'settings-status',
    );
  } catch {
    report('Storage retention is unavailable. Your data is unchanged.', true, 'settings-status');
  }
});
let pendingRemoval;
function confirmRemoval(mode) {
  const contact = state.active;
  if (mode !== 'all' && !contact) return;
  pendingRemoval = { mode, contactId: contact?.id };
  $('confirm-title').textContent = t(
    mode === 'all'
      ? 'Erase this local identity?'
      : mode === 'contact'
        ? 'Remove this contact?'
        : 'Clear this conversation?',
  );
  $('confirm-description').textContent = t(
    mode === 'all'
      ? 'Delete your keys, contacts and history permanently. Old messages cannot be recovered. Other people’s copies stay unchanged.'
      : mode === 'contact'
        ? 'Remove {name} and this local history. Your keys and the other person’s copy stay unchanged.'
        : 'Delete this local history only. Keep both keys. The other person’s copy stays unchanged.',
    { name: contact?.name || '' },
  );
  $('confirm-input').value = '';
  $('confirm-action').disabled = true;
  report('', false, 'confirm-status');
  document.querySelector('.chat-menu').open = false;
  openDialog('confirm-dialog');
}
$('open-erase').addEventListener('click', () => {
  $('settings-dialog').close();
  confirmRemoval('all');
});
$('clear-chat').addEventListener('click', () => confirmRemoval('history'));
$('remove-contact').addEventListener('click', () => confirmRemoval('contact'));
$('confirm-input').addEventListener('input', () => {
  $('confirm-action').disabled = $('confirm-input').value !== 'DELETE';
});
$('confirm-action').addEventListener('click', async () => {
  if ($('confirm-input').value !== 'DELETE' || !pendingRemoval || state.busy) return;
  state.busy = true;
  $('confirm-action').disabled = true;
  try {
    const action = pendingRemoval;
    pendingRemoval = null;
    if (action.mode === 'all') {
      await state.store.erase();
      try {
        localStorage.removeItem(SETTINGS_KEY);
      } catch {}
      preferences = { ...DEFAULT_PREFERENCES };
      applyPreferences();
      resetWorkspace();
      report('Local data erased. Create new keys to start again.');
    } else {
      await state.store.clearConversation(action.contactId, action.mode === 'contact');
      $('confirm-dialog').close();
      await refreshContacts();
      const nextContact = phone.matches ? null : state.contacts[0]?.id;
      await chooseContact(action.mode === 'contact' ? nextContact : action.contactId);
      report('Local data removed.');
    }
    announceChange();
  } catch (error) {
    report(errorText(error), true, 'confirm-status');
  } finally {
    state.busy = false;
  }
});
channel?.addEventListener('message', async (event) => {
  if (event.data === 'locked') {
    await vaultController.lock();
    return;
  }
  if (
    !state.store ||
    state.busy ||
    (state.store.kind === 'vault' && !state.store.vault.isUnlocked())
  )
    return;
  try {
    const saved = await state.store.identity();
    if (!saved) {
      resetWorkspace();
      report('Local data was removed in another tab.');
      return;
    }
    if (state.identity?.id !== saved.id) {
      resetWorkspace();
      state.identity = saved;
      await activateIdentity();
      report('Keys changed in another tab.');
      return;
    }
    const activeId = state.active?.id;
    await refreshContacts();
    if (activeId && !state.contacts.some((contact) => contact.id === activeId))
      await chooseContact(phone.matches ? null : state.contacts[0]?.id);
    else if (!activeId && state.contacts.length && !phone.matches)
      await chooseContact(state.contacts[0].id);
    else {
      state.active = state.contacts.find((contact) => contact.id === activeId) || null;
      refreshContactHeader();
      if (state.outbox) {
        updateOutboxRecipient();
        updateSmsLink();
      }
      await renderConversation();
    }
  } catch (error) {
    if (state.store.kind === 'vault' && !state.store.vault.isUnlocked()) {
      resetWorkspace();
      await vaultController.startup();
    }
    report(errorText(error), true);
  }
});

$('open-erase').disabled = true;
const qrController = setupQrScanner({
  $,
  report,
  getIdentity: () => state.identity,
});
function stopQrCamera() {
  qrController.stop();
}

function setSidebar(open) {
  document.body.classList.toggle('sidebar-open', open);
  $('sidebar-backdrop').hidden = !open;
  $('mobile-contacts').setAttribute('aria-expanded', String(open));
  $('sidebar').inert = matchMedia('(max-width: 760px)').matches && !open;
}
function filterContacts() {
  const query = $('contact-search').value.trim().toLocaleLowerCase();
  let visible = 0;
  for (const row of document.querySelectorAll('.contact-row')) {
    const contact = state.contacts.find((item) => item.id === row.dataset.contact);
    row.hidden = !contact?.name.toLocaleLowerCase().includes(query);
    if (!row.hidden) visible++;
  }
  $('no-contact-matches').hidden = !state.contacts.length || visible > 0;
}
$('contact-search').addEventListener('input', filterContacts);
$('mobile-contacts').addEventListener('click', () =>
  setSidebar(!document.body.classList.contains('sidebar-open')),
);
$('sidebar-backdrop').addEventListener('click', () => setSidebar(false));
function showThread(open) {
  document.body.classList.toggle('thread-open', open);
  if (open && !phone.matches) {
    $('chat-menu').before($('topbar-actions'));
  } else {
    $('topbar').append($('topbar-actions'));
  }
  emojiPicker.close();
  document.querySelector('.chat-menu').open = false;
  if (open && phone.matches) {
    $('back-to-chats').focus({ preventScroll: true });
    resizeComposer();
  }
}
function arrangeChat() {
  setSidebar(false);
  $('topbar').append($('topbar-actions'));
  if (phone.matches && state.identity) {
    $('mobile-list').append($('identity-panel'));
    $('sidebar-bottom').before($('language-picker'), $('theme-picker'));
  } else {
    $('sidebar-bottom').before($('identity-panel'));
    $('topbar-actions').append($('language-picker'), $('theme-picker'));
    if (state.active) showThread(true);
  }
  fitChat();
  resizeComposer();
}
phone.addEventListener('change', arrangeChat);
$('back-to-chats').addEventListener('click', () => {
  showThread(false);
  $('contact-list').querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
});
$('focus-chats').addEventListener('click', () => $('contact-search').focus());
$('mobile-settings').addEventListener('click', openSettings);
$('thread-settings').addEventListener('click', () => {
  document.querySelector('.chat-menu').open = false;
  openSettings();
});
$('thread-hide').addEventListener('click', hideWorkspace);
document.addEventListener('click', (event) => {
  if (!event.target.closest('.chat-menu')) document.querySelector('.chat-menu').open = false;
});
function fitChat() {
  const viewport = window.visualViewport;
  if (!phone.matches || !viewport || viewport.scale !== 1) return;
  document.documentElement.style.setProperty('--chat-height', viewport.height + 'px');
  document.documentElement.style.setProperty('--chat-top', viewport.offsetTop + 'px');
}
window.visualViewport?.addEventListener('resize', fitChat);
window.visualViewport?.addEventListener('scroll', fitChat);
if ('ResizeObserver' in window) {
  const log = $('chat-log');
  let atBottom = true;
  log.addEventListener('scroll', () => {
    atBottom = log.scrollHeight - log.clientHeight - log.scrollTop < 36;
  });
  new ResizeObserver(() => {
    if (atBottom) log.scrollTop = log.scrollHeight;
  }).observe(log);
}
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') setSidebar(false);
  if (
    (event.ctrlKey || event.metaKey) &&
    event.key.toLowerCase() === 'k' &&
    !event.altKey &&
    !event.shiftKey &&
    !phone.matches &&
    state.identity &&
    !document.querySelector('dialog[open]')
  ) {
    event.preventDefault();
    $('contact-search').focus();
    $('contact-search').select();
  }
});
$('empty-share-key').addEventListener('click', () =>
  showPublicKey().catch((error) => report(errorText(error), true)),
);
for (const id of ['open-guide', 'welcome-privacy', 'footer-privacy'])
  $(id).addEventListener('click', () => {
    setSidebar(false);
    openDialog('guide-dialog');
  });

function downloadText(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = node('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('download-message').addEventListener('click', () => {
  if (!state.outbox) return;
  downloadText(
    encryptedShareText(state.outbox.compact, $('share-format').value),
    `sealed-message-${$('share-format').value}.txt`,
  );
  report('Encrypted file saved. No plaintext or private key included.', false, 'outbox-status');
});
$('native-share').hidden = typeof navigator.share !== 'function';
$('native-share').addEventListener('click', async () => {
  if (!state.outbox) return;
  try {
    await navigator.share({
      text: encryptedShareText(state.outbox.compact, $('share-format').value),
    });
  } catch (error) {
    if (error.name !== 'AbortError')
      report('Sharing is unavailable. Copy the encrypted message instead.', true, 'outbox-status');
  }
});
$('paste-received').addEventListener('click', async () => {
  try {
    $('received-message').value = await navigator.clipboard.readText();
    $('received-message').focus();
    report('Pasted. Choose Open message.', false, 'chat-status');
  } catch {
    $('received-message').focus();
    report('Paste with your device’s Paste action or Ctrl / ⌘ + V.', false, 'chat-status');
  }
});
$('rename-contact').addEventListener('click', () => {
  if (!state.active) return;
  document.querySelector('.chat-menu').open = false;
  $('rename-dialog').dataset.contact = state.active.id;
  $('rename-input').value = state.active.name;
  $('rename-phone').value = state.active.phone || '';
  report('', false, 'rename-status');
  openDialog('rename-dialog');
});
$('rename-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.active || state.active.id !== $('rename-dialog').dataset.contact || state.busy) return;
  const name = $('rename-input').value.trim();
  if (!name) return report('Enter a name for this contact.', true, 'rename-status');
  try {
    const contact = {
      ...state.active,
      name: name.slice(0, 60),
      phone: normalizePhone($('rename-phone').value),
    };
    await state.store.saveContact(contact, state.identity.id);
    state.active = contact;
    await refreshContacts();
    refreshContactHeader();
    $('rename-dialog').close();
    announceChange();
    report('Contact saved encrypted in this browser.');
  } catch (error) {
    report(errorText(error), true, 'rename-status');
  }
});

function hideWorkspace() {
  if (!state.identity || state.busy || $('curtain-dialog').open) return;
  stopQrCamera();
  emojiPicker.close();
  setSidebar(false);
  state.render++;
  state.outbox = null;
  document.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close());
  $('chat-log').replaceChildren();
  $('plain-message').value = '';
  $('received-message').value = '';
  $('encrypted-output').value = '';
  updateMessageSize();
  document.body.classList.add('privacy-curtain');
  openDialog('curtain-dialog');
}
$('hide-workspace').addEventListener('click', hideWorkspace);
$('resume-workspace').addEventListener('click', () => $('curtain-dialog').close());
$('curtain-dialog').addEventListener('close', () => {
  document.body.classList.remove('privacy-curtain');
  renderConversation().catch((error) => report(errorText(error), true));
});
document.addEventListener('visibilitychange', () => {
  if (
    document.hidden &&
    (preferences.hideOnLeave || (state.store?.kind === 'vault' && state.store.vault.isUnlocked()))
  )
    hideWorkspace();
});

const emojiPicker = setupEmojiPicker({ $, report });
const vaultController = setupVault({
  $,
  getStore: () => state.store,
  resetWorkspace,
  openDialog,
  report,
  announce: announceChange,
  stopCamera: stopQrCamera,
  shareKey: showPublicKey,
  activate: async () => {
    state.identity = await state.store.identity();
    if (state.identity) await activateIdentity();
  },
});
const pwaController = setupPwa({
  $,
  openDialog,
  canUpdate: () =>
    !state.busy &&
    !$('plain-message').value &&
    !$('received-message').value &&
    !$('preference-options').inert &&
    !document.querySelector('dialog[open]:not(#settings-dialog)') &&
    (!$('settings-dialog').open ||
      ($('vault-form-actions').hidden && !$('settings-form').matches('[data-dirty]'))),
});
$('settings-form').addEventListener('input', () =>
  $('settings-form').setAttribute('data-dirty', ''),
);
$('reset-settings').addEventListener('click', () =>
  $('settings-form').setAttribute('data-dirty', ''),
);
$('settings-dialog').addEventListener('close', () =>
  $('settings-form').removeAttribute('data-dirty'),
);

$('search-shortcut').textContent = /Macintosh/.test(navigator.userAgent) ? '⌘ K' : 'Ctrl K';
arrangeChat();
updateMessageSize();
report('Opening on this device…');
initialize();

function updateOutboxRecipient() {
  if (!state.outbox || !state.active) return;
  $('outbox-recipient').textContent = t(
    state.outbox.direction === 'incoming'
      ? 'Encrypted message from {name}. Only the original key pair can open it.'
      : 'For {name}. Send this encrypted text through your messaging app.',
    { name: state.active.name },
  );
  $('outbox-recipient').dir = 'auto';
}
$('language-choice').addEventListener('change', async (event) => {
  setLanguage(event.target.value);
  applyPreferences();
  updateMessageSize();
  qrController.refreshLanguage();
  vaultController.refreshLanguage();
  pwaController.refreshLanguage();
  for (const element of document.querySelectorAll('.status[data-message]')) {
    element.textContent = t(element.dataset.message);
  }
  if (pendingRemoval && $('confirm-dialog').open) confirmRemoval(pendingRemoval.mode);
  try {
    if (state.identity) {
      await refreshContacts();
      refreshContactHeader();
      await renderConversation();
    }
    if (state.outbox) {
      updateOutboxRecipient();
      updateOutbox();
    }
  } catch (error) {
    report(errorText(error), true);
  }
});

$('key-start-chat').addEventListener('click', () => {
  $('key-dialog').close();
  newContact();
});
