import { useEffect, useRef, useState } from 'react'
import type { Speaker, TranscriptTurn } from '../../core/types'
import type { SessionState } from '../../shared/ipc'
import type { LiveAnswer } from '../useLiveState'
import { Empty, Icon, Markdown } from './ui'

interface LiveProps {
  session: SessionState
  demo: boolean
  platform: string
  devices: MediaDeviceInfo[]
  mic: string
  system: string
  setMic: (id: string) => void
  setSystem: (id: string) => void
  onRefresh: () => void
  turns: TranscriptTurn[]
  partials: Partial<Record<Speaker, TranscriptTurn>>
  answer?: LiveAnswer
  actionBusy: boolean
  onListen: () => void
  onAsk: (question?: string) => void
  onScreenshot: () => void
  onClear: () => void
  onCopy: (text: string) => Promise<void>
}

export function Transcript({ turns, partials = {} }: Pick<LiveProps, 'turns'> & { partials?: LiveProps['partials'] }) {
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight
  }, [turns, partials])
  const pending = Object.values(partials).filter((turn): turn is TranscriptTurn => !!turn && !!turn.text)
  return <div className="transcript-scroll panel-scroll" ref={scroller} role="log" aria-label="Recent transcript">
    {turns.length === 0 && pending.length === 0 && <Empty title="No transcript yet" detail="Start listening to see each speaker’s words here." />}
    {turns.map((turn, i) => <Turn key={`${turn.ts}-${i}`} turn={turn} />)}
    {pending.map(turn => <Turn key={turn.speaker} turn={turn} partial />)}
  </div>
}

const hourMinute = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })
function Turn({ turn, partial }: { turn: TranscriptTurn; partial?: boolean }) {
  return <div className={`turn ${turn.speaker === 'mic' ? 'is-mic' : ''} ${partial ? 'partial' : ''}`}>
    <span className="speaker">{turn.speaker === 'system' ? 'Interviewer' : 'Me'}</span><p>{turn.text}</p><time>{hourMinute.format(turn.ts)}</time>
  </div>
}

function Answer({ answer, copy }: { answer?: LiveAnswer; copy: LiveProps['onCopy'] }) {
  const scroller = useRef<HTMLDivElement>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => { setCopied(false) }, [answer?.id])
  useEffect(() => {
    if (scroller.current && answer?.phase === 'streaming') scroller.current.scrollTop = scroller.current.scrollHeight
  }, [answer])
  return <section className="panel answer-panel" aria-label="Current answer">
    <div className="panel-heading"><h2><Icon name="bolt" /> Suggested answer</h2>
      <div className="answer-meta">
        {answer?.provider && <span className="mono">{answer.provider} / {answer.model}</span>}
        {answer?.ttftMs != null && <span className="chip" title="Time to first token">{answer.ttftMs} ms TTFT</span>}
        <button className="small-button" type="button" disabled={!answer?.text} onClick={() => answer && void copy(answer.text).then(() => setCopied(true)).catch(() => {})}><Icon name="copy" />{copied ? 'Copied' : 'Copy'}</button>
      </div>
    </div>
    <div className="panel-scroll answer-scroll" ref={scroller}>
      {!answer && <Empty title="Ready when you are" detail="Ask a question, take a screenshot, or let auto-answer respond to a question in the transcript." />}
      {answer && <>
        <p className="answer-question">{answer.question}</p>
        {answer.text && <Markdown text={answer.text} />}
        {answer.phase === 'streaming' && <span className="streaming" role="status">{answer.text ? 'Streaming…' : 'Preparing answer…'}</span>}
        {answer.message && <p className={answer.phase === 'error' ? 'notice' : 'muted'} role="status">{answer.message}</p>}
      </>}
    </div>
  </section>
}

export function Live(props: LiveProps) {
  const [question, setQuestion] = useState('')
  const { session, demo, platform, devices, mic, system, setMic, setSystem, onRefresh, turns, partials, answer, actionBusy } = props
  const demoMode = session.active ? session.demoMode : demo

  function askTyped() {
    props.onAsk(question.trim() || undefined)
    setQuestion('')
  }

  return <div className="live-view">
    <div className="live-toolbar">
      <div className="capture-controls">
        <button className={session.active ? 'secondary stop-button' : 'primary'} type="button" disabled={actionBusy} onClick={props.onListen}><Icon name={session.active ? 'live' : 'play'} />{session.active ? (demoMode ? 'Stop demo' : 'Stop listening') : (demoMode ? 'Start demo' : 'Start listening')}</button>
        {demoMode
          ? <span className="demo-caption">Sample interview · no microphone or API usage</span>
          : <><select aria-label="Microphone input" title="Microphone input" value={mic} disabled={session.active} onFocus={onRefresh} onChange={event => setMic(event.target.value)}>
            <option value="">Default mic</option>
            {devices.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}
          </select>
          {platform === 'win32'
            ? <span className="demo-caption">System: WASAPI loopback</span>
            : <select aria-label="System audio input" title={platform === 'darwin' ? 'Select the BlackHole virtual input' : 'Select the PulseAudio or PipeWire monitor input'} value={system} disabled={session.active} onFocus={onRefresh} onChange={event => setSystem(event.target.value)}>
              <option value="">{platform === 'darwin' ? 'System: select BlackHole' : 'System: select monitor'}</option>
              {devices.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Input ${index + 1}`}</option>)}
            </select>}</>}
      </div>
      <div className="live-tools">
        <button className="secondary" type="button" onClick={props.onScreenshot}><Icon name="camera" />Screenshot</button>
        <button className="secondary" type="button" onClick={props.onClear}><Icon name="trash" />Clear</button>
      </div>
    </div>
    <section className="panel transcript-panel" aria-label="Live transcript">
      <div className="panel-heading"><h2><Icon name="live" /> Live transcript</h2><span className="chip">{turns.length} {turns.length === 1 ? 'turn' : 'turns'}</span></div>
      <Transcript turns={turns} partials={partials} />
    </section>
    <Answer answer={answer} copy={props.onCopy} />
    <form className="ask-bar" onSubmit={event => { event.preventDefault(); askTyped() }}>
      <input aria-label="Manual question" value={question} onChange={event => setQuestion(event.target.value)} maxLength={4000} placeholder="Type a question, or ask about the latest turn…" />
      <button className="primary" type="submit">Ask now <Icon name="send" /></button>
    </form>
  </div>
}
