# Release checklist

- [ ] Bump the version in `package.json` and `package-lock.json` together, record release notes, and start from a clean checkout.
- [ ] Run `npm ci`, `npm audit`, `npm test`, `npm run typecheck`, and `npm run build`. Install the OS-specific compiler and credential-store prerequisites from the README.
- [ ] Build on each target OS/architecture. The npm postinstall and electron-builder rebuild better-sqlite3 and keytar for the Electron ABI. Keep local credentials, profiles and history out of artifacts.
  - Windows: `npm run dist -- --win nsis --publish never`.
  - macOS: `npm run dist -- --mac dmg --publish never`.
  - Linux: `npm run dist -- --linux AppImage --publish never`. Use `--dir` if only validating the unpacked bundle.
- [ ] Sign Windows distributions with the release Authenticode certificate. On macOS use a Developer ID Application certificate with hardened runtime; check the app and helper entitlements, notarize and staple the DMG before distributing it. Supply signing credentials through the release environment, never the repository. Screen Recording remains user-granted in System Settings; there is no generic public hardened-runtime screen-recording entitlement that bypasses TCC.
- [ ] Install from each artifact on a clean profile. Confirm the ethical notice, no-key demo transcript and streamed answer, history persistence/export, and global hotkeys. With test credentials, exercise key save/clear, mic and the appropriate system audio source, screenshot OCR with provider calls enabled only as intended, and optional Gemini analysis. Check installer launch/signature on Windows/macOS; Linux content protection is not supported.
- [ ] Confirm production dependencies and bundled English OCR data are present, and no `.env`, DB, screenshots or keys are packaged. Record checksums before publishing artifacts through the project's release infrastructure.
