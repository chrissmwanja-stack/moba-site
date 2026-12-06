import test from 'node:test'
import assert from 'node:assert/strict'
import { buildOrderPayload } from '../../src/lib/orderRequest.js'

const customer = { name: ' Chris M ', phone: '0700 000 000', email: 'c@example.com', cohort: '', address: 'Kampala', notes: '', payment_method: '', payment_reference: '', payment_phone: '' }
const items = [{ id: 'tee-navy:L', name: 'Tee', price: 1, qty: 2 }]

test('the request never carries prices, names or totals from the browser', () => {
  const body = buildOrderPayload({ items, customer, paymentOption: 'on_delivery', total: 2 })
  const text = JSON.stringify(body)
  assert.ok(!/"price"|"total|"name":"Tee"/.test(text))
  assert.deepEqual(body.items, [{ product_id: 'tee-navy', size: 'L', qty: 2, preorder: false }])
  assert.equal(body.name, 'Chris M')
  assert.equal(body.cohort, null)
  assert.equal(body.payment_option, 'on_delivery')
  assert.equal(body.payment_reference, undefined)
})

test('a merchant-code order carries its payment details', () => {
  const body = buildOrderPayload({ items, customer: { ...customer, payment_method: 'MTN MoMoPay', payment_reference: ' ABC123 ', payment_phone: '' }, paymentOption: 'merchant_code' })
  assert.equal(body.payment_option, 'merchant_code')
  assert.equal(body.payment_method, 'MTN MoMoPay')
  assert.equal(body.payment_reference, 'ABC123')
})
