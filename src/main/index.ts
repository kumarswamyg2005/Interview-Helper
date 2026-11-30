import { app, BrowserWindow, clipboard, desktopCapturer, dialog, globalShortcut, screen, session, shell } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { rendererCsp } from '../shared/csp'
import { EVENTS, IPC, appInfoResponse } from '../shared/ipc'
import { hotkeyActions, type HotkeyAction, type KeyAccount } from '../shared/settings'
import { createIpcBoundary } from './boundary'
import { createHistory } from './database'
import { createPipeline, type Emit } from './pipeline'
import { createPractice } from './practice'
import { readSettingsState } from './providers'
import { createScreenshotTool } from './screenshot'
import { createSecretsStore } from './secrets'
import { createSettingsStore } from './settings'

const rendererFile = join(__dirname, '../renderer/index.html')
const devUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL
const rendererUrl = new URL(devUrl ?? pathToFileURL(rendererFile).href)
const keyPages: Record<KeyAccount, `https://${string}`> = {
  deepseek: 'https://platform.deepseek.com/api_keys',
  openrouter: 'https://openrouter.ai/keys',
  assemblyai: 'https://www.assemblyai.com/dashboard/api-keys',
  deepgram: 'https://console.deepgram.com/',
  gemini: 'https://aistudio.google.com/app/apikey',
}
let window: BrowserWindow | undefined

function toggleWindow(): void {
  if (!window) return
  if (window.isVisible()) window.hide()
  else window.show()
}

function setup(): void {
  const userData = app.getPath('userData')
  const store = createSettingsStore(join(userData, 'settings.json'))
  const secrets = createSecretsStore(userData, !app.isPackaged)
  const history = createHistory(join(userData, 'interviewcopilot.db'))
  const emit: Emit = (channel, payload) => {
    if (window && !window.isDestroyed() && !window.webContents.isDestroyed()) window.webContents.send(channel, payload)
  }
  const pipeline = createPipeline(history, store, secrets, emit, !app.isPackaged)
  const practice = createPractice(store, secrets)
  const screenshot = createScreenshotTool(pipeline, store, () => window, message => emit(EVENTS.notice, { message }))
  const settingsState = () => readSettingsState(store.get(), secrets)
  let demoStarted = false
  let quitting = false

  function requireConsent(): void {
    if (!store.get().ethicalAccepted) throw new Error('Acknowledge the ethical-use notice before starting.')
  }

  function maybeStartDemo(): void {
    if (demoStarted || !store.get().ethicalAccepted) return
    demoStarted = true
    void settingsState().then(state => {
      if (state.demoMode && !quitting && window && !window.isDestroyed()) return pipeline.start()
      return undefined
    }).catch(() => emit(EVENTS.notice, { message: 'Could not start the demo session.' }))
  }

  function isRenderer(url: string | undefined): boolean {
    return url === rendererUrl.href
  }

  const ipc = createIpcBoundary(event => Boolean(window &&
    event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame &&
    isRenderer(event.senderFrame?.url)))
  function localMedia(webContents: Electron.WebContents | null, isMainFrame: boolean, url?: string): boolean {
    return Boolean(window && webContents === window.webContents && isMainFrame &&
      isRenderer(url ?? webContents?.mainFrame.url) && pipeline.state().captureAudio)
  }

  const browserSession = session.defaultSession
  browserSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = Object.fromEntries(Object.entries(details.responseHeaders ?? {})
      .filter(([name]) => name.toLowerCase() !== 'content-security-policy'))
    callback({ responseHeaders: { ...headers, 'Content-Security-Policy': [rendererCsp(Boolean(devUrl)) + "; frame-ancestors 'none'"] } })
  })
  browserSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    const mediaTypes = (details as Electron.MediaAccessPermissionRequest).mediaTypes
    const allowed = (permission === 'media' && mediaTypes?.length === 1 && mediaTypes[0] === 'audio') ||
      (permission === 'display-capture' && process.platform === 'win32')
    callback(allowed && localMedia(contents, details.isMainFrame, details.requestingUrl))
  })
  browserSession.setPermissionCheckHandler((contents, permission, origin, details) => {
    const allowed = (permission === 'media' && details.mediaType === 'audio') ||
      (permission === 'display-capture' && process.platform === 'win32')
    return allowed && localMedia(contents, details.isMainFrame, details.requestingUrl) &&
      (rendererUrl.protocol === 'file:' ? origin === 'file://' || origin === 'null' : origin === rendererUrl.origin)
  })
  browserSession.setDisplayMediaRequestHandler((request, callback) => {
    if (process.platform !== 'win32' || !pipeline.state().captureAudio ||
        !window || request.frame !== window.webContents.mainFrame ||
        !isRenderer(request.frame?.url) || !request.audioRequested) {
      callback(null)
      return
    }
    void desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
      .then(sources => callback(sources[0] && pipeline.state().captureAudio ? { video: sources[0], audio: 'loopback' } : null))
      .catch(() => callback(null))
  })

  function applyWindowSettings(): void {
    if (!window) return
    const settings = store.get()
    if (process.platform === 'darwin' || process.platform === 'win32') {
      window.setContentProtection(settings.contentProtection)
      window.setOpacity(settings.opacity)
    }
  }

  async function notifySettings() {
    const state = await settingsState()
    emit(EVENTS.settings, state)
    return state
  }

  function registerHotkeys(): void {
    globalShortcut.unregisterAll()
    const handlers: Record<HotkeyAction, () => void> = {
      toggle: toggleWindow,
      ask: () => { if (store.get().ethicalAccepted) void pipeline.ask() },
      screenshot: () => { if (store.get().ethicalAccepted) void screenshot() },
      clear: () => { pipeline.clear() },
      deep: () => {
        try {
          store.update({ deepMode: !store.get().deepMode })
          void notifySettings().catch(() => emit(EVENTS.notice, { message: 'Could not publish the updated settings.' }))
        } catch {
          emit(EVENTS.notice, { message: 'Could not save deep mode.' })
        }
      },
    }
    for (const action of hotkeyActions) {
      try {
        if (globalShortcut.register(store.get().hotkeys[action], handlers[action])) continue
      } catch {
        // Registration can fail on unsupported window managers or invalid combinations.
      }
      console.warn(`Could not register the ${action} hotkey.`)
    }
  }

  ipc.handle(IPC.appInfo, () => appInfoResponse.parse({ version: app.getVersion(), platform: process.platform }))
  ipc.handle(IPC.acceptEthics, async () => {
    if (!store.get().ethicalAccepted) store.update({ ethicalAccepted: true })
    const state = await notifySettings()
    maybeStartDemo()
    return state
  })
  ipc.handle(IPC.hideOverlay, () => { window?.hide() })
  ipc.handle(IPC.closeOverlay, () => { app.quit() })
  ipc.handle(IPC.copyText, text => { clipboard.writeText(text) })
  ipc.handle(IPC.openKeyPage, account => shell.openExternal(keyPages[account]))
  ipc.handle(IPC.getSettings, settingsState)
  ipc.handle(IPC.updateSettings, patch => {
    const previous = store.get()
    const next = store.update(patch)
    if (previous.demoMode !== next.demoMode || previous.sttProvider !== next.sttProvider) pipeline.stop()
    applyWindowSettings()
    if (patch.hotkeys) registerHotkeys()
    return notifySettings()
  })
  ipc.handle(IPC.setKey, async ({ account, value }) => {
    await secrets.change(account, value)
    if (account !== 'gemini') pipeline.stop()
    return notifySettings()
  })
  ipc.handle(IPC.deleteKey, async account => {
    await secrets.change(account)
    if (account !== 'gemini') pipeline.stop()
    return notifySettings()
  })
  ipc.handle(IPC.startSession, options => { requireConsent(); return pipeline.start(options?.micOnly) })
  ipc.handle(IPC.getSessionState, pipeline.state)
  ipc.handle(IPC.stopSession, pipeline.stop)
  ipc.handle(IPC.clearSession, pipeline.clear)
  ipc.handle(IPC.listSessions, history.listSessions)
  ipc.handle(IPC.getSession, history.getSession)
  ipc.handle(IPC.deleteSession, id => {
    const state = pipeline.state()
    if (state.active && state.id === id) throw new Error('Stop the active session before deleting it.')
    return history.deleteSession(id)
  })
  ipc.handle(IPC.exportMarkdown, async id => {
    const markdown = history.exportMarkdown(id)
    if (!window) return false
    const { canceled, filePath } = await dialog.showSaveDialog(window, {
      title: 'Export session as Markdown',
      defaultPath: `interview-${id.slice(0, 8)}.md`,
      filters: [{ name: 'Markdown', extensions: ['md'] }],
    })
    if (canceled || !filePath) return false
    await writeFile(filePath, markdown, { encoding: 'utf8', mode: 0o600 })
    return true
  })
  ipc.on(IPC.audioChunk, ({ source, data }) => pipeline.sendAudio(source, data))
  ipc.on(IPC.audioError, pipeline.audioError)
  ipc.handle(IPC.ask, payload => { requireConsent(); return pipeline.ask(payload?.question) })
  ipc.handle(IPC.screenshot, () => { requireConsent(); return screenshot() })
  ipc.handle(IPC.practiceNext, () => { requireConsent(); return practice.next() })
  ipc.handle(IPC.practiceSubmit, ({ question, answer }) => { requireConsent(); return practice.submit(question, answer) })

  function createWindow(): void {
    const bounds = store.getBounds()
    const saved = bounds && screen.getAllDisplays().some(({ workArea }) =>
      bounds.x < workArea.x + workArea.width - 80 && bounds.x + bounds.width > workArea.x + 80 &&
      bounds.y < workArea.y + workArea.height - 60 && bounds.y + bounds.height > workArea.y + 60)
    const created = window = new BrowserWindow({
      width: 900, height: 650,
      ...(saved ? bounds : {}),
      minWidth: 640, minHeight: 480, resizable: true,
      frame: false, transparent: true, alwaysOnTop: true, skipTaskbar: true, hasShadow: false,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true, sandbox: true, nodeIntegration: false,
      },
    })
    created.setAlwaysOnTop(true, 'screen-saver')
    created.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    applyWindowSettings()
    created.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    created.webContents.on('will-navigate', event => event.preventDefault())
    created.webContents.on('will-attach-webview', event => event.preventDefault())
    created.webContents.on('did-finish-load', () => {
      emit(EVENTS.session, pipeline.state())
      maybeStartDemo()
    })
    let boundsTimer: ReturnType<typeof setTimeout> | undefined
    function saveBounds(): void {
      if (created.isDestroyed() || created.isFullScreen() || created.isMaximized()) return
      try {
        store.setBounds(created.getBounds())
      } catch {
        console.warn('Could not save overlay bounds.')
      }
    }
    function scheduleBoundsSave(): void {
      clearTimeout(boundsTimer)
      boundsTimer = setTimeout(saveBounds, 350)
    }
    created.on('resize', scheduleBoundsSave)
    created.on('move', scheduleBoundsSave)
    created.on('close', () => {
      clearTimeout(boundsTimer)
      saveBounds()
    })
    created.on('closed', () => {
      window = undefined
      if (!quitting) pipeline.stop()
    })
    const load = devUrl ? created.loadURL(devUrl) : created.loadFile(rendererFile)
    void load.catch(() => console.error('InterviewCopilot failed to load the renderer.'))
  }

  createWindow()
  registerHotkeys()
  app.on('activate', () => { if (!window) createWindow() })
  app.on('second-instance', () => window?.show())
  app.on('before-quit', () => {
    if (quitting) return
    quitting = true
    globalShortcut.unregisterAll()
    try {
      pipeline.stop()
    } finally {
      history.close()
    }
  })
}

if (!app.requestSingleInstanceLock()) app.quit()
else void app.whenReady().then(setup).catch(() => {
  console.error('InterviewCopilot could not initialize local application services.')
  app.exit(1)
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
