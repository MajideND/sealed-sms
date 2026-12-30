import { t } from './i18n.js';

export function setupUpdates({ $, canUpdate }) {
  const workers = navigator.serviceWorker;
  const build = document.querySelector('meta[name="sealed-build"]').content;
  const version = $('app-version').textContent;
  const lastBuild = `sealed-release:${new URL('../', import.meta.url).pathname}`;
  const initial = workers?.controller;
  let registration, candidate, timer;
  let installing = false,
    applying = false,
    activated = false,
    dismissed = false;
  let checkedAt = 0,
    target = '',
    status = '',
    updated = false;
  try {
    const previous = localStorage.getItem(lastBuild);
    updated =
      Boolean(previous && previous !== build) || sessionStorage.getItem(lastBuild) === 'updating';
    sessionStorage.removeItem(lastBuild);
    localStorage.setItem(lastBuild, build);
  } catch {}

  function render() {
    const available = Boolean(candidate || activated);
    const title = target
      ? t('Sealed {version} is ready', { version: target })
      : t('Update available');
    const detail = status
      ? t(status)
      : available
        ? t('Reload to update. Saved chats stay on this device.')
        : '';
    $('settings-version').textContent = version;
    $('update-notice').hidden = dismissed || !(available || updated);
    $('update-title').textContent = available
      ? title
      : t('Updated to Sealed {version}', { version });
    $('update-detail').textContent = detail;
    $('update-now').hidden = !available;
    $('update-now').disabled = applying;
    $('update-later').hidden = applying;
    $('update-later').textContent = t(available ? 'Later' : 'Close');
    $('check-update').disabled = !registration || installing || applying;
    $('check-update').textContent = t(available ? 'Update now' : 'Check for updates');
    $('update-status').textContent = available ? title + ' · ' + detail : detail;
  }
  function offer(worker) {
    if (!worker || worker === candidate) return;
    candidate = worker;
    dismissed = false;
    installing = false;
    status = '';
    target = '';
    worker.postMessage('sealed-version');
    render();
  }
  function trackInstall() {
    const worker = registration.installing;
    if (!worker) return;
    installing = true;
    render();
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && registration.active) offer(worker);
      if (['installed', 'activated', 'redundant'].includes(worker.state)) {
        installing = false;
        if (worker.state === 'redundant') status = 'Update failed. Try again when online.';
        render();
      }
    });
  }
  async function check(manual = false) {
    if (!registration || applying || installing || activated) return;
    if (registration.waiting) return offer(registration.waiting);
    if (!manual && (document.hidden || Date.now() - checkedAt < 60000)) return;
    checkedAt = Date.now();
    if (manual) {
      status = 'Checking for updates…';
      render();
    }
    try {
      await registration.update();
      if (registration.waiting) offer(registration.waiting);
      if (manual && !candidate && !installing) status = 'Sealed is up to date.';
    } catch {
      if (manual) status = 'Update failed. Try again when online.';
    }
    render();
  }
  function reload() {
    clearTimeout(timer);
    if (canUpdate()) {
      try {
        sessionStorage.setItem(lastBuild, 'updating');
      } catch {}
      location.replace(new URL('../', import.meta.url).href);
    } else {
      applying = false;
      status = 'Finish your draft or save your settings first.';
      render();
    }
  }
  function apply() {
    if (applying) return;
    if (!canUpdate()) {
      status = 'Finish your draft or save your settings first.';
      render();
      return;
    }
    if (activated) return reload();
    if (!registration?.waiting) return check(true);
    applying = true;
    status = 'Updating…';
    render();
    timer = setTimeout(() => {
      applying = false;
      status =
        'An update is ready. Save your work, then close every Sealed tab and app window and reopen.';
      render();
    }, 12000);
    registration.waiting.postMessage('sealed-activate');
  }
  function watch(current) {
    registration = current;
    workers.addEventListener('message', (event) => {
      if (event.data?.type !== 'sealed-version' || event.source !== candidate) return;
      target = 'v' + event.data.version;
      render();
    });
    workers.addEventListener('controllerchange', () => {
      if (!initial && !candidate) return;
      activated = true;
      dismissed = false;
      status = '';
      if (applying) return reload();
      render();
    });
    registration.addEventListener('updatefound', trackInstall);
    if (location.pathname.endsWith('/update.html')) {
      history.replaceState(null, '', new URL('../', import.meta.url).pathname);
    }
    trackInstall();
    if (registration.waiting) offer(registration.waiting);
    window.addEventListener('online', () => {
      checkedAt = 0;
      check();
    });
    document.addEventListener('visibilitychange', () => check());
    window.setInterval(() => check(), 60 * 60 * 1000);
    check();
    render();
  }
  $('update-now').addEventListener('click', apply);
  $('check-update').addEventListener('click', () =>
    candidate || activated ? apply() : check(true),
  );
  $('update-later').addEventListener('click', () => {
    dismissed = true;
    render();
  });
  function unavailable() {
    status = 'Offline setup failed. Reconnect and reload to try again.';
    render();
  }
  return { render, watch, unavailable };
}
