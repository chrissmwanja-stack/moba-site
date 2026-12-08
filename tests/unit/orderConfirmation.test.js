import test from 'node:test'
import assert from 'node:assert/strict'
import { orderConfirmation } from '../../src/lib/orderConfirmation.js'
import { buildReplyEmail, replyProblems } from '../../src/lib/adminReply.js'

test('the order confirmation greets by name, signs off and can be sent', () => {
  const mail = orderConfirmation({ ref: 'ORD-1' })
  assert.deepEqual(replyProblems({ to: 'jane@example.com', ...mail }), [])
  const { text } = buildReplyEmail({ ...mail, name: 'Jane Doe' })
  assert.ok(text.startsWith('Hello Jane,\n\nThank you for supporting MOBA!'))
  assert.match(text, /arrange delivery\.\n\nMwiri Old Boys Association\n/)
})
