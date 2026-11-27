// Store checkout payment options. Pure functions only, so they can be unit tested without the browser.
//
// 'on_delivery'   : the original flow. Nothing is paid on the site; the customer pays when the order arrives.
// 'merchant_code' : the customer pays MOBA directly now, through MOBA's MTN MoMoPay or Airtel Pay merchant code,
//                   then enters the transaction reference. MOBA verifies the payment by hand, same as membership.

export const PAY_ON_DELIVERY = 'on_delivery'
export const PAY_MERCHANT_CODE = 'merchant_code'

// Labels match the database check constraint on orders.payment_method.
export const MERCHANT_METHODS = ['MTN MoMoPay', 'Airtel Money']

export const isPayNow = option => option === PAY_MERCHANT_CODE

// Returns an error message, or '' when the pay-now details are complete.
export function validatePayNow({ payment_method, payment_reference } = {}) {
  if (!MERCHANT_METHODS.includes(payment_method)) return 'Choose whether you paid with MTN MoMoPay or Airtel Money.'
  if (!String(payment_reference || '').trim()) return 'Enter the transaction reference from your payment confirmation.'
  return ''
}

// Extra columns for the orders row. Pay-on-delivery orders add nothing, so they keep working
// even before the database migration that adds these columns has been applied.
export function paymentColumns(option, form, orNull) {
  if (!isPayNow(option)) return {}
  return {
    payment_option: PAY_MERCHANT_CODE,
    payment_method: form.payment_method,
    payment_reference: String(form.payment_reference).trim(),
    payment_phone: orNull(form.payment_phone),
  }
}

// Lines for the order email / mailto fallback.
export function paymentLines(option, form, total) {
  if (!isPayNow(option)) return [`Total: UGX ${total.toLocaleString('en-UG')} (PAY ON DELIVERY)`]
  return [
    `Total: UGX ${total.toLocaleString('en-UG')} (PAID NOW BY MERCHANT CODE: verify before confirming)`,
    `Payment method: ${form.payment_method}`,
    `Payment reference / transaction ID: ${String(form.payment_reference).trim()}`,
    `Payer phone: ${form.payment_phone || '-'}`,
  ]
}
