import { useEffect, useState } from 'react'
import type { Usage } from '../../core/types'
import type { SessionState, SettingsState, SettingsUpdate } from '../../shared/ipc'
import type { Settings } from '../../shared/settings'
import { Icon, Metric, count, dollars, type IconName } from './ui'

export const modes: Array<[Settings['mode'], string]> = [
  ['behavioral', 'Behavioral'], ['technical', 'Technical'], ['system-design', 'System design'], ['general', 'General'],
]
export const tabs = ['Live', 'Context', 'Practice', 'History', 'Settings'] as const
export type Tab = (typeof tabs)[number]
const tabIcons: Record<Tab, IconName> = { Live: 'live', Context: 'context', Practice: 'practice', History: 'history', Settings: 'settings' }

export function Brand() {
  return <div className="brand"><span className="brand-mark"><Icon name="live" size={19} /></span><div>Interview<span>Copilot</span><small>DESKTOP WORKSPACE</small></div></div>
}

export function WindowActions({ hide, close }: { hide: () => void; close: () => void }) {
  return <div className="window-actions no-drag"><button type="button" className="icon-button" onClick={hide} aria-label="Hide overlay" title="Hide overlay"><Icon name="hide" /></button><button type="button" className="icon-button close-button" onClick={close} aria-label="Close InterviewCopilot" title="Close InterviewCopilot"><Icon name="close" /></button></div>
}

interface ChromeProps {
  state: SettingsState
  session: SessionState
  cost: Usage & { usd: number }
  tab: Tab
  setTab: (tab: Tab) => void
  update: (patch: SettingsUpdate) => void
  previewOpacity: (opacity: number) => void
  hide: () => void
  close: () => void
}

export function Chrome({ state, session, cost, tab, setTab, update, previewOpacity, hide, close }: ChromeProps) {
  const settings = state.settings
  const status = session.active ? (session.demoMode ? 'Demo' : session.captureAudio ? 'Listening' : 'Mock audio') : 'Idle'
  const [opacity, setOpacity] = useState(settings.opacity)
  useEffect(() => setOpacity(settings.opacity), [settings.opacity])
  return <>
    <header className="title-strip drag">
      <Brand />
      <span className={`status-pill ${session.active ? 'active' : ''}`}><i />{status}</span>
      <div className="title-controls no-drag">
        <select className="mode-select" aria-label="Answer mode" value={settings.mode} onChange={event => update({ mode: event.target.value as Settings['mode'] })}>
          {modes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <div className="segmented" aria-label="Answer style">
          <button type="button" onClick={() => update({ style: 'concise-bullets' })} aria-pressed={settings.style === 'concise-bullets'}>Bullets</button>
          <button type="button" onClick={() => update({ style: 'spoken' })} aria-pressed={settings.style === 'spoken'}>Spoken</button>
        </div>
        <button type="button" className="deep-toggle" aria-pressed={settings.deepMode} onClick={() => update({ deepMode: !settings.deepMode })}><Icon name="bolt" />Deep</button>
      </div>
      <div className="metrics" title={cost.estimated ? 'Includes estimated usage' : 'Provider-reported usage'}>
        <Metric value={count(cost.inputTokens + cost.outputTokens)} label="TOKENS" />
        <Metric value={dollars(cost.usd)} label="SESSION" />
      </div>
      <label className="opacity no-drag"><span>Opacity</span><input type="range" aria-label="Overlay opacity" min="0.25" max="1" step="0.01" value={opacity}
        onChange={event => { const value = Number(event.target.value); setOpacity(value); previewOpacity(value) }}
        onPointerUp={event => update({ opacity: Number(event.currentTarget.value) })}
        onKeyUp={event => update({ opacity: Number(event.currentTarget.value) })} /></label>
      <WindowActions hide={hide} close={close} />
    </header>
    <nav className="navigation" aria-label="Workspace">
      {tabs.map(next => <button key={next} type="button" aria-current={tab === next ? 'page' : undefined} onClick={() => setTab(next)}><Icon name={tabIcons[next]} />{next}</button>)}
      <span className="local-indicator"><Icon name="shield" /> LOCAL STORAGE</span>
    </nav>
  </>
}
