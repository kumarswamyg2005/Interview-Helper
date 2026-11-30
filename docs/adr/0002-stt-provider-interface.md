# 0002. Put streaming speech recognition behind an interface

## Status
Accepted.

## Context
Mic and system audio should stay distinct. Live speech recognition needs partial and final results; tests and no-key demos must not depend on a network provider.

## Decision
Send source-tagged 16 kHz mono PCM to an STT adapter per source. AssemblyAI v3 is the default; Deepgram and a deterministic mock share the same interface.

## Consequences
Providers can be swapped in Settings without changing the renderer. Live transcription sends audio to the chosen service, and a primary STT failure is surfaced rather than automatically sending audio to another service.
