import { getSite } from './siteContent.js'
import { dbEnabled, rpc, orNull } from './db.js'
import { notifyAdmin } from './forms.js'
import { paymentLines } from './orderPayment.js'
import { buildOrderPayload } from './orderRequest.js'

// Orders are emailed to the admin through Web3Forms (no backend of our own).
// Put the access key in a .env.local file:  VITE_WEB3FORMS_KEY=your-key
// Without a key the site falls back to opening the customer's email app.
const KEY = import.meta.env.VITE_WEB3FORMS_KEY || ''

export const newOrderRef = () => 'MOBA-' + Date.now().toString(36).toUpperCase().slice(-6)

function buildMessage(o) {
  const lines = o.items.map(i => `- ${i.qty} x ${i.name} @ UGX ${i.price.toLocaleString('en-UG')}`)
  return [
    `Order ${o.ref}`,
    '',
    ...lines,
    ...paymentLines(o.paymentOption, o.customer, o.total),
    ...(o.items.some(i => i.preorder) ? ['Contains PRE-ORDER items: confirm the delivery date with the customer.'] : []),
    '',
    `Name: ${o.customer.name}`,
    `Phone: ${o.customer.phone}`,
    `Email: ${o.customer.email}`,
    `Cohort: ${o.customer.cohort || '-'}`,
    `Delivery address: ${o.customer.address}`,
    `Notes: ${o.customer.notes || '-'}`,
  ].join('\n')
}

// How an order is placed
//   1. The browser sends the customer's details and which products, sizes and quantities they want, never prices.
//   2. /api/order (a Cloudflare Pages Function) passes it to the database function place_store_order, which looks up
//      the real prices, checks and reduces stock, saves the order and returns the reference. The function then
//      emails the customer a confirmation and tells MOBA.
//   3. If /api/order cannot be reached, the browser calls place_store_order directly. The order is still priced and
//      checked by the database; only the customer's confirmation email is missing.
// With the database configured an order is never sent by another route, because that route would carry
// prices set by the browser. Without it (local development only) the old email routes below still work.
async function viaServer(payload) {
  try {
    const res = await fetch('/api/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    const data = await res.json().catch(() => null)
    if (data && typeof data.ok === 'boolean' && !data.unavailable) return data
  } catch { /* fall through to the direct call */ }
  return null
}

// Web3Forms alert to MOBA using the figures the database confirmed (not the browser's).
function alertAdmin(data, payload) {
  const message = buildMessage({ ref: data.ref, items: data.items, total: data.total_ugx, paymentOption: payload.payment_option, customer: payload })
  notifyAdmin({ subject: `New MOBA store order ${data.ref}`, from_name: payload.name, name: payload.name, email: payload.email, message })
}

export async function submitOrder(order) {
  if (order.botcheck) return { ok: true, ref: newOrderRef() } // honeypot filled: bot, pretend success

  if (dbEnabled) {
    const payload = buildOrderPayload(order, orNull)
    let data = await viaServer(payload)
    let emailed = false
    if (data?.ok) {
      emailed = Boolean(data.emailed)
      // The function could not email MOBA (no Resend key yet): keep the Web3Forms alert going.
      if (!data.adminNotified) alertAdmin(data, payload)
    } else if (!data) {
      const r = await rpc('place_store_order', { p: payload })
      data = r.ok && r.data ? r.data : null
      if (data?.ok) alertAdmin(data, payload)
    }
    if (data?.ok) return { ok: true, ref: data.ref, total: data.total_ugx, emailed }
    return { ok: false, error: data?.error || 'We could not place your order. Please check your connection and try again.' }
  }

  // No database configured (local development): email the order as before.
  const message = buildMessage(order)
  if (!KEY) {
    const subject = encodeURIComponent(`New store order ${order.ref}`)
    window.location.href = `mailto:${getSite().orderEmail}?subject=${subject}&body=${encodeURIComponent(message)}`
    return { ok: true, ref: order.ref, fallback: true }
  }

  try {
    const res = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        access_key: KEY,
        subject: `New MOBA store order ${order.ref}`,
        from_name: order.customer.name,
        name: order.customer.name,
        email: order.customer.email,
        message,
      }),
    })
    const data = await res.json()
    return data.success ? { ok: true, ref: order.ref } : { ok: false, error: 'We could not send your order. Please try again.' }
  } catch {
    return { ok: false, error: 'We could not reach the server. Check your connection and try again.' }
  }
}
