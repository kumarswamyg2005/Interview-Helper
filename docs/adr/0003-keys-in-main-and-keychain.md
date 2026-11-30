# 0003. Store credentials in main and the OS keychain

## Status
Accepted.

## Context
Users supply provider API keys; saving them in SQLite, renderer state or plaintext settings would expose them unnecessarily.

## Decision
Pass a newly entered key once through a validated IPC setter. Resolve and use credentials in main. Store them via keytar, or Electron safeStorage when OS-backed encryption is available. Return only set/not-set flags. Development may use environment variables or a local .env file.

## Consequences
Keychain access needs native dependencies and an unlocked OS credential store. With neither a keychain nor a secure fallback, saves fail instead of writing plaintext. The renderer sees a newly typed value while editing it but cannot retrieve a saved value.
