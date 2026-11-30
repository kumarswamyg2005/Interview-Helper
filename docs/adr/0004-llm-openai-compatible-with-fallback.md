# 0004. Use OpenAI-compatible answer streaming with fallback

## Status
Accepted.

## Context
The overlay needs fast partial answers, a budget-conscious primary provider, and a second provider when a stream cannot begin.

## Decision
Use an OpenAI-compatible SSE client for DeepSeek and OpenRouter. Try a configured alternate only before the first answer token. Gemini Flash is the opt-in screenshot route; local OCR is the default. The demo uses a mock stream.

## Consequences
Token output and usage share one interface. A fallback may send the same context to the configured alternate provider. An interrupted stream after the first token is not silently retried elsewhere.
