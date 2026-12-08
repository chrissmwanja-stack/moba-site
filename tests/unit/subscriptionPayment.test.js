import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSubscriptionRow, friendlySubmitError, openSubmission, paidSubmission, payableYears, periodLabel, rejectedSubmission,
  submissionStatus, validateSubscriptionForm, yearEnd,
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

test('an MPS-only member\'s cohort is marked MPS so the treasurer does not read it as an S1 year', () => {
  const row = buildSubscriptionRow({ member: { ...member, school: 'mps', cohort: 2003 }, userEmail: 'login@example.com', tier, form: { ...good, covers_year: '2027' } })
  assert.equal(row.cohort, 'MPS 2003')
  assert.ok(row.cohort.length <= 10, 'the database allows at most 10 characters')
  const both = buildSubscriptionRow({ member: { ...member, school: 'both' }, userEmail: 'login@example.com', tier, form: { ...good, covers_year: '2027' } })
  assert.equal(both.cohort, '2001')
})

test('the row is linked to the member and takes identity from the member record', () => {
  const row = buildSubscriptionRow({ member, userEmail: 'login@example.com', tier, form: { ...good, covers_year: '2027', payment_reference: ' TXN123 ', payment_phone: ' 0701 ' } })
  assert.deepEqual(row, {
    member_id: 'm1', plan_id: 'annual', plan_name: 'Annual Member', amount_ugx: 50000, covers_year: 2027,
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

const day = iso => new Date(iso + 'T12:00:00Z')

test('a new or lapsed member can pay for the current year; next year opens in October', () => {
  assert.deepEqual(payableYears(null, day('2026-03-10')), [2026])
  assert.deepEqual(payableYears(null, day('2026-10-01')), [2026, 2027])
  assert.deepEqual(payableYears(null, day('2026-11-30')), [2026, 2027])
  assert.deepEqual(payableYears('2025-12-31', day('2026-03-10')), [2026], 'last year has ended')
  assert.deepEqual(payableYears('2026-06-30', day('2026-08-01')), [2026], 'an expired mid-year date does not block this year')
})

test('a year the subscription already covers cannot be paid again', () => {
  assert.deepEqual(payableYears('2026-12-31', day('2026-03-10')), [])
  assert.deepEqual(payableYears('2026-12-31', day('2026-11-05')), [2027])
  assert.deepEqual(payableYears('2027-12-31', day('2026-11-05')), [])
})

test('annual plans must name the year, and life plans do not', () => {
  assert.match(validateSubscriptionForm({ ...good, needs_year: true, covers_year: null }), /year/i)
  assert.equal(validateSubscriptionForm({ ...good, needs_year: true, covers_year: 2026 }), '')
  assert.equal(validateSubscriptionForm({ ...good, needs_year: false }), '')
  const life = buildSubscriptionRow({ member, userEmail: 'a@b.co', tier: { id: 'life', name: 'Life Member', price: 1010000, period: 'one-off' }, form: { ...good, covers_year: '2026' } })
  assert.equal(life.covers_year, null)
})

test('calendar-year labels and statuses', () => {
  assert.equal(periodLabel(2026), 'January to December 2026')
  assert.equal(yearEnd(2026), '2026-12-31')
  assert.equal(submissionStatus('new').label, 'Awaiting verification')
  assert.equal(submissionStatus('contacted').label, 'Awaiting verification')
  assert.equal(submissionStatus('paid').label, 'Confirmed')
  assert.equal(submissionStatus('rejected').tone, 'bad')
})

test('from December, payments count towards the coming year only', () => {
  assert.deepEqual(payableYears(null, day('2026-12-05')), [2027])
  assert.deepEqual(payableYears(null, day('2026-12-01')), [2027])
  assert.deepEqual(payableYears('2025-06-30', day('2026-12-31')), [2027])
  assert.deepEqual(payableYears('2026-12-31', day('2026-12-05')), [2027], 'already covered this year, so renewing means 2027')
  assert.deepEqual(payableYears('2027-12-31', day('2026-12-05')), [])
  assert.deepEqual(payableYears(null, day('2027-01-02')), [2027], 'January starts a new year again')
})
