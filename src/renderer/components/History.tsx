import { useEffect, useState } from 'react'
import type { SessionDetail, SessionSummary } from '../../core/history'
import type { CopilotApi, SessionState } from '../../shared/ipc'
import { Empty, Icon, Markdown, count, dollars } from './ui'

export function History({ api, session, notify }: { api: CopilotApi; session: SessionState; notify: (message: string) => void }) {
  const [items, setItems] = useState<SessionSummary[]>()
  const [selected, setSelected] = useState<SessionDetail>()
  const [confirm, setConfirm] = useState(false)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    let alive = true
    void api.listSessions().then(rows => { if (alive) setItems(rows) }).catch(() => { if (alive) notify('Could not load session history.') })
    return () => { alive = false }
  }, [api, notify])

  async function open(id: string) {
    setLoading(true)
    setConfirm(false)
    try { setSelected(await api.getSession(id) ?? undefined) }
    catch { notify('Could not open that session.') }
    finally { setLoading(false) }
  }

  async function remove(id: string) {
    setLoading(true)
    try {
      if (await api.deleteSession(id)) {
        setSelected(undefined)
        setItems(previous => previous?.filter(item => item.id !== id))
        notify('Session deleted.')
      } else notify('Session not found.')
    } catch { notify('Could not delete that session.') }
    finally { setLoading(false); setConfirm(false) }
  }

  const isCurrent = session.active && selected?.id === session.id
  return <div className="page-view history-view">
    <div className="view-intro"><h1>Session history</h1><p>Revisit transcripts and answers, or export a local Markdown copy.</p></div>
    <div className="history-grid">
      <section className="form-panel session-list" aria-label="Saved sessions">
        <h2>Saved sessions</h2>
        {!items && <p className="muted">Loading sessions…</p>}
        {items?.length === 0 && <p className="muted">No saved sessions.</p>}
        {items?.map(item => <button key={item.id} type="button" className="session-item" disabled={loading} aria-pressed={selected?.id === item.id} onClick={() => void open(item.id)}>
          <b>{item.title}</b><span>{item.mode} · {new Date(item.startedAt).toLocaleDateString()}</span>
        </button>)}
      </section>
      <section className="form-panel history-detail" aria-label="Session details">
        {!selected ? <Empty title="Select a session" detail="Its transcript, answers and cost will appear here." /> : <>
          <div className="section-line"><h2>{selected.title}</h2><span className="chip">{dollars(selected.answers.reduce((total, item) => total + item.costUsd, 0))}</span></div>
          <div className="history-actions">
            <button className="secondary" type="button" onClick={() => void api.exportMarkdown(selected.id).then(saved => { if (saved) notify('Markdown exported.') }).catch(() => notify('Could not export Markdown.'))}><Icon name="context" />Export Markdown</button>
            <button className="secondary" type="button" disabled={loading || isCurrent} onClick={() => confirm ? void remove(selected.id) : setConfirm(true)}><Icon name="trash" />{confirm ? 'Confirm delete' : 'Delete'}</button>
            {confirm && <button className="small-button" type="button" onClick={() => setConfirm(false)}>Cancel</button>}
          </div>
          {isCurrent && <p className="muted">Stop the active session to delete it.</p>}
          <h3>Transcript</h3>
          {selected.transcripts.length === 0 && <p className="muted">No transcript.</p>}
          {selected.transcripts.map((turn, index) => <p className="history-turn" key={index}><b>{turn.speaker === 'system' ? 'Interviewer' : 'Me'}</b> {turn.text}</p>)}
          <h3>Answers</h3>
          {selected.answers.length === 0 && <p className="muted">No answers.</p>}
          {selected.answers.map((item, index) => <article className="historical-answer" key={index}>
            <h4>{item.question}</h4><Markdown text={item.answer} /><p className="mono muted">{item.provider} / {item.model} · {count(item.inputTokens + item.outputTokens)} tokens · {dollars(item.costUsd)}</p>
          </article>)}
        </>}
      </section>
    </div>
  </div>
}
