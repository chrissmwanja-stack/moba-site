import test from 'node:test'
import assert from 'node:assert/strict'
import { onRequestPost } from '../../functions/api/order.js'

const payload = { items: [{ product_id: 'cap', size: '', qty: 1, preorder: false }], name: 'Chris M', phone: '0700000000', email: 'c@example.com', address: 'Kampala', payment_option: 'on_delivery' }
const dbOk = { ok: true, ref: 'MOBA-ABC123', total_ugx: 70000, items: [{ name: 'Cap', price: 70000, qty: 1 }], payment_option: 'on_delivery' }
const baseEnv = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'sb_publishable_x' }

function run({ env = baseEnv, body = payload, origin = 'https://www.mwirian.org', db = () => ({ status: 200, json: dbOk }), resend = () => ({ status: 200 }) } = {}) {
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init })
    if (String(url).includes('/rpc/place_store_order')) { const r = db(init); return new Response(JSON.stringify(r.json), { status: r.status }) }
    if (String(url).includes('api.resend.com')) { const r = resend(init); return new Response('{}', { status: r.status }) }
    throw new Error('unexpected ' + url)
  }
  const request = new Request('https://www.mwirian.org/api/order', { method: 'POST', headers: { Origin: origin }, body: typeof body === 'string' ? body : JSON.stringify(body) })
  return onRequestPost({ request, env }).then(async res => ({ status: res.status, data: await res.json(), calls }))
}

test('saves through the database function and emails the customer and MOBA', async () => {
  const { status, data, calls } = await run({ env: { ...baseEnv, RESEND_API_KEY: 'k' } })
  assert.equal(status, 200)
  assert.deepEqual([data.ok, data.ref, data.emailed, data.adminNotified], [true, 'MOBA-ABC123', true, true])
  const mails = calls.filter(c => c.url.includes('resend')).map(c => JSON.parse(c.init.body))
  assert.deepEqual(mails.map(m => m.to[0]).sort(), ['c@example.com', 'info@mwirian.org'])
  assert.ok(mails.every(m => m.subject.includes('MOBA-ABC123')))
  assert.equal(JSON.parse(calls[0].init.body).p.items[0].product_id, 'cap', 'the cart goes to the database untouched')
})

test('without a Resend key the order still succeeds, with no emails claimed', async () => {
  const { data, calls } = await run()
  assert.deepEqual([data.ok, data.emailed, data.adminNotified], [true, false, false])
  assert.equal(calls.filter(c => c.url.includes('resend')).length, 0)
})

test('a failed customer email does not fail the order', async () => {
  const { data } = await run({ env: { ...baseEnv, RESEND_API_KEY: 'k' }, resend: init => ({ status: JSON.parse(init.body).to[0] === 'c@example.com' ? 500 : 200 }) })
  assert.deepEqual([data.ok, data.emailed, data.adminNotified], [true, false, true])
})

test('a refusal from the database (sold out, bad size) reaches the customer and sends no email', async () => {
  const { data, calls } = await run({ env: { ...baseEnv, RESEND_API_KEY: 'k' }, db: () => ({ status: 200, json: { ok: false, error: 'Sorry, Cap is sold out.' } }) })
  assert.deepEqual([data.ok, data.error], [false, 'Sorry, Cap is sold out.'])
  assert.equal(calls.filter(c => c.url.includes('resend')).length, 0)
})

test('missing database settings or an unreachable database tell the browser to place the order directly', async () => {
  assert.equal((await run({ env: {} })).data.unavailable, true)
  assert.equal((await run({ db: () => ({ status: 500, json: {} }) })).data.unavailable, true)
})

test('other websites cannot post orders, and junk bodies are refused', async () => {
  assert.equal((await run({ origin: 'https://evil.example' })).status, 403)
  assert.equal((await run({ body: 'not json' })).status, 400)
})
