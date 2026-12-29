import { t } from './i18n.js';

export function setupPwa({ $, openDialog }) {
  let installPrompt = null,
    ready = false,
    failed = false,
    installed = false,
    updateReady = false;
  const standalone = () =>
    matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  function refreshLanguage() {
    $('offline-status').textContent = t(
      failed
        ? 'Offline setup failed. Reconnect and reload to try again.'
        : ready
          ? 'Ready offline'
          : 'Preparing offline access…',
    );
    $('install-action').hidden = !installPrompt || standalone();
    $('install-state').textContent = t(
      installed || standalone()
        ? 'Sealed is running as an installed app.'
        : 'Install Sealed for a private space on your home screen.',
    );
    $('install-update').hidden = !updateReady;
  }
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    refreshLanguage();
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    installed = true;
    refreshLanguage();
  });
  $('open-install').addEventListener('click', () => {
    refreshLanguage();
    openDialog('install-dialog');
  });
  $('install-action').addEventListener('click', async () => {
    if (!installPrompt) return;
    const prompt = installPrompt;
    installPrompt = null;
    await prompt.prompt();
    await prompt.userChoice;
    refreshLanguage();
  });
  $('persist-storage').addEventListener('click', async () => {
    try {
      const granted = await navigator.storage?.persist?.();
      $('install-storage').textContent = t(
        granted
          ? 'Persistent storage granted. Keep an encrypted backup too.'
          : 'The browser controls storage persistence. Keep an encrypted backup.',
      );
    } catch {
      $('install-storage').textContent = t(
        'The browser controls storage persistence. Keep an encrypted backup.',
      );
    }
  });
  refreshLanguage();
  if ('serviceWorker' in navigator && isSecureContext) {
    navigator.serviceWorker
      .register(new URL('../sw.js', import.meta.url), {
        scope: new URL('../', import.meta.url).pathname,
        updateViaCache: 'none',
      })
      .then((registration) => {
        function waiting() {
          if (registration.waiting && navigator.serviceWorker.controller) {
            updateReady = true;
            $('install-update').hidden = false;
          }
        }
        waiting();
        registration.addEventListener('updatefound', () =>
          registration.installing?.addEventListener('statechange', waiting),
        );
        return navigator.serviceWorker.ready;
      })
      .then(() => {
        ready = true;
        refreshLanguage();
      })
      .catch(() => {
        failed = true;
        refreshLanguage();
      });
  } else {
    failed = true;
    refreshLanguage();
  }
  return { refreshLanguage };
}
