# Sealed — your words, only theirs

## [Open the live app ↗](https://majidend.github.io/sealed-sms/)

**Try it in your browser:** [majidend.github.io/sealed-sms](https://majidend.github.io/sealed-sms/). Choose **Try a local demo** to see a message encrypted and opened with two temporary identities. The demo does not save keys, contacts, or messages.

[GitHub project](https://github.com/MajideND/sealed-sms) · [Releases and changes](CHANGELOG.md) · [Build and deployment](https://github.com/MajideND/sealed-sms/actions/workflows/pages.yml) · [Contributor / AI guide](AGENTS.md)

A small browser app by [Majid Jalilian](https://majid.at) for encrypting short messages and carrying them over SMS or any messenger. No account or application backend. Everything needed for message processing is bundled locally: no analytics, external fonts, CDN, or runtime API calls.

### Seven languages

English · فارسی · Français · العربية · Türkçe · Español · Русский

The interface starts in a supported device language and remembers your selection. All labels, help, settings, and actionable errors are translated. Persian and Arabic have right-to-left layouts. Changing language keeps your drafts intact. Public keys, verification codes, and encrypted transport dictionaries are never translated.

### Send your first message

1. Both people open [Sealed](https://majidend.github.io/sealed-sms/) and create their own private space.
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

### What stays private — and the limits

- Message encryption and decryption happen in your browser. The page's Content Security Policy blocks runtime connections. The copy, download, share, and SMS actions use validated encrypted envelopes, never draft plaintext.
- Private keys are non-exportable `CryptoKey` objects in IndexedDB. Contact names, optional phone numbers, public-key details, and verification flags are encrypted locally with a separate non-exportable AES-256-GCM storage key. Contact lookup IDs and basic message metadata remain unencrypted. Message history stores ciphertext, not decrypted text.
- Existing plaintext contact records are migrated locally when loaded. Keys and message history remain in the same database. This is not a secure-erasure guarantee for old browser files or backups.
- The storage key is held in the same browser as the data. This is **not a password-protected vault**: someone using your unlocked browser, or code running on the same origin, can access messages. The optional privacy curtain hides the screen and discards unsent drafts; it is not authentication.
- Sealed is **unaudited** and has **no forward secrecy**. It is not a replacement for an audited secure messenger. There is no key export, password recovery, cloud backup, or device synchronization.
- Clearing site data, losing the browser profile, or moving to a different origin loses access to old messages permanently. Private keys from majid.at cannot migrate to GitHub Pages; keep the original site's data to read its old messages.
- GitHub Pages projects under the same username share an origin. Namespaced storage separates records logically, not from other code on that origin. Protect every project published there.
- The host serves page files and may log normal requests and IP addresses. Public keys are intentionally shareable. Your SMS app, carrier, and messenger still see recipient numbers, routing, timing, length, and the ciphertext you send. Phone numbers cannot be hidden from the service delivering the SMS.
- QR generation is local. Reading QR images or camera frames uses native `BarcodeDetector` only. If unavailable, paste a public key. Camera access is optional and stops on close, tab hiding, or timeout.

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

The build copies only `site/` into `dist/` and adds `.nojekyll`. A content-versioned asset directory prevents cached scripts from mixing between releases while preserving the browser storage namespace. Tests, contributor documentation, tooling, and repository configuration are not published as app files. The browser storage integration test is opt-in and uses an isolated test database:

```sh
node scripts/serve.mjs --storage-test
# Open http://127.0.0.1:4178/__sealed_storage_test__/
```

### Project structure

| Path                                             | Responsibility                                                               |
| ------------------------------------------------ | ---------------------------------------------------------------------------- |
| `site/index.html`, `site/assets/app.css`         | Semantic interface, responsive layouts, themes, RTL                          |
| `site/assets/sms-tool.js`                        | Application state and UI orchestration                                       |
| `site/assets/sms-crypto.js`                      | Versioned message envelopes and established cryptographic APIs               |
| `site/assets/sms-store.js`, `contact-privacy.js` | IndexedDB, local contact encryption, migration                               |
| `site/assets/sms-sharing.js`                     | Validated ciphertext exports, phone validation, Android SMS links            |
| `site/assets/qr-controller.js`, `sms-qr.js`      | Native QR scanning and camera lifecycle                                      |
| `site/assets/demo-controller.js`                 | Temporary, unsaved two-person demo                                           |
| `site/assets/i18n.js`, `locales/`                | Device-language selection, translated copy, error messages                   |
| `tests/`                                         | Functional, compatibility, privacy, localization, and browser storage checks |
| `scripts/`, `.github/workflows/pages.yml`        | Local server, static build, CI and GitHub Pages                              |

### Contributing and publishing

Read [AGENTS.md](AGENTS.md) before changing code. Confirm the scope, update documentation, run the relevant checks, and present a reviewable result. **Ask for explicit confirmation before pushing or publishing a new release.** A push to `main` triggers the Pages workflow; pull requests run checks without deploying.

The live project is [MajideND/sealed-sms](https://github.com/MajideND/sealed-sms). GitHub Pages must use **Settings → Pages → Source: GitHub Actions**. Relative asset paths support project subdirectories; this app does not change majid.at or require a custom domain.

### Bundled third-party code

- **Project Nayuki QR Code generator 1.8.0**: `site/assets/qrcodegen-1.8.0.js`; original MIT notice retained.
- **@noble/ciphers 2.5.0**: the ChaCha implementation and its three required support modules in `site/assets/vendor/noble-ciphers/`. The package's original MIT license, metadata, source filenames, and verified npm archive integrity are retained in that directory. Only the required subset is shipped; unused package modules are intentionally omitted.

No third-party implementation is fetched at runtime. Functional tests check integration and interoperability; they are not a security audit.
