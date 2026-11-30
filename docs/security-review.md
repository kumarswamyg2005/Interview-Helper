# IPC and credential review

Reviewed the main, preload, renderer bridge and provider adapters. This is a source review plus the local checks described below, not a penetration test.

| Check | Result |
| --- | --- |
| Window boundary | `src/main/index.ts` enables context isolation and sandboxing, disables Node integration, denies `window.open`, webview attachment and renderer-initiated navigation. |
| CSP | Main installs a response CSP, including `frame-ancestors 'none'`; the packaged renderer has a build-time meta policy too. Scripts/assets are local, no arbitrary connect origins are allowed, and only dev adds localhost HMR WebSocket access. Inline styles are allowed; inline scripts are not. |
| Sender and payload validation | The main IPC boundary requires the app window, its main frame and exact renderer URL. Every invoke and audio channel uses `ipcSchemas` with Zod, including no-argument requests; malformed audio events are dropped. Preload exposes only typed methods, not the raw IPC endpoint or event object. |
| Key input and output | A password field holds a value while the user enters it and sends it only to the key setter. Reads, writes and deletes return status booleans and fixed warnings, never persisted key content. `src/main/providers.ts` and the STT adapters resolve credentials in main. |
| Key storage | Keytar uses service `InterviewCopilot`. The fallback is encrypted with OS-backed safeStorage and rejects Linux `basic_text`. No keys are stored in settings or SQLite. The development-only environment lookup is now gated explicitly, including inherited environment variables. |
| Logging and error handling | Reviewed `console.*` in app source and the key, practice, streaming and screenshot error paths. Logs contain fixed messages, hotkey action names or demo counters/timing. Invoke exceptions are mapped to fixed/public errors instead of forwarding provider or keychain exception text. |
| External links and provider traffic | Provider key pages use `shell.openExternal` with a Zod-validated account and a fixed HTTPS map. Credentials go to the corresponding configured provider as authorization headers, not into prompts. LLM fetch rejects redirects; STT WebSockets use the library's default of not following redirects. |
| Capture permissions | Only the trusted local main frame during an audio-capable session can request microphone access. The review removed camera permission from the generic media path. The separate Windows display-capture handler selects screen audio loopback for the trusted frame; screenshot capture runs in main. Consent is checked before starting sessions, asking, screenshot analysis or practice. |
| Untrusted displays and file paths | Markdown renders without raw HTML or images; links render as text. History export uses a native save dialog with a chosen path and a validated session ID. |
| Dependency check | Run `npm audit` and `npm audit --omit=dev`; neither reported vulnerabilities for the reviewed lockfile. |

**Limitations:** Cloud providers receive the data required for the selected operation. Locally stored history/settings are not encrypted by the app, and export or clipboard data leaves the app's local store. Content protection is platform-dependent and not a security boundary. If the OS credential store becomes unavailable, earlier credentials may remain in that store; remove those from the OS after unlocking it. Physical mic/camera permission prompts, live provider traffic and signed macOS/Windows binaries were not exercised in the Linux smoke test.
