import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSubscriptionRow, friendlySubmitError, openSubmission, paidSubmission, rejectedSubmission, validateSubscriptionForm,
} from '../../src/lib/subscriptionPayment.js'

const member = { id: 'm1', name: 'Jane Okello', email: 'jane@example.com', cohort: 2001, phone: '0772000000' }
const tier = { id: 'annual', name: 'Annual Member', price: 50000, period: 'year' }
const good = { plan_id: 'annual', phone: '0772000000', payment_method: 'MTN MoMoPay', payment_reference: 'TXN123', payment_phone: '' }

test('a complete form passes validation', () => assert.equal(validateSubscriptionForm(good), ''))

test('validation asks for each missing detail', () => {
  assert.match(validateSubscriptionForm({ ...good, plan_id: '' }), /plan/i)
  assert.match(validateSubscriptionForm({ ...good, phone: '12' }), /phone/i)
  assert.match(validateSubscriptionForm({ ...good, payment_method: '' }), /how you paid/i)
  assert.match(validateSubscriptionForm({ ...good, payment_reference: '  ' }), /reference/i)
  assert.match(validateSubscriptionForm({ ...good, payment_method: 'Already paid', payment_reference: '' }), /when and how/i)
})

test('the row is linked to the member and takes identity from the member record', () => {
  const row = buildSubscriptionRow({ member, userEmail: 'login@example.com', tier, form: { ...good, payment_reference: ' TXN123 ', payment_phone: ' 0701 ' } })
  assert.deepEqual(row, {
    member_id: 'm1', plan_id: 'annual', plan_name: 'Annual Member', amount_ugx: 50000,
    name: 'Jane Okello', phone: '0772000000', email: 'jane@example.com', cohort: '2001',
    payment_method: 'MTN MoMoPay', payment_reference: 'TXN123', payment_phone: '0701',
  })
  assert.equal('status' in row, false, 'status is never sent: the database default applies')
})

test('the login email is used when the member row has none, and "already paid" sends no payer phone', () => {
  const row = buildSubscriptionRow({ member: { ...member, email: null, cohort: null }, userEmail: 'login@example.com', tier, form: { ...good, payment_method: 'Already paid', payment_phone: '0701' } })
  assert.equal(row.email, 'login@example.com')
  assert.equal(row.cohort, null)
  assert.equal(row.payment_phone, null)
})

test('submission helpers find the open, rejected and paid entries', () => {
  const list = [{ status: 'new', id: 3 }, { status: 'rejected', id: 2 }, { status: 'paid', id: 1 }]
  assert.equal(openSubmission(list).id, 3)
  assert.equal(rejectedSubmission(list), null, 'a waiting payment hides an older rejection')
  assert.equal(rejectedSubmission([{ status: 'rejected', id: 2 }, { status: 'paid', id: 1 }]).id, 2)
  assert.equal(rejectedSubmission([{ status: 'paid', id: 1 }, { status: 'rejected', id: 0 }]), null)
  assert.equal(paidSubmission(list).id, 1)
  assert.equal(openSubmission([]), null)
  assert.equal(openSubmission(null), null)
})

test('database errors become messages a member can act on', () => {
  assert.match(friendlySubmitError({ code: '23505' }), /already have a payment/i)
  assert.match(friendlySubmitError({ code: '42501' }), /active/i)
  assert.match(friendlySubmitError({ code: 'x' }), /could not send/i)
  assert.match(friendlySubmitError(null), /could not send/i)
})
