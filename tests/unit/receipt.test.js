import test from 'node:test'
import assert from 'node:assert/strict'
import { buildReceiptEmail, emailState, receiptEmailProblems, receiptFileName, receiptView } from '../../src/lib/receipt.js'
import { isKnownPath } from '../../src/lib/pageMeta.js'
import { onRequestPost } from '../../functions/api/send-receipt.js'

const id = '11111111-2222-3333-4444-555555555555'
const receipt = {
  id, receipt_no: 'RCT-2026-0001', kind: 'store_order', issued_at: '2026-12-08T09:00:00Z',
  payer_name: 'Jane <b>Doe</b>', payer_email: 'jane@example.com', amount_ugx: 25000,
  line_items: [{ label: 'Tie', qty: 2, unit_ugx: 10000 }, { label: 'Delivery fee', qty: 1, unit_ugx: 5000 }],
}

test('line totals add up and the file name is safe', () => {
  const v = receiptView(receipt)
  assert.deepEqual(v.lines.map(l => l.total), [20000, 5000])
  assert.equal(v.total, 25000)
  assert.equal(receiptFileName({ receipt_no: '../RCT-1' }), 'RCT-1.pdf')
})

test('the email escapes HTML and leaves no gap when there is no reference', () => {
  const mail = buildReceiptEmail(receipt)
  assert.ok(!mail.html.includes('<b>Doe</b>'))
  assert.match(mail.text, /Received from: [^\n]+\n\n2 x Tie/)
  assert.match(buildReceiptEmail({ ...receipt, reference: 'ORD-1' }).text, /\nReference: ORD-1\n/)
})

test('voided receipts and bad addresses are refused, and status labels are right', () => {
  assert.equal(receiptEmailProblems(receipt).length, 0)
  assert.equal(receiptEmailProblems({ ...receipt, payer_email: 'nope' }).length, 1)
  assert.equal(receiptEmailProblems({ ...receipt, voided_at: receipt.issued_at }).length, 1)
  assert.equal(emailState({ email_status: 'failed' }).label, 'Email failed')
  assert.equal(emailState({ email_status: 'pending' }).label, 'Not emailed yet')
})

test('receipt addresses are known pages', () => {
  assert.ok(isKnownPath(`/receipt/${id}`))
  assert.ok(!isKnownPath('/receipt/abc'))
})

async function send({ rows = [receipt], token = 'jwt', resendStatus = 200 } = {}) {
  const calls = []
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init })
    if (String(url).includes('/rest/v1/receipts')) return new Response(JSON.stringify(rows))
    if (String(url).includes('resend')) return new Response('{}', { status: resendStatus })
    return new Response('null')
  }
  const headers = token ? { Authorization: `Bearer ${token}` } : {}
  const request = new Request('https://www.mwirian.org/api/send-receipt', { method: 'POST', headers, body: JSON.stringify({ receiptId: id, to: 'attacker@example.com' }) })
  try {
    const res = await onRequestPost({ request, env: { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'a', RESEND_API_KEY: 'k' } })
    return { status: res.status, calls }
  } finally { globalThis.fetch = realFetch }
}
const find = (calls, part) => calls.find(c => c.url.includes(part))

test('sends only to the address on the stored receipt and records it', async () => {
  const { status, calls } = await send()
  assert.equal(status, 200)
  assert.deepEqual(JSON.parse(find(calls, 'resend').init.body).to, ['jane@example.com'])
  assert.equal(JSON.parse(find(calls, 'moba_finish').init.body).p_status, 'sent')
})

test('sends nothing without a token, a visible receipt or a valid receipt', async () => {
  for (const options of [{ token: '' }, { rows: [] }, { rows: [{ ...receipt, voided_at: receipt.issued_at }] }]) {
    const { status, calls } = await send(options)
    assert.ok(status >= 400)
    assert.equal(find(calls, 'resend'), undefined)
  }
})

test('a refused email is recorded as failed', async () => {
  const { status, calls } = await send({ resendStatus: 500 })
  assert.equal(status, 502)
  assert.equal(JSON.parse(find(calls, 'moba_finish').init.body).p_status, 'failed')
})

test('only receipts tied to a member account carry an online link', () => {
  assert.ok(!buildReceiptEmail(receipt).text.includes('/receipt/'))
  const linked = buildReceiptEmail({ ...receipt, member_id: 'm1' })
  assert.ok(linked.text.includes(`https://www.mwirian.org/receipt/${id}`))
  assert.ok(linked.html.includes(`href="https://www.mwirian.org/receipt/${id}"`))
})
