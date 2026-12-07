import test from 'node:test'
import assert from 'node:assert/strict'
import { onRequestPost } from '../../functions/api/admin-reply.js'

const body = { to: 'danotim@gmail.com', name: 'Daniel Otim', subject: 'Re: Hello', message: 'Thanks for writing.', table: 'contact_messages', recordId: 'abc' }
const baseEnv = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'sb_publishable_x', RESEND_API_KEY: 'k' }

function run({ env = baseEnv, payload = body, token = 'user-jwt', origin = 'https://www.mwirian.org', start = () => ({ status: 200, json: 'log-1' }), resend = () => ({ status: 200 }) } = {}) {
  const calls = []
  globalThis.fetch = async (url, init) => {
    const u = String(url)
    calls.push({ url: u, init })
    if (u.includes('/rpc/moba_start_admin_email')) { const r = start(init); return new Response(JSON.stringify(r.json), { status: r.status }) }
    if (u.includes('/rpc/moba_finish_admin_email')) return new Response('null', { status: 200 })
    if (u.includes('api.resend.com')) { const r = resend(init); return new Response('{}', { status: r.status }) }
    throw new Error('unexpected ' + u)
  }
  const headers = { Origin: origin }
  if (token) headers.Authorization = `Bearer ${token}`
  const request = new Request('https://www.mwirian.org/api/admin-reply', { method: 'POST', headers, body: JSON.stringify(payload) })
  return onRequestPost({ request, env }).then(async res => ({ status: res.status, data: await res.json(), calls }))
}
const resendCalls = calls => calls.filter(c => c.url.includes('resend'))
const outcome = calls => JSON.parse(calls.find(c => c.url.includes('moba_finish_admin_email')).init.body).p_status

test('records the reply with the admin\'s own token, sends with a copy to the association, then marks it sent', async () => {
  const { status, data, calls } = await run()
  assert.deepEqual([status, data.ok], [200, true])
  assert.equal(calls[0].init.headers.Authorization, 'Bearer user-jwt')
  assert.equal(JSON.parse(calls[0].init.body).p_to, 'danotim@gmail.com')
  const mail = JSON.parse(resendCalls(calls)[0].init.body)
  assert.deepEqual([mail.to, mail.bcc, mail.reply_to], [['danotim@gmail.com'], ['info@mwirian.org'], 'info@mwirian.org'])
  assert.ok(mail.text.startsWith('Hello Daniel,'))
  assert.equal(outcome(calls), 'sent')
})

test('nothing is sent when the database refuses (not an admin)', async () => {
  const { status, data, calls } = await run({ start: () => ({ status: 403, json: { message: 'Not authorised.' } }) })
  assert.deepEqual([status, data.ok], [403, false])
  assert.equal(resendCalls(calls).length, 0)
})

test('nothing is sent when no editor has been chosen, and the reason is shown', async () => {
  const { status, data, calls } = await run({ start: () => ({ status: 400, json: { message: 'Choose who is editing first: open the admin page.' } }) })
  assert.equal(status, 400)
  assert.match(data.error, /Choose who is editing first/)
  assert.equal(resendCalls(calls).length, 0)
})

test('no sign-in token means no request to the database or the email service', async () => {
  const { status, calls } = await run({ token: '' })
  assert.equal(status, 401)
  assert.equal(calls.length, 0)
})

test('without a Resend key it says email is not set up and records nothing', async () => {
  const { status, data, calls } = await run({ env: { ...baseEnv, RESEND_API_KEY: '' } })
  assert.deepEqual([status, data.unavailable], [503, true])
  assert.equal(calls.length, 0)
})

test('a rejected email is reported and marked failed', async () => {
  const { status, data, calls } = await run({ resend: () => ({ status: 500 }) })
  assert.deepEqual([status, data.ok], [502, false])
  assert.equal(outcome(calls), 'failed')
})

test('bad input is rejected before anything else happens', async () => {
  const { status, calls } = await run({ payload: { ...body, subject: 'Hi\nBcc: evil@x.co' } })
  assert.equal(status, 400)
  assert.equal(calls.length, 0)
})

test('requests from other websites are refused', async () => {
  const { status, calls } = await run({ origin: 'https://evil.example' })
  assert.equal(status, 403)
  assert.equal(calls.length, 0)
})
