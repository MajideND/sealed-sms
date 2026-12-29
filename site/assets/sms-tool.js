import { generateIdentity, parsePublicKey, fingerprintText, verificationCode, encryptMessage, decryptMessage, encodeMessage, decodeMessage, messageProfile, ENCRYPTION_PROFILES, smsEstimate, MAX_MESSAGE_BYTES } from './sms-crypto.js';
import { openSmsStore } from './sms-store.js';
import { QrCode } from './qrcodegen-1.8.0.js';
import { DEFAULT_PREFERENCES, SETTINGS_KEY, readPreferences, savePreferences } from './sms-preferences.js';
import { createQrReader, readPublicKeyQr, readQrImage, stopCameraStream } from './sms-qr.js';

const $ = id => document.getElementById(id);
const state = { store: null, identity: null, contacts: [], active: null, outbox: null, render: 0, busy: false };
let preferences;
try { preferences = readPreferences(localStorage); } catch { preferences = { ...DEFAULT_PREFERENCES }; }
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(`sealed-sms-local-changes-v1:${new URL('../', import.meta.url).pathname}`) : null;
const announceChange = () => channel?.postMessage('changed');
const node = (tag, className = '', text = '') => { const element = document.createElement(tag); element.className = className; element.textContent = text; return element; };
function report(message, error = false, target = 'sms-status') { const element = $(target); element.textContent = message; element.dataset.state = error ? 'error' : 'ok'; }
function openDialog(id) { if (!$(id).open) $(id).showModal(); }
function resetWorkspace() {
    state.identity = null; state.contacts = []; state.active = null; state.outbox = null; state.render++;
    $('chat-log').replaceChildren(); $('contact-list').replaceChildren(); $('plain-message').value = ''; $('received-message').value = ''; $('encrypted-output').value = ''; $('my-public-key').value = '';
    $('active-chat').hidden = true; $('empty-chat').hidden = false; $('outbox').close(); document.body.classList.remove('has-identity', 'privacy-curtain'); $('identity-panel').hidden = true; $('sidebar-intro').hidden = false; $('hide-workspace').hidden = true;
    $('contact-form').reset(); $('verify-own-key').value = ''; $('verify-peer-key').value = ''; $('verification-code').textContent = '';
    $('welcome-panel').hidden = false; $('sms-workspace').hidden = true; $('contact-search').value = ''; $('no-contact-matches').hidden = true; $('create-keys').disabled = false;
    document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
}
async function clipboard(text, button, statusTarget = 'sms-status', field = null) {
    const label = button.textContent;
    try { await navigator.clipboard.writeText(text); button.textContent = 'Copied ✓'; report('Copied to clipboard.', false, statusTarget); }
    catch { field?.focus(); field?.select(); report('Use your device’s Copy action on the selected text.', false, statusTarget); }
    setTimeout(() => { button.textContent = label; }, 1800);
}
function showTheme() {
    const preference = $('sms-theme').value;
    document.documentElement.dataset.theme = preference === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : preference;
}
try { const stored = localStorage.getItem(`${SETTINGS_KEY}:theme`); if (['system', 'light', 'dark'].includes(stored)) $('sms-theme').value = stored; } catch {}
showTheme();
$('sms-theme').addEventListener('change', () => { try { localStorage.setItem(`${SETTINGS_KEY}:theme`, $('sms-theme').value); } catch {} showTheme(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', showTheme);
document.querySelectorAll('[data-close-dialog]').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));

function applyPreferences() {
    document.body.classList.toggle('compact-chat', preferences.compactChat);
    $('composer-algorithm').textContent = `${ENCRYPTION_PROFILES[preferences.algorithm].label} · on your device`;
    $('compose-shortcut').textContent = preferences.enterToEncrypt ? 'Enter to encrypt · Shift + Enter for a line' : 'Ctrl / ⌘ + Enter to encrypt';
}
function fillSettings() {
    $('setting-algorithm').value = preferences.algorithm; $('setting-format').value = preferences.format;
    $('setting-timestamps').checked = preferences.showTimestamps; $('setting-compact').checked = preferences.compactChat;
    $('setting-enter').checked = preferences.enterToEncrypt; $('setting-hide').checked = preferences.hideOnLeave; $('setting-verified').checked = preferences.requireVerified;
}
$('open-settings').addEventListener('click', () => { fillSettings(); report('', false, 'settings-status'); openDialog('settings-dialog'); });
$('settings-form').addEventListener('submit', async event => {
    event.preventDefault();
    try {
        preferences = savePreferences(localStorage, { algorithm: $('setting-algorithm').value, format: $('setting-format').value, showTimestamps: $('setting-timestamps').checked, compactChat: $('setting-compact').checked, enterToEncrypt: $('setting-enter').checked, requireVerified: $('setting-verified').checked, hideOnLeave: $('setting-hide').checked });
        applyPreferences(); await renderConversation(); $('settings-dialog').close(); report('Settings saved in this browser. Your existing keys and messages are unchanged.');
    } catch { report('Settings could not be saved. Check browser storage permissions.', true, 'settings-status'); }
});
$('reset-settings').addEventListener('click', () => {
    const saved = preferences; preferences = { ...DEFAULT_PREFERENCES }; fillSettings(); preferences = saved;
    report('Defaults selected. Save settings to apply them.', false, 'settings-status');
});
window.addEventListener('storage', event => { if (event.key === SETTINGS_KEY) { preferences = readPreferences(localStorage); applyPreferences(); renderConversation().catch(error => report(error.message, true)); } });
applyPreferences();

async function initialize() {
    try {
        if (!isSecureContext || !crypto?.subtle) throw new Error('Open this tool over HTTPS in a current browser. No keys can be created without Web Crypto.');
        state.store = await openSmsStore();
        $('open-erase').disabled = false;
        state.identity = await state.store.identity();
        if (!state.identity) { resetWorkspace(); report(''); return; }
        if (state.identity.privateKey?.type !== 'private' || state.identity.privateKey?.extractable !== false) throw new Error('The saved private key cannot be opened in this browser. Your existing data has not been changed.');
        await activateIdentity();
        report('');
    } catch (error) { report(error.message, true); }
}
async function activateIdentity() {
    const publicKey = await parsePublicKey(state.identity.publicKeyText);
    $('identity-short').textContent = fingerprintText(publicKey.fingerprint).split(' ').slice(0, 2).join(' ');
    $('welcome-panel').hidden = true; $('sms-workspace').hidden = false;
    document.body.classList.add('has-identity'); $('identity-panel').hidden = false; $('sidebar-intro').hidden = true; $('hide-workspace').hidden = false;
    await refreshContacts();
    if (!state.active && state.contacts.length) await chooseContact(state.contacts[0].id);
}
async function refreshContacts() {
    state.contacts = (await state.store.contacts()).sort((a, b) => a.name.localeCompare(b.name));
    const list = $('contact-list'); list.replaceChildren();
    for (const contact of state.contacts) {
        const button = node('button', 'contact-row'); button.type = 'button'; button.dataset.contact = contact.id;
        button.setAttribute('aria-pressed', String(state.active?.id === contact.id));
        const avatar = node('span', 'contact-avatar', Array.from(contact.name)[0]?.toUpperCase() || '•'); avatar.setAttribute('aria-hidden', 'true');
        const text = node('span', 'contact-row-text'); const name = node('strong', '', contact.name); name.dir = 'auto'; text.append(name, node('small', '', contact.verifiedAt ? 'Code compared' : 'Not verified yet'));
        button.append(avatar, text); button.addEventListener('click', () => chooseContact(contact.id).catch(error => report(error.message, true))); list.append(button);
    }
    $('no-contacts').hidden = state.contacts.length > 0; filterContacts();
}
async function chooseContact(id) {
    state.active = state.contacts.find(contact => contact.id === id) || null;
    state.outbox = null; $('outbox').close(); $('encrypted-output').value = ''; $('plain-message').value = ''; $('received-message').value = ''; updateMessageSize();
    report('', false, 'chat-status');
    $('active-chat').hidden = !state.active; $('empty-chat').hidden = Boolean(state.active);
    if (!state.active) { state.render++; $('chat-log').replaceChildren(); return; }
    refreshContactHeader();
    document.querySelectorAll('.contact-row').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.contact === id)));
    setComposer('compose'); setSidebar(false); await renderConversation();
}
function refreshContactHeader() {
    if (!state.active) return;
    $('contact-title').textContent = state.active.name; $('contact-title').dir = 'auto'; $('contact-avatar').textContent = Array.from(state.active.name)[0]?.toUpperCase() || '•';
    $('verify-contact').textContent = state.active.verifiedAt ? '✓ Verification code compared' : '◇ Compare verification code';
    $('verify-contact').dataset.verified = state.active.verifiedAt ? 'true' : 'false';
}
async function renderConversation() {
    const contact = state.active, identity = state.identity, version = ++state.render;
    if (!contact || !identity) return;
    const records = (await state.store.messages(contact.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const messages = await Promise.all(records.map(async record => {
        try { return { record, decrypted: await decryptMessage(identity, contact.publicKeyText, record.envelope) }; }
        catch { return { record, error: true }; }
    }));
    if (version !== state.render || state.active?.id !== contact.id) return;
    const log = $('chat-log'); log.replaceChildren();
    $('chat-count').textContent = `${records.length} / 300 messages`;
    if (!records.length) {
        const empty = node('div', 'chat-empty'); empty.append(node('span', '', '↔'), node('h3', '', 'Your conversation starts here.'), node('p', '', 'Write a message to encrypt, or paste one they sent you. Nothing is delivered automatically.')); log.append(empty);
    }
    for (const { record, decrypted, error } of messages) {
        const bubble = node('article', `message-bubble ${error ? 'message-error' : decrypted.direction}`);
        if (error) { bubble.append(node('p', '', 'This stored message could not be opened with the current keys.')); log.append(bubble); continue; }
        const content = node('p', 'message-text', decrypted.text); content.dir = 'auto';
        const footer = node('div', 'message-meta');
        const time = new Date(record.createdAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        footer.append(node('span', '', `${decrypted.direction === 'outgoing' ? 'Created here' : 'Added here'}${preferences.showTimestamps ? ` · ${time}` : ''}`));
        const share = node('button', 'text-button', 'View encrypted text'); share.type = 'button';
        share.addEventListener('click', () => showOutbox(record.envelope, contact.id, decrypted.direction));
        footer.append(share); bubble.append(content, footer); log.append(bubble);
    }
    log.scrollTop = log.scrollHeight;
}
function setComposer(mode) {
    for (const key of ['compose', 'receive']) {
        const selected = key === mode;
        $(`${key}-panel`).hidden = !selected; $(`${key}-tab`).setAttribute('aria-selected', String(selected)); $(`${key}-tab`).tabIndex = selected ? 0 : -1;
    }
}
for (const mode of ['compose', 'receive']) {
    $(`${mode}-tab`).addEventListener('click', () => setComposer(mode));
    $(`${mode}-tab`).addEventListener('keydown', event => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) { event.preventDefault(); const next = event.key === 'Home' ? 'compose' : event.key === 'End' ? 'receive' : mode === 'compose' ? 'receive' : 'compose'; setComposer(next); $(`${next}-tab`).focus(); } });
}
function updateMessageSize() { const bytes = new TextEncoder().encode($('plain-message').value).length; $('message-size').textContent = `${bytes.toLocaleString()} / ${MAX_MESSAGE_BYTES.toLocaleString()} UTF-8 bytes`; $('message-size').dataset.over = String(bytes > MAX_MESSAGE_BYTES); }
$('plain-message').addEventListener('input', updateMessageSize);
$('plain-message').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing && !event.shiftKey && !event.altKey && (event.ctrlKey || event.metaKey || preferences.enterToEncrypt)) {
        event.preventDefault(); $('compose-panel').requestSubmit();
    }
});

$('create-keys').addEventListener('click', async () => {
    if (state.busy || !state.store) return;
    state.busy = true; $('create-keys').disabled = true; report('Creating your keys on this device…');
    try { state.identity = await state.store.createIdentity(await generateIdentity()); await activateIdentity(); announceChange(); report('Keys created and saved only in this browser. Share your public key to start.'); await showPublicKey(); }
    catch (error) { report(error.message, true); $('create-keys').disabled = false; }
    finally { state.busy = false; }
});
async function showPublicKey() {
    if (!state.identity) return;
    const publicKey = await parsePublicKey(state.identity.publicKeyText);
    $('my-public-key').value = publicKey.text; $('own-fingerprint').textContent = fingerprintText(publicKey.fingerprint); report('', false, 'key-status');
    const qr = QrCode.encodeText(publicKey.text, QrCode.Ecc.MEDIUM), canvas = $('public-key-qr');
    const border = 4, scale = 8; canvas.width = canvas.height = (qr.size + border * 2) * scale;
    const context = canvas.getContext('2d'); context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height); context.fillStyle = '#101820';
    for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.getModule(x, y)) context.fillRect((x + border) * scale, (y + border) * scale, scale, scale);
    openDialog('key-dialog');
}
$('show-my-key').addEventListener('click', () => showPublicKey().catch(error => report(error.message, true)));
$('copy-public-key').addEventListener('click', event => clipboard($('my-public-key').value, event.currentTarget, 'key-status', $('my-public-key')));
$('download-qr').addEventListener('click', () => {
    $('public-key-qr').toBlob(blob => { if (!blob) return report('Could not create the QR image. Copy the public key text instead.', true, 'key-status'); const url = URL.createObjectURL(blob), link = node('a'); link.href = url; link.download = 'my-public-key-qr.png'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }, 'image/png');
});
function newContact() { if (!state.identity) return; stopQrCamera(); $('contact-form').reset(); $('contact-qr-file').value = ''; report('', false, 'qr-status'); report('', false, 'contact-status'); openDialog('contact-dialog'); }
$('new-contact').addEventListener('click', newContact); $('empty-add-contact').addEventListener('click', newContact);
$('contact-form').addEventListener('submit', async event => {
    event.preventDefault(); if (state.busy || !state.identity || !event.currentTarget.reportValidity()) return;
    state.busy = true; const button = event.currentTarget.querySelector('button[type=submit]'); button.disabled = true;
    try {
        const key = await parsePublicKey($('contact-public-key').value);
        if (key.id === state.identity.id) throw new Error('That is your own public key. Ask the other person to share theirs.');
        const existing = state.contacts.find(contact => contact.id === key.id);
        const name = $('contact-name').value.trim().slice(0, 60) || existing?.name || `Contact ${state.contacts.length + 1}`;
        const contact = { id: key.id, name, publicKeyText: key.text, createdAt: existing?.createdAt || new Date().toISOString(), verifiedAt: existing?.verifiedAt || null };
        await state.store.saveContact(contact, state.identity.id); await refreshContacts(); await chooseContact(key.id); $('contact-dialog').close(); announceChange(); report(existing ? 'This key was already saved. Opened its existing conversation.' : 'Contact added locally. Compare your verification codes before sharing sensitive information.');
    } catch (error) { report(error.message, true, 'contact-status'); }
    finally { state.busy = false; button.disabled = false; }
});
async function showVerification() {
    if (!state.active || !state.identity) return;
    const contact = state.active, identity = state.identity;
    $('verification-code').textContent = await verificationCode(identity.publicKeyText, contact.publicKeyText);
    $('verify-own-key').value = identity.publicKeyText; $('verify-peer-key').value = contact.publicKeyText;
    $('verified-checkbox').checked = false; $('save-verification').disabled = true; report(contact.verifiedAt ? 'You previously marked this exact key pair as compared.' : '', false, 'verify-status');
    $('verify-dialog').dataset.contact = contact.id; openDialog('verify-dialog');
}
$('verify-contact').addEventListener('click', () => showVerification().catch(error => report(error.message, true)));
$('show-contact-key').addEventListener('click', () => { document.querySelector('.chat-menu').open = false; showVerification().catch(error => report(error.message, true)); });
$('verified-checkbox').addEventListener('change', () => { $('save-verification').disabled = !$('verified-checkbox').checked; });
$('copy-verification').addEventListener('click', event => clipboard($('verification-code').textContent, event.currentTarget, 'verify-status'));
$('save-verification').addEventListener('click', async () => {
    if (!$('verified-checkbox').checked || state.active?.id !== $('verify-dialog').dataset.contact) return;
    try { const contact = { ...state.active, verifiedAt: new Date().toISOString() }; await state.store.saveContact(contact, state.identity.id); state.active = contact; await refreshContacts(); $('verify-contact').textContent = '✓ Verification code compared'; $('verify-contact').dataset.verified = 'true'; $('verify-dialog').close(); announceChange(); report('This exact key pair is marked as compared.'); }
    catch (error) { report(error.message, true, 'verify-status'); }
});
$('compose-panel').addEventListener('submit', async event => {
    event.preventDefault(); if (state.busy || !state.active || !event.currentTarget.reportValidity()) return;
    const contact = state.active, identity = state.identity, text = $('plain-message').value;
    if (preferences.requireVerified && !contact.verifiedAt) { report('Compare the shared code and mark this contact verified before encrypting. You enabled this requirement in Settings.', true, 'chat-status'); return; }
    state.busy = true; $('encrypt-message').disabled = true; report('Encrypting on this device…', false, 'chat-status');
    try {
        const packet = await encryptMessage(identity, contact.publicKeyText, text, preferences.algorithm);
        await state.store.addMessage({ id: packet.id, contactId: contact.id, envelope: packet.compact, createdAt: new Date().toISOString() }, identity.id);
        if (state.active?.id === contact.id) { if ($('plain-message').value === text) $('plain-message').value = ''; updateMessageSize(); await renderConversation(); showOutbox(packet.compact, contact.id); report('Encrypted and saved locally. Copy it from the popup and send it yourself.', false, 'chat-status'); }
        announceChange();
    } catch (error) { report(error.message, true, 'chat-status'); }
    finally { state.busy = false; $('encrypt-message').disabled = false; }
});
$('receive-panel').addEventListener('submit', async event => {
    event.preventDefault(); if (state.busy || !state.active || !event.currentTarget.reportValidity()) return;
    const contact = state.active, identity = state.identity, input = $('received-message').value;
    state.busy = true; $('decrypt-message').disabled = true; report('Opening on this device…', false, 'chat-status');
    try {
        const message = await decryptMessage(identity, contact.publicKeyText, input);
        if (message.direction !== 'incoming') throw new Error('This is a message you created for this contact. Paste a message they created for you.');
        const added = await state.store.addMessage({ id: message.id, contactId: contact.id, envelope: message.compact, createdAt: new Date().toISOString() }, identity.id);
        if (state.active?.id === contact.id) { if ($('received-message').value === input) $('received-message').value = ''; await renderConversation(); report(added ? 'Decrypted and added to your local chat.' : 'This message is already in your chat. No duplicate was added.', false, 'chat-status'); }
        announceChange();
    } catch (error) { report(error.message, true, 'chat-status'); }
    finally { state.busy = false; $('decrypt-message').disabled = false; }
});
function showOutbox(compact, contactId, direction = 'outgoing') {
    if (state.active?.id !== contactId) return;
    state.outbox = { compact, contactId }; $('share-format').value = preferences.format;
    $('outbox-recipient').textContent = direction === 'incoming' ? `Encrypted text received from ${state.active.name}. Only the original key pair can open it.` : `For ${state.active.name}. Copy this encrypted block and send it in your messaging app.`;
    $('outbox-algorithm').textContent = messageProfile(decodeMessage(compact)).label;
    report('', false, 'outbox-status'); updateOutbox(); openDialog('outbox'); $('copy-encrypted').focus();
}
function updateOutbox() {
    if (!state.outbox) return;
    const mode = $('share-format').value, text = encodeMessage(decodeMessage(state.outbox.compact), mode);
    $('encrypted-output').value = text; $('encrypted-output').dir = mode === 'persian' ? 'rtl' : 'ltr'; $('encrypted-output').lang = mode === 'persian' ? 'fa' : 'en';
    const estimate = smsEstimate(text, mode); $('encoded-size').textContent = `${estimate.characters.toLocaleString()} characters · about ${estimate.segments} SMS segment${estimate.segments === 1 ? '' : 's'}`;
}
$('share-format').addEventListener('change', updateOutbox);
$('copy-encrypted').addEventListener('click', event => clipboard($('encrypted-output').value, event.currentTarget, 'outbox-status', $('encrypted-output')));
$('request-persistence').addEventListener('click', async () => {
    try { const granted = await navigator.storage?.persist?.(); report(granted ? 'The browser granted persistent storage. Clearing site data can still remove it; this is not a backup.' : 'The browser did not grant persistent storage. Your data is saved locally, but it may be removed by browser cleanup.', false, 'settings-status'); }
    catch { report('Persistent storage is unavailable. Your existing data has not been changed.', true, 'settings-status'); }
});
let pendingRemoval;
function confirmRemoval(mode) {
    const contact = state.active;
    if (mode !== 'all' && !contact) return;
    pendingRemoval = { mode, contactId: contact?.id };
    $('confirm-title').textContent = mode === 'all' ? 'Erase this local identity?' : mode === 'contact' ? 'Remove this contact?' : 'Clear this conversation?';
    $('confirm-description').textContent = mode === 'all' ? 'This deletes your private key, all contacts and all local history. Old messages will become unreadable. There is no server copy to recover. It does not erase the other person’s browser or messages you already copied elsewhere.' : mode === 'contact' ? `Remove ${contact.name} and this local chat history. Your own keys will be kept. The other person’s copy is unchanged.` : 'Delete this local chat history. Both public keys and your private key will be kept. The other person’s copy is unchanged.';
    $('confirm-input').value = ''; $('confirm-action').disabled = true; report('', false, 'confirm-status'); document.querySelector('.chat-menu').open = false; openDialog('confirm-dialog');
}
$('open-erase').addEventListener('click', () => { $('settings-dialog').close(); confirmRemoval('all'); });
$('clear-chat').addEventListener('click', () => confirmRemoval('history'));
$('remove-contact').addEventListener('click', () => confirmRemoval('contact'));
$('confirm-input').addEventListener('input', () => { $('confirm-action').disabled = $('confirm-input').value !== 'DELETE'; });
$('confirm-action').addEventListener('click', async () => {
    if ($('confirm-input').value !== 'DELETE' || !pendingRemoval || state.busy) return;
    state.busy = true; $('confirm-action').disabled = true;
    try {
        const action = pendingRemoval; pendingRemoval = null;
        if (action.mode === 'all') { await state.store.erase(); try { localStorage.removeItem(SETTINGS_KEY); } catch {} preferences = { ...DEFAULT_PREFERENCES }; applyPreferences(); resetWorkspace(); report('Local keys, history and SMS settings erased. Create new keys to start again.'); }
        else { await state.store.clearConversation(action.contactId, action.mode === 'contact'); $('confirm-dialog').close(); await refreshContacts(); await chooseContact(action.mode === 'contact' ? state.contacts[0]?.id : action.contactId); report('The selected local data was removed.'); }
        announceChange();
    } catch (error) { report(error.message, true, 'confirm-status'); }
    finally { state.busy = false; }
});
channel?.addEventListener('message', async () => {
    if (!state.store || state.busy) return;
    try {
        const saved = await state.store.identity();
        if (!saved) { resetWorkspace(); report('Local data was removed in another tab.'); return; }
        if (state.identity?.id !== saved.id) { resetWorkspace(); state.identity = saved; await activateIdentity(); report('The local identity changed in another tab.'); return; }
        const activeId = state.active?.id; await refreshContacts();
        if (activeId && !state.contacts.some(contact => contact.id === activeId)) await chooseContact(state.contacts[0]?.id);
        else if (!activeId && state.contacts.length) await chooseContact(state.contacts[0].id);
        else { state.active = state.contacts.find(contact => contact.id === activeId) || null; refreshContactHeader(); await renderConversation(); }
    } catch (error) { report(error.message, true); }
});

let qrReader = null, cameraStream = null, cameraLoop = null, cameraDeadline = null, cameraVersion = 0, scanning = false;
$('open-erase').disabled = true;
createQrReader().then(reader => {
    qrReader = reader; $('choose-contact-qr').disabled = false;
    $('scan-contact-qr').disabled = !navigator.mediaDevices?.getUserMedia;
    $('qr-support').textContent = 'Native QR reader ready. Camera frames and images stay on your device. PNG, JPEG or WebP · up to 8 MB.';
}).catch(error => { $('qr-support').textContent = error.message; });
function stopQrCamera() {
    cameraVersion++; scanning = false; clearTimeout(cameraLoop); clearTimeout(cameraDeadline);
    stopCameraStream(cameraStream); cameraStream = null; $('qr-camera').srcObject = null; $('qr-scanner').hidden = true;
    $('scan-contact-qr').disabled = !qrReader || !navigator.mediaDevices?.getUserMedia; $('choose-contact-qr').disabled = !qrReader;
}
function acceptQrKey(key) {
    if (key.id === state.identity?.id) throw new Error('That QR contains your own key. Scan the other person’s public key instead.');
    $('contact-public-key').value = key.text;
    report('Public key found. Review the key and name, then choose Add contact. A QR code does not verify who owns the key.', false, 'qr-status');
    $('contact-name').focus();
}
$('choose-contact-qr').addEventListener('click', () => { if (!qrReader) return; stopQrCamera(); $('contact-qr-file').click(); });
$('contact-qr-file').addEventListener('change', async event => {
    const file = event.target.files?.[0]; event.target.value = ''; if (!file || !qrReader) return;
    stopQrCamera(); const version = cameraVersion;
    $('choose-contact-qr').disabled = true; report('Reading the QR image on your device…', false, 'qr-status');
    try { const key = await readQrImage(qrReader, file); if (version === cameraVersion && $('contact-dialog').open) acceptQrKey(key); }
    catch (error) { if (version === cameraVersion && $('contact-dialog').open) report(error.message || 'This image could not be decoded. Try a clear screenshot or paste the key.', true, 'qr-status'); }
    finally { if (version === cameraVersion) $('choose-contact-qr').disabled = !qrReader; }
});
$('scan-contact-qr').addEventListener('click', async () => {
    if (!qrReader || scanning || !navigator.mediaDevices?.getUserMedia) return;
    stopQrCamera(); scanning = true; const version = cameraVersion;
    $('scan-contact-qr').disabled = true; $('choose-contact-qr').disabled = true; $('qr-scanner').hidden = false;
    report('Allow camera access to scan a public key. You can stop at any time.', false, 'qr-status');
    cameraDeadline = setTimeout(() => { if (version !== cameraVersion) return; stopQrCamera(); report('Camera scanning stopped after 30 seconds. Try again or choose a QR image.', false, 'qr-status'); }, 30000);
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 640 } } });
        if (version !== cameraVersion || !$('contact-dialog').open) { stopCameraStream(stream); return; }
        cameraStream = stream; $('qr-camera').srcObject = stream; await $('qr-camera').play();
        if (version !== cameraVersion) return;
        report('Point at their public-key QR. Keep the whole code in the frame.', false, 'qr-status');
        const frame = async () => {
            if (version !== cameraVersion || !$('contact-dialog').open) return;
            if ($('qr-camera').readyState >= 2) {
                try { const key = await readPublicKeyQr(qrReader, $('qr-camera')); if (version === cameraVersion && $('contact-dialog').open) { acceptQrKey(key); stopQrCamera(); return; } }
                catch (error) { if (version === cameraVersion) report(error.message || 'Hold the QR steady inside the frame.', false, 'qr-status'); }
            }
            if (version === cameraVersion) cameraLoop = setTimeout(frame, 300);
        };
        frame();
    } catch (error) {
        if (version !== cameraVersion) return;
        stopQrCamera(); report(error.name === 'NotAllowedError' ? 'Camera permission was denied or blocked. Choose a QR image or paste the public key instead.' : 'The camera could not start. It may be unavailable or in use. Choose a QR image or paste the key.', true, 'qr-status');
    }
});
$('stop-qr-camera').addEventListener('click', () => { stopQrCamera(); report('Camera stopped.', false, 'qr-status'); });
$('contact-dialog').addEventListener('close', stopQrCamera);
$('contact-dialog').addEventListener('cancel', stopQrCamera);
document.addEventListener('visibilitychange', () => { if (document.hidden && scanning) { stopQrCamera(); report('Camera stopped while this tab was hidden.', false, 'qr-status'); } });
window.addEventListener('pagehide', stopQrCamera);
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
        const contact = state.contacts.find(item => item.id === row.dataset.contact);
        row.hidden = !contact?.name.toLocaleLowerCase().includes(query);
        if (!row.hidden) visible++;
    }
    $('no-contact-matches').hidden = !state.contacts.length || visible > 0;
}
$('contact-search').addEventListener('input', filterContacts);
$('mobile-contacts').addEventListener('click', () => setSidebar(!document.body.classList.contains('sidebar-open')));
$('sidebar-backdrop').addEventListener('click', () => setSidebar(false));
matchMedia('(max-width: 760px)').addEventListener('change', () => setSidebar(false));
document.addEventListener('keydown', event => { if (event.key === 'Escape') setSidebar(false); });
$('empty-share-key').addEventListener('click', () => showPublicKey().catch(error => report(error.message, true)));
for (const id of ['open-guide', 'welcome-privacy', 'footer-privacy']) $(id).addEventListener('click', () => { setSidebar(false); openDialog('guide-dialog'); });

function downloadText(text, name) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = node('a'); link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('download-message').addEventListener('click', () => {
    if (!state.outbox) return;
    downloadText($('encrypted-output').value, `sealed-message-${$('share-format').value}.txt`);
    report('Saved the encrypted text. Your original message and private key are not in this file.', false, 'outbox-status');
});
$('native-share').hidden = typeof navigator.share !== 'function';
$('native-share').addEventListener('click', async () => {
    if (!state.outbox) return;
    try { await navigator.share({ text: $('encrypted-output').value }); }
    catch (error) { if (error.name !== 'AbortError') report('Your browser could not open sharing. Copy the sealed message instead.', true, 'outbox-status'); }
});
$('paste-received').addEventListener('click', async () => {
    try { $('received-message').value = await navigator.clipboard.readText(); $('received-message').focus(); report('Pasted. Choose Open message when you are ready.', false, 'chat-status'); }
    catch { $('received-message').focus(); report('Paste with your device’s Paste action or Ctrl / ⌘ + V.', false, 'chat-status'); }
});
$('rename-contact').addEventListener('click', () => {
    if (!state.active) return;
    document.querySelector('.chat-menu').open = false;
    $('rename-dialog').dataset.contact = state.active.id;
    $('rename-input').value = state.active.name;
    report('', false, 'rename-status'); openDialog('rename-dialog');
});
$('rename-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!state.active || state.active.id !== $('rename-dialog').dataset.contact || state.busy) return;
    const name = $('rename-input').value.trim();
    if (!name) return report('Enter a name for this contact.', true, 'rename-status');
    try {
        const contact = { ...state.active, name: name.slice(0, 60) };
        await state.store.saveContact(contact, state.identity.id);
        state.active = contact; await refreshContacts(); refreshContactHeader();
        $('rename-dialog').close(); announceChange(); report('Contact name updated in this browser.');
    } catch (error) { report(error.message, true, 'rename-status'); }
});

function hideWorkspace() {
    if (!state.identity || state.busy || $('curtain-dialog').open) return;
    stopQrCamera(); setSidebar(false); state.render++; state.outbox = null;
    document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
    $('chat-log').replaceChildren(); $('plain-message').value = ''; $('received-message').value = '';
    $('encrypted-output').value = ''; updateMessageSize();
    document.body.classList.add('privacy-curtain'); openDialog('curtain-dialog');
}
$('hide-workspace').addEventListener('click', hideWorkspace);
$('resume-workspace').addEventListener('click', () => $('curtain-dialog').close());
$('curtain-dialog').addEventListener('close', () => {
    document.body.classList.remove('privacy-curtain');
    renderConversation().catch(error => report(error.message, true));
});
document.addEventListener('visibilitychange', () => { if (document.hidden && preferences.hideOnLeave) hideWorkspace(); });

let demo = null, demoVersion = 0;
$('try-demo').addEventListener('click', () => {
    $('demo-result').hidden = true; $('demo-opened').hidden = true;
    report('', false, 'demo-status'); openDialog('demo-dialog');
});
$('demo-form').addEventListener('submit', async event => {
    event.preventDefault(); const version = ++demoVersion;
    $('demo-seal').disabled = true; $('demo-result').hidden = true; $('demo-opened').hidden = true;
    report('Creating two temporary key pairs and sealing your message…', false, 'demo-status');
    try {
        const [sender, recipient] = await Promise.all([generateIdentity(), generateIdentity()]);
        const packet = await encryptMessage(sender, recipient.publicKeyText, $('demo-message').value);
        if (version !== demoVersion || !$('demo-dialog').open) return;
        demo = { sender, recipient, packet };
        $('demo-output').value = packet.compact; $('demo-result').hidden = false;
        report('Sealed. Now open it with the other identity.', false, 'demo-status');
    } catch (error) { if (version === demoVersion) report(error.message, true, 'demo-status'); }
    finally { if (version === demoVersion) $('demo-seal').disabled = false; }
});
$('demo-open').addEventListener('click', async () => {
    if (!demo) return; const version = demoVersion;
    try {
        const opened = await decryptMessage(demo.recipient, demo.sender.publicKeyText, demo.packet.compact);
        if (version !== demoVersion || !$('demo-dialog').open) return;
        $('demo-plaintext').textContent = opened.text; $('demo-opened').hidden = false;
        report('Round trip complete. No demo keys or messages were saved.', false, 'demo-status');
    } catch (error) { if (version === demoVersion) report(error.message, true, 'demo-status'); }
});
$('demo-dialog').addEventListener('close', () => {
    demoVersion++; demo = null; $('demo-seal').disabled = false;
    $('demo-output').value = ''; $('demo-plaintext').textContent = '';
    $('demo-result').hidden = true; $('demo-opened').hidden = true;
});
setSidebar(false);
initialize();
