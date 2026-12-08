import { useState } from 'react'
import { Link } from 'react-router-dom'
import PageHeader from '../components/PageHeader.jsx'
import PaymentInstructions from '../components/PaymentInstructions.jsx'
import { funeralCover as cover } from '../data/content.js'
import { useContent } from '../lib/siteContent.js'
import { sendForm } from '../lib/forms.js'
import { orNull } from '../lib/db.js'
import { ugx } from '../lib/format.js'

const field =
  'w-full rounded-md border border-brand/60 bg-white px-3 py-2.5 text-brand-dark ' +
  'placeholder:text-brand-dark/65 focus:border-brand focus:outline-none ' +
  'focus-visible:ring-2 focus-visible:ring-brand'

const blankDependant = { name: '', relationship: '', born: '' }

function Field({ label, hint, required, error, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold text-brand-dark">
        {label}
        {required && <span className="text-gold-dark"> (required)</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-sm text-brand-dark/70">{hint}</span>}
      {error && <p role="alert" className="mt-1 text-sm text-red-700">{error}</p>}
    </label>
  )
}

export default function FuneralCover() {
  const { site } = useContent()
  const [form, setForm] = useState({
    name: '', phone: '', email: '', cohort: '', kinName: '', kinPhone: '', consent: false,
    paymentMethod: '', paymentReference: '', paymentPhone: '',
  })
  const [dependants, setDependants] = useState([])
  const [bot, setBot] = useState('')
  const [errors, setErrors] = useState({})
  const [status, setStatus] = useState('idle') // idle | sending | done | error
  const [fallback, setFallback] = useState(false)

  const set = k => e => setForm({ ...form, [k]: e.target.value })
  const setDep = (i, k) => e =>
    setDependants(d => d.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))
  const addDep = () => setDependants(d => (d.length < cover.maxDependants ? [...d, { ...blankDependant }] : d))
  const removeDep = i => setDependants(d => d.filter((_, j) => j !== i))

  const premiumText = cover.premium
    ? `${ugx(cover.premium)} per ${cover.period}`
    : 'Announced on enrolment'

  async function onSubmit(e) {
    e.preventDefault()
    if (bot) { setStatus('done'); return } // honeypot filled: bot, pretend success

    const next = {}
    if (!form.name.trim()) next.name = 'Enter your full name.'
    if (!form.phone.trim()) next.phone = 'Enter the phone number you use for Mobile Money.'
    if (!/^\S+@\S+\.\S+$/.test(form.email)) next.email = 'Enter an email address we can reach you on.'
    if (!form.kinName.trim()) next.kinName = 'Enter your next of kin.'
    if (!form.kinPhone.trim()) next.kinPhone = 'Enter your next of kin’s phone number.'
    if (!form.consent) next.consent = 'Please confirm you agree before sending.'

    const filled = dependants.filter(d => d.name.trim() || d.relationship.trim() || d.born.trim())
    if (filled.some(d => !d.name.trim() || !d.relationship.trim())) {
      next.dependants = 'Each dependant needs a name and a relationship, or remove the row.'
    }
    setErrors(next)
    if (Object.keys(next).length) return

    setStatus('sending')
    const res = await sendForm({
      subject: `${cover.name} enrolment: ${form.name}`,
      fromName: form.name,
      fallbackEmail: cover.contactEmail || site.email,
      save: {
        table: 'funeral_enrolments',
        row: {
          name: form.name.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          cohort: orNull(form.cohort),
          kin_name: form.kinName.trim(),
          kin_phone: form.kinPhone.trim(),
          dependants: filled.map(d => ({ name: d.name.trim(), relationship: d.relationship.trim(), born: d.born.trim() })),
          consent: true,
          payment_method: orNull(form.paymentMethod),
          payment_reference: orNull(form.paymentReference),
          payment_phone: orNull(form.paymentPhone),
        },
      },
      fields: {
        Type: `${cover.name} enrolment`,
        Contribution: premiumText,
        'Full name': form.name,
        Phone: form.phone,
        Email: form.email,
        Cohort: form.cohort || '-',
        'Next of kin': `${form.kinName} (${form.kinPhone})`,
        'Dependants to cover': filled.length
          ? filled.map((d, i) => `${i + 1}. ${d.name} - ${d.relationship}${d.born ? `, born ${d.born}` : ''}`).join(' | ')
          : 'None',
        'Payment method': form.paymentMethod || 'Not paid yet / not provided',
        'Payment reference / transaction ID': form.paymentReference || 'Not provided',
        'Payer phone': form.paymentPhone || form.phone,
        'Agreed to privacy notice': 'Yes',
      },
    })
    setFallback(Boolean(res.fallback))
    setStatus(res.ok ? 'done' : 'error')
  }

  if (status === 'done') {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20">
        <h1 className="text-3xl font-bold text-brand">Thank you. We have your enrolment.</h1>
        <p className="mt-4 text-lg text-brand-dark/80">
          {fallback
            ? 'Your email app should have opened with your enrolment. Please press Send so we receive it. '
            : form.paymentReference
              ? 'We have your enrolment and payment reference. The scheme secretary will verify payment and confirm your cover. '
              : 'We have your enrolment. The scheme secretary will review your details and advise you on confirming your cover. '}
          Your cover is not active until your payment has been confirmed.
        </p>
        <Link to="/membership" className="mt-8 inline-block font-semibold text-gold-dark underline">
          Back to membership
        </Link>
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title={cover.name}
        image="/gallery/mwiri-today/campus-garden-path.webp"
        position="50% 60%"
        subtitle="Enrol yourself and the family members you want covered. Pay directly using the MOBA payment details below; cover starts only after the scheme secretary verifies payment."
      />

      <section className="max-w-3xl mx-auto px-4 mt-10" aria-label="Scheme summary">
        <dl className="bg-white rounded-md shadow-sm p-6 grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-ink/70">Contribution</dt>
            <dd className="text-xl font-bold text-brand">{premiumText}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink/70">How you pay</dt>
            <dd className="font-medium">{cover.paymentNote}</dd>
          </div>
          {cover.payout && (
            <div>
              <dt className="text-sm text-ink/70">Payout</dt>
              <dd className="font-medium">{cover.payout}</dd>
            </div>
          )}
          {cover.waitingPeriod && (
            <div>
              <dt className="text-sm text-ink/70">Waiting period</dt>
              <dd className="font-medium">{cover.waitingPeriod}</dd>
            </div>
          )}
        </dl>
      </section>

      <section className="max-w-3xl mx-auto px-4 mt-10 space-y-8" aria-label="About Group Last Expense Insurance">
        <div>
          <h2 className="text-2xl font-bold text-brand">About the scheme</h2>
          <div className="mt-3 space-y-4 leading-relaxed text-ink/80">
            <p>
              The Mwiri Old Boys Association (MOBA), in partnership with Kenbright and Prudential, offers
              Group Last Expense Insurance to help ease the financial burden on members and their families
              following a covered death arising from natural or accidental causes.
            </p>
            <p>
              The annual family premium is <strong className="text-brand">{ugx(cover.premium)}</strong>.
              Subject to the applicable policy terms and conditions, cover includes the principal member,
              one spouse, up to four children, and up to four parents and parents-in-law: the principal
              member’s two parents and the spouse’s two parents.
            </p>
          </div>
        </div>

        <div>
          <h2 className="text-2xl font-bold text-brand">Benefits and coverage</h2>
          <dl className="mt-4 divide-y divide-brand/10 rounded-md bg-white p-6 shadow-sm">
            {cover.benefits.map(benefit => (
              <div key={benefit.label} className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[1fr_auto] sm:gap-4">
                <dt className="font-medium text-ink">
                  {benefit.label}
                  {benefit.note && <span className="mt-1 block text-sm font-normal text-ink/70">{benefit.note}</span>}
                </dt>
                <dd className="font-bold text-brand sm:text-right">{ugx(benefit.amount)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 leading-relaxed text-ink/80">
            The scheme is designed to provide timely financial support to bereaved families during difficult
            moments. All benefits and cover are subject to the applicable policy terms, conditions and exclusions.
          </p>
        </div>
      </section>

      <section className="max-w-3xl mx-auto px-4 mt-8" aria-label="Insurance payment details">
        <PaymentInstructions amount={cover.premium} />
      </section>

      <section className="max-w-3xl mx-auto px-4 mt-8" aria-label="How to join the scheme">
        <h2 className="text-2xl font-bold text-brand">How to join</h2>
        <p className="mt-3 leading-relaxed text-ink/80">
          Complete the enrolment form below with your details and the dependants you want covered. Pay the
          annual family premium using one of the options above, then submit your transaction reference with
          your enrolment if you have already paid. MOBA will review your details and confirm your cover after
          verifying payment. For further information and guidance, visit our{' '}
          <Link to="/contact" className="font-semibold text-gold-dark underline">Contact page</Link>.
        </p>
      </section>

      <form onSubmit={onSubmit} noValidate className="max-w-3xl mx-auto px-4 py-10 space-y-8">
        {/* honeypot: hidden from people, bots fill it */}
        <input type="text" tabIndex={-1} autoComplete="off" value={bot} onChange={e => setBot(e.target.value)} className="hidden" aria-hidden="true" />

        <fieldset className="space-y-4">
          <legend className="text-lg font-semibold text-brand mb-2">About you</legend>
          <Field label="Full name" required error={errors.name}>
            <input autoComplete="name" className={field} value={form.name} onChange={set('name')} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phone (Mobile Money)" required error={errors.phone} hint="Include the country code, for example +256.">
              <input type="tel" autoComplete="tel" className={field} value={form.phone} onChange={set('phone')} />
            </Field>
            <Field label="Email" required error={errors.email}>
              <input type="email" autoComplete="email" className={field} value={form.email} onChange={set('email')} />
            </Field>
          </div>
          <Field label="Cohort" hint="The year your class started S1, for example 2001. Went to Mwiri Primary School only? Write MPS and the year you started P1, for example MPS 2003.">
            <input maxLength={10} className={field} value={form.cohort} onChange={set('cohort')} />
          </Field>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-lg font-semibold text-brand mb-2">Next of kin</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" required error={errors.kinName}>
              <input className={field} value={form.kinName} onChange={set('kinName')} />
            </Field>
            <Field label="Phone" required error={errors.kinPhone}>
              <input type="tel" className={field} value={form.kinPhone} onChange={set('kinPhone')} />
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-lg font-semibold text-brand mb-2">Dependants to cover (optional)</legend>
          <p className="text-sm text-brand-dark/70">
            You can add one spouse, up to four children and up to four parents and parents-in-law
            ({cover.maxDependants} dependants in total).
          </p>
          {dependants.map((d, i) => (
            <div key={i} className="rounded-md border border-brand/20 bg-white p-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <input aria-label={`Dependant ${i + 1} name`} placeholder="Full name" className={field} value={d.name} onChange={setDep(i, 'name')} />
                <input aria-label={`Dependant ${i + 1} relationship`} placeholder="Relationship (e.g. Spouse)" className={field} value={d.relationship} onChange={setDep(i, 'relationship')} />
                <input aria-label={`Dependant ${i + 1} year of birth`} inputMode="numeric" maxLength={4} placeholder="Year of birth" className={field} value={d.born} onChange={setDep(i, 'born')} />
              </div>
              <button type="button" onClick={() => removeDep(i)} className="text-sm font-semibold text-gold-dark underline">
                Remove dependant {i + 1}
              </button>
            </div>
          ))}
          {errors.dependants && <p role="alert" className="text-sm text-red-700">{errors.dependants}</p>}
          {dependants.length < cover.maxDependants && (
            <button type="button" onClick={addDep} className="rounded-md border-2 border-brand px-4 py-2 font-semibold text-brand hover:bg-brand hover:text-white">
              + Add a dependant
            </button>
          )}
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-lg font-semibold text-brand mb-2">Payment details (if already paid)</legend>
          <p className="text-sm text-brand-dark/70">The family contribution is {premiumText}. If you have already paid, enter the transaction details so MOBA can verify them. Cover starts only after payment is confirmed.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Payment method">
              <select className={field} value={form.paymentMethod} onChange={set('paymentMethod')}>
                <option value="">Not paid yet / choose later</option>
                <option>MTN MoMoPay</option><option>Airtel Money</option><option>Bank transfer</option>
              </select>
            </Field>
            <Field label="Transaction reference / ID">
              <input maxLength={100} className={field} value={form.paymentReference} onChange={set('paymentReference')} placeholder="From your payment confirmation" />
            </Field>
          </div>
          <Field label="Payer phone" hint="If different from your contact number.">
            <input type="tel" maxLength={30} className={field} value={form.paymentPhone} onChange={set('paymentPhone')} />
          </Field>
        </fieldset>

        <div>
          <label className="flex items-start gap-3">
            <input type="checkbox" checked={form.consent} onChange={e => setForm({ ...form, consent: e.target.checked })} className="mt-1 h-4 w-4 accent-brand" />
            <span className="text-brand-dark">
              I confirm the details above are correct, and that MOBA may keep them, including the
              details of the people I have listed, to run the scheme, as described in the{' '}
              <Link to="/privacy" className="font-semibold text-gold-dark underline">privacy notice</Link>.
            </span>
          </label>
          {errors.consent && <p role="alert" className="mt-1 text-sm text-red-700">{errors.consent}</p>}
        </div>

        {status === 'error' && (
          <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-red-800">
            We could not send your enrolment. Check your connection and try again, or write to us from the{' '}
            <Link to="/contact" className="font-semibold underline">Contact page</Link>.
          </p>
        )}

        <button
          type="submit"
          disabled={status === 'sending'}
          className="w-full rounded-md bg-brand px-6 py-3 font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          {status === 'sending' ? 'Sending…' : 'Send enrolment'}
        </button>
      </form>
    </>
  )
}
