import { useState } from 'react'
import { Brand, WindowActions } from './Chrome'
import { Icon } from './ui'

export function Onboarding({ accept, close, hide }: { accept: () => Promise<void>; close: () => void; hide: () => void }) {
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  async function proceed() {
    setBusy(true)
    setError(false)
    try { await accept() } catch { setError(true) } finally { setBusy(false) }
  }

  return <>
    <header className="title-strip drag"><Brand /><div className="title-spacer" /><WindowActions hide={hide} close={close} /></header>
    <main className="onboarding">
      <section className="ethics-card">
        <div className="eyebrow"><Icon name="shield" size={18} /> FIRST RUN <span>01 / 01</span></div>
        <h1>Use AI with permission.</h1>
        <p>Use InterviewCopilot only where AI assistance is allowed. You are responsible for complying with interview and exam rules and recording-consent laws.</p>
        <div className="demo-note"><b>Try it without API keys</b><p>Demo mode plays a sample interview and streams a sample answer. It does not capture your audio or call an AI provider.</p></div>
        <label className="consent-check"><input type="checkbox" checked={checked} onChange={event => setChecked(event.target.checked)} />I understand.</label>
        {error && <p className="notice" role="alert">Could not save your acknowledgment. Try again.</p>}
        <button type="button" className="primary" disabled={!checked || busy} onClick={() => void proceed()}>Continue to workspace <Icon name="send" /></button>
      </section>
    </main>
  </>
}
