import { t } from './i18n.js';
import { MAX_MESSAGE_BYTES } from './sms-crypto.js';

const groups = [
  [
    'Faces',
    '😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😋 😛 😜 🤪 🤨 🧐 🤓 😎 🥳 🙁 😭 🥹 🥲 😤 😡 🥺 😱 😳 🤔 🤭 🤫 😶 😴 🤯 🫠 🫡 😮‍💨 🤗 🤩 🤖',
  ],
  [
    'Gestures',
    '👋 🤚 ✋ 🖖 👌 🤌 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 👏 🙌 🫶 👐 🤝 🙏 💪 ✍️ 🤳 👀 🧠 🫂 🤷 🤦 🧑‍💻 👩‍💻 👨‍💻 💃 🕺',
  ],
  [
    'Hearts',
    '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🩷 🩵 🤎 💔 ❤️‍🔥 ❤️‍🩹 💕 💞 💓 💗 💖 💘 💝 💟 💌 💋 💯 ✨ ⭐ 🌟 💫 🔥 ⚡ 🎉 🎊 🎁 🎈 🎀 🏆 ✅ ❌ 💬',
  ],
  [
    'Nature',
    '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐣 🐧 🦋 🐝 🐌 🐙 🐬 🦄 🐢 🌱 🌿 ☘️ 🌵 🌴 🌳 🌷 🌹 🌻 🌸 🌈 ☀️ 🌙 ☁️ ❄️ 🌊',
  ],
  [
    'Food',
    '🍎 🍊 🍋 🍉 🍇 🍓 🍒 🥭 🍑 🍌 🥑 🍅 🥕 🌽 🥐 🥨 🥞 🍳 🥗 🍕 🍔 🍟 🌮 🍣 🍜 🍿 🍪 🍩 🎂 🍰 🧁 🍫 🍦 🍭 ☕ 🍵 🧋 🥤 🍹 🧃',
  ],
  [
    'Activities',
    '⚽ 🏀 🏈 ⚾ 🎾 🏓 🎯 🎮 🎲 🎨 🎭 🎤 🎧 🎸 🎹 🎵 🎬 📷 🏃 🚲 🚗 🚕 🚆 ✈️ 🛸 🚀 🌍 🏠 ⛺ 🏖️ 🌅 🗺️ 📱 💻 🔐 🔑 💡 📚 ⏰ 📍',
  ],
];

export function insertEmoji(input, symbol) {
  const start = input.selectionStart;
  const end = input.selectionEnd;
  const next = input.value.slice(0, start) + symbol + input.value.slice(end);
  if (new TextEncoder().encode(next).length > MAX_MESSAGE_BYTES) return false;
  input.setRangeText(symbol, start, end, 'end');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

export function setupEmojiPicker({ $, report }) {
  const panel = $('emoji-picker');
  const toggle = $('emoji-toggle');
  const input = $('plain-message');
  const grid = $('emoji-grid');
  const categories = $('emoji-categories');
  let selected = 0;
  function draw(index) {
    selected = index;
    for (const button of categories.children) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.index) === index));
    }
    grid.replaceChildren();
    for (const symbol of groups[index][1].split(' ')) {
      const item = document.createElement('button');
      item.type = 'button';
      item.textContent = symbol;
      item.addEventListener('click', () => {
        if (!insertEmoji(input, symbol)) {
          report('Message too long. Remove some text first.', true, 'chat-status');
        }
      });
      grid.append(item);
    }
    grid.scrollTop = 0;
  }
  function close() {
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
  }
  function dismiss() {
    close();
    input.focus({ preventScroll: true });
  }
  for (const [index, [name, symbols]] of groups.entries()) {
    const category = document.createElement('button');
    category.type = 'button';
    category.textContent = symbols.split(' ')[0];
    category.dataset.index = index;
    category.dataset.i18nAriaLabel = name;
    category.setAttribute('aria-label', t(name));
    category.addEventListener('click', () => draw(index));
    categories.append(category);
  }
  toggle.addEventListener('click', () => {
    if (!panel.hidden) return dismiss();
    input.blur();
    draw(selected);
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    categories.children[selected].focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'nearest' });
  });
  $('emoji-close').addEventListener('click', dismiss);
  input.addEventListener('focus', close);
  document.addEventListener('click', (event) => {
    if (!panel.hidden && !panel.contains(event.target) && !toggle.contains(event.target)) close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      event.preventDefault();
      dismiss();
    }
  });
  return { close };
}
