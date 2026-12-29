# Sealed: End-to-End SMS Messages

## [Open the live app ↗](https://majidend.github.io/sealed-sms/)

**Try it in your browser:** [majidend.github.io/sealed-sms](https://majidend.github.io/sealed-sms/). Choose **Try a local demo** to see a message encrypted and opened with two temporary identities. The demo does not save keys, contacts, or messages.

[GitHub project](https://github.com/MajideND/sealed-sms) · [Releases and changes](CHANGELOG.md) · [Build and deployment](https://github.com/MajideND/sealed-sms/actions/workflows/pages.yml) · [Contributor / AI guide](AGENTS.md)

A small browser app by [Majid Jalilian](https://majid.at) for encrypting short messages and carrying them over SMS or any messenger. No account or application backend. Everything needed for message processing is bundled locally: no analytics, external fonts, CDN, or runtime API calls.

### Seven languages

English · فارسی · Français · العربية · Türkçe · Español · Русский

The interface starts in a supported device language and remembers your selection. All labels, help, settings, and actionable errors are translated. Persian and Arabic have right-to-left layouts. Changing language keeps your drafts intact. Public keys, verification codes, and encrypted transport dictionaries are never translated.

### Send your first message

1. Both people open [Sealed](https://majidend.github.io/sealed-sms/) and create their own protected space. Write down the 24 recovery words, confirm two words, and choose a unique password of at least 12 characters.
2. Exchange **public keys** by text or QR; add the other person's key as a contact. Never share a private key.
3. Compare every group of the shared verification code in person or over a trusted call. Mark the connection verified. This is required by default for new preferences; existing choices are preserved.
4. Write a message and select **Seal message**. Copy, share, or download its encrypted text from the popup.
5. Send that text yourself. The other person pastes it into **Open a received message** in your conversation.

You can store an optional international phone number, such as `+374 12 345678`, when adding or editing a contact. On Android, the encrypted-message popup offers **Open SMS app** for outgoing messages with a saved number. It opens a draft containing only the compact ciphertext; **it never sends automatically**. Review the recipient in your SMS app. Very long messages use the copy fallback instead of risking a truncated SMS link. Browser and SMS-app support can vary.

Only the browser's platform hint or user-agent string is checked locally for the Android shortcut. No device fingerprint or address book is collected. Native sharing remains available where supported.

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

Compact text is shortest. English and Persian word pairs represent the **same encrypted bytes** and are much longer. They do not add security or conceal that you are using encryption. The interface language does not alter these transport formats. SMS segment counts are estimates, not billing guarantees.

### Password, recovery words, and encrypted backups

New private spaces encrypt their keys, contacts, and conversation records at rest. Open **Storage & recovery** to lock the app, change its password, download an encrypted JSON backup, or merge a backup into the current identity. Locking clears displayed messages and releases key references. Tabs hide chats immediately when backgrounded and lock after one minute; reloading also requires the password. Browser suspension can delay timers, so elapsed time is checked again on return. Use **Lock now** before handing over a device.

The 24 English recovery words encode the new P-256 private key using the standard BIP39 wordlist and checksum. They are **Sealed recovery words, not a cryptocurrency wallet**. Do not reuse a wallet phrase. Write them on paper and keep them private; anyone with them can recover the identity and decrypt its captured messages. Words restore the same public key, but do not recreate missing conversations. Keep an encrypted backup file separately to restore contacts and history.

Choose **Restore with words or backup** in an empty protected workspace. A backup can be opened with its original password or the 24 words; choose a new local password during restoration. Words alone restore an empty workspace with the original identity. **Forgot password? Use recovery words** resets access to the existing protected workspace without deleting its history. There is no server recovery service. Losing both the password and words loses access.

Backups contain the public identity, password-wrapped key material, and authenticated encrypted conversation data. They contain no plaintext messages, contact names, phone numbers, password, or recovery words. Same-identity imports merge records without replacing existing contacts or duplicating messages; different-identity files are rejected. Imports are bounded to 32 MB, 20 contacts, and 300 messages per contact. Keep older backup passwords: changing the app password does not rewrite files already downloaded.

**Existing identities remain intact.** Their private keys were created as non-exportable browser keys and cannot be converted into recovery words or password-wrapped retrospectively. **Storage & recovery → Create a recoverable identity** creates a separate protected workspace with a new public key. Share that new public key with contacts. **Open older workspace** returns to the original local data; it is not covered by the new password. Do not clear the original browser data if you still need those messages. No automatic key replacement or migration crosses this boundary.

### Install and use offline

Open the app once online and wait for **Ready offline**. The service worker saves the complete versioned app shell, every language, both QR readers, and locally bundled libraries. Reopening, key creation, unlocking, recovery, QR images, and message processing then work without internet. SMS delivery still uses the phone's normal SMS service; Sealed only prepares encrypted text.

Select **Install app** for the supported browser prompt or device-specific instructions. Android Chrome can install from its menu; iPhone/iPad use Safari's **Share → Add to Home Screen**. Desktop browsers may show an install icon or menu entry. Browsers that do not implement installation cannot be forced to install; supported browsers still offer cached offline use. Android uses the manifest's icon and background for its splash screen. iOS has branded startup images for common iPhone/iPad portrait and landscape sizes, plus the home-screen icon.

Storage may be evicted or cleared by the browser or device. The app offers a persistent-storage request, but the browser decides whether to grant it. Keep independent recovery words and encrypted backups. Some platforms isolate an installed app's storage from the browser tab; restore a backup there rather than generating a different identity accidentally. A pending app update activates after all Sealed tabs/app windows are closed. No worker force-reloads an open conversation.

### What stays private — and the limits

- Message encryption/decryption, QR decoding, recovery, and backups run on the device. Page CSP keeps `connect-src 'none'`; only same-origin scripts, manifest, and workers are allowed. The worker fetches public app files for offline caching. No message, password, private key, contact, or recovery phrase is sent to a server.
- The new vault stores a password-wrapped 32-byte private scalar and AES-256-GCM encrypted payload. PBKDF2-HMAC-SHA-256 uses 600,000 iterations and a random 16-byte salt for password wrapping. HKDF-SHA-256 with a dedicated vault context derives a separate data key from the scalar. Each authenticated record uses a fresh 12-byte nonce and context-bound additional data. Native Web Crypto handles these operations; established Noble/Scure APIs handle key recovery and BIP39 encoding. Active CryptoKeys are non-exportable. Temporary byte buffers are cleared where practical; JavaScript cannot guarantee secure memory erasure.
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

| Path                                                                                         | Responsibility                                                               |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `site/index.html`, `site/assets/app.css`                                                     | Semantic interface, responsive layouts, themes, RTL                          |
| `site/assets/sms-tool.js`                                                                    | Application state and UI orchestration                                       |
| `site/assets/sms-crypto.js`                                                                  | Versioned message envelopes and established cryptographic APIs               |
| `site/assets/sms-store.js`, `contact-privacy.js`                                             | IndexedDB, local contact encryption, migration                               |
| `site/assets/sms-sharing.js`                                                                 | Validated ciphertext exports, phone validation, Android SMS links            |
| `site/assets/qr-controller.js`, `sms-qr.js`                                                  | Native QR scanning, offline decoder fallback, and camera lifecycle           |
| `site/assets/demo-controller.js`                                                             | Temporary, unsaved two-person demo                                           |
| `site/assets/i18n.js`, `locales/`                                                            | Device-language selection, translated copy, error messages                   |
| `site/assets/vault-crypto.js`, `vault-store.js`, `workspace-store.js`, `vault-controller.js` | Recovery, encrypted persistence, legacy separation, password UI              |
| `site/sw.js`, `manifest.webmanifest`, `pwa/`, `assets/pwa-controller.js`                     | Offline caching, installation, startup artwork                               |
| `tests/`                                                                                     | Functional, compatibility, privacy, localization, and browser storage checks |
| `scripts/`, `.github/workflows/pages.yml`                                                    | Local server, static build, CI and GitHub Pages                              |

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
