import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCustomerEmail, buildAdminEmail } from '../../src/lib/orderEmail.js'

const order = {
  ref: 'MOBA-7K2Q9X', total_ugx: 150000, payment_option: 'on_delivery',
  items: [{ name: 'Heritage Tee (Navy), size L', price: 50000, qty: 2 }, { name: 'Cap', price: 50000, qty: 1 }],
}
const customer = { name: 'Chris Mwanja', phone: '0700000000', email: 'c@example.com', address: 'Kampala, Ntinda', cohort: '2001', notes: '' }

test('customer email shows the reference, lines, total and what happens next', () => {
  const m = buildCustomerEmail(order, customer)
  assert.match(m.subject, /We have received your order MOBA-7K2Q9X/)
  assert.match(m.text, /Hello Chris,/)
  assert.match(m.text, /2 x Heritage Tee \(Navy\), size L/)
  assert.match(m.text, /Total: UGX 150,000/)
  assert.match(m.text, /pay UGX 150,000 when your order is delivered/)
  assert.match(m.text, /call you on 0700000000/)
  assert.match(m.text, /quote the delivery fee/)
  assert.match(m.html, /MOBA-7K2Q9X/)
})

test('customer email for a merchant-code order says the payment will be verified', () => {
  const m = buildCustomerEmail({ ...order, payment_option: 'merchant_code' }, { ...customer, payment_method: 'Airtel Money', payment_reference: 'TX99' })
  assert.match(m.text, /Airtel Money \(reference TX99\)/)
  assert.match(m.text, /check the payment/)
})

test('pre-order orders mention the delivery date', () => {
  const m = buildCustomerEmail({ ...order, items: [{ name: 'Pre-order: Cap', price: 1, qty: 1, preorder: true }], total_ugx: 1 }, customer)
  assert.match(m.text, /pre-order items/)
})

test('customer-typed text cannot inject HTML into the email', () => {
  const m = buildCustomerEmail(order, { ...customer, name: '<img src=x onerror=alert(1)> Bob', address: '<script>x</script>' })
  assert.ok(!m.html.includes('<img'))
  assert.ok(!m.html.includes('<script'))
})

test('admin email carries contact details and payment checks', () => {
  const m = buildAdminEmail({ ...order, payment_option: 'merchant_code' }, { ...customer, payment_method: 'MTN MoMoPay', payment_reference: 'TX1', payment_phone: '' })
  assert.match(m.text, /PAID NOW BY MERCHANT CODE/)
  assert.match(m.text, /Payment reference \/ transaction ID: TX1/)
  assert.match(m.text, /Phone: 0700000000/)
  assert.match(m.text, /Delivery fee: NOT included/)
  assert.match(m.text, /Delivery address: Kampala, Ntinda/)
})
