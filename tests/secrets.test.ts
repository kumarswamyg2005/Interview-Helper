import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSecretsStore } from '../src/main/secrets'

vi.mock('electron', () => ({ safeStorage: { isEncryptionAvailable: () => false } }))

const directories: string[] = []
function withUnavailableStorage() {
  const path = mkdtempSync(join(tmpdir(), 'interviewcopilot-secrets-'))
  directories.push(path)
  writeFileSync(join(path, 'credentials.enc'), '')
  return path
}

afterEach(() => {
  vi.unstubAllEnvs()
  for (const path of directories.splice(0)) rmSync(path, { recursive: true, force: true })
})

describe('credential environment fallback', () => {
  it('accepts a valid inherited key in development and returns only boolean status', async () => {
    vi.stubEnv('DEEPSEEK_API_KEY', 'test-only-key')
    const store = createSecretsStore(withUnavailableStorage(), true)
    await expect(store.get('deepseek')).resolves.toBe('test-only-key')
    expect((await store.status()).deepseek).toBe(true)
  })

  it('ignores inherited keys in a packaged app', async () => {
    vi.stubEnv('DEEPSEEK_API_KEY', 'test-only-key')
    const store = createSecretsStore(withUnavailableStorage(), false)
    await expect(store.get('deepseek')).resolves.toBeUndefined()
    await expect(store.status()).resolves.toEqual({
      deepseek: false, openrouter: false, gemini: false, assemblyai: false, deepgram: false,
    })
  })

  it('ignores malformed environment credentials in development', async () => {
    vi.stubEnv('DEEPSEEK_API_KEY', 'bad key')
    await expect(createSecretsStore(withUnavailableStorage(), true).get('deepseek')).resolves.toBeUndefined()
  })
})
