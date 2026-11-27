import test from 'node:test'
import assert from 'node:assert/strict'
import { PAY_ON_DELIVERY, PAY_MERCHANT_CODE, MERCHANT_METHODS, isPayNow, validatePayNow, paymentColumns, paymentLines } from '../../src/lib/orderPayment.js'

const orNull = v => { const s = String(v ?? '').trim(); return s ? s : null }
const paid = { payment_method: 'MTN MoMoPay', payment_reference: ' 12345678 ', payment_phone: '0772000000' }

test('only the merchant-code option counts as paying now', () => {
  assert.equal(isPayNow(PAY_MERCHANT_CODE), true)
  assert.equal(isPayNow(PAY_ON_DELIVERY), false)
  assert.equal(isPayNow(undefined), false)
})

test('merchant methods are MTN MoMoPay and Airtel Money, matching the database constraint', () => {
  assert.deepEqual(MERCHANT_METHODS, ['MTN MoMoPay', 'Airtel Money'])
})

test('pay-now details need a merchant method and a transaction reference', () => {
  assert.equal(validatePayNow(paid), '')
  assert.match(validatePayNow({ ...paid, payment_method: '' }), /MTN MoMoPay or Airtel Money/)
  assert.match(validatePayNow({ ...paid, payment_method: 'Bank transfer' }), /MTN MoMoPay or Airtel Money/)
  assert.match(validatePayNow({ ...paid, payment_reference: '   ' }), /transaction reference/)
})

test('pay-on-delivery orders add no payment columns, so they work before the migration is applied', () => {
  assert.deepEqual(paymentColumns(PAY_ON_DELIVERY, paid, orNull), {})
})

test('merchant-code orders save option, method, trimmed reference and payer phone', () => {
  assert.deepEqual(paymentColumns(PAY_MERCHANT_CODE, paid, orNull), {
    payment_option: 'merchant_code', payment_method: 'MTN MoMoPay', payment_reference: '12345678', payment_phone: '0772000000',
  })
  assert.equal(paymentColumns(PAY_MERCHANT_CODE, { ...paid, payment_phone: '' }, orNull).payment_phone, null)
})

test('order email says pay on delivery, or shows the payment to verify', () => {
  assert.deepEqual(paymentLines(PAY_ON_DELIVERY, paid, 50000), ['Total: UGX 50,000 (PAY ON DELIVERY)'])
  const lines = paymentLines(PAY_MERCHANT_CODE, paid, 50000)
  assert.match(lines[0], /PAID NOW BY MERCHANT CODE/)
  assert.ok(lines.includes('Payment reference / transaction ID: 12345678'))
  assert.ok(lines.includes('Payment method: MTN MoMoPay'))
})
