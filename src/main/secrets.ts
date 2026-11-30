import { safeStorage } from 'electron'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse as parseEnv } from 'dotenv'
import { credentialErrors } from '../shared/credentialErrors'
import { keyAccounts, type KeyAccount, type KeyStatus } from '../shared/settings'

const service = 'InterviewCopilot'
const variables: Record<KeyAccount, string> = {
  deepseek: 'DEEPSEEK_API_KEY', openrouter: 'OPENROUTER_API_KEY', gemini: 'GEMINI_API_KEY',
  assemblyai: 'ASSEMBLYAI_API_KEY', deepgram: 'DEEPGRAM_API_KEY',
}
const fallbackMessage = 'OS keychain unavailable. Using Electron encrypted credential storage when supported.'
const keyPattern = /^[!-~]{1,2048}$/
type Keytar = {
  getPassword(service: string, account: string): Promise<string | null>
  setPassword(service: string, account: string, key: string): Promise<void>
  deletePassword(service: string, account: string): Promise<boolean>
}

export function createSecretsStore(userData: string, dev: boolean) {
  const path = join(userData, 'credentials.enc')
  const fileEnv: Record<string, string> = (() => {
    if (!dev) return {}
    try {
      return parseEnv(readFileSync(join(process.cwd(), '.env')))
    } catch {
      return {}
    }
  })()
  let keytar: Keytar | undefined
  let warning: string | undefined
  if (existsSync(path)) {
    warning = fallbackMessage
  } else {
    try {
      keytar = require('keytar') as Keytar
    } catch {
      warning = fallbackMessage
    }
  }

  function encryptionError(): string | undefined {
    try {
      if (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text') return credentialErrors.basicText
      if (safeStorage.isEncryptionAvailable()) return
    } catch {}
    return process.platform === 'linux' ? credentialErrors.unavailable : credentialErrors.saveFailed
  }

  function readEncrypted(): Partial<Record<KeyAccount, string>> {
    if (!existsSync(path)) return {}
    if (encryptionError()) throw new Error('Encrypted credential storage is unavailable.')
    const decoded: unknown = JSON.parse(safeStorage.decryptString(readFileSync(path)))
    if (!decoded || typeof decoded !== 'object') throw new Error('Invalid credential file.')
    const result: Partial<Record<KeyAccount, string>> = {}
    for (const account of keyAccounts) {
      const key = (decoded as Record<string, unknown>)[account]
      if (typeof key === 'string' && keyPattern.test(key)) result[account] = key
    }
    return result
  }

  function writeEncrypted(keys: Partial<Record<KeyAccount, string>>): void {
    const temp = path + '.tmp'
    writeFileSync(temp, safeStorage.encryptString(JSON.stringify(keys)), { mode: 0o600 })
    renameSync(temp, path)
  }

  function switchStorage(): void {
    keytar = undefined
    warning = fallbackMessage
  }

  async function get(account: KeyAccount): Promise<string | undefined> {
    if (keytar) {
      try {
        const key = await keytar.getPassword(service, account)
        if (key && keyPattern.test(key)) return key
      } catch {
        switchStorage()
      }
    }
    if (!keytar) {
      try {
        const value = readEncrypted()[account]
        if (value) return value
      } catch {
        warning = 'Saved credentials could not be decrypted. Check your OS credential store.'
      }
    }
    if (!dev) return undefined
    const key = (process.env[variables[account]] ?? fileEnv[variables[account]])?.trim()
    return key && keyPattern.test(key) ? key : undefined
  }

  async function change(account: KeyAccount, value?: string): Promise<void> {
    if (keytar) {
      try {
        if (value) await keytar.setPassword(service, account, value)
        else await keytar.deletePassword(service, account)
        return
      } catch {
        switchStorage()
      }
    }
    const unavailable = encryptionError()
    if (unavailable) throw new Error(unavailable)
    try {
      const keys = readEncrypted()
      if (value) keys[account] = value
      else delete keys[account]
      writeEncrypted(keys)
    } catch {
      throw new Error(credentialErrors.saveFailed)
    }
  }

  return {
    get,
    change,
    async status(): Promise<KeyStatus> {
      const flags = {} as KeyStatus
      for (const account of keyAccounts) flags[account] = Boolean(await get(account))
      return flags
    },
    warning: () => warning,
  }
}
