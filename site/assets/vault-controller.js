import {
  createRecoverySecret,
  secretFromWords,
  unwrapSecret,
  parseBackup,
  MAX_BACKUP_BYTES,
  validatePassword,
} from './vault-crypto.js';
import { t, errorText } from './i18n.js';

export function setupVault({
  $,
  getStore,
  resetWorkspace,
  activate,
  openDialog,
  report,
  announce,
  stopCamera,
  shareKey,
}) {
  let mode = 'manage',
    busy = false,
    autoLock = null,
    pendingLock = false,
    hiddenAt = 0;
  const titles = {
    unlock: 'Unlock your private space',
    recover: 'Recover access',
    restore: 'Restore a private space',
    manage: 'Storage & recovery',
    password: 'Password protection',
    backup: 'Protect your backup',
    authorize: 'Recovery words',
    words: 'Recovery words',
  };
  function clearSecrets() {
    $('recovery-word-list').replaceChildren();
    $('vault-form').reset();
  }
  function status(message, error = false) {
    report(message, error, 'vault-status');
  }
  function refreshLanguage() {
    $('vault-title').textContent = t(titles[mode]);
    $('vault-submit').textContent = t(
      mode === 'unlock'
        ? 'Unlock'
        : mode === 'password'
          ? 'Save password'
          : mode === 'backup'
            ? 'Download encrypted backup'
            : mode === 'authorize'
              ? 'Show recovery words'
              : 'Restore',
    );
    $('vault-password-label').textContent = t(
      mode === 'unlock'
        ? 'Password'
        : mode === 'restore'
          ? 'Local password (optional)'
          : mode === 'backup'
            ? 'Backup password'
            : 'New password',
    );
    $('vault-change-password').textContent = t(
      getStore()?.vault.isPasswordProtected() ? 'Change password' : 'Add password protection',
    );
  }
  async function show(next = 'manage', phrase = '') {
    if (!getStore() || busy) return;
    clearSecrets();
    mode = next;
    const store = getStore(),
      exists = await store.vault.exists(),
      legacy = store.kind === 'legacy',
      hasLegacy = await store.hasLegacy();
    $('vault-empty').hidden = mode !== 'manage' || exists || legacy;
    const protectedByPassword = store.vault.isPasswordProtected();
    for (const element of document.querySelectorAll('[data-vault-modes]'))
      element.hidden = !element.dataset.vaultModes.split(' ').includes(mode);
    $('vault-manage-protected').hidden = mode !== 'manage' || legacy || !exists;
    $('vault-legacy-note').hidden = !hasLegacy;
    $('vault-create-new').hidden = mode !== 'manage' || !legacy || exists;
    $('vault-switch-protected').hidden = mode !== 'manage' || !legacy || !exists;
    $('vault-open-legacy').hidden = !hasLegacy || legacy;
    $('vault-recover-button').hidden = mode !== 'unlock';
    $('vault-submit').hidden = ['manage', 'words'].includes(mode);
    $('vault-current-password-section').hidden = !(
      (mode === 'password' && protectedByPassword) ||
      mode === 'authorize'
    );
    $('vault-password-note').hidden = mode === 'restore';
    $('vault-lock').hidden = !protectedByPassword;
    $('vault-device-note').hidden = protectedByPassword;
    $('vault-protected-note').hidden = !protectedByPassword;
    $('vault-password').autocomplete = mode === 'unlock' ? 'current-password' : 'new-password';
    if (mode === 'words')
      for (const word of phrase.split(' ')) {
        const item = document.createElement('li');
        item.textContent = word;
        $('recovery-word-list').append(item);
      }
    refreshLanguage();
    status('');
    openDialog('vault-dialog');
    $(
      mode === 'unlock'
        ? 'vault-password'
        : ['recover', 'restore'].includes(mode)
          ? 'vault-recovery-input'
          : mode === 'authorize'
            ? 'vault-current-password'
            : 'vault-title',
    ).focus();
  }
  async function activateStore() {
    resetWorkspace();
    await activate();
    announce();
  }
  async function readBackup(file) {
    if (!file || file.size > MAX_BACKUP_BYTES)
      throw new Error('Choose a valid Sealed encrypted backup file under 32 MB.');
    return parseBackup(await file.text());
  }
  function download(text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `sealed-encrypted-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  async function quickStart() {
    if (!getStore() || busy) return;
    const store = getStore();
    let secret;
    busy = true;
    try {
      if (await store.vault.exists()) {
        store.useVault();
        if (store.vault.isPasswordProtected() && !store.vault.isUnlocked()) {
          busy = false;
          return await show('unlock');
        }
        if (!store.vault.isUnlocked()) await store.vault.unlock();
      } else {
        secret = createRecoverySecret();
        await store.vault.create(secret, null);
        store.useVault();
      }
      await activateStore();
      await shareKey();
      report('Ready. Share your public key, then add the other person.');
    } catch (error) {
      report(errorText(error), true);
    } finally {
      secret?.fill(0);
      busy = false;
    }
  }

  async function lock() {
    const store = getStore();
    if (
      !store ||
      store.kind !== 'vault' ||
      !store.vault.isUnlocked() ||
      !store.vault.isPasswordProtected()
    )
      return;
    if (busy) {
      pendingLock = true;
      return;
    }
    stopCamera();
    clearTimeout(autoLock);
    store.vault.lock();
    resetWorkspace();
    clearSecrets();
    announce('locked');
    await show('unlock');
  }
  $('vault-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy || ['manage', 'words'].includes(mode)) return;
    busy = true;
    $('vault-submit').disabled = true;
    status('Opening on this device…');
    let secret,
      phrase = '',
      confirmation = '';
    try {
      const store = getStore(),
        vault = store.vault,
        password = $('vault-password').value;
      if (mode === 'unlock') await vault.unlock(password);
      else if (mode === 'authorize')
        phrase = await vault.recoveryPhrase($('vault-current-password').value);
      else {
        if (mode !== 'restore' || password) validatePassword(password);
        if (password !== $('vault-confirm-password').value)
          throw new Error('The passwords do not match.');
        if (mode === 'password') {
          await vault.changePassword($('vault-current-password').value, password);
          confirmation = 'Password changed. Older backup files keep their original password.';
          announce();
        } else if (mode === 'backup') {
          download(await vault.exportBackup(password));
          confirmation =
            'Encrypted backup downloaded. Store it separately from your recovery words.';
        } else {
          const file = $('vault-restore-file').files?.[0];
          const backup = mode === 'restore' && file ? await readBackup(file) : null;
          const words = $('vault-recovery-input').value;
          secret = words.trim()
            ? secretFromWords(words)
            : backup
              ? await unwrapSecret(backup, $('vault-backup-password').value)
              : secretFromWords(words);
          if (mode === 'recover') await vault.recover(secret, password);
          else await vault.create(secret, password || null, backup);
        }
      }
      if (!phrase && !confirmation) {
        store.useVault();
        clearSecrets();
        await activateStore();
        report('Your chat is ready.');
      }
    } catch (error) {
      status(errorText(error), true);
    } finally {
      secret?.fill(0);
      for (const id of [
        'vault-password',
        'vault-confirm-password',
        'vault-current-password',
        'vault-backup-password',
        'vault-recovery-input',
      ])
        $(id).value = '';
      busy = false;
      $('vault-submit').disabled = false;
      if (phrase && !document.hidden) await show('words', phrase);
      if (confirmation && !document.hidden) {
        await show('manage');
        status(confirmation);
      }
      phrase = '';
      if (pendingLock || document.hidden) {
        pendingLock = false;
        await lock();
      }
    }
  });
  $('vault-dialog').addEventListener('cancel', (event) => {
    if (busy) event.preventDefault();
  });
  $('vault-dialog').addEventListener('close', () => {
    if (!busy && !$('vault-dialog').open) clearSecrets();
  });
  $('vault-dialog-close').addEventListener('click', () => {
    if (!busy) $('vault-dialog').close();
  });
  async function openStorage() {
    const store = getStore();
    try {
      if (!store) throw new Error('Storage is unavailable. Check your browser permissions.');
      const locked =
        store.kind === 'vault' && (await store.vault.exists()) && !store.vault.isUnlocked();
      await show(locked ? 'unlock' : 'manage');
    } catch (error) {
      report(errorText(error), true, $('settings-dialog').open ? 'settings-status' : 'sms-status');
    }
  }
  $('open-vault').addEventListener('click', openStorage);
  $('settings-vault').addEventListener('click', openStorage);
  $('vault-start').addEventListener('click', quickStart);
  $('vault-restore').addEventListener('click', () => show('restore'));
  $('restore-space').addEventListener('click', () => show('restore'));
  $('vault-recover-button').addEventListener('click', () => show('recover'));
  $('vault-create-new').addEventListener('click', quickStart);
  $('vault-change-password').addEventListener('click', () => show('password'));
  $('vault-lock').addEventListener('click', lock);
  $('vault-show-words').addEventListener('click', async () => {
    if (busy) return;
    try {
      if (getStore().vault.isPasswordProtected()) await show('authorize');
      else {
        const phrase = await getStore().vault.recoveryPhrase();
        if (!document.hidden) await show('words', phrase);
      }
    } catch (error) {
      status(errorText(error), true);
    }
  });
  $('vault-open-legacy').addEventListener('click', async () => {
    if (!busy) {
      await getStore().useLegacy();
      clearSecrets();
      await activateStore();
    }
  });
  $('vault-switch-protected').addEventListener('click', async () => {
    getStore().useVault();
    resetWorkspace();
    await startup();
  });
  $('vault-export').addEventListener('click', async () => {
    if (busy) return;
    try {
      if (!getStore().vault.isPasswordProtected()) return show('backup');
      download(await getStore().vault.exportBackup());
      status('Encrypted backup downloaded. Store it separately from your recovery words.');
    } catch (error) {
      status(errorText(error), true);
    }
  });
  $('vault-import').addEventListener('click', () => {
    if (!busy) $('vault-import-file').click();
  });
  $('vault-import-file').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy) return;
    busy = true;
    try {
      await getStore().vault.importBackup(await readBackup(file));
      await activateStore();
      report('Backup merged. Existing conversations were kept.');
    } catch (error) {
      status(errorText(error), true);
    } finally {
      busy = false;
      if (pendingLock || document.hidden) {
        pendingLock = false;
        await lock();
      }
    }
  });
  document.addEventListener('visibilitychange', () => {
    clearTimeout(autoLock);
    if (!document.hidden && hiddenAt && Date.now() - hiddenAt >= 60000) lock();
    if (document.hidden) {
      hiddenAt = Date.now();
      if (!busy && $('vault-dialog').open) {
        $('vault-dialog').close();
        clearSecrets();
      }
      autoLock = setTimeout(lock, 60000);
    }
  });
  window.addEventListener('pagehide', () => {
    getStore()?.vault.lock();
    clearSecrets();
    resetWorkspace();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) startup().catch((error) => report(errorText(error), true));
  });
  async function startup() {
    const store = getStore();
    if (store.kind === 'vault' && (await store.vault.exists())) {
      resetWorkspace();
      if (store.vault.isPasswordProtected()) await show('unlock');
      else {
        await store.vault.unlock();
        await activateStore();
      }
    } else if (store.kind === 'legacy') await activateStore();
  }
  return { show, lock, startup, create: quickStart, refreshLanguage };
}
