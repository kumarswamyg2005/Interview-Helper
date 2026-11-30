import type { ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'

const icons = {
  live: 'M2 8h3l2-4 3 8 2-4h2',
  context: 'M4 2h6l2 2v10H4z M6 7h4M6 10h4',
  practice: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2z M8 6v3l2 1',
  history: 'M3 3h10v10H3z M3 6h10 M6 9h4',
  settings: 'M2 4h12M2 8h12M2 12h12 M5 2v4 M11 6v4 M7 10v4',
  copy: 'M5 5h8v9H5z M3 11H2V2h8v1',
  camera: 'M2 5h3l1-2h4l1 2h3v8H2z M10 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  trash: 'M3 4h10 M6 4V2h4v2 M4 4l1 10h6l1-10 M7 7v4 M9 7v4',
  send: 'M2 8h11 M9 4l4 4-4 4',
  play: 'M5 3l7 5-7 5z',
  mic: 'M6 8V4a2 2 0 1 1 4 0v4a2 2 0 1 1-4 0z M3 8a5 5 0 0 0 10 0 M8 13v2',
  close: 'M4 4l8 8m0-8-8 8',
  hide: 'M3 8h10',
  bolt: 'M9 2 4 9h4l-1 5 5-7H8z',
  shield: 'M8 2l5 2v4c0 3-2 5-5 6-3-1-5-3-5-6V4z M6 8l1 1 3-3',
  external: 'M9 2h5v5 M14 2 7 9 M7 3H3v10h10V9',
} as const
export type IconName = keyof typeof icons

export function Icon({ name, size = 14 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]} /></svg>
}

export function Markdown({ text }: { text: string }) {
  return <div className="markdown"><ReactMarkdown
    skipHtml
    disallowedElements={['img']}
    components={{ a: ({ children }) => <span className="markdown-link">{children}</span> }}
  >{text}</ReactMarkdown></div>
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
}

export function Metric({ value, label }: { value: string; label: string }) {
  return <span className="metric"><b>{value}</b><small>{label}</small></span>
}

export const dollars = (usd: number) => usd === 0 ? '$0.00' : `$${usd.toFixed(5)}`
export const count = (value: number) => new Intl.NumberFormat('en-US').format(value)

export function Empty({ title, detail }: { title: string; detail: string }) {
  return <div className="empty"><b>{title}</b><span>{detail}</span></div>
}
