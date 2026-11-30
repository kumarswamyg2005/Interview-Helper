import { useEffect, useRef, useState } from 'react'
import type { PracticeScore } from '../../core/practice'
import type { CopilotApi } from '../../shared/ipc'
import { Empty, Icon, Markdown } from './ui'

export function Practice({ api, demo, startMic }: {
  api: CopilotApi
  demo: boolean
  startMic: () => Promise<() => void>
}) {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [score, setScore] = useState<PracticeScore>()
  const [pending, setPending] = useState<'question' | 'score' | 'mic'>()
  const [recording, setRecording] = useState(false)
  const [status, setStatus] = useState('')
  const release = useRef<(() => void)>()
  const micGeneration = useRef(0)

  useEffect(() => () => {
    micGeneration.current++
    release.current?.()
  }, [])
  useEffect(() => {
    if (!recording) return
    return api.onTranscript(({ speaker, text, final }) => {
      if (speaker === 'mic' && final) setAnswer(previous => [previous, text].filter(Boolean).join(' ').slice(0, 12_000))
    })
  }, [api, recording])

  async function next() {
    setPending('question')
    setStatus('')
    try { setQuestion(await api.practiceNext()); setAnswer(''); setScore(undefined) }
    catch { setStatus('Could not get a practice question. Check the answer provider.') }
    finally { setPending(undefined) }
  }

  async function submit() {
    if (!question || !answer.trim()) return
    setPending('score')
    setStatus('')
    try { setScore(await api.practiceSubmit(question, answer)) }
    catch { setStatus('Could not score this answer. Try again or check the answer provider.') }
    finally { setPending(undefined) }
  }

  async function mic() {
    if (recording) {
      release.current?.()
      release.current = undefined
      setRecording(false)
      return
    }
    const generation = ++micGeneration.current
    setPending('mic')
    setStatus('')
    try {
      const stop = await startMic()
      if (generation !== micGeneration.current) { stop(); return }
      release.current = stop
      setRecording(true)
    } catch {
      if (generation === micGeneration.current) setStatus('Microphone transcription was unavailable. Check STT credentials and microphone permissions.')
    } finally {
      if (generation === micGeneration.current) setPending(undefined)
    }
  }

  return <div className="page-view">
    <div className="view-intro"><h1>Practice interview</h1><p>Rehearse one question at a time, then get specific feedback on your answer.</p></div>
    <div className="practice-grid">
      <section className="form-panel practice-form">
        <div className="section-line"><h2>Question</h2><button className="secondary" type="button" disabled={!!pending || recording} onClick={() => void next()}>{pending === 'question' ? 'Loading…' : 'Next question'}<Icon name="send" /></button></div>
        {question ? <p className="practice-question">{question}</p> : <p className="muted">Get a question tailored to the selected mode and interview context.</p>}
        <label className="field"><span>Your answer</span><textarea value={answer} onChange={event => setAnswer(event.target.value)} maxLength={12_000} placeholder="Type an answer or dictate it using your microphone…" /></label>
        <div className="form-actions">
          <button className="secondary" type="button" disabled={!!pending || demo || !question} onClick={() => void mic()}><Icon name="mic" />{recording ? 'Stop mic' : pending === 'mic' ? 'Starting mic…' : 'Use mic'}</button>
          <button className="primary" type="button" disabled={!!pending || recording || !question || !answer.trim()} onClick={() => void submit()}>{pending === 'score' ? 'Scoring…' : 'Submit answer'}</button>
        </div>
        {demo && <p className="muted">Demo uses typed answers and sample feedback. Add STT credentials for mic input.</p>}
        {status && <p className="notice" role="status">{status}</p>}
      </section>
      <section className="form-panel score-panel" aria-label="Practice feedback">
        {score ? <>
          <div className="section-line"><h2>{demo ? 'Sample feedback' : 'Practice feedback'}</h2><span className="score-num">{score.score}<small>/ 10</small></span></div>
          <h3>Strengths</h3>{score.strengths.length ? <ul>{score.strengths.map((value, i) => <li key={i}>{value}</li>)}</ul> : <p className="muted">No strengths listed.</p>}
          <h3>Improvements</h3>{score.improvements.length ? <ul>{score.improvements.map((value, i) => <li key={i}>{value}</li>)}</ul> : <p className="muted">No improvements listed.</p>}
          <h3>Better answer</h3><Markdown text={score.betterAnswer} />
        </> : <Empty title="Feedback appears here" detail="Submit an answer to see a score, strengths and ways to improve." />}
      </section>
    </div>
  </div>
}
