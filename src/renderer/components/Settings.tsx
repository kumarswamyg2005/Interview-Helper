import { useEffect, useState } from 'react'
import { credentialErrors } from '../../shared/credentialErrors'
import type { CopilotApi, SettingsState, SettingsUpdate } from '../../shared/ipc'
import type { KeyAccount } from '../../shared/settings'
import { Field, Icon } from './ui'

const accounts: Array<[KeyAccount, string]> = [
  ['deepseek', 'DeepSeek'], ['openrouter', 'OpenRouter'], ['assemblyai', 'AssemblyAI'],
  ['deepgram', 'Deepgram'], ['gemini', 'Google AI Studio'],
]
const hotkeyLabels = { toggle: 'Show / hide', ask: 'Ask now', screenshot: 'Screenshot', clear: 'Clear', deep: 'Deep mode' }

function KeyRow({ api, account, title, isSet, refresh, notify }: {
  api: CopilotApi; account: KeyAccount; title: string; isSet: boolean
  refresh: (state: SettingsState) => void; notify: (text: string) => void
}) {
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)

  async function modify(clear: boolean) {
    setBusy(true)
    try {
      refresh(clear ? await api.deleteKey(account) : await api.setKey(account, key))
      setKey('')
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      notify(Object.values(credentialErrors).find(allowed => message === allowed || message.endsWith(`Error: ${allowed}`)) ??
        'Could not update the credential. Check your OS credential store.')
    }
    finally { setBusy(false) }
  }

  return <div className="key-row">
    <div className="key-row-heading">
      <b>{title}</b><span className={`key-state ${isSet ? 'is-set' : ''}`}>{isSet ? 'Set' : 'Not set'}</span>
      <button className="text-button" type="button" onClick={() => void api.openKeyPage(account).catch(() => notify('Could not open the provider page.'))}>Get key <Icon name="external" size={12} /></button>
    </div>
    <form className="key-input" onSubmit={event => { event.preventDefault(); if (key.trim()) void modify(false) }}>
      <input type="password" value={key} placeholder="Paste a key" autoComplete="off" spellCheck={false} maxLength={2048} aria-label={`${title} API key`} onChange={event => setKey(event.target.value)} />
      <button className="small-button" type="submit" disabled={busy || !key.trim()}>Save</button>
      <button className="small-button" type="button" disabled={busy || !isSet} aria-label={`Clear ${title} key`} onClick={() => void modify(true)}>Clear</button>
    </form>
  </div>
}

function Toggle({ label, checked, update }: { label: string; checked: boolean; update: (checked: boolean) => void }) {
  return <label className="setting-toggle"><span>{label}</span><input type="checkbox" checked={checked} onChange={event => update(event.target.checked)} /></label>
}

export function Settings({ api, state, platform, refresh, update, notify }: {
  api: CopilotApi; state: SettingsState; platform: string; refresh: (state: SettingsState) => void
  update: (patch: SettingsUpdate) => void; notify: (text: string) => void
}) {
  const s = state.settings
  const [model, setModel] = useState(s.model)
  const [deep, setDeep] = useState(s.deepModel)
  const [turns, setTurns] = useState(String(s.lastNTurns))
  useEffect(() => { setModel(s.model) }, [s.model, s.llmProvider])
  useEffect(() => { setDeep(s.deepModel) }, [s.deepModel])
  useEffect(() => { setTurns(String(s.lastNTurns)) }, [s.lastNTurns])
  const dirty = model !== s.model || deep !== s.deepModel || turns !== String(s.lastNTurns)
  const hotkeys = Object.entries(s.hotkeys) as Array<[keyof typeof hotkeyLabels, string]>

  return <div className="page-view settings-view">
    <div className="view-intro"><h1>Settings</h1><p>Connect your own providers and choose what the overlay sends or captures.</p></div>
    <div className="settings-grid">
      <section className="form-panel keys-panel">
        <div className="section-line"><h2><Icon name="shield" /> API keys</h2><span className="chip">BYOK</span></div>
        <p className="muted">Saved keys are never shown in the app. If you use a development .env file, remove those keys there.</p>
        {state.warning && <p className="notice" role="status">{state.warning}</p>}
        {accounts.map(([account, title]) => <KeyRow key={account} {...{ api, account, title, refresh, notify }} isSet={state.keys[account]} />)}
      </section>
      <div className="settings-stack">
        <section className="form-panel provider-panel">
          <h2><Icon name="settings" /> Providers</h2>
          <form onSubmit={event => {
            event.preventDefault()
            update({ model: model.trim(), deepModel: deep.trim(), lastNTurns: Number(turns) })
          }}>
            <div className="form-grid">
              <Field label="Answer provider">
                <select value={s.llmProvider} onChange={event => { setModel(''); update({ llmProvider: event.target.value as typeof s.llmProvider, model: '' }) }}><option value="deepseek">DeepSeek</option><option value="openrouter">OpenRouter</option></select>
              </Field>
              <Field label="Speech to text">
                <select value={s.sttProvider} onChange={event => update({ sttProvider: event.target.value as typeof s.sttProvider })}><option value="assemblyai">AssemblyAI</option><option value="deepgram">Deepgram</option><option value="mock">Mock transcript</option></select>
              </Field>
              <Field label="Model"><input value={model} placeholder={s.llmProvider === 'deepseek' ? 'deepseek-flash' : 'openrouter/auto'} maxLength={128} pattern="[A-Za-z0-9.\/:_\-]*" onChange={event => setModel(event.target.value)} /></Field>
              <Field label="DeepSeek deep model"><input required value={deep} maxLength={128} pattern="[A-Za-z0-9.\/:_\-]+" onChange={event => setDeep(event.target.value)} /></Field>
              <Field label="Screenshot analysis">
                <select value={s.visionStrategy} onChange={event => update({ visionStrategy: event.target.value as typeof s.visionStrategy })}><option value="ocr">Local OCR</option><option value="gemini">Gemini Flash</option></select>
              </Field>
              <Field label="Recent transcript turns"><input required type="number" min={1} max={50} step={1} value={turns} onChange={event => setTurns(event.target.value)} /></Field>
            </div>
            <button className="small-button" type="submit" disabled={!dirty}>Save model and context</button>
          </form>
        </section>
        <section className="form-panel behaviour-panel">
          <h2>Overlay behavior</h2>
          <Toggle label="Auto-answer detected questions" checked={s.autoAnswer} update={value => update({ autoAnswer: value })} />
          <Toggle label="Content protection" checked={s.contentProtection} update={value => update({ contentProtection: value })} />
          {platform === 'linux' && <p className="muted micro">Content protection is not supported on Linux.</p>}
          <Toggle label="Force demo mode" checked={s.demoMode} update={value => update({ demoMode: value })} />
          {state.demoMode && !s.demoMode && <p className="muted micro">Demo is on until answer and speech providers are configured.</p>}
        </section>
      </div>
    </div>
    <section className="form-panel hotkeys-panel"><h2>Global hotkeys</h2><div className="hotkey-grid">
      {hotkeys.map(([action, key]) => <div key={action}><span>{hotkeyLabels[action]}</span><kbd>{key.replace('CommandOrControl', platform === 'darwin' ? 'Cmd' : 'Ctrl').replaceAll('+', ' + ')}</kbd></div>)}
    </div></section>
  </div>
}
