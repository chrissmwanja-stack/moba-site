import { ugx } from '../lib/format.js'
import { longDate } from '../lib/members.js'
import { periodLabel, submissionStatus } from '../lib/subscriptionPayment.js'

const TONES = { ok: 'bg-green-100 text-green-800', bad: 'bg-red-100 text-red-800', wait: 'bg-gold/25 text-brand-dark' }

// The member's own payment submissions, newest first. Hidden until there is at least one.
export default function PaymentHistory({ submissions }) {
  if (!submissions?.length) return null
  return (
    <section aria-label="Payment history" className="mt-8">
      <h2 className="text-xl font-semibold text-brand">Payment history</h2>
      <p className="mt-1 text-sm text-ink/70">Payments you have sent to MOBA from this account. The treasurer confirms each one by hand.</p>
      <ul className="mt-4 divide-y divide-ink/10 rounded-lg border border-brand/10 bg-white shadow-sm">
        {submissions.map(s => {
          const status = submissionStatus(s.status)
          return (
            <li key={s.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div>
                <p className="font-semibold text-brand">{s.plan_name}{s.covers_year ? `, ${periodLabel(s.covers_year)}` : ''}</p>
                <p className="mt-1 text-sm text-ink/70">
                  {ugx(s.amount_ugx)} · {s.payment_method}{s.payment_reference ? ` · ${s.payment_reference}` : ''} · sent {longDate(s.created_at.slice(0, 10))}
                </p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${TONES[status.tone]}`}>{status.label}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
