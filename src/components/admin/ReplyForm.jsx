import { useState } from 'react'
import { MAX_MESSAGE, replyProblems } from '../../lib/adminReply.js'

const input = 'mt-1 w-full rounded-md border border-ink/30 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand'

// Admin-only "Reply by email". `onSend({ subject, message })` resolves to { ok, error?, unavailable? }.
export default function ReplyForm({ to, name, defaultSubject, onSend, onSent, onCancel }) {
  const [subject, setSubject] = useState(defaultSubject)
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [problems, setProblems] = useState([])
  const [unavailable, setUnavailable] = useState(false)

  async function submit(e) {
    e.preventDefault()
    const found = replyProblems({ to, subject, message })
    setProblems(found)
    if (found.length) return
    setSending(true)
    const result = await onSend({ subject: subject.trim(), message: message.trim() })
    setSending(false)
    if (result.ok) { onSent(); return }
    setUnavailable(Boolean(result.unavailable))
    setProblems([result.error || 'The reply could not be sent.'])
  }

  const mailto = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`

  return (
    <form onSubmit={submit} className="space-y-4 rounded-lg border-2 border-brand/20 bg-brand/5 p-4" aria-label={`Reply to ${name || to}`}>
      <p className="text-sm text-ink/75">Sent from the association’s address. Their answer comes back to the association inbox, and a copy of what you send goes there too.</p>
      <div className="grid gap-4">
        <label className="block text-sm font-medium">To
          <input readOnly value={to} className={`${input} bg-ink/5 text-ink/70`} />
        </label>
        <label className="block text-sm font-medium">Subject
          <input maxLength={200} value={subject} onChange={e => setSubject(e.target.value)} className={input} />
        </label>
        <label className="block text-sm font-medium">Message
          <textarea rows={6} maxLength={MAX_MESSAGE} value={message} onChange={e => setMessage(e.target.value)} className={input} />
          <span className="text-xs font-normal text-ink/65">“Hello {String(name || '').trim().split(/\s+/)[0] || ''}” is added at the start and the association’s name at the end.</span>
        </label>
      </div>
      {problems.length > 0 && (
        <ul role="alert" className="list-disc rounded-md border border-red-300 bg-red-50 py-3 pl-8 pr-4 text-sm text-red-800">
          {problems.map(p => <li key={p}>{p}</li>)}
        </ul>
      )}
      {unavailable && <p className="text-sm"><a className="font-semibold text-brand underline" href={mailto}>Open this message in your own email app instead</a></p>}
      <div className="flex flex-wrap gap-3">
        <button disabled={sending} className="rounded-md bg-brand px-5 py-2 font-semibold text-white disabled:opacity-50">{sending ? 'Sending…' : 'Send reply'}</button>
        <button type="button" onClick={onCancel} disabled={sending} className="rounded-md border-2 border-brand px-5 py-2 font-semibold text-brand disabled:opacity-50">Cancel</button>
      </div>
    </form>
  )
}
