# Sealed

[Open Sealed](https://majidend.github.io/sealed-sms/) · [Build and deployment](https://github.com/MajideND/sealed-sms/actions/workflows/pages.yml)

**Your words. Only theirs.** A standalone browser app by [Majid Jalilian](https://majid.at) for encrypting short messages and carrying them over SMS or any messenger.

No account, application backend, tracking, CDN, or runtime dependency download. Native JavaScript modules, CSS, Web Crypto, and IndexedDB. Public-key QR generation uses the bundled Project Nayuki QR library with its MIT notice retained.

## Run locally

Use Node.js 22 or newer. There are no packages to install.

```sh
node scripts/serve.mjs
```

On Linux/macOS, `./start.sh` also starts the app. It uses Node from your PATH, or the existing Codex desktop runtime when available.

Open **http://127.0.0.1:4178/sealed-sms/**. HTTPS or loopback localhost is required for Web Crypto. Double-clicking the HTML file is not supported. Use `PORT=4179 node scripts/serve.mjs` for a different port.

```sh
node --test tests/*.test.mjs
node scripts/build.mjs
node scripts/serve.mjs --dist
```

The build copies only public app files into `dist/` and adds `.nojekyll`. It excludes tests, scripts, credentials, and repository configuration.

## GitHub Pages

Create a public repository, push this folder to its `main` branch, then choose **Settings → Pages → Build and deployment → Source: GitHub Actions**. The included workflow tests and builds before deploying. Pull requests run checks without publishing.

For a repository named `sealed-sms` under `majidend`, the project URL will normally be `https://majidend.github.io/sealed-sms/`. All asset paths are relative, so other repository names and Pages subpaths work too. There is no `CNAME` file and no change to majid.at.

## Use it

1. Both people create a private space in their own browsers.
2. Share only your public key, as text or QR; add the other person's key as a contact.
3. Compare every group of the shared verification code in person or over a trusted call.
4. Write and seal a message. Copy, share, or download its encrypted text from the popup.
5. Send that text yourself. The recipient pastes it into **Open a received message**.

Compact text is shortest. English and Persian word pairs carry the same encrypted bytes but are much longer. SMS counts are estimates, not carrier billing guarantees. QR reading uses native `BarcodeDetector` only, with a paste fallback on unsupported browsers. The local demo uses temporary identities and saves nothing.

Settings include AES-256-GCM (default) or AES-128-GCM, preferred output, verified-contact requirement, timestamps, compact bubbles, keyboard behavior, and an optional screen privacy curtain. Contacts can be searched and renamed. Received envelopes are deduplicated.

## Privacy and limitations

- ECDH P-256, HKDF-SHA-256 and authenticated AES-GCM are provided by Web Crypto. The existing message format is retained for interoperability; no custom cryptographic primitives are implemented.
- Private keys are non-exportable `CryptoKey` objects in IndexedDB. Contacts and encrypted message envelopes are stored locally. Plaintext is decrypted for display and is not saved in history.
- Clearing site data, losing the browser profile, or moving to a different origin loses access to old messages. There is no key export, password recovery, account, cloud backup, or device sync.
- This is an unaudited tool, not an audited secure messenger. There is no forward secrecy. Anyone who can use your unlocked browser may open messages. The privacy curtain only hides the screen and discards unsent drafts; it is not authentication.
- Browser storage is tied to an origin. Namespacing isolates app records logically, not from other scripts on the same origin. GitHub Pages projects under one username share an origin. Protect all code published under that origin.
- Page files come from the static host, which may log normal requests and IP addresses. Message operations do not make network requests; the page CSP blocks connections. No analytics, external fonts, or cloud APIs are loaded.
- SMS carriers and messenger services still observe routing, timing, length, and the encrypted content you send. Word encodings do not provide anonymity or conceal encryption.
- Private keys from the original majid.at tool cannot migrate to a new origin. Create a fresh identity and exchange its public key. Keep original site data for old messages. Public keys and message envelopes remain compatible.

## Repository layout

`site/` contains the complete static app. `scripts/` has a dependency-free build and local server. `tests/` covers browser-crypto interoperability, formats, preferences, QR behavior, and static packaging. `.github/workflows/pages.yml` contains CI and Pages deployment.

The third-party QR generator's copyright and MIT license are embedded in `site/assets/qrcodegen-1.8.0.js`.
