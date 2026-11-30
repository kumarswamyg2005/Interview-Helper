import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { EVENTS, IPC } from '../shared/channels'
import type { CopilotApi, EventPayloads } from '../shared/ipc'

function subscribe<K extends keyof EventPayloads>(channel: K, listener: (payload: EventPayloads[K]) => void): () => void {
  const handle = (_event: IpcRendererEvent, payload: EventPayloads[K]) => listener(payload)
  ipcRenderer.on(channel, handle)
  return () => { ipcRenderer.removeListener(channel, handle) }
}

const api: CopilotApi = {
  getAppInfo: () => ipcRenderer.invoke(IPC.appInfo),
  acceptEthics: () => ipcRenderer.invoke(IPC.acceptEthics),
  hideOverlay: () => ipcRenderer.invoke(IPC.hideOverlay),
  closeOverlay: () => ipcRenderer.invoke(IPC.closeOverlay),
  copyText: text => ipcRenderer.invoke(IPC.copyText, text),
  openKeyPage: account => ipcRenderer.invoke(IPC.openKeyPage, account),
  getSettings: () => ipcRenderer.invoke(IPC.getSettings),
  updateSettings: patch => ipcRenderer.invoke(IPC.updateSettings, patch),
  setKey: (account, value) => ipcRenderer.invoke(IPC.setKey, { account, value }),
  deleteKey: account => ipcRenderer.invoke(IPC.deleteKey, account),
  startSession: options => ipcRenderer.invoke(IPC.startSession, options),
  getSessionState: () => ipcRenderer.invoke(IPC.getSessionState),
  stopSession: () => ipcRenderer.invoke(IPC.stopSession),
  clearSession: () => ipcRenderer.invoke(IPC.clearSession),
  listSessions: () => ipcRenderer.invoke(IPC.listSessions),
  getSession: id => ipcRenderer.invoke(IPC.getSession, id),
  deleteSession: id => ipcRenderer.invoke(IPC.deleteSession, id),
  exportMarkdown: id => ipcRenderer.invoke(IPC.exportMarkdown, id),
  sendAudio: (source, data) => ipcRenderer.send(IPC.audioChunk, { source, data }),
  reportAudioError: source => ipcRenderer.send(IPC.audioError, source),
  ask: question => ipcRenderer.invoke(IPC.ask, question ? { question } : undefined),
  screenshot: () => ipcRenderer.invoke(IPC.screenshot),
  practiceNext: () => ipcRenderer.invoke(IPC.practiceNext),
  practiceSubmit: (question, answer) => ipcRenderer.invoke(IPC.practiceSubmit, { question, answer }),
  onSettings: listener => subscribe(EVENTS.settings, listener),
  onSession: listener => subscribe(EVENTS.session, listener),
  onTranscript: listener => subscribe(EVENTS.transcript, listener),
  onAnswerStart: listener => subscribe(EVENTS.answerStart, listener),
  onAnswerToken: listener => subscribe(EVENTS.answerToken, listener),
  onAnswerDone: listener => subscribe(EVENTS.answerDone, listener),
  onAnswerError: listener => subscribe(EVENTS.answerError, listener),
  onCost: listener => subscribe(EVENTS.cost, listener),
  onNotice: listener => subscribe(EVENTS.notice, listener),
  onClear: listener => subscribe(EVENTS.clear, listener),
}
contextBridge.exposeInMainWorld('copilot', api)
