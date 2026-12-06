// Emails for a placed store order. Pure functions (no browser or Cloudflare APIs) so they can be unit tested.
// `order` is what the database confirmed: { ref, total_ugx, items:[{ name, price, qty, preorder }], payment_option }.
// `customer` is what the visitor typed: { name, phone, email, cohort, address, notes, payment_method, payment_reference, payment_phone }.

const esc = text => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const ugx = n => 'UGX ' + Number(n || 0).toLocaleString('en-UG')
const firstName = name => String(name || '').trim().split(/\s+/)[0] || 'there'

const hasPreorder = order => order.items.some(i => i.preorder)
const paidNow = order => order.payment_option === 'merchant_code'

function itemLines(order) {
  return order.items.map(i => `${i.qty} x ${i.name} (${ugx(i.price)} each) = ${ugx(i.qty * i.price)}`)
}

export function buildCustomerEmail(order, customer, { replyTo = 'info@mwirian.org', siteName = 'Mwiri Old Boys Association' } = {}) {
  const subject = `We have received your order ${order.ref}`
  const paymentText = paidNow(order)
    ? `You told us you have paid ${ugx(order.total_ugx)} through ${customer.payment_method || 'mobile money'} (reference ${customer.payment_reference}). We will check the payment against the MOBA merchant account before confirming your order.`
    : `You pay ${ugx(order.total_ugx)} when your order is delivered.`
  const next = [
    `We will call you on ${customer.phone} to confirm delivery to: ${customer.address}.`,
    'The total above is for the items only. We will quote the delivery fee when we call you, and you pay it on delivery.',
    ...(hasPreorder(order) ? ['Your order includes pre-order items, so we will give you the delivery date once they arrive.'] : []),
  ]
  const text = [
    `Hello ${firstName(customer.name)},`,
    '',
    `Thank you. We have received your order. Your reference is ${order.ref}. Please keep it and quote it if you contact us.`,
    '',
    ...itemLines(order),
    `Total: ${ugx(order.total_ugx)}`,
    '',
    paymentText,
    ...next,
    '',
    `If anything is wrong, reply to this email or write to ${replyTo}.`,
    '',
    siteName,
  ].join('\n')

  const rows = order.items.map(i => `<tr><td style="padding:6px 0">${esc(i.qty)} &times; ${esc(i.name)}</td><td style="padding:6px 0;text-align:right;white-space:nowrap">${esc(ugx(i.qty * i.price))}</td></tr>`).join('')
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#1c2430;max-width:560px;margin:0 auto;line-height:1.5">
<h2 style="color:#0b2a5b;margin:0 0 8px">We have received your order</h2>
<p>Hello ${esc(firstName(customer.name))},</p>
<p>Thank you. Your order reference is <strong style="font-size:18px">${esc(order.ref)}</strong>. Please keep it and quote it if you contact us.</p>
<table style="width:100%;border-collapse:collapse;border-top:1px solid #d9dee6;border-bottom:1px solid #d9dee6">${rows}
<tr><td style="padding:8px 0;font-weight:bold;border-top:1px solid #d9dee6">Total</td><td style="padding:8px 0;text-align:right;font-weight:bold;border-top:1px solid #d9dee6">${esc(ugx(order.total_ugx))}</td></tr></table>
<p>${esc(paymentText)}</p>
${next.map(n => `<p>${esc(n)}</p>`).join('')}
<p>If anything is wrong, reply to this email or write to <a href="mailto:${esc(replyTo)}">${esc(replyTo)}</a>.</p>
<p style="color:#5b6573">${esc(siteName)}</p></div>`
  return { subject, text, html }
}

export function buildAdminEmail(order, customer) {
  const subject = `New MOBA store order ${order.ref}`
  const lines = [
    `Order ${order.ref}`,
    '',
    ...itemLines(order),
    paidNow(order)
      ? `Total: ${ugx(order.total_ugx)} (PAID NOW BY MERCHANT CODE: verify before confirming)`
      : `Total: ${ugx(order.total_ugx)} (PAY ON DELIVERY)`,
    'Delivery fee: NOT included. Quote it when you call the customer; it is paid on delivery.',
    ...(paidNow(order) ? [
      `Payment method: ${customer.payment_method}`,
      `Payment reference / transaction ID: ${customer.payment_reference}`,
      `Payer phone: ${customer.payment_phone || '-'}`,
    ] : []),
    ...(hasPreorder(order) ? ['Contains PRE-ORDER items: confirm the delivery date with the customer.'] : []),
    '',
    `Name: ${customer.name}`,
    `Phone: ${customer.phone}`,
    `Email: ${customer.email}`,
    `Cohort: ${customer.cohort || '-'}`,
    `Delivery address: ${customer.address}`,
    `Notes: ${customer.notes || '-'}`,
    '',
    'Prices and stock were checked by the website database. Open Admin > Store orders to confirm the order.',
  ]
  const text = lines.join('\n')
  return { subject, text, html: `<pre style="font-family:Consolas,monospace;font-size:14px;white-space:pre-wrap">${esc(text)}</pre>` }
}
