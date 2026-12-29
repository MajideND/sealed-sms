import { t, errorText } from './i18n.js';
import { generateIdentity, encryptMessage, decryptMessage } from './sms-crypto.js';

export function setupDemo({ $, report, openDialog }) {
  let demo = null,
    demoVersion = 0;
  $('try-demo').addEventListener('click', () => {
    $('demo-result').hidden = true;
    $('demo-opened').hidden = true;
    report('', false, 'demo-status');
    openDialog('demo-dialog');
  });
  $('demo-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const version = ++demoVersion;
    $('demo-seal').disabled = true;
    $('demo-result').hidden = true;
    $('demo-opened').hidden = true;
    report('Creating temporary keys and encrypting…', false, 'demo-status');
    try {
      const [sender, recipient] = await Promise.all([generateIdentity(), generateIdentity()]);
      const packet = await encryptMessage(sender, recipient.publicKeyText, $('demo-message').value);
      if (version !== demoVersion || !$('demo-dialog').open) return;
      demo = { sender, recipient, packet };
      $('demo-output').value = packet.compact;
      $('demo-result').hidden = false;
      report('Encrypted. Open it with the other identity.', false, 'demo-status');
    } catch (error) {
      if (version === demoVersion) report(errorText(error), true, 'demo-status');
    } finally {
      if (version === demoVersion) $('demo-seal').disabled = false;
    }
  });
  $('demo-open').addEventListener('click', async () => {
    if (!demo) return;
    const version = demoVersion;
    try {
      const opened = await decryptMessage(
        demo.recipient,
        demo.sender.publicKeyText,
        demo.packet.compact,
      );
      if (version !== demoVersion || !$('demo-dialog').open) return;
      $('demo-plaintext').textContent = opened.text;
      $('demo-opened').hidden = false;
      report('Demo complete. No keys or messages were saved.', false, 'demo-status');
    } catch (error) {
      if (version === demoVersion) report(errorText(error), true, 'demo-status');
    }
  });
  $('demo-dialog').addEventListener('close', () => {
    demoVersion++;
    demo = null;
    $('demo-seal').disabled = false;
    $('demo-output').value = '';
    $('demo-plaintext').textContent = '';
    $('demo-result').hidden = true;
    $('demo-opened').hidden = true;
  });
}
