import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import type { z } from 'zod'
import { IPC, ipcSchemas } from '../shared/ipc'
import { credentialErrors } from '../shared/credentialErrors'

type Channel = keyof typeof ipcSchemas
type StreamChannel = typeof IPC.audioChunk | typeof IPC.audioError
type Input<C extends Channel> = z.output<(typeof ipcSchemas)[C]>
const publicErrors = new Set([
  'Acknowledge the ethical-use notice before starting.',
  'Session not found.',
  'Stop the active session before deleting it.',
  ...Object.values(credentialErrors),
  'Practice feedback is too long',
  'Practice feedback was not valid JSON',
  'Practice feedback did not match the expected format',
])

export function createIpcBoundary(trusted: (event: IpcMainInvokeEvent | IpcMainEvent) => boolean) {
  return {
    handle<C extends Exclude<Channel, StreamChannel>>(channel: C, handler: (payload: Input<C>) => unknown): void {
      ipcMain.handle(channel, async (event, input: unknown) => {
        if (!trusted(event)) throw new Error('Untrusted IPC sender.')
        const result = ipcSchemas[channel].safeParse(input)
        if (!result.success) throw new Error('Invalid IPC payload.')
        try {
          return await handler(result.data as Input<C>)
        } catch (error) {
          const message = error instanceof Error && publicErrors.has(error.message)
            ? error.message
            : 'InterviewCopilot could not complete the request.'
          throw new Error(message)
        }
      })
    },
    on<C extends StreamChannel>(channel: C, handler: (payload: Input<C>) => void): void {
      ipcMain.on(channel, (event, input: unknown) => {
        if (!trusted(event)) return
        const result = ipcSchemas[channel].safeParse(input)
        if (result.success) handler(result.data as Input<C>)
      })
    },
  }
}
