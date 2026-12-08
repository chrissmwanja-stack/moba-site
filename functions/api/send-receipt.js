// Cloudflare Pages Function: POST /api/send-receipt   body: { receiptId }
//
// Emails a MOBA receipt to the person who paid. The database has already issued the receipt (see
// supabase/migrations/202612080003_receipts.sql); this only delivers it.
//   1. Reads the receipt with the administrator's OWN sign-in token. Row-level security lets only staff read the
//      receipts table, so a member or a stranger gets nothing back and nothing is sent.
//   2. Sends the email through Resend, with a copy (BCC) to the association inbox and replies going to info@.
//   3. Marks the receipt emailed or failed (moba_finish_receipt_email), so the admin screens show what happened.
// Sending again is allowed (the "Resend" button); a voided receipt is never sent.
//
// Settings (Pages > Settings > Variables and secrets, Production), the same ones the store orders and replies use:
//   SUPABASE_URL, SUPABASE_ANON_KEY   the same public values as VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
//   RESEND_API_KEY   (secret)         without it this returns "not set up" and nothing is sent
//   REPLY_FROM       optional         sender, default  Mwiri Old Boys Association <info@mwirian.org>
//   ORDER_NOTIFY_TO  optional         the association inbox that gets the BCC copy, default info@mwirian.org
//   ORDER_REPLY_TO   optional         where the payer's answer goes, default info@mwirian.org
// Never put a service-role key here.
import { buildReceiptEmail, receiptEmailProblems } from '../../src/lib/receipt.js'

const ALLOWED_ORIGINS = ['https://www.mwirian.org', 'https://mwirian.org']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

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
    if (raw.length > 2000) return json({ ok: false, error: 'That request is too large.' }, 413)
    payload = JSON.parse(raw)
  } catch {
    return json({ ok: false, error: 'The request could not be read. Please try again.' }, 400)
  }
  const receiptId = String(payload?.receiptId || '')
  if (!UUID.test(receiptId)) return json({ ok: false, error: 'That receipt could not be found.' }, 400)

  const base = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
  const key = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || ''
  if (!env.RESEND_API_KEY || !base || !key) {
    return json({ ok: false, unavailable: true, error: 'Sending email from the website is not set up yet.' }, 503)
  }

  const headers = { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' }

  // 1. Read the receipt as the signed-in person. Only administrators can see this table.
  let receipt
  try {
    const res = await fetch(`${base}/rest/v1/receipts?id=eq.${receiptId}&select=*&limit=1`, { headers, signal: AbortSignal.timeout(8000) })
    if (res.status === 401 || res.status === 403) return json({ ok: false, error: 'Only signed-in administrators can email receipts.' }, 403)
    if (!res.ok) return json({ ok: false, error: 'The receipt could not be read, so it was not sent.' }, 400)
    const rows = await res.json()
    receipt = Array.isArray(rows) ? rows[0] : null
  } catch {
    return json({ ok: false, error: 'Could not reach the database, so the receipt was not sent.' }, 502)
  }
  if (!receipt) return json({ ok: false, error: 'Receipt not found, or you are not an administrator.' }, 404)

  const problems = receiptEmailProblems(receipt)
  if (problems.length) return json({ ok: false, error: problems[0] }, 400)

  // 2. Send.
  const replyTo = env.ORDER_REPLY_TO || 'info@mwirian.org'
  const copyTo = env.ORDER_NOTIFY_TO || 'info@mwirian.org'
  const mail = buildReceiptEmail(receipt, { replyTo })
  let sent = false
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.REPLY_FROM || 'Mwiri Old Boys Association <info@mwirian.org>', to: [String(receipt.payer_email).trim()], bcc: [copyTo], reply_to: replyTo, ...mail }),
      signal: AbortSignal.timeout(8000),
    })
    sent = res.ok
  } catch { sent = false }

  // 3. Record the outcome (best effort: the email has already gone or failed).
  try {
    await fetch(`${base}/rest/v1/rpc/moba_finish_receipt_email`, {
      method: 'POST', headers, body: JSON.stringify({ p_id: receiptId, p_status: sent ? 'sent' : 'failed' }), signal: AbortSignal.timeout(8000),
    })
  } catch { /* the receipt stays as it was */ }

  return sent ? json({ ok: true }) : json({ ok: false, error: 'The email service did not accept the receipt. Nothing was sent.' }, 502)
}

export const onRequest = () => json({ ok: false, error: 'Use POST.' }, 405)