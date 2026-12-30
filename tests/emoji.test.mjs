import test from 'node:test';
import assert from 'node:assert/strict';
import { insertEmoji } from '../site/assets/emoji-picker.js';
import {
  MAX_MESSAGE_BYTES,
  generateIdentity,
  encryptMessage,
  decryptMessage,
} from '../site/assets/sms-crypto.js';

function draft(value, start, end = start) {
  const field = new EventTarget();
  return Object.assign(field, {
    value,
    selectionStart: start,
    selectionEnd: end,
    setRangeText(symbol, from, to) {
      this.value = this.value.slice(0, from) + symbol + this.value.slice(to);
      this.selectionStart = this.selectionEnd = from + symbol.length;
    },
  });
}

test('emoji replace the selection in a multilingual draft and round-trip in a sealed message', async () => {
  const field = draft('سلام old hello', 5, 8);
  let changes = 0;
  field.addEventListener('input', () => changes++);
  assert.ok(insertEmoji(field, '👩‍💻'));
  assert.ok(insertEmoji(field, '❤️'));
  assert.equal(field.value, 'سلام 👩‍💻❤️ hello');
  assert.equal(changes, 2);
  const sender = await generateIdentity();
  const recipient = await generateIdentity();
  const message = await encryptMessage(sender, recipient.publicKeyText, field.value);
  const opened = await decryptMessage(recipient, sender.publicKeyText, message.compact);
  assert.equal(opened.text, field.value);
});

test('a multi-byte emoji fits at the exact byte limit and never truncates the draft', () => {
  const text = 'a'.repeat(MAX_MESSAGE_BYTES - 4);
  const field = draft(text, text.length);
  assert.ok(insertEmoji(field, '😀'));
  assert.equal(insertEmoji(field, '👋'), false);
  assert.equal(field.value, text + '😀');
  assert.equal(field.selectionStart, field.value.length);
});
