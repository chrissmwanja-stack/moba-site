// Cloudflare Pages Function: POST /api/order
//
// Places a store order and emails the customer a confirmation.
//   1. Hands the cart (product ids, sizes, quantities) and the customer's details to the database function
//      place_store_order. The database looks up the real prices, checks and reduces stock, and saves the order.
//   2. Emails the customer a confirmation and MOBA a notification through Resend.
//
// Settings (Pages > Settings > Variables and secrets, Production):
//   SUPABASE_URL, SUPABASE_ANON_KEY   the same public values as VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
//   RESEND_API_KEY   (secret)         lets the site send the emails. Without it orders still work, with no emails from here.
//   ORDER_FROM       optional         sender, default  MOBA Store <orders@mwirian.org>  (the domain must be verified in Resend)
//   ORDER_NOTIFY_TO  optional         where MOBA is told about orders, default info@mwirian.org
//   ORDER_REPLY_TO   optional         where customer replies go, default info@mwirian.org
// Never put a service-role key here: the public anon key is enough, because the database function does the checking.
import { buildCustomerEmail, buildAdminEmail } from '../../src/lib/orderEmail.js'

const ALLOWED_ORIGINS = ['https://www.mwirian.org', 'https://mwirian.org']
const MAX_BODY = 20000
const SEND_TIMEOUT_MS = 4000

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
})

function originAllowed(origin) {
  if (!origin) return true // not a browser request (the site's own pages always send one)
  try {
    const u = new URL(origin)
    return ALLOWED_ORIGINS.includes(origin) || u.hostname.endsWith('.pages.dev') || u.hostname === 'localhost'
  } catch { return false }
}

async function send(env, message) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(message),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  })
  return res.ok
}

export async function onRequestPost({ request, env }) {
  if (!originAllowed(request.headers.get('Origin'))) return json({ ok: false, error: 'Request not allowed.' }, 403)

  let payload
  try {
    const raw = await request.text()
    if (raw.length > MAX_BODY) return json({ ok: false, error: 'Your order is too large.' }, 413)
    payload = JSON.parse(raw)
  } catch {
    return json({ ok: false, error: 'Your order could not be read. Please try again.' }, 400)
  }

  const base = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
  const key = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || ''
  // Not set up here: tell the browser to place the order directly with the database instead.
  if (!base || !key) return json({ ok: false, unavailable: true }, 503)

  const headers = { apikey: key, 'Content-Type': 'application/json' }
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}` // sb_publishable_ keys are not JWTs

  let result
  try {
    const res = await fetch(`${base}/rest/v1/rpc/place_store_order`, { method: 'POST', headers, body: JSON.stringify({ p: payload }), signal: AbortSignal.timeout(8000) })
    if (!res.ok) return json({ ok: false, unavailable: true }, 503)
    result = await res.json()
  } catch {
    return json({ ok: false, unavailable: true }, 503)
  }
  if (!result?.ok) return json({ ok: false, error: result?.error || 'We could not place your order. Please try again.' })

  // The order is saved. Email is best effort: a failure here never loses the order.
  let emailed = false
  let adminNotified = false
  if (env.RESEND_API_KEY) {
    const from = env.ORDER_FROM || 'MOBA Store <orders@mwirian.org>'
    const replyTo = env.ORDER_REPLY_TO || 'info@mwirian.org'
    const notifyTo = env.ORDER_NOTIFY_TO || 'info@mwirian.org'
    const customer = {
      name: payload.name, phone: payload.phone, email: payload.email, cohort: payload.cohort, address: payload.address, notes: payload.notes,
      payment_method: payload.payment_method, payment_reference: payload.payment_reference, payment_phone: payload.payment_phone,
    }
    const forCustomer = buildCustomerEmail(result, customer, { replyTo })
    const forAdmin = buildAdminEmail(result, customer)
    const [c, a] = await Promise.allSettled([
      send(env, { from, to: [String(payload.email).trim()], reply_to: replyTo, ...forCustomer }),
      send(env, { from, to: [notifyTo], reply_to: String(payload.email).trim(), ...forAdmin }),
    ])
    emailed = c.status === 'fulfilled' && c.value === true
    adminNotified = a.status === 'fulfilled' && a.value === true
  }

  return json({ ok: true, ref: result.ref, total_ugx: result.total_ugx, items: result.items, emailed, adminNotified })
}

export const onRequest = () => json({ ok: false, error: 'Use POST.' }, 405)
