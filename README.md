# InterviewCopilot

> **Ethical use:** Use InterviewCopilot only where AI assistance is allowed. You are responsible for complying with interview and exam rules and recording-consent laws. Get any required consent before recording or transcribing other people.

InterviewCopilot is a local-first Electron overlay for interview practice and permitted real-time assistance. Bring your own provider keys or try the offline demo first.

- Live system and microphone transcripts, automatic question detection, manual questions and streamed answers.
- Resume and job-description context, Markdown answers, screenshot OCR or Gemini Flash analysis, and session token/cost estimates.
- Practice questions and scored feedback; local history with Markdown export and deletion.

## Quick start

Use Node.js 22.12+ on the 22.x line, Node.js 24.x, or Node.js 26+, and install the platform prerequisites below. Node 22 or 24 LTS is recommended.

```sh
git clone https://github.com/kumarswamyg2005/Interview-Helper.git
cd Interview-Helper
npm i
npm run dev
```

Read the first-run notice, select **I understand**, and continue. With no keys, Live plays a sample interview and streams an answer without using the microphone or calling a provider. **Start demo** can replay it after stopping. For a live session, save an answer-provider key and an STT-provider key in **Settings**, then choose your mic and system source and start listening. For development only, you can copy [`.env.example`](.env.example) to `.env`; never commit it.

### Platform setup

| OS | Setup |
| --- | --- |
| Windows | Allow microphone access (including for desktop apps) in Windows privacy settings. Live uses Electron screen-share audio with WASAPI loopback for the system source and a separate microphone input. If needed for native builds, install Visual Studio Build Tools with the C++ workload and Python 3. |
| macOS | Install [BlackHole](https://github.com/ExistentialAudio/BlackHole). In **Audio MIDI Setup**, create a **Multi-Output Device** containing your speakers/headphones and BlackHole; select it as system output, then select BlackHole as the overlay's **System audio input**. In **Privacy & Security**, allow **Microphone** for audio inputs and **Screen Recording** (called **Screen & System Audio Recording** on newer versions) for screenshots. In development, macOS may list Electron rather than InterviewCopilot. Install Xcode Command Line Tools and Python 3 if a native rebuild is required. |
| Linux | Choose the output device's PulseAudio or PipeWire/PulseAudio **monitor** under **System audio input**, not the physical mic. On Debian/Ubuntu install native build prerequisites with `sudo apt-get install build-essential python3 pkg-config libsecret-1-dev`. Run an unlocked Secret Service provider (e.g. GNOME Keyring) for keychain access. The AppImage may require the distribution's FUSE 2 compatibility package. |

### Provider keys

| Provider | Where to get a key |
| --- | --- |
| DeepSeek (default answers) | [DeepSeek Platform](https://platform.deepseek.com/api_keys) |
| OpenRouter (alternate answers) | [OpenRouter](https://openrouter.ai/keys) |
| Gemini Flash (optional screenshot analysis) | [Google AI Studio](https://aistudio.google.com/app/apikey) |
| AssemblyAI (default STT) | [AssemblyAI](https://www.assemblyai.com/dashboard/api-keys) |
| Deepgram (alternate STT) | [Deepgram](https://console.deepgram.com/) |

### Hotkeys

| Action | Default |
| --- | --- |
| Show / hide overlay | Ctrl/Cmd + Shift + Space |
| Ask about the latest interviewer turn | Ctrl/Cmd + Enter |
| Analyze a screenshot | Ctrl/Cmd + Shift + S |
| Clear the live view | Ctrl/Cmd + Shift + K |
| Toggle Deep mode | Ctrl/Cmd + Shift + D |

Ctrl is used on Windows/Linux and Cmd on macOS. Settings displays the current bindings.

### Interview modes

| Mode | Answer structure |
| --- | --- |
| Behavioral | First-person STAR: situation, task, action, result |
| Technical | Approach, code, and time/space complexity |
| System design | Requirements, high-level design, components, scaling and trade-offs |
| General | Direct answer |

Choose **Bullets** or **Spoken** independently. Deep mode uses the configured DeepSeek deep model when routing to DeepSeek.

### Default cost estimates

Rates from [`src/core/cost.ts`](src/core/cost.ts) are **placeholder USD per 1M tokens; verify current pricing with your provider**. This meter estimates LLM cost, not STT, and does not estimate image tokens when usage is missing. OpenRouter pricing varies by model; unpriced models do not get a dollar estimate. `deepseek-flash` and `deepseek-v4-pro` are the requester-specified IDs, not availability guarantees. Both are configurable in Settings.

| Model | Input | Cached input | Output |
| --- | ---: | ---: | ---: |
| `deepseek-flash` | 0.14 | 0.014 | 0.28 |
| `deepseek-v4-pro` | 1.74 | 0.145 | 3.48 |
| `gemini-2.5-flash` | 0.30 | 0.03 | 2.50 |
| OpenRouter (generic) | 0.50 | 0.50 | 1.50 |
| Demo | 0 | 0 | 0 |

## Architecture

```mermaid
flowchart LR
    Audio["System audio + mic"] --> STT["Streaming STT per source"]
    STT --> Detector["Question detector"]
    Detector --> Context["Bounded context: mode, resume, JD, recent turns"]
    Ask["Manual question / OCR"] --> Context
    Context --> LLM["OpenAI-compatible stream + fallback"]
    STT --> Overlay["Electron overlay"]
    LLM --> Overlay
    LLM --> History["Local SQLite history"]
    STT --> History
```

An AudioWorklet converts each source to 16 kHz PCM. The main process owns STT and LLM connections, provider credentials and SQLite. See [research](docs/research.md) and [architecture decisions](docs/adr/).

### Security and privacy

- The sandboxed, context-isolated renderer has no Node integration. A typed preload bridge and sender checks plus Zod restrict IPC. The CSP loads local assets; navigation and popups are denied.
- Saved keys are stored through the OS keychain or Electron safeStorage with OS-backed encryption. They are not logged or returned to the renderer. Authentication necessarily sends the key to the corresponding provider over TLS; a key is not included in an answer prompt.
- **No app telemetry.** Live STT sends audio to its configured provider. Answers send the question, bounded transcript and any supplied context to the answer provider, or its configured alternate if it fails before the first token. OCR extraction runs locally, but its text goes to the answer provider; Gemini analysis uploads the image only when selected and triggered. Demo data never goes to a provider.
- Sessions, transcripts and answers remain in local, unencrypted SQLite. Settings also live in Electron's user-data directory; exported Markdown and clipboard data go where you choose. Content protection is platform-dependent and unavailable on Linux.
- See the [IPC and key security review](docs/security-review.md).

Default database paths (OS/environment settings can override the user-data root):

| OS | SQLite path |
| --- | --- |
| Windows | `%APPDATA%\interview-copilot\interviewcopilot.db` |
| macOS | `~/Library/Application Support/interview-copilot/interviewcopilot.db` |
| Linux | `${XDG_CONFIG_HOME:-~/.config}/interview-copilot/interviewcopilot.db` |

## Testing and packaging

```sh
npm test             # Vitest, with mocked providers and sockets
npm run typecheck
npm run build
npm audit
npm run dist         # Native installer target for the current OS
npm run dist -- --linux AppImage --publish never
```

The package targets Windows NSIS, macOS DMG, and Linux AppImage. Build on each target OS and look under `release/`. Follow the [deployment checklist](docs/deploy-checklist.md) for signing, notarization and smoke tests.

## Troubleshooting

- **Native module ABI or build errors:** Install the OS build prerequisites, select the documented Node version, and run `npm run postinstall` to install Electron and rebuild better-sqlite3/keytar for its ABI. For a fresh dependency tree, use `npm ci`.
- **No secure keychain on Linux:** Install and unlock GNOME Keyring with libsecret (on Debian/Ubuntu: `gnome-keyring` and `libsecret-1-0`), or enable and unlock KWallet on KDE, then restart the app. Electron can report encryption available even when its selected backend is `basic_text`, which uses a known password. InterviewCopilot refuses that backend and will not save plaintext keys. For local development only, copy `.env.example` to `.env`, add your keys, and restart `npm run dev`. Keep `.env` private and out of Git; packaged builds do not read it. If a key was saved in a previously available keychain, unlock that keychain to remove it.
- **No system audio:** Exit demo mode by configuring providers, then confirm the output is routed as described above. On macOS/Linux, select the loopback/monitor explicitly; an empty selection is mic-only. If labels are hidden, start and stop a mic session before selecting a labeled input.
- **Hotkey conflict:** Another app or the window manager may already own a binding. Check the terminal for a registration warning, free the shortcut, then restart InterviewCopilot, or use the corresponding UI action.
- **Slow first token:** Check the TTFT in Live. Disable Deep mode, reduce recent transcript turns, and compare the default provider with your configured alternate. Network, cold starts and provider congestion can exceed the 1.5-second target; demo timing is not live performance.

## Assumptions

- Electron was chosen over Tauri to avoid requiring Rust and to support the requested Node native modules. The overlay is for practice and permitted use, not a guarantee of concealment or identical window behavior across OSes.
- Missing answer or selected live STT credentials enable no-key demo mode; it uses mock transcript and answer streams. An explicitly selected mock STT can also be paired with a configured live answer provider.
- AssemblyAI v3 is the default STT and Deepgram is selectable. Windows uses WASAPI loopback through Electron screen share; macOS needs BlackHole for system loopback; Linux uses a PulseAudio/PipeWire monitor.
- The requested DeepSeek IDs are defaults; OpenRouter is the configurable alternate. `gemini-2.5-flash` means “Gemini Flash” for the vision route. Local OCR is the default and ships with English Tesseract data, so OCR needs no model downloads.
- Pricing is placeholder-only. Missing usage is estimated from text length, not audio/image billing. Provider latencies and prices are not guaranteed.
- Resume and job-description imports accept plain text and Markdown, not PDFs. History and context are local at rest, not encrypted by the app, and hosted providers may retain submitted data under their own policies.
- Deliverables use MIT with copyright attributed to Kumar Swamy G (kumarswamyg2005). Reference repositories informed the design, but their source, prompts, and assets were not copied.
