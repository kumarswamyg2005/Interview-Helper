# 0001. Use Electron over Tauri

## Status
Accepted.

## Context
The project requires a runnable desktop overlay, React and TypeScript, system/audio capture, and the native Node modules better-sqlite3 and keytar. A fresh checkout should not depend on Rust.

## Decision
Use Electron with electron-vite, React and TypeScript. Run UI code in a sandboxed renderer with a narrow preload bridge and keep OS and provider integration in main.

## Consequences
Electron provides global hotkeys, desktop capture and Windows loopback. Its binaries are larger than a Tauri build, and native dependencies must be rebuilt for the Electron ABI on each target platform.
