# Changelog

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
