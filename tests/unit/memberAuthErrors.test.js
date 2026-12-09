import test from 'node:test'
import assert from 'node:assert/strict'
import { isUnconfirmedError } from '../../src/lib/authErrors.js'

test('an unconfirmed email is recognised by code or message, and other errors are not', () => {
  assert.ok(isUnconfirmedError({ code: 'email_not_confirmed', message: 'x' }))
  assert.ok(isUnconfirmedError({ message: 'Email not confirmed' }))
  assert.ok(!isUnconfirmedError({ message: 'Invalid login credentials' }))
  assert.ok(!isUnconfirmedError(null))
})
