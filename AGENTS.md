# Sealed: contributor and AI working agreement

Applies to this standalone repository, including scripts, tests, documentation, and GitHub Pages deployment. Do not change the separate majid.at application while working here.

## Confirm, document, review, then publish

1. **Confirm scope first.** A clear user request authorizes implementation within that scope; restate the intended changes before starting. Clarify material ambiguity before dependent work. Do not repeatedly ask for routine, reversible implementation choices already authorized.
2. Inspect the current branch, working tree, sibling modules, tests, and this guide. Preserve unrelated work. Use a `codex/` branch for agent changes.
3. Implement a coherent, reviewable change. Keep behavior and privacy claims accurate. Never use real private keys, contact data, phone numbers, or messages as test fixtures.
4. **Update README.md and CHANGELOG.md before committing or publishing behavior changes.** Update this guide if the workflow or architecture changes. Document compatibility, migrations, privacy boundaries, and new dependencies. Keep the live app and public repository links prominent in the README.
5. Run relevant functional tests and the build. For UI changes, check mobile, keyboard navigation, dialogs, both text directions, and all affected languages. For storage changes, run the isolated browser storage test. State what could not be verified.
6. Present the concrete changes, preview address, test results, and remaining limitations for review. A local commit on the feature branch is allowed after documentation and checks; it does not authorize publishing.
7. **Obtain explicit user confirmation before any new push, merge to main, release, or deployment.** Approval for an earlier release does not authorize a later one. Do not push merely to make a review possible: share the local preview or diff first. A push to `main` publishes through GitHub Actions.
8. After approval, publish only the reviewed changes, monitor CI/Pages to completion, and verify the actual live page and its assets. Report the verified commit and live URL. Never describe a local preview as the published version.

## Structure and code quality

- Keep JavaScript as native ES modules. No framework, bundler, dependency manager, or backend is needed at runtime.
- Separate cryptographic protocol operations, browser storage, contact privacy, sharing, translation, and feature controllers. Keep UI orchestration out of pure helpers. Reuse existing modules before introducing new ones.
- Use descriptive names, explicit state ownership, small functions, and early validation. Prefer `const`, use `let` only for reassignment, and avoid implicit globals. Prefer braces for new control flow. Handle asynchronous failures and release cameras, timers, object URLs, and database handles.
- Format authored JS, HTML, CSS, JSON, and Markdown consistently. Do not reformat or modify vendored implementations. Explain non-obvious intent in comments; do not narrate obvious code.
- Use semantic HTML, real buttons, labelled inputs, native dialogs, appropriate live regions, keyboard support, and visible focus indicators. Use `textContent` for user content; never render it as HTML. No inline event handlers, `eval`, or executable string construction.
- Use responsive CSS, logical directions, reduced-motion support, and system fonts. Check long translated text at narrow widths. Keep keys, fingerprints, and compact ciphertext left-to-right even in RTL interfaces.
- Add packages only when an established platform API cannot meet the need. Pin and verify a new vendor version, archive integrity, license, and provenance. Explain the dependency in the review. No runtime CDN or remote executable assets. The user approved a bundled offline QR fallback. Preserve native detection plus pinned jsQR fallback; never send camera frames or chosen images to a server.

## Privacy and protocol invariants

- Use Web Crypto and the bundled, established library APIs. Do not invent cryptographic primitives or add unauthenticated encryption modes. No claims that more choices automatically mean more security.
- Preserve both old word-pair and new single-word byte dictionaries. New public message exports omit labels; canonical stored envelopes retain their original format. Presentation must never be described as undetectable.
- Preserve v1/v2 envelope bytes and derivation contexts, MJP1 public keys, and the English/Persian transport dictionaries. New profiles need explicit versions, compatibility documentation, capability handling, and functional interoperability tests.
- Preserve the existing database namespace. Migrate local data without replacing identities, losing history, or silently overwriting concurrent changes. Keep active private and contact-storage CryptoKeys non-exportable. The user-approved recovery vault may encode new private scalars as BIP39 words and persist only wrapped scalars (password-wrapped or wrapped by a non-exportable local device key); never store raw recovery words or private scalars. Persist ciphertext, not message plaintext. Preserve the legacy database separately: non-exportable old keys cannot be upgraded into recoverable keys.
- Export from validated encrypted envelopes, not editable fields or message drafts. SMS links must validate the international recipient and include only ciphertext. Never truncate ciphertext or send automatically. Keep clipboard and sharing actions tied to user interaction.
- Keep `connect-src 'none'` and no analytics, fingerprinting, remote translation, or cloud APIs. Android detection uses only basic local platform hints. Cameras require a user action and stop on close/hide/timeout.
- Clearly distinguish encrypted message contents from public keys, routing numbers, normal hosting requests, and local metadata. Legacy contact encryption is not a password lock. The new vault protects stored data but cannot protect an unlocked app from same-origin scripts. Describe exactly what recovery words and backup files restore. Do not promise anonymity, forward secrecy, guaranteed secure deletion, or an audit.
- Never commit credentials, private data, browser storage dumps, secret-bearing URLs, or generated test identities. Use synthetic fixtures; keep tests outside `site/`.

## Offline app and recovery invariants

- Start a two-person chat in one step. Passwords, recovery words, and backups are optional settings, never mandatory onboarding. Preserve existing password protection. Adding a password must keep identity/history and remove the locally stored wrapping key. Never export a device key; a password-free app requires a separate password for a portable encrypted backup.

- Build the complete versioned precache list. Never cache messages, backup exports, private data, or cross-origin responses in the service worker. Keep the scope relative for GitHub Pages project paths.
- Do not force service-worker updates into an active conversation. Test offline reload by stopping the preview server, then restore the preview afterward.
- Set the release in package.json. Keep the online update.html entry outside the offline cache, use the same storage scope, and test waiting, explicit activation, and version mismatch before publishing.
- A recovery phrase represents a new Sealed identity only; it is not a cryptocurrency wallet. Do not change BIP39 encoding, the key mapping, vault context strings, backup format, or password derivation settings without explicit versioning and compatibility tests.
- Failed password/recovery/backup operations must preserve current data. Use atomic revision checks to avoid overwriting concurrent changes; merge only same-identity backups. Do not silently replace any legacy or protected identity.
- Maintain clear setup, lock, background timeout, backup, recovery, and legacy-workspace instructions in all seven languages. Never claim universal install support or permanent browser retention.

## Languages

- Maintain all seven catalogs: `en`, `fa`, `fr`, `ar`, `tr`, `es`, `ru`. English source phrases are stable message keys.
- Translate the entire user-facing flow: labels, ARIA text, help, statuses, validation, and confirmation dialogs. Preserve placeholders and technical algorithm names. Avoid assembling translated sentences from fragments.
- Persian and Arabic use RTL. Do not translate names, user messages, public keys, verification values, or encoded transport words. Preserve drafts when switching language. Use locale-aware numbers and dates.
- Tests enforce catalog and placeholder completeness; visual inspection is still required. Do not claim native-speaker review unless it occurred.

## Checks and commits

```sh
node --test tests/*.test.mjs
node scripts/build.mjs
node scripts/serve.mjs --storage-test
```

Open `/__sealed_storage_test__/` and `/__sealed_vault_test__/` on the local server for isolated IndexedDB migration and concurrency checks. This route is opt-in and not published. Test only functional correctness and interoperability; tests are not a security audit.

Use small, meaningful commits with an imperative subject, for example:

- `feat(privacy): encrypt saved contact details`
- `feat(i18n): add seven-language interface`
- `fix(sharing): reject oversized SMS drafts`
- `docs: explain local storage and publishing workflow`

Stage specific paths, inspect the staged diff, and keep unrelated changes out. Avoid messages such as “update”, “fix stuff”, or unverified claims. Do not rewrite published history or force-push without explicit authorization.

## Project addresses

- Live app: https://majidend.github.io/sealed-sms/
- Repository: https://github.com/MajideND/sealed-sms
- Local default: http://127.0.0.1:4178/sealed-sms/
