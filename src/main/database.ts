import Database from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { formatSessionMarkdown, type AnswerRecord, type SessionDetail, type SessionSummary } from '../core/history'
import type { TranscriptTurn } from '../core/types'
import type { InterviewMode } from '../prompts'

const migrations = [
  `CREATE TABLE sessions (
    id TEXT PRIMARY KEY, started_at INTEGER NOT NULL, ended_at INTEGER, mode TEXT NOT NULL, title TEXT NOT NULL
  );
  CREATE TABLE transcripts (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    speaker TEXT NOT NULL CHECK (speaker IN ('system','mic')), text TEXT NOT NULL, ts INTEGER NOT NULL
  );
  CREATE TABLE answers (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    question TEXT NOT NULL, answer TEXT NOT NULL, mode TEXT NOT NULL, model TEXT NOT NULL, provider TEXT NOT NULL,
    input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cost_usd REAL NOT NULL, ts INTEGER NOT NULL
  );
  CREATE INDEX transcripts_by_session ON transcripts(session_id, ts);
  CREATE INDEX answers_by_session ON answers(session_id, ts);`,
]
const sessionColumns = 'id, started_at AS startedAt, ended_at AS endedAt, mode, title'

export function createHistory(path: string) {
  const db = new Database(path)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  const version = db.pragma('user_version', { simple: true }) as number
  if (version > migrations.length) throw new Error('Session database requires a newer version of InterviewCopilot.')
  for (let i = version; i < migrations.length; i++) {
    db.transaction(() => {
      db.exec(migrations[i])
      db.pragma(`user_version = ${i + 1}`)
    })()
  }
  db.prepare(`UPDATE sessions SET ended_at = MAX(started_at,
    COALESCE((SELECT MAX(ts) FROM transcripts WHERE session_id = sessions.id), started_at),
    COALESCE((SELECT MAX(ts) FROM answers WHERE session_id = sessions.id), started_at)
  ) WHERE ended_at IS NULL`).run()

  const insertSession = db.prepare('INSERT INTO sessions (id, started_at, mode, title) VALUES (?, ?, ?, ?)')
  const endSession = db.prepare('UPDATE sessions SET ended_at = ? WHERE id = ? AND ended_at IS NULL')
  const insertTurn = db.prepare('INSERT INTO transcripts (session_id, speaker, text, ts) VALUES (?, ?, ?, ?)')
  const insertAnswer = db.prepare(`INSERT INTO answers
    (session_id, question, answer, mode, model, provider, input_tokens, output_tokens, cost_usd, ts)
    VALUES (@id, @question, @answer, @mode, @model, @provider, @inputTokens, @outputTokens, @costUsd, @ts)`)
  const getById = db.prepare<[string], SessionSummary>(`SELECT ${sessionColumns} FROM sessions WHERE id = ?`)
  const getAll = db.prepare<[], SessionSummary>(`SELECT ${sessionColumns} FROM sessions ORDER BY started_at DESC`)
  const turns = db.prepare<[string], TranscriptTurn>('SELECT speaker, text, ts FROM transcripts WHERE session_id = ? ORDER BY ts, rowid')
  const answers = db.prepare<[string], AnswerRecord>(`SELECT question, answer, mode, model, provider,
    input_tokens AS inputTokens, output_tokens AS outputTokens, cost_usd AS costUsd, ts
    FROM answers WHERE session_id = ? ORDER BY ts, rowid`)
  const deleteById = db.prepare('DELETE FROM sessions WHERE id = ?')

  function getSession(id: string): SessionDetail | null {
    const session = getById.get(id)
    return session ? { ...session, transcripts: turns.all(id), answers: answers.all(id) } : null
  }

  return {
    start(mode: InterviewMode, demo: boolean): string {
      const id = randomUUID()
      const ts = Date.now()
      insertSession.run(id, ts, mode, `${demo ? 'Demo' : 'Interview'} · ${new Date(ts).toISOString().slice(0, 16).replace('T', ' ')} UTC`)
      return id
    },
    end(id: string): void { endSession.run(Date.now(), id) },
    saveTurn(id: string, turn: TranscriptTurn): void { insertTurn.run(id, turn.speaker, turn.text, turn.ts) },
    saveAnswer(id: string, answer: AnswerRecord): void { insertAnswer.run({ id, ...answer }) },
    listSessions: () => getAll.all(),
    getSession,
    deleteSession: (id: string) => deleteById.run(id).changes > 0,
    exportMarkdown(id: string): string {
      const session = getSession(id)
      if (!session) throw new Error('Session not found.')
      return formatSessionMarkdown(session)
    },
    close: () => db.close(),
  }
}
