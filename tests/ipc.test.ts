import { describe, expect, it } from 'vitest'
import { IPC, ipcSchemas } from '../src/shared/ipc'
import { defaults } from '../src/shared/settings'

describe('IPC schemas', () => {
  it('covers exactly the invoke and audio channels and accepts valid requests', () => {
    expect(Object.keys(ipcSchemas).sort()).toEqual(Object.values(IPC).sort())
    expect(ipcSchemas[IPC.ask].parse(undefined)).toBeUndefined()
    expect(ipcSchemas[IPC.startSession].parse(undefined)).toBeUndefined()
    expect(ipcSchemas[IPC.startSession].parse({ micOnly: true })).toEqual({ micOnly: true })
    expect(ipcSchemas[IPC.ask].parse({ question: '  Why now? ' })).toEqual({ question: 'Why now?' })
    expect(ipcSchemas[IPC.setKey].safeParse({ account: 'deepseek', value: 'secret-example' }).success).toBe(true)
    expect(ipcSchemas[IPC.audioChunk].safeParse({ source: 'system', data: new ArrayBuffer(3200) }).success).toBe(true)
    const { ethicalAccepted: _accepted, ...editable } = defaults
    expect(ipcSchemas[IPC.updateSettings].safeParse(editable).success).toBe(true)
    expect(ipcSchemas[IPC.acceptEthics].safeParse(undefined).success).toBe(true)
    expect(ipcSchemas[IPC.openKeyPage].safeParse('gemini').success).toBe(true)
  })

  it('rejects unexpected fields, malformed keys, history IDs and settings', () => {
    expect(ipcSchemas[IPC.getSettings].safeParse({}).success).toBe(false)
    expect(ipcSchemas[IPC.startSession].safeParse({ micOnly: 'yes' }).success).toBe(false)
    expect(ipcSchemas[IPC.startSession].safeParse({ micOnly: true, source: 'system' }).success).toBe(false)
    expect(ipcSchemas[IPC.getSession].safeParse('../../db').success).toBe(false)
    expect(ipcSchemas[IPC.setKey].safeParse({ account: 'test', value: 'foo' }).success).toBe(false)
    expect(ipcSchemas[IPC.setKey].safeParse({ account: 'deepseek', value: 'one\ntwo' }).success).toBe(false)
    expect(ipcSchemas[IPC.updateSettings].safeParse({ apiKey: 'unexpected', opacity: 0.8 }).success).toBe(false)
    expect(ipcSchemas[IPC.updateSettings].safeParse({ mode: 'invalid' }).success).toBe(false)
    expect(ipcSchemas[IPC.updateSettings].safeParse({ lastNTurns: 0 }).success).toBe(false)
    expect(ipcSchemas[IPC.updateSettings].safeParse({ hotkeys: { ...defaults.hotkeys, ask: defaults.hotkeys.toggle } }).success).toBe(false)
    expect(ipcSchemas[IPC.practiceSubmit].safeParse({ question: 'why?', answer: 'x'.repeat(12_001) }).success).toBe(false)
  })

  it('rejects spoofed sources, untyped bytes, odd PCM and oversized chunks', () => {
    expect(ipcSchemas[IPC.audioChunk].safeParse({ source: 'other', data: new ArrayBuffer(10) }).success).toBe(false)
    expect(ipcSchemas[IPC.audioChunk].safeParse({ source: 'mic', data: [1, 2] }).success).toBe(false)
    expect(ipcSchemas[IPC.audioChunk].safeParse({ source: 'mic', data: new ArrayBuffer(3) }).success).toBe(false)
    expect(ipcSchemas[IPC.audioChunk].safeParse({ source: 'mic', data: new ArrayBuffer(6402) }).success).toBe(false)
  })

  it('rejects accepting via settings, arbitrary URLs and invalid clipboard text', () => {
    expect(ipcSchemas[IPC.updateSettings].safeParse({ ethicalAccepted: true }).success).toBe(false)
    expect(ipcSchemas[IPC.acceptEthics].safeParse(true).success).toBe(false)
    expect(ipcSchemas[IPC.openKeyPage].safeParse('https://example.com').success).toBe(false)
    expect(ipcSchemas[IPC.copyText].safeParse('').success).toBe(false)
    expect(ipcSchemas[IPC.copyText].safeParse('x'.repeat(100_001)).success).toBe(false)
  })
})
