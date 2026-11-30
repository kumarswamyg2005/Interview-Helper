import { safeStorage } from 'electron'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSecretsStore } from '../src/main/secrets'
import { credentialErrors } from '../src/shared/credentialErrors'

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: vi.fn(() => false),
    getSelectedStorageBackend: vi.fn(() => 'unknown'),
    encryptString: vi.fn(),
  },
}))

const directories: string[] = []
function withUnavailableStorage() {
  const path = mkdtempSync(join(tmpdir(), 'interviewcopilot-secrets-'))
  directories.push(path)
  writeFileSync(join(path, 'credentials.enc'), '')
  return path
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.resetAllMocks()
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

  it('reads a local .env file only in development', async () => {
    const path = withUnavailableStorage()
    vi.stubEnv('DEEPSEEK_API_KEY', undefined)
    vi.spyOn(process, 'cwd').mockReturnValue(path)
    writeFileSync(join(path, '.env'), 'DEEPSEEK_API_KEY=local-test-key\n')
    await expect(createSecretsStore(path, true).get('deepseek')).resolves.toBe('local-test-key')
    await expect(createSecretsStore(path, false).get('deepseek')).resolves.toBeUndefined()
  })
})

describe.skipIf(process.platform !== 'linux')('Linux encrypted storage', () => {
  it('refuses basic_text even when Electron reports that encryption is available', async () => {
    const path = withUnavailableStorage()
    vi.mocked(safeStorage.isEncryptionAvailable).mockReturnValue(true)
    vi.mocked(safeStorage.getSelectedStorageBackend).mockReturnValue('basic_text')
    await expect(createSecretsStore(path, false).change('deepseek', 'test-only-key')).rejects.toThrow(credentialErrors.basicText)
    expect(safeStorage.encryptString).not.toHaveBeenCalled()
    expect(readFileSync(join(path, 'credentials.enc'), 'utf8')).toBe('')
  })

  it('provides install instructions when a secure backend cannot encrypt', async () => {
    vi.mocked(safeStorage.getSelectedStorageBackend).mockReturnValue('gnome_libsecret')
    await expect(createSecretsStore(withUnavailableStorage(), false).change('deepseek', 'test-only-key'))
      .rejects.toThrow(credentialErrors.unavailable)
    expect(safeStorage.encryptString).not.toHaveBeenCalled()
  })
})
