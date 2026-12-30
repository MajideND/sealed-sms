import test from 'node:test';
import assert from 'node:assert/strict';
import { setupUpdates } from '../site/assets/updates.js';

function fixture(context) {
  const elements = new Map();
  function $(id) {
    if (!elements.has(id)) elements.set(id, new EventTarget());
    return elements.get(id);
  }
  $('app-version').textContent = 'v1.3.1';
  const workers = new EventTarget();
  const registration = new EventTarget();
  const document = new EventTarget();
  const window = new EventTarget();
  const messages = [];
  let reloads = 0,
    blocked = false;
  document.querySelector = () => ({ content: 'first' });
  window.setInterval = () => {};
  workers.controller = registration.active = {};
  registration.update = async () => {};
  const environment = {
    document,
    window,
    navigator: { serviceWorker: workers },
    location: {
      pathname: '/sealed-sms/',
      replace() {
        reloads++;
      },
    },
  };
  for (const [name, value] of Object.entries(environment)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    context.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
  }
  const app = setupUpdates({ $, canUpdate: () => !blocked });
  const worker = new EventTarget();
  worker.postMessage = (message) => messages.push(message);
  return {
    $,
    messages,
    registration,
    worker,
    start: () => app.watch(registration),
    click: (id) => $(id).dispatchEvent(new Event('click')),
    activate() {
      registration.waiting = null;
      workers.controller = worker;
      workers.dispatchEvent(new Event('controllerchange'));
    },
    setBlocked(value) {
      blocked = value;
    },
    reloads: () => reloads,
  };
}

test('a waiting release can be deferred, blocks during drafts and reloads only after activation', (context) => {
  const app = fixture(context);
  app.registration.waiting = app.worker;
  app.start();
  assert.equal(app.$('update-notice').hidden, false);
  app.click('update-later');
  assert.equal(app.$('update-notice').hidden, true);
  app.setBlocked(true);
  app.click('check-update');
  assert.match(app.$('update-status').textContent, /draft/);
  assert.ok(!app.messages.includes('sealed-activate'));
  app.setBlocked(false);
  app.click('check-update');
  assert.ok(app.messages.includes('sealed-activate'));
  assert.equal(app.reloads(), 0);
  app.activate();
  assert.equal(app.reloads(), 1);
});

test('an update discovered during use leaves other tabs open until their users choose to reload', (context) => {
  const app = fixture(context);
  app.start();
  app.registration.installing = app.worker;
  app.registration.dispatchEvent(new Event('updatefound'));
  app.worker.state = 'installed';
  app.registration.waiting = app.worker;
  app.worker.dispatchEvent(new Event('statechange'));
  assert.equal(app.$('update-notice').hidden, false);
  app.activate();
  assert.equal(app.reloads(), 0);
  app.click('update-now');
  assert.equal(app.reloads(), 1);
});
