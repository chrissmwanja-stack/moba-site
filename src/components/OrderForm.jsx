import { useState } from 'react'
import { submitOrder, newOrderRef } from '../lib/orders.js'
import { ugx } from '../lib/format.js'
import { PAY_ON_DELIVERY, PAY_MERCHANT_CODE, MERCHANT_METHODS, isPayNow, validatePayNow } from '../lib/orderPayment.js'
import PaymentInstructions from './PaymentInstructions.jsx'

const field = 'w-full border border-ink/50 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand'

export default function OrderForm({ items, total, onSuccess }) {
  const [form, setForm] = useState({ name: '', phone: '', email: '', cohort: '', address: '', notes: '', payment_method: '', payment_reference: '', payment_phone: '' })
  const [paymentOption, setPaymentOption] = useState(PAY_ON_DELIVERY)
  const [bot, setBot] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const set = k => e => setForm({ ...form, [k]: e.target.value })
  const payNow = isPayNow(paymentOption)

  async function submit(e) {
    e.preventDefault()
    setError('')
    if (payNow) {
      const problem = validatePayNow(form)
      if (problem) { setError(problem); return }
    }
    setBusy(true)
    const order = { ref: newOrderRef(), items, total, customer: form, paymentOption, botcheck: bot }
    const result = await submitOrder(order)
    setBusy(false)
    if (result.ok) onSuccess({ ref: result.ref || order.ref, total: result.total, emailed: !!result.emailed, email: form.email.trim(), fallback: !!result.fallback, paymentOption })
    else setError(result.error)
  }

  const choice = (value, title, hint) => (
    <label className={`flex cursor-pointer gap-3 rounded-md border p-3 text-sm ${paymentOption === value ? 'border-brand bg-brand/5' : 'border-ink/30 bg-white'}`}>
      <input type="radio" name="payment_option" value={value} checked={paymentOption === value}
        onChange={() => setPaymentOption(value)} className="mt-1 accent-brand" />
      <span><span className="font-semibold text-brand">{title}</span><span className="block text-ink/70">{hint}</span></span>
    </label>
  )

  return (
    <form onSubmit={submit} className="bg-white rounded-lg shadow p-6 space-y-4">
      <h3 className="font-semibold text-lg text-brand">Delivery details</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <input required placeholder="Full name" className={field} value={form.name} onChange={set('name')} />
        <input required placeholder="Phone (we'll call to confirm)" className={field} value={form.phone} onChange={set('phone')} />
        <input required type="email" placeholder="Email" className={field} value={form.email} onChange={set('email')} />
        <input placeholder="Cohort (optional, e.g. 2001)" className={field} value={form.cohort} onChange={set('cohort')} />
      </div>
      <input required placeholder="Delivery address / area" className={field} value={form.address} onChange={set('address')} />
      <textarea placeholder="Notes (sizes, colours, preferred delivery time)" rows={3} className={field} value={form.notes} onChange={set('notes')} />

      <fieldset className="space-y-2">
        <legend className="font-semibold text-lg text-brand mb-2">How would you like to pay?</legend>
        {choice(PAY_ON_DELIVERY, 'Pay on delivery', 'Pay when your order is delivered.')}
        {choice(PAY_MERCHANT_CODE, 'Pay MOBA now with mobile money', 'Pay to the MOBA MTN MoMoPay or Airtel Pay merchant code, then enter your transaction reference.')}
      </fieldset>

      {payNow && (
        <div className="space-y-4">
          <PaymentInstructions amount={total} merchantOnly />
          <p className="rounded-md border border-gold/70 bg-gold/10 p-3 text-sm text-ink">Pay only the item total of <strong>{ugx(total)}</strong> now. The delivery fee is quoted when we call you and is paid on delivery.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-ink">How did you pay?
              <select required className={field + ' mt-1 bg-white'} value={form.payment_method} onChange={set('payment_method')}>
                <option value="">Choose payment method</option>
                {MERCHANT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium text-ink">Transaction reference / ID
              <input required minLength={3} maxLength={100} placeholder="From your payment confirmation" className={field + ' mt-1'} value={form.payment_reference} onChange={set('payment_reference')} />
            </label>
            <label className="text-sm font-medium text-ink sm:col-span-2">Payer phone number <span className="font-normal text-ink/65">(if different from your contact number)</span>
              <input type="tel" maxLength={30} placeholder="Number used to make the payment" className={field + ' mt-1'} value={form.payment_phone} onChange={set('payment_phone')} />
            </label>
          </div>
        </div>
      )}

      {/* honeypot: hidden from people, bots fill it */}
      <input type="text" tabIndex={-1} autoComplete="off" value={bot} onChange={e => setBot(e.target.value)}
        className="hidden" aria-hidden="true" />
      {payNow && (
        <p className="text-sm text-ink/70">
          Submitting this form sends your order and payment reference to MOBA. We verify the payment against the merchant account, then confirm your order.
        </p>
      )}
      {error && <p role="alert" className="text-sm bg-gold/20 border border-gold rounded-md p-3">{error}</p>}
      <button disabled={busy} className="w-full bg-brand text-white font-semibold py-3 rounded-md hover:bg-brand-dark disabled:opacity-60">
        {busy ? 'Sending…' : payNow ? `Submit order & payment details · ${ugx(total)}` : `Place order · ${ugx(total)} on delivery`}
      </button>
    </form>
  )
}