# Sealed: End-to-End SMS Messages

## [Open the live app ↗](https://majidend.github.io/sealed-sms/)

**Start a private chat:** [majidend.github.io/sealed-sms](https://majidend.github.io/sealed-sms/). Choose **Start a chat**, share your public key, and add the other person's key. Passwords and backups are optional; no account or setup checklist is required.

Still seeing the old sidebar? [Refresh Sealed on this device](https://majidend.github.io/sealed-sms/update.html) without clearing your saved chats. Find **Password & backups** at the top of **Settings**.

[GitHub project](https://github.com/MajideND/sealed-sms) · [Releases and changes](CHANGELOG.md) · [Build and deployment](https://github.com/MajideND/sealed-sms/actions/workflows/pages.yml) · [Contributor / AI guide](AGENTS.md)

A small browser app by [Majid Jalilian](https://majid.at) for encrypting short messages and carrying them over SMS or any messenger. No account or application backend. Everything needed for message processing is bundled locally: no analytics, external fonts, CDN, or runtime API calls.

### Seven languages

English · فارسی · Français · العربية · Türkçe · Español · Русский

The interface starts in a supported device language and remembers your selection. All labels, help, settings, and actionable errors are translated. Persian and Arabic have right-to-left layouts. Changing language keeps your drafts intact. Public keys, verification codes, and encrypted transport dictionaries are never translated.

### Send your first message

1. Both people open [Sealed](https://majidend.github.io/sealed-sms/) and choose **Start a chat**. A local identity is created immediately. You can skip passwords, recovery words, and backups entirely.
2. Exchange **public keys** by text or QR; add the other person's key as a contact. Never share a private key.
3. Compare every group of the shared verification code in person or over a trusted call. Mark the connection verified. This is required by default for new preferences; existing choices are preserved.
4. Write a message and tap the **send arrow**. Sealed encrypts it locally. When the arrow says **SMS**, it also tries to open a draft addressed to your contact. Otherwise, copy, share, or download the encrypted text from the popup.
5. Review the recipient and send the encrypted text yourself. The other person pastes it into **Open a received message** in your conversation.

### SMS shortcut on Android and iOS

Save an international phone number in **Edit contact**, for example `+374 12 345678`. With a saved number on a supported phone, the **SMS** arrow prepares a draft containing only compact ciphertext. The **lock** beside it opens the encrypted copy and share options without launching SMS. Neither action sends a message automatically.

If the browser blocks the handoff, tap **Open SMS app** in the encrypted message popup. Some apps, especially on iOS, open just the recipient. If the body is empty, return to Sealed, tap the lock beside the saved message, copy the encrypted text and paste it into the draft. Very long drafts use the copy fallback to avoid truncation. Your carrier may bill for multiple SMS parts.

Platform detection uses local browser hints, including touch support for iPads using desktop mode. Sealed does not read your address book. Your SMS app sees the recipient and ciphertext.

### Chats and emoji

On a phone, use **Chats** to find a contact or tap **+** to add one. Open a conversation to write, then use the back arrow to return to the list. Reopening the same conversation keeps your unsent draft in memory. Switching contacts or reloading clears it.

Tap the smiley beside your draft to choose an emoji. The picker works offline and inserts at the cursor or replaces selected text. Tap the text field or press Escape to return to typing. Emoji count toward the 2,048-byte message limit. The picker never saves a separate history of your choices.

On desktop, **Ctrl+K** or **⌘K** focuses contact search. **Ctrl+Enter** or **⌘Enter** runs the same action as the send arrow. If you enable **Enter to seal** in Settings, use **Shift+Enter** for a new line. To reopen a saved message’s encrypted text, click its small lock.

### Encryption choices

Choose in **Settings → Encryption profile**. AES-256-GCM remains the default. All choices use authenticated encryption; none is a plaintext or encoding-only mode.

| Profile            | Implementation                | Envelope version | Compatibility                              |
| ------------------ | ----------------------------- | ---------------- | ------------------------------------------ |
| AES-256-GCM        | Web Crypto                    | 1                | Original Sealed and original majid.at tool |
| AES-128-GCM        | Web Crypto                    | 2                | Original Sealed and original majid.at tool |
| AES-192-GCM        | Web Crypto, where supported   | 3                | Updated Sealed on both sides               |
| ChaCha20-Poly1305  | Locally bundled Noble Ciphers | 4                | Updated Sealed on both sides               |
| XChaCha20-Poly1305 | Locally bundled Noble Ciphers | 5                | Updated Sealed on both sides               |

ECDH P-256 and HKDF-SHA-256 derive the message keys. Existing key pairs work with all supported profiles. The original v1/v2 formats and key-derivation contexts are unchanged. Each message has a fresh random salt and nonce. Unsupported browser profiles are disabled, and incoming messages identify their own profile; changing the preferred profile does not change saved messages.

Compact text is shortest. English and Persian single words represent the **same encrypted bytes** and are much longer. Newly exported text has no visible `MJS1.`, `MJS1-EN`, or `پیام۱` label. This is presentation only: word sequences are not natural writing, do not add security, and are not guaranteed to avoid recognition. The interface language does not alter these transport formats. SMS segment counts are estimates, not billing guarantees.

New exports require Sealed 1.3 or later at both ends, including profiles 1–2. The compatibility table above refers to envelope bytes, not the new presentation. Sealed still reads all original prefixed formats and keeps canonical `MJS1.` envelopes in history and encrypted backups. Public keys retain `MJP1.` for QR/text compatibility. The new word lists are fixed byte mappings and must not be reordered.

### Optional password, recovery words, and encrypted backups

Open **Settings** from the bottom of the mobile chat list, the conversation menu, or the sidebar. Before your first chat on a phone, tap **☰** first. **Password & backups** is the first section. Choose an action there to show the password fields or recovery words. Opening settings alone never creates a key.

**No password is required to start.** By default, this browser saves a non-exportable local device key and opens your chats automatically. Records remain encrypted, but anyone using this browser profile can access them. This is not a password lock.

Open **Settings → Password & backups → Add password protection** whenever you want a lock. Choose a unique password of at least 12 characters. Adding it keeps the same public key, contacts, and history. Existing password-protected spaces stay protected; this update never removes their passwords. Once enabled, reloading requires the password, **Lock now** clears displayed chats and key references, and a minute in the background locks the app. Browser suspension can delay timers, so elapsed time is checked again on return.

Recovery words and backups are optional settings, with no reminder or mandatory setup step. Without either, clearing browser data or losing your device can lose the identity and chats. **Back up recovery words** shows them only when requested. A password-protected space requires its current password first.

The 24 English recovery words encode the new P-256 private key using the standard BIP39 wordlist and checksum. They are **Sealed recovery words, not a cryptocurrency wallet**. Do not reuse a wallet phrase. Write them on paper and keep them private; anyone with them can recover the identity and decrypt its captured messages. Words restore the same public key, but do not recreate missing conversations. Keep an encrypted backup file separately to restore contacts and history.

Choose **Restore an existing chat** on the start screen. A backup can be opened with its original password or the 24 words; a new local password during restoration is optional. Words alone restore an empty workspace with the original identity. **Forgot password? Use recovery words** resets access to the existing protected workspace without deleting its history. There is no server recovery service. Losing both the password and words loses access.

Downloading a backup without an app password asks for a password for that file only. It does not enable an app password. Portable backups never include the local device CryptoKey. Backups contain the public identity, password-wrapped key material, and authenticated encrypted conversation data. They contain no plaintext messages, contact names, phone numbers, password, or recovery words. Same-identity imports merge records without replacing existing contacts or duplicating messages; different-identity files are rejected. Imports are bounded to 32 MB, 20 contacts, and 300 messages per contact. Keep older backup passwords: changing the app password does not rewrite files already downloaded.

**Existing identities remain intact.** Their private keys were created as non-exportable browser keys and cannot be converted into recovery words or password-wrapped retrospectively. **Settings → Password & backups → Create a recoverable identity** creates a separate recoverable workspace with a new public key and optional password. Share that new public key with contacts. **Open older workspace** returns to the original local data; it is not covered by the new password. Do not clear the original browser data if you still need those messages. No automatic key replacement or migration crosses this boundary.

### Install and use offline

Open the app once online and wait for **Ready offline**. The service worker saves the complete versioned app shell, every language, both QR readers, and locally bundled libraries. Reopening, key creation, unlocking, recovery, QR images, and message processing then work without internet. SMS delivery still uses the phone's normal SMS service; Sealed only prepares encrypted text.

Select **Install app** for the supported browser prompt or device-specific instructions. Android Chrome can install from its menu; iPhone/iPad use Safari's **Share → Add to Home Screen**. Desktop browsers may show an install icon or menu entry. Browsers that do not implement installation cannot be forced to install; supported browsers still offer cached offline use. Android uses the manifest's icon and background for its splash screen. iOS has branded startup images for common iPhone/iPad portrait and landscape sizes, plus the home-screen icon.

Storage may be evicted or cleared by the browser or device. The app offers a persistent-storage request, but the browser decides whether to grant it. Keep independent recovery words and encrypted backups. Some platforms isolate an installed app's storage from the browser tab; restore a backup there rather than generating a different identity accidentally.

### Updating Sealed

Sealed checks for releases on launch, on returning to the app, after reconnecting and hourly while visible. Choose **Update now** when the banner appears, or **Later** to keep working. You can also use **Settings → Check for updates**. Finish drafts and save preferences first. Only the tab you update reloads. Other open tabs can refresh when ready. Closing all app windows lets the browser activate a downloaded release automatically.

If an older offline copy still shows **Storage & recovery** in the sidebar, finish any drafts and open `update.html` under the same Sealed address while online. This page bypasses the old navigation cache without changing storage location. Never clear site data to update. The build takes its version from `package.json` and verifies the cached page matches the worker before activating it.

### What stays private — and the limits

- Message encryption/decryption, QR decoding, recovery, and backups run on the device. Page CSP keeps `connect-src 'none'`; only same-origin scripts, manifest, and workers are allowed. The worker fetches public app files for offline caching. No message, password, private key, contact, or recovery phrase is sent to a server.
- The new vault stores a wrapped 32-byte private scalar and AES-256-GCM encrypted payload. Without a password, a locally persisted non-exportable AES-256-GCM device key wraps the scalar (`sealed-device-vault`, version 1). Enabling a password removes that device key from the record and uses the existing portable `sealed-vault` format. PBKDF2-HMAC-SHA-256 uses 600,000 iterations and a random 16-byte salt for password wrapping. HKDF-SHA-256 with a dedicated vault context derives a separate data key from the scalar. Each authenticated record uses a fresh 12-byte nonce and context-bound additional data. Native Web Crypto handles these operations; established Noble/Scure APIs handle key recovery and BIP39 encoding. Active CryptoKeys are non-exportable. Temporary byte buffers are cleared where practical; JavaScript cannot guarantee secure memory erasure.
- Public identity, format/version, revision, ciphertext sizes, and UI preferences are not secret. The protected vault encrypts contact and chat metadata; the legacy workspace retains its previous protection model and unencrypted lookup IDs/message metadata.
- Sealed is **unaudited** and has **no forward secrecy**. It is not a replacement for an audited secure messenger. There is no cloud backup or automatic device synchronization. Same-origin malicious code, a compromised device, or someone using the unlocked app can access messages. Password protection is for stored data, not protection from malicious code while unlocked.
- GitHub Pages projects under the same username **share an origin**. Namespaces separate data logically, not from other code on that origin. Protect every project published there. Offline caching is not proof of authenticity of a future update.
- The host serves public files and may log normal requests and IP addresses. Public keys are shareable. Your SMS app, carrier, and messenger still see recipient numbers, routing, timing, length, and the ciphertext you send.
- QR decoding tries native `BarcodeDetector`, then the locally bundled **jsQR** decoder when unsupported, failing, or returning no result. Only valid MJP1 public keys are accepted; QR URLs are not opened. Camera use is optional and stops on close, tab hiding, or timeout. Physical-camera behavior still depends on device permissions and hardware.

### Run this checkout locally

Use Node.js 22 or newer. No package installation is needed for the app, tests, or build.

```sh
node scripts/serve.mjs
```

Open **http://127.0.0.1:4178/sealed-sms/**. HTTPS or loopback localhost is required for Web Crypto. Opening the HTML file directly is not supported. Use `PORT=4180 node scripts/serve.mjs` for a different port.

On Linux/macOS, `./start.sh` also starts the app. It finds Node on your PATH or uses the existing Codex desktop runtime when available.

```sh
node --test tests/*.test.mjs
node scripts/build.mjs
node scripts/serve.mjs --dist
```

The build copies only `site/` into `dist/`, adds `.nojekyll`, and generates a release-specific service-worker precache manifest. Use the **built** preview (`--dist`) to test offline/install behavior; the source worker is a build template. A content-versioned asset directory prevents cached scripts from mixing between releases while preserving the browser storage namespace. Tests, contributor documentation, tooling, and repository configuration are not published as app files. The browser storage integration test is opt-in and uses an isolated test database:

```sh
node scripts/serve.mjs --dist --storage-test
# Open http://127.0.0.1:4178/__sealed_storage_test__/
# Open http://127.0.0.1:4178/__sealed_vault_test__/
```

### Project structure

| Path                                                                                         | Responsibility                                                                               |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `site/index.html`, `site/assets/app.css`                                                     | Semantic interface, responsive layouts, themes, RTL                                          |
| `site/assets/sms-tool.js`                                                                    | Application state and UI orchestration                                                       |
| `site/assets/sms-crypto.js`                                                                  | Versioned message envelopes and established cryptographic APIs                               |
| `site/assets/sms-store.js`, `contact-privacy.js`                                             | IndexedDB, local contact encryption, migration                                               |
| `site/assets/sms-sharing.js`                                                                 | Validated ciphertext exports, phone validation, Android and iOS SMS links                    |
| `site/assets/qr-controller.js`, `sms-qr.js`                                                  | Native QR scanning, offline decoder fallback, and camera lifecycle                           |
| `site/assets/message-words.js`                                                               | Fixed single-word presentation dictionaries; original dictionaries remain in `sms-crypto.js` |
| `site/assets/i18n.js`, `locales/`                                                            | Device-language selection, translated copy, error messages                                   |
| `site/assets/vault-crypto.js`, `vault-store.js`, `workspace-store.js`, `vault-controller.js` | Recovery, encrypted persistence, legacy separation, password UI                              |
| `site/sw.js`, `manifest.webmanifest`, `pwa/`, `assets/pwa-controller.js`                     | Offline caching, installation, startup artwork                                               |
| `tests/`                                                                                     | Functional, compatibility, privacy, localization, and browser storage checks                 |
| `scripts/`, `.github/workflows/pages.yml`                                                    | Local server, static build, CI and GitHub Pages                                              |

### Contributing and publishing

Read [AGENTS.md](AGENTS.md) before changing code. Confirm the scope, update documentation, run the relevant checks, and present a reviewable result. **Ask for explicit confirmation before pushing or publishing a new release.** A push to `main` triggers the Pages workflow; pull requests run checks without deploying.

The live project is [MajideND/sealed-sms](https://github.com/MajideND/sealed-sms). GitHub Pages must use **Settings → Pages → Source: GitHub Actions**. Relative asset paths support project subdirectories; this app does not change majid.at or require a custom domain.

### Bundled third-party code

- **Project Nayuki QR Code generator 1.8.0**: `site/assets/qrcodegen-1.8.0.js`; original MIT notice retained.
- **@noble/ciphers 2.5.0**: the ChaCha implementation and its three required support modules in `site/assets/vendor/noble-ciphers/`. The package's original MIT license, metadata, source filenames, and verified npm archive integrity are retained in that directory. Only the required subset is shipped; unused package modules are intentionally omitted.

- **jsQR 1.4.0**: offline QR decoder in `site/assets/vendor/jsqr/` (Apache-2.0).
- **@scure/bip39 2.5.0**, **@noble/curves 2.5.0**, and **@noble/hashes 2.5.0**: recovery helpers in `site/assets/vendor/recovery/` (MIT). Only the needed exports are bundled. These libraries' audits do not constitute an audit of this app or this release.

The new bundles were generated with **esbuild 0.28.2** from official npm archives checked against their SHA-512 registry integrity. Each bundle retains package licenses and a `PROVENANCE.json` with exact package versions, archive URLs/integrities, entry exports, and build options. The bundler is a preparation tool, not an app/runtime dependency. To regenerate, obtain and verify those exact archives, place their packages under a temporary `node_modules`, create the recorded entry module, and run the recorded esbuild command. Do not reformat generated vendor code. `scripts/generate-pwa-assets.py` regenerates the project's icons and startup art using Pillow and the documented DejaVu Sans font path.

No third-party implementation is fetched at runtime. Functional tests check integration and interoperability; they are not a security audit.
