import test from 'node:test'
import assert from 'node:assert/strict'
import { buildReplyEmail, defaultReplySubject, replyEmailFor, replyNameFor, replyProblems } from '../../src/lib/adminReply.js'

test('finds the address and name on any admin tab, including profile requests', () => {
  assert.equal(replyEmailFor({ email: ' a@b.co ' }), 'a@b.co')
  assert.equal(replyEmailFor({ member_email: 'm@b.co' }), 'm@b.co')
  assert.equal(replyEmailFor({}), '')
  assert.equal(replyNameFor({ member_name: 'John Okello' }), 'John Okello')
})

test('subjects are prefilled for each tab', () => {
  assert.equal(defaultReplySubject('messages', { topic: 'Archives' }), 'Re: Archives')
  assert.equal(defaultReplySubject('orders', { ref: 'MOBA-ABC123' }), 'Your MOBA order MOBA-ABC123')
  assert.equal(defaultReplySubject('unknown', {}), 'A message from MOBA')
})

test('reply problems: address, subject and message are all required and bounded', () => {
  const ok = { to: 'a@b.co', subject: 'Hi', message: 'Hello there' }
  assert.deepEqual(replyProblems(ok), [])
  assert.equal(replyProblems({ ...ok, to: '' }).length, 1)
  assert.equal(replyProblems({ ...ok, to: 'nope' }).length, 1)
  assert.equal(replyProblems({ ...ok, subject: '  ' }).length, 1)
  assert.equal(replyProblems({ ...ok, subject: 'Hi\nBcc: x@y.z' }).length, 1) // no header injection
  assert.equal(replyProblems({ ...ok, message: ' ' }).length, 1)
  assert.equal(replyProblems({ ...ok, message: 'x'.repeat(5001) }).length, 1)
})

test('the email adds a greeting and sign-off and escapes HTML', () => {
  const mail = buildReplyEmail({ subject: ' Re: Hi ', message: 'Line one\nstill one\n\n<b>Para two</b>', name: 'Daniel Otim' })
  assert.equal(mail.subject, 'Re: Hi')
  assert.ok(mail.text.startsWith('Hello Daniel,\n\nLine one\nstill one'))
  assert.ok(mail.text.endsWith('Mwiri Old Boys Association\ninfo@mwirian.org'))
  assert.ok(mail.html.includes('Line one<br>still one'))
  assert.ok(mail.html.includes('&lt;b&gt;Para two&lt;/b&gt;'))
  assert.ok(!mail.html.includes('<b>'))
  assert.ok(buildReplyEmail({ subject: 's', message: 'm' }).text.startsWith('Hello,\n'))
})
