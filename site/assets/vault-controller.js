import {
  createRecoverySecret,
  recoveryWords,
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
}) {
  let mode = 'manage',
    pendingSecret = null,
    busy = false,
    autoLock = null,
    pendingLock = false,
    hiddenAt = 0;
  const modes = ['create', 'unlock', 'recover', 'restore', 'manage', 'change'];
  function clearSecrets() {
    pendingSecret?.fill(0);
    pendingSecret = null;
    $('recovery-word-list').replaceChildren();
    $('vault-form').reset();
  }
  function status(message, error = false) {
    report(message, error, 'vault-status');
  }
  async function show(next = 'manage') {
    if (!getStore() || busy) return;
    clearSecrets();
    mode = next;
    const store = getStore(),
      exists = await store.vault.exists();
    if (mode === 'create' && exists) mode = store.vault.isUnlocked() ? 'manage' : 'unlock';
    const legacy = store.kind === 'legacy';
    const hasLegacy = await store.hasLegacy();
    if (mode === 'manage' && !exists && !legacy) mode = 'create';
    $('vault-title').textContent = t(
      {
        create: 'Create a protected space',
        unlock: 'Unlock your private space',
        recover: 'Recover access',
        restore: 'Restore a private space',
        manage: 'Storage & recovery',
        change: 'Change password',
      }[mode],
    );
    for (const element of document.querySelectorAll('[data-vault-modes]'))
      element.hidden = !element.dataset.vaultModes.split(' ').includes(mode);
    $('vault-manage-protected').hidden = mode !== 'manage' || legacy || !exists;
    $('vault-legacy-note').hidden = !hasLegacy;
    $('vault-create-new').hidden = mode !== 'manage' || !legacy || exists;
    $('vault-switch-protected').hidden = mode !== 'manage' || !legacy || !exists;
    $('vault-open-legacy').hidden = !hasLegacy || legacy;
    $('vault-recover-button').hidden = mode !== 'unlock';
    $('vault-submit').hidden = mode === 'manage';
    $('vault-submit').textContent = t(
      mode === 'unlock'
        ? 'Unlock'
        : mode === 'create'
          ? 'Save my private space'
          : mode === 'change'
            ? 'Save password'
            : 'Restore',
    );
    $('vault-password').autocomplete = mode === 'unlock' ? 'current-password' : 'new-password';
    $('vault-password').value = '';
    $('vault-confirm-password').value = '';
    $('vault-password-label').textContent = t(mode === 'unlock' ? 'Password' : 'New password');
    if (mode === 'create') {
      pendingSecret = createRecoverySecret();
      for (const word of recoveryWords(pendingSecret).split(' ')) {
        const item = document.createElement('li');
        item.textContent = word;
        $('recovery-word-list').append(item);
      }
    }
    status('');
    openDialog('vault-dialog');
    const target =
      mode === 'unlock'
        ? 'vault-password'
        : mode === 'recover' || mode === 'restore'
          ? 'vault-recovery-input'
          : 'vault-title';
    $(target).focus();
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
  async function lock() {
    const store = getStore();
    if (!store || store.kind !== 'vault' || !store.vault.isUnlocked()) return;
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
    if (busy || mode === 'manage') return;
    busy = true;
    $('vault-submit').disabled = true;
    status('Opening on this device…');
    let secret;
    try {
      const store = getStore(),
        vault = store.vault;
      const password = $('vault-password').value;
      if (mode === 'unlock') {
        await vault.unlock(password);
      } else {
        validatePassword(password);
        if (password !== $('vault-confirm-password').value)
          throw new Error('The passwords do not match.');
        if (mode === 'create') {
          const words = recoveryWords(pendingSecret).split(' ');
          if (
            !$('vault-words-saved').checked ||
            $('confirm-word-four').value.trim().toLowerCase() !== words[3] ||
            $('confirm-word-twenty').value.trim().toLowerCase() !== words[19]
          )
            throw new Error('Write down the words, then confirm word 4 and word 20.');
          await vault.create(pendingSecret, password);
        } else if (mode === 'change') {
          await vault.changePassword($('vault-current-password').value, password);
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
          else await vault.create(secret, password, backup);
        }
      }
      store.useVault();
      clearSecrets();
      await activateStore();
      report(
        mode === 'change'
          ? 'Password changed. Older backup files keep their original password.'
          : 'Your protected space is ready. Keep your recovery words safe.',
      );
    } catch (error) {
      status(errorText(error), true);
    } finally {
      secret?.fill(0);
      $('vault-password').value = '';
      $('vault-confirm-password').value = '';
      $('vault-current-password').value = '';
      $('vault-backup-password').value = '';
      $('vault-recovery-input').value = '';
      busy = false;
      $('vault-submit').disabled = false;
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
    if (!busy) clearSecrets();
  });
  $('vault-dialog-close').addEventListener('click', () => {
    if (!busy) $('vault-dialog').close();
  });
  $('open-vault').addEventListener('click', async () => {
    const store = getStore();
    if (!store) return;
    await show(
      store.kind === 'vault' && (await store.vault.exists()) && !store.vault.isUnlocked()
        ? 'unlock'
        : 'manage',
    );
  });
  $('restore-space').addEventListener('click', () => show('restore'));
  $('vault-recover-button').addEventListener('click', () => show('recover'));
  $('vault-create-new').addEventListener('click', () => show('create'));
  $('vault-change-password').addEventListener('click', () => show('change'));
  $('vault-lock').addEventListener('click', lock);
  $('vault-open-legacy').addEventListener('click', async () => {
    if (busy) return;
    await getStore().useLegacy();
    clearSecrets();
    await activateStore();
  });
  $('vault-switch-protected').addEventListener('click', async () => {
    getStore().useVault();
    resetWorkspace();
    await show('unlock');
  });
  $('vault-export').addEventListener('click', async () => {
    if (busy) return;
    try {
      const text = await getStore().vault.exportBackup();
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `sealed-encrypted-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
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
      const backup = await readBackup(file);
      await getStore().vault.importBackup(backup);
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
      // Hide recovery material immediately; messaging handoffs get a short, documented grace period.
      if (pendingSecret && !busy) {
        $('vault-dialog').close();
        clearSecrets();
      }
      if (!busy) {
        $('vault-recovery-input').value = '';
        $('vault-password').value = '';
        $('vault-confirm-password').value = '';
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
      await show('unlock');
    }
  }
  return {
    show,
    lock,
    startup,
    async create() {
      await show('create');
    },
    refreshLanguage() {
      $('vault-title').textContent = t(
        {
          create: 'Create a protected space',
          unlock: 'Unlock your private space',
          recover: 'Recover access',
          restore: 'Restore a private space',
          manage: 'Storage & recovery',
          change: 'Change password',
        }[mode],
      );
      $('vault-submit').textContent = t(
        mode === 'unlock'
          ? 'Unlock'
          : mode === 'create'
            ? 'Save my private space'
            : mode === 'change'
              ? 'Save password'
              : 'Restore',
      );
      $('vault-password-label').textContent = t(mode === 'unlock' ? 'Password' : 'New password');
    },
  };
}
