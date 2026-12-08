import { useState } from 'react'
import PaymentInstructions from './PaymentInstructions.jsx'
import { useContent } from '../lib/siteContent.js'
import { notifyAdmin } from '../lib/forms.js'
import { ugx } from '../lib/format.js'
import { longDate } from '../lib/members.js'
import { submitSubscriptionPayment } from '../lib/memberPayments.js'
import {
  ALREADY_PAID, PAYMENT_METHODS, buildSubscriptionRow, friendlySubmitError, isAnnual,
  isLateYear, openSubmission, paidSubmission, payableYears, periodLabel, rejectedSubmission, validateSubscriptionForm,
} from '../lib/subscriptionPayment.js'

const field = 'w-full border border-ink/50 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand'

// Subscription card for an active, non-life member. Annual membership runs 1 January to 31 December.
// Payments are still made to MOBA directly and verified by hand; this links the submission to the member.
// submissions: the member's own payment history (null while loading); onSubmitted reloads it.
export default function SubscriptionPayment({ member, userEmail, subscribed, submissions, onSubmitted }) {
  const { tiers } = useContent()
  const plans = tiers.filter(t => t.price > 0)
  const [open, setOpen] = useState(false)
  const [planId, setPlanId] = useState('')
  const [year, setYear] = useState('')
  const [form, setForm] = useState({ phone: member.phone || '', payment_method: '', payment_reference: '', payment_phone: '' })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const tier = plans.find(t => t.id === planId) || plans.find(t => t.period === 'year') || plans[0]
  const set = k => e => setForm({ ...form, [k]: e.target.value })
  const years = payableYears(member.paid_until)
  const coverYear = years.includes(Number(year)) ? Number(year) : years[0]
  const annual = isAnnual(tier)
  const alreadyPaid = form.payment_method === ALREADY_PAID
  const pending = openSubmission(submissions)
  const rejected = rejectedSubmission(submissions)
  const paid = paidSubmission(submissions)

  async function submit(e) {
    e.preventDefault()
    setMessage('')
    const problem = validateSubscriptionForm({ ...form, plan_id: tier?.id, needs_year: annual, covers_year: coverYear })
    if (problem) { setMessage(problem); return }
    setBusy(true)
    const row = buildSubscriptionRow({ member, userEmail, tier, form: { ...form, covers_year: coverYear } })
    const result = await submitSubscriptionPayment(row)
    setBusy(false)
    if (!result.ok) { setMessage(friendlySubmitError(result.error)); return }
    notifyAdmin({
      subject: `MOBA subscription payment: ${row.plan_name}`,
      from_name: row.name,
      Type: 'Member subscription payment',
      'MOBA number': member.moba_number || '',
      ...(member.school === 'mps' || member.school === 'both' ? { School: member.school === 'mps' ? 'Mwiri Primary School only' : 'Mwiri Primary School and Mwiri College' } : {}),
      Plan: row.plan_name, ...(row.covers_year ? { 'Membership year': periodLabel(row.covers_year) } : {}), Amount: ugx(row.amount_ugx), Name: row.name, Phone: row.phone, Email: row.email,
      'Payment method': row.payment_method,
      [alreadyPaid ? 'Already paid: when and how' : 'Payment reference / transaction ID']: row.payment_reference,
    })
    await onSubmitted?.()
    setOpen(false)
  }

  if (submissions === null) return <p className="text-ink/70 text-sm">Checking your subscription…</p>

  if (pending) {
    return (
      <div className="rounded-md border border-gold bg-gold/15 p-4 text-sm" role="status">
        <p className="font-semibold text-brand-dark">Payment submitted, awaiting verification</p>
        <p className="mt-1 text-ink/80">
          {pending.plan_name}{pending.covers_year ? ` ${pending.covers_year}` : ''}, {ugx(pending.amount_ugx)} · {pending.payment_method}
          {pending.payment_reference ? ` · ${pending.payment_reference}` : ''} · sent {longDate(pending.created_at.slice(0, 10))}
        </p>
        <p className="mt-1 text-ink/70">The treasurer checks each payment by hand. Your subscription date appears here once it is confirmed.</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <p className="text-ink/80">
        {subscribed
          ? `Paid up to ${longDate(member.paid_until)}. Thank you for keeping MOBA running.`
          : member.paid_until ? `Your subscription ended on ${longDate(member.paid_until)}.` : 'No active subscription.'}
        {' '}Annual membership runs from 1 January to 31 December.{isLateYear() ? ' From 1 December, payments count towards the coming year.' : ''}
      </p>
      {rejected && <p className="rounded-md bg-red-50 text-red-800 p-3 text-sm">Your last payment ({rejected.payment_reference || rejected.payment_method}) could not be verified. Please check the details and submit again, or contact the treasurer.</p>}
      {paid && !subscribed && <p className="rounded-md bg-green-50 text-green-800 p-3 text-sm">Your last payment was marked as received. If the date above has not updated yet, the treasurer will do it shortly.</p>}

      {!open && plans.length > 0 && years.length > 0 && (
        <button type="button" onClick={() => setOpen(true)} className="rounded-md bg-gold px-5 py-2.5 font-semibold text-brand-dark hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand">
          {subscribed ? `Pay for ${years[0]} in advance` : member.paid_until ? `Renew for ${years[0]}` : 'Pay subscription'}
        </button>
      )}

      {open && tier && (
        <form onSubmit={submit} className="rounded-lg border border-brand/15 bg-white p-5 space-y-4" aria-label="Pay subscription">
          {plans.length > 1 && (
            <fieldset>
              <legend className="text-sm font-medium text-ink">Plan</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {plans.map(t => (
                  <label key={t.id} className={`flex cursor-pointer items-center gap-2 rounded-md border p-3 text-sm ${tier.id === t.id ? 'border-gold bg-gold/10' : 'border-ink/20'}`}>
                    <input type="radio" name="plan" checked={tier.id === t.id} onChange={() => setPlanId(t.id)} />
                    <span><strong>{t.name}</strong> · {ugx(t.price)} {t.period === 'one-off' ? 'once' : `per ${t.period}`}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {annual && years.length > 1 && (
            <label className="block text-sm font-medium text-ink">Membership year
              <select className={field + ' mt-1 bg-white'} value={coverYear} onChange={e => setYear(e.target.value)}>
                {years.map(y => <option key={y} value={y}>{periodLabel(y)}</option>)}
              </select>
            </label>
          )}
          <p className="text-sm text-ink">You are paying for <strong>{tier.name}{annual ? `, ${periodLabel(coverYear)}` : ''}</strong> · <strong>{ugx(tier.price)}</strong>. We use the name, email and cohort on your member record.</p>
          {!alreadyPaid && <PaymentInstructions amount={tier.price} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-ink">Phone
              <input required type="tel" maxLength={30} autoComplete="tel" className={field + ' mt-1'} value={form.phone} onChange={set('phone')} />
            </label>
            <label className="text-sm font-medium text-ink">How did you pay?
              <select required className={field + ' mt-1 bg-white'} value={form.payment_method} onChange={set('payment_method')}>
                <option value="">Choose payment method</option>
                {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m === ALREADY_PAID ? 'Already paid earlier (before registering)' : m}</option>)}
              </select>
            </label>
            <label className={`text-sm font-medium text-ink ${alreadyPaid ? 'sm:col-span-2' : ''}`}>{alreadyPaid ? 'When and how did you pay?' : 'Transaction reference / ID'}
              <input required maxLength={100} className={field + ' mt-1'} placeholder={alreadyPaid ? 'e.g. March 2026, cash to the treasurer, receipt 123' : 'From your payment confirmation'} value={form.payment_reference} onChange={set('payment_reference')} />
            </label>
            {!alreadyPaid && (
              <label className="text-sm font-medium text-ink">Payer phone <span className="font-normal text-ink/65">(if different)</span>
                <input type="tel" maxLength={30} className={field + ' mt-1'} value={form.payment_phone} onChange={set('payment_phone')} />
              </label>
            )}
          </div>
          <p className="text-sm text-ink/70">Submitting this form does not take any money. It tells MOBA which payment to look for, and the treasurer confirms it by hand.</p>
          {message && <p role="alert" className="text-sm bg-gold/20 border border-gold rounded-md p-3">{message}</p>}
          <div className="flex flex-wrap gap-3">
            <button disabled={busy} className="rounded-md bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-dark disabled:opacity-60">{busy ? 'Please wait…' : `Submit payment details · ${ugx(tier.price)}`}</button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-md border border-brand/40 px-5 py-2.5 font-semibold text-brand hover:bg-brand/5">Cancel</button>
          </div>
        </form>
      )}
    </div>
  )
}
