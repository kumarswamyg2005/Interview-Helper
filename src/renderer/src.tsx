import { StrictMode, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import type { CopilotApi, SettingsState, SettingsUpdate } from '../shared/ipc'
import { createAudioCapture, type CapturedAudio } from './audio'
import { Brand, Chrome, WindowActions, type Tab } from './components/Chrome'
import { Context } from './components/Context'
import { History } from './components/History'
import { Live } from './components/Live'
import { Onboarding } from './components/Onboarding'
import { Practice } from './components/Practice'
import { Settings } from './components/Settings'
import { useLiveState } from './useLiveState'
import './style.css'

declare global {
  interface Window { copilot: CopilotApi }
}

function App() {
  const api = window.copilot
  const [settings, setSettings] = useState<SettingsState>()
  const [status, setStatus] = useState('')
  const [platform, setPlatform] = useState('')
  const [tab, setTab] = useState<Tab>('Live')
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [mic, setMic] = useState('')
  const [system, setSystem] = useState('')
  const [busy, setBusy] = useState(false)
  const [opacity, setOpacity] = useState<number>()
  const capture = useMemo(() => createAudioCapture(api), [api])
  const liveAudio = useRef<CapturedAudio>()
  const live = useLiveState(api, setStatus)
  const { session } = live

  const refreshInputs = useCallback(() => {
    void navigator.mediaDevices.enumerateDevices()
      .then(inputs => setDevices(inputs.filter(input => input.kind === 'audioinput' && input.deviceId && input.deviceId !== 'default')))
      .catch(() => {})
  }, [])

  useEffect(() => {
    let alive = true
    const unsubscribe = api.onSettings(setSettings)
    void api.getSettings().then(value => { if (alive) setSettings(value) }).catch(() => setStatus('Could not load local settings.'))
    void api.getAppInfo().then(value => { if (alive) setPlatform(value.platform) }).catch(() => {})
    refreshInputs()
    navigator.mediaDevices.addEventListener('devicechange', refreshInputs)
    return () => {
      alive = false
      unsubscribe()
      navigator.mediaDevices.removeEventListener('devicechange', refreshInputs)
      capture.stop()
    }
  }, [api, capture, refreshInputs])

  useEffect(() => {
    if (!session.captureAudio) {
      capture.stop()
      liveAudio.current = undefined
    }
  }, [capture, session.captureAudio])

  async function save(patch: SettingsUpdate): Promise<void> {
    try { setSettings(await api.updateSettings(patch)) }
    finally { if (patch.opacity !== undefined) setOpacity(undefined) }
  }
  function update(patch: SettingsUpdate): void {
    void save(patch).catch(() => setStatus('Could not save settings. Check the selected values.'))
  }

  async function listen(): Promise<void> {
    setBusy(true)
    setStatus('')
    try {
      if (session.active) {
        capture.stop()
        liveAudio.current = undefined
        await api.stopSession()
      } else {
        const win = platform === 'win32'
        const started = await api.startSession({ micOnly: !win && !system })
        if (started.captureAudio) {
          const result = await capture.start({ mic, system, captureWindowsLoopback: win })
          if (!result.mic && !result.system) {
            await api.stopSession()
            setStatus('No audio could be captured. Check device and OS permissions.')
            return
          }
          liveAudio.current = result
          refreshInputs()
        }
      }
    } catch { setStatus('Could not change the listening session. Check audio permissions and provider settings.') }
    finally { setBusy(false) }
  }

  async function startPracticeMic(): Promise<() => void> {
    if (liveAudio.current) {
      if (!liveAudio.current.mic) throw new Error('The active session has no microphone')
      return () => {}
    }
    const started = await api.startSession({ micOnly: true })
    if (!started.captureAudio) throw new Error('Microphone unavailable in demo')
    const result = await capture.start({ mic, captureWindowsLoopback: false })
    if (!result.mic) {
      await api.stopSession()
      throw new Error('Microphone capture failed')
    }
    refreshInputs()
    return () => {
      capture.stop()
      void api.stopSession().catch(() => setStatus('Could not close the practice mic session.'))
    }
  }

  const call = (operation: Promise<unknown>, failure: string) => {
    void operation.catch(() => setStatus(failure))
  }
  const hide = () => call(api.hideOverlay(), 'Could not hide the overlay.')
  const close = () => call(api.closeOverlay(), 'Could not close the overlay.')
  const visualOpacity = opacity ?? settings?.settings.opacity ?? 0.96

  return <div className="workspace" style={{ '--overlay-opacity': platform === 'linux' ? visualOpacity : 0.94 } as CSSProperties}>
    {!settings
      ? <><header className="title-strip drag"><Brand /><div className="title-spacer" /><WindowActions hide={hide} close={close} /></header><main className="boot">{status || 'Loading your workspace…'}</main></>
      : !settings.settings.ethicalAccepted
        ? <Onboarding accept={async () => setSettings(await api.acceptEthics())} {...{ hide, close }} />
        : <>
          <Chrome state={settings} session={session} cost={live.cost} {...{ tab, setTab, update, hide, close }} previewOpacity={setOpacity} />
          {status && <div className="notice-bar" role="status"><span>{status}</span><button type="button" className="icon-button" aria-label="Dismiss notice" onClick={() => setStatus('')}>×</button></div>}
          <main className="view" aria-label={tab}>
            {tab === 'Live' && <Live {...live} demo={settings.demoMode} {...{ platform, devices, mic, system, setMic, setSystem }}
              actionBusy={busy} onRefresh={refreshInputs} onListen={() => void listen()}
              onAsk={question => call(api.ask(question), 'Could not request an answer.')}
              onScreenshot={() => call(api.screenshot(), 'Could not analyze a screenshot.')}
              onClear={() => call(api.clearSession(), 'Could not clear the workspace.')}
              onCopy={async value => {
                try { await api.copyText(value) } catch { setStatus('Could not copy the answer.'); throw new Error('Copy failed') }
              }} />}
            <div className="context-wrapper" hidden={tab !== 'Context'}><Context settings={settings.settings} save={save} /></div>
            {tab === 'Practice' && <Practice api={api} demo={settings.demoMode || settings.settings.sttProvider === 'mock'} startMic={startPracticeMic} />}
            {tab === 'History' && <History api={api} session={session} notify={setStatus} />}
            {tab === 'Settings' && <Settings api={api} state={settings} platform={platform} refresh={setSettings} update={update} notify={setStatus} />}
          </main>
        </>}
  </div>
}

const root = document.getElementById('root')
if (!root) throw new Error('Renderer root is missing')
createRoot(root).render(<StrictMode><App /></StrictMode>)
