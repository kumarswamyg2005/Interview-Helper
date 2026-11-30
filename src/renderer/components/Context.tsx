import { useEffect, useState, type ChangeEvent } from 'react'
import type { Settings } from '../../shared/settings'
import { Icon, count } from './ui'

const cap = 50_000
type DocumentKey = 'resumeText' | 'jdText'

export function Context({ settings, save }: { settings: Settings; save: (patch: Pick<Settings, DocumentKey>) => Promise<void> }) {
  const [resume, setResume] = useState(settings.resumeText)
  const [jd, setJd] = useState(settings.jdText)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { setResume(settings.resumeText) }, [settings.resumeText])
  useEffect(() => { setJd(settings.jdText) }, [settings.jdText])

  async function read(event: ChangeEvent<HTMLInputElement>, apply: (text: string) => void) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!/\.(txt|md)$/i.test(file.name) || file.size > cap * 4) {
      setStatus('Choose a UTF-8 .txt or .md file smaller than 200 KB.')
      return
    }
    try {
      const text = await file.text()
      if (text.includes('\0')) throw new Error('Not plain text')
      apply(text.slice(0, cap))
      setStatus(text.length > cap ? 'File loaded and trimmed to 50,000 characters. Save to apply.' : 'File loaded. Save to apply.')
    } catch { setStatus('Could not read that plain-text file.') }
  }

  async function saveDocuments() {
    setBusy(true)
    try { await save({ resumeText: resume, jdText: jd }); setStatus('Context saved.') }
    catch { setStatus('Could not save context.') }
    finally { setBusy(false) }
  }

  function document(label: string, value: string, apply: (text: string) => void, placeholder: string) {
    return <section className="form-panel document">
      <div className="section-line"><h2>{label}</h2><span className="mono muted">{count(value.length)} / {count(cap)}</span></div>
      <textarea aria-label={label} value={value} maxLength={cap} onChange={event => apply(event.target.value)} placeholder={placeholder} />
      <label className="file-button"><Icon name="context" /> Import .txt or .md<input type="file" accept=".txt,.md,text/plain,text/markdown" onChange={event => void read(event, apply)} aria-label={`Import ${label.toLowerCase()}`} /></label>
    </section>
  }

  return <div className="page-view">
    <div className="view-intro"><h1>Interview context</h1><p>Provide background for more relevant answers. A bounded excerpt is included in requests to your configured answer provider.</p></div>
    <div className="two-col">{document('Resume', resume, setResume, 'Paste experience, projects and skills…')}{document('Job description', jd, setJd, 'Paste the role, requirements and company context…')}</div>
    <div className="form-actions"><button className="primary" type="button" disabled={busy || (resume === settings.resumeText && jd === settings.jdText)} onClick={() => void saveDocuments()}>Save context</button><span className="muted" role="status">{status}</span></div>
  </div>
}
