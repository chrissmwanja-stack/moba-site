import { toOrderLines } from './stock.js'
import { paymentColumns } from './orderPayment.js'

// The request body for the server. It carries the customer's details and which products they want.
// It deliberately has no prices, names or totals: the database looks those up on the published products.
export function buildOrderPayload({ items, customer, paymentOption }, orNull = v => (String(v ?? '').trim() || null)) {
  const c = customer || {}
  return {
    items: toOrderLines(items),
    name: String(c.name || '').trim(),
    phone: String(c.phone || '').trim(),
    email: String(c.email || '').trim(),
    cohort: orNull(c.cohort),
    address: String(c.address || '').trim(),
    notes: orNull(c.notes),
    payment_option: 'on_delivery',
    ...paymentColumns(paymentOption, c, orNull),
  }
}
