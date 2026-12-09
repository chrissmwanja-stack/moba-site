// Pure helpers for e-receipts (no browser or Cloudflare APIs), shared by the receipt page, the PDF, the email
// built by functions/api/send-receipt.js, the admin screens and the unit tests.
// A receipt row comes from the database (supabase/migrations/202612080003_receipts.sql); it is never built here.

export const ASSOCIATION = {
  name: 'Mwiri Old Boys Association',
  short: 'MOBA',
  address: 'P.O. Box 900775, Jinja, Uganda',
  email: 'info@mwirian.org',
  website: 'www.mwirian.org',
}

export const KIND_LABELS = {
  store_order: 'Store order',
  membership: 'Membership subscription',
  funeral_cover: 'Funeral cover',
}
export const kindLabel = kind => KIND_LABELS[kind] || 'Payment'

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const esc = text => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export const ugx = n => 'UGX ' + Number(n || 0).toLocaleString('en-UG')
const firstName = name => String(name || '').trim().split(/\s+/)[0] || ''

// Receipt dates follow Uganda time, the same clock the database uses for the yearly number.
export const receiptDate = iso =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Kampala' })
export const receiptDateTime = iso =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Kampala' })

// An amount typed by staff: digits only, commas and spaces allowed. '' means "clear it" (null); anything else
// that is not a whole number from 0 to 100,000,000 is undefined so the caller can refuse it.
export function parseAmount(text) {
  const s = String(text ?? '').replace(/[,\s]/g, '')
  if (s === '') return null
  if (!/^\d{1,9}$/.test(s)) return undefined
  const n = Number(s)
  return n <= 100000000 ? n : undefined
}

// Everything a printed or emailed receipt shows, worked out once. Line totals are recomputed from the stored
// snapshot, so the receipt always adds up on its own face.
export function receiptView(receipt) {
  const r = receipt || {}
  const lines = (Array.isArray(r.line_items) ? r.line_items : []).map(l => {
    const qty = Math.max(1, Math.round(Number(l?.qty) || 1))
    const unit = Math.round(Number(l?.unit_ugx) || 0)
    return { label: String(l?.label || 'Item'), qty, unit, total: qty * unit }
  })
  return {
    no: r.receipt_no || '',
    kind: kindLabel(r.kind),
    date: r.issued_at ? receiptDate(r.issued_at) : '',
    payer: { name: r.payer_name || '', email: r.payer_email || '', phone: r.payer_phone || '' },
    reference: r.reference || '',
    description: r.description || '',
    lines,
    total: Number(r.amount_ugx) || 0,
    method: r.payment_method || '',
    paymentRef: r.payment_ref || '',
    voided: Boolean(r.voided_at),
    voidReason: r.void_reason || '',
  }
}

export const receiptFileName = receipt => `${String(receipt?.receipt_no || 'receipt').replace(/[^A-Za-z0-9-]/g, '')}.pdf`

// Plain-language reasons this receipt cannot be emailed; empty means it can.
export function receiptEmailProblems(receipt) {
  const out = []
  const to = String(receipt?.payer_email || '').trim()
  if (!to || to.length > 254 || !EMAIL.test(to)) out.push('This receipt has no valid email address, so it cannot be emailed.')
  if (receipt?.voided_at) out.push('This receipt has been voided, so it cannot be emailed.')
  return out
}

export const receiptEmailSubject = receipt => `Your MOBA receipt ${receipt?.receipt_no || ''}`.trim()

// { subject, text, html } for Resend. The email body is the receipt itself.
export function buildReceiptEmail(receipt, { replyTo = ASSOCIATION.email, siteName = ASSOCIATION.name } = {}) {
  const v = receiptView(receipt)
  const hello = firstName(v.payer.name) ? `Hello ${firstName(v.payer.name)},` : 'Hello,'
  const intro = 'Thank you. This is your receipt for the payment MOBA has confirmed.'
  // Only receipts tied to a member account can be opened online (guests have no account to sign in with).
  const link = receipt.member_id && receipt.id ? `https://${ASSOCIATION.website}/receipt/${receipt.id}` : ''
  const paid = [
    v.method && `Paid by: ${v.method}`,
    v.paymentRef && `Payment reference: ${v.paymentRef}`,
  ].filter(Boolean)

  const text = [
    hello, '', intro, '',
    `${ASSOCIATION.name} (${ASSOCIATION.short})`,
    `Receipt no: ${v.no}`,
    `Date: ${v.date}`,
    `Received from: ${v.payer.name}`,
    v.reference ? `Reference: ${v.reference}` : false,
    '',
    ...v.lines.map(l => `${l.qty} x ${l.label} (${ugx(l.unit)} each) = ${ugx(l.total)}`),
    `Total received: ${ugx(v.total)}`,
    ...paid,
    '',
    'Received with thanks.',
    'This receipt was issued electronically and is valid without a signature.',
    link ? `You can also sign in to view or print it online: ${link}` : false,
    '',
    `Questions? Reply to this email or write to ${replyTo}.`,
    '',
    siteName,
    ASSOCIATION.address,
    ASSOCIATION.website,
  ].filter(x => x !== false && x !== undefined && x !== null).join('\n')

  const cell = 'padding:8px 10px;border-bottom:1px solid #e5e5e5;font-size:14px'
  const rows = v.lines.map(l => `<tr><td style="${cell}">${esc(l.label)}</td><td style="${cell};text-align:center">${l.qty}</td><td style="${cell};text-align:right">${esc(ugx(l.unit))}</td><td style="${cell};text-align:right">${esc(ugx(l.total))}</td></tr>`).join('')
  const meta = (label, value) => (value ? `<tr><td style="padding:3px 12px 3px 0;color:#666;font-size:13px">${esc(label)}</td><td style="padding:3px 0;font-size:14px">${esc(value)}</td></tr>` : '')
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1a1a1a;max-width:560px">`
    + `<p style="margin:0 0 14px">${esc(hello)}</p><p style="margin:0 0 18px">${esc(intro)}</p>`
    + `<div style="border:1px solid #0a2a5e;border-radius:6px;overflow:hidden">`
    + `<div style="background:#0a2a5e;color:#fff;padding:14px 16px"><div style="font-size:18px;font-weight:bold">${esc(ASSOCIATION.name)}</div><div style="font-size:12px;opacity:.85">${esc(ASSOCIATION.address)}</div></div>`
    + `<div style="padding:14px 16px"><div style="font-size:12px;letter-spacing:.12em;color:#87630a;font-weight:bold">OFFICIAL RECEIPT</div>`
    + `<table style="margin:8px 0 12px;border-collapse:collapse">${meta('Receipt no', v.no)}${meta('Date', v.date)}${meta('Received from', v.payer.name)}${meta('Reference', v.reference)}</table>`
    + `<table style="width:100%;border-collapse:collapse"><thead><tr><th style="${cell};text-align:left;font-size:12px;color:#666">Item</th><th style="${cell};font-size:12px;color:#666">Qty</th><th style="${cell};text-align:right;font-size:12px;color:#666">Price</th><th style="${cell};text-align:right;font-size:12px;color:#666">Amount</th></tr></thead><tbody>${rows}</tbody></table>`
    + `<p style="margin:12px 0 4px;text-align:right;font-size:17px;font-weight:bold;color:#0a2a5e">Total received: ${esc(ugx(v.total))}</p>`
    + `<table style="border-collapse:collapse">${meta('Paid by', v.method)}${meta('Payment reference', v.paymentRef)}</table>`
    + `<p style="margin:14px 0 0;font-style:italic">Received with thanks.</p></div></div>`
    + `<p style="margin:14px 0 0;color:#555;font-size:12px">This receipt was issued electronically and is valid without a signature.</p>`
    + (link ? `<p style="margin:14px 0 0;color:#555;font-size:13px">You can also <a href="${esc(link)}">sign in to view or print this receipt online</a>.</p>` : '')
    + `<p style="margin:14px 0 0;color:#555">Questions? Reply to this email or write to ${esc(replyTo)}.</p>`
    + `<p style="margin:14px 0 0;color:#555">${esc(siteName)}<br>${esc(ASSOCIATION.address)}<br>${esc(ASSOCIATION.website)}</p></div>`

  return { subject: receiptEmailSubject(receipt), text, html }
}

// How the email state shows on a card.
export function emailState(receipt) {
  switch (receipt?.email_status) {
    case 'sent': return { label: receipt.emailed_at ? `Emailed ${receiptDateTime(receipt.emailed_at)}` : 'Emailed', tone: 'ok' }
    case 'failed': return { label: 'Email failed', tone: 'bad' }
    case 'no_email': return { label: 'No email address', tone: 'wait' }
    default: return { label: 'Not emailed yet', tone: 'wait' }
  }
}