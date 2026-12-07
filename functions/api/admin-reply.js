// Cloudflare Pages Function: POST /api/admin-reply
//
// Lets a signed-in MOBA administrator email a member from the admin dashboard ("Reply by email").
//   1. Asks the database to record the reply (moba_start_admin_email) using the administrator's OWN sign-in token.
//      The database refuses anyone who is not an administrator or has not chosen who is editing, so this address
//      cannot be used to send mail by anyone else. Nothing is sent unless that call succeeds.
//   2. Sends the email through Resend, with a copy (BCC) to the association inbox and replies going to info@.
//   3. Marks the record sent or failed.
//
// Settings (Pages > Settings > Variables and secrets, Production), the same ones the store orders use:
//   SUPABASE_URL, SUPABASE_ANON_KEY   the same public values as VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
//   RESEND_API_KEY   (secret)         without it this returns "not set up" and nothing is sent
//   REPLY_FROM       optional         sender, default  Mwiri Old Boys Association <info@mwirian.org>  (domain verified in Resend)
//   ORDER_NOTIFY_TO  optional         the association inbox that gets the BCC copy, default info@mwirian.org
//   ORDER_REPLY_TO   optional         where the member's answer goes, default info@mwirian.org
// Never put a service-role key here.
import { buildReplyEmail, replyProblems } from '../../src/lib/adminReply.js'

const ALLOWED_ORIGINS = ['https://www.mwirian.org', 'https://mwirian.org']
const MAX_BODY = 20000

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
})

function originAllowed(origin) {
  if (!origin) return true
  try {
    const u = new URL(origin)
    return ALLOWED_ORIGINS.includes(origin) || u.hostname.endsWith('.pages.dev') || u.hostname === 'localhost'
  } catch { return false }
}

export async function onRequestPost({ request, env }) {
  if (!originAllowed(request.headers.get('Origin'))) return json({ ok: false, error: 'Request not allowed.' }, 403)

  const auth = request.headers.get('Authorization') || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
  if (!token) return json({ ok: false, error: 'Sign in as an administrator first.' }, 401)

  let payload
  try {
    const raw = await request.text()
    if (raw.length > MAX_BODY) return json({ ok: false, error: 'That message is too large.' }, 413)
    payload = JSON.parse(raw)
  } catch {
    return json({ ok: false, error: 'The message could not be read. Please try again.' }, 400)
  }

  const problems = replyProblems(payload || {})
  if (problems.length) return json({ ok: false, error: problems[0] }, 400)

  const base = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
  const key = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || ''
  if (!env.RESEND_API_KEY || !base || !key) {
    return json({ ok: false, unavailable: true, error: 'Sending email from the website is not set up yet.' }, 503)
  }

  const headers = { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  const rpc = (name, body) => fetch(`${base}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) })

  // 1. Record it first. This is also the permission check.
  let logId
  try {
    const res = await rpc('moba_start_admin_email', {
      p_to: String(payload.to).trim(), p_subject: String(payload.subject).trim(),
      p_table: payload.table ? String(payload.table) : null, p_record: payload.recordId ? String(payload.recordId) : null,
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      if (res.status === 401 || res.status === 403) return json({ ok: false, error: 'Only signed-in administrators can send replies.' }, 403)
      return json({ ok: false, error: err.message || 'The reply could not be recorded, so it was not sent.' }, 400)
    }
    logId = await res.json()
  } catch {
    return json({ ok: false, error: 'Could not reach the database, so the reply was not sent.' }, 502)
  }

  // 2. Send.
  const replyTo = env.ORDER_REPLY_TO || 'info@mwirian.org'
  const copyTo = env.ORDER_NOTIFY_TO || 'info@mwirian.org'
  const mail = buildReplyEmail({ subject: payload.subject, message: payload.message, name: payload.name, replyTo })
  let sent = false
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.REPLY_FROM || 'Mwiri Old Boys Association <info@mwirian.org>', to: [String(payload.to).trim()], bcc: [copyTo], reply_to: replyTo, ...mail }),
      signal: AbortSignal.timeout(8000),
    })
    sent = res.ok
  } catch { sent = false }

  // 3. Mark the outcome (best effort: the email has already gone or failed).
  try { await rpc('moba_finish_admin_email', { p_id: logId, p_status: sent ? 'sent' : 'failed' }) } catch { /* the record stays pending */ }

  return sent ? json({ ok: true }) : json({ ok: false, error: 'The email service did not accept the message. Nothing was sent.' }, 502)
}

export const onRequest = () => json({ ok: false, error: 'Use POST.' }, 405)
