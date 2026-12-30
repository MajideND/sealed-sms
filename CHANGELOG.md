# Changelog

## 1.3.2 — 2026-12-30

- Use the send arrow to encrypt and try opening an addressed SMS draft on Android and iOS. The lock opens copy and share options. Review and send in the SMS app.
- Keep contacts and the active conversation side by side on desktop, with independent scrolling and a pinned composer. Press Ctrl+K or ⌘K to find a contact.

- Open chats in a full-screen mobile view with search, back navigation, date dividers, message times and a growing composer. Access your public key and Settings from the chat list.
- Choose emoji from six offline categories in all seven interface languages. Insert at the cursor or replace selected text within the existing message size limit.
- Show an × in the Install app dialog and keep its translated close label for screen readers.
- Existing keys, encrypted messages and backups work without migration. No new dependencies.

## 1.3.1 — 2026-12-30

- Show a translated release notice, Update now and Later, plus a manual check and current version in Settings. Updating one tab does not reload other tabs or clear local storage.
- Verify that the offline worker and downloaded page belong to the same build before switching. Provide an online refresh link for older cached versions.

- Manage passwords, recovery words and encrypted backups in the first section of Settings. The separate sidebar entry and second dialog have been removed. Before the first chat, choose Start or Restore explicitly; browsing settings no longer creates keys.

- Start a two-person chat immediately, without a demo, password, recovery-word confirmation, or backup checklist.
- Add password protection later without changing identity, contacts, or messages. Existing protected spaces remain protected.
- Optional recovery words and encrypted file backups; password-free app users choose a separate backup password. Device keys never appear in portable exports.
- New compact, English, and Persian exports omit visible labels. Single-word byte dictionaries replace hyphenated word pairs for new exports. Canonical stored envelopes and legacy decoding are preserved. Both participants need the updated app for new text formats; this does not guarantee concealment.
- Updated all seven languages, mobile welcome layout, contributor rules, and functional/browser tests.

## 1.2.0 — 2026-12-30

### Added

- Password-protected local vaults, 24-word BIP39 identity recovery, explicit lock, one-minute background auto-lock, and password changes/recovery.
- Encrypted JSON backup export, password/word restoration, and same-identity merge without duplicate messages. Contacts and chat metadata are encrypted with the new vault.
- Installable offline PWA with complete release precaching, all-language offline access, install guidance, persistent-storage request, Android maskable icons, and iPhone/iPad startup artwork.
- Updated search/social title: **Sealed: End-to-End SMS Messages**.
- Translated new flows in all seven languages and functional/browser tests for QR, recovery, backups, locking, and concurrency.

### Fixed

- Mobile/native `BarcodeDetector.detect()` failures fall back to locally bundled jsQR for camera frames and QR images. A browser image-element fallback handles failed bitmap decoding.

### Compatibility and privacy

- Existing non-exportable identities and histories are preserved in the legacy workspace. New protected identities have different public keys; no old identity is silently replaced or falsely claimed to be recoverable/password-protected.
- Existing message envelope versions, public keys, and transport dictionaries are unchanged.
- Recovery words restore an identity; an encrypted file is also needed to restore saved conversations. No remote recovery or cloud sync is introduced.
- Installation and persistent storage remain subject to browser/platform support. Physical Android/iOS hardware checks are still recommended before release.

## 1.1.0 — 2026-12-29

### Added

- AES-192-GCM, ChaCha20-Poly1305, and XChaCha20-Poly1305 message profiles; AES-256-GCM remains the default. Unsupported native profiles are disabled.
- Optional contact phone numbers, editable in the contact dialog. Android outgoing-message popups can open a ciphertext-only SMS draft.
- Local AES-256-GCM encryption of contact records, including names and phone numbers, with automatic migration of existing contacts.
- Complete English, Persian, French, Arabic, Turkish, Spanish, and Russian interface catalogs, device-language detection, a persistent language selector, and RTL layouts.
- Contributor and AI guidance, live-preview-first README, and functional checks for the new profiles, storage, SMS links, and translations.

### Changed

- Content-versioned deployment assets prevent browsers from mixing old scripts with a new interface.

- New preferences require verification of the contact's shared code before encrypting. Existing saved preferences are preserved.
- Export actions derive their content from the encrypted envelope rather than a displayed textarea. Overlong SMS links fall back to copying ciphertext.
- QR scanning and the temporary demo have separate controllers. Application code and HTML are formatted for review.

### Compatibility and privacy

- Existing identities, v1/v2 envelopes, English/Persian transport dictionaries, and history remain compatible.
- New profile versions 3–5 require the updated app at both ends. They do not change the existing contact key pairs.
- The data namespace remains unchanged. Existing contact records are migrated without replacing keys or re-encrypting message history.
- Local contact encryption does not password-lock the browser or isolate data from scripts on the same origin. SMS recipients and routing metadata remain visible to the delivery service.

## 1.0.0

- Initial standalone Sealed app and GitHub Pages deployment.
- Local identities, public-key QR exchange, verified contacts, encrypted history, popup sharing, native QR scanning, and a temporary demo.
- AES-256-GCM and AES-128-GCM with compact, English-word, and Persian-word transport formats.
