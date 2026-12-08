// Member subscription payment helpers. Pure functions only, so they can be unit tested without the browser.

// Labels match the database check constraint on membership_applications.payment_method.
export const PAYMENT_METHODS = ['MTN MoMoPay', 'Airtel Money', 'Bank transfer', 'Already paid']
export const ALREADY_PAID = 'Already paid'

const OPEN = ['new', 'contacted'] // not yet verified by the treasurer

// Annual membership is a calendar year: 1 January to 31 December.
// From this month (0 = January, so 9 = October) a member may also pay for the coming year.
export const RENEWAL_MONTH = 9
// From December the current year is almost over, so payments count towards the coming year only.
export const LATE_YEAR_MONTH = 11
export const isLateYear = (today = new Date()) => today.getUTCMonth() >= LATE_YEAR_MONTH
export const isAnnual = tier => tier?.period === 'year'
export const yearEnd = year => `${year}-12-31`
const isoDay = d => d.toISOString().slice(0, 10)

// The years a member can still pay an annual subscription for: this year (until the end of November), plus
// next year from October, leaving out any year their current subscription already covers.
export function payableYears(paidUntil, today = new Date()) {
  const year = today.getUTCFullYear()
  const covered = paidUntil && paidUntil >= isoDay(today) ? Number(String(paidUntil).slice(0, 4)) : 0
  const years = [year]
  if (today.getUTCMonth() >= RENEWAL_MONTH) years.push(year + 1)
  const first = isLateYear(today) ? year + 1 : year
  return years.filter(y => y > covered && y >= first)
}

export const periodLabel = year => `January to December ${year}`

// What the member sees for a submission's status.
export const submissionStatus = status => (
  status === 'paid' ? { label: 'Confirmed', tone: 'ok' }
    : status === 'rejected' ? { label: 'Not verified', tone: 'bad' }
      : { label: 'Awaiting verification', tone: 'wait' }
)

// The newest submission still waiting for verification, or null.
export const openSubmission = list => (list || []).find(s => OPEN.includes(s.status)) || null

// The newest submission, only when it was rejected and nothing is waiting now.
export function rejectedSubmission(list) {
  if (openSubmission(list)) return null
  const latest = (list || [])[0]
  return latest?.status === 'rejected' ? latest : null
}

// The newest submission the treasurer marked paid. The member's paid_until may not be updated yet.
export const paidSubmission = list => (list || []).find(s => s.status === 'paid') || null

// Returns an error message, or '' when the form is complete.
export function validateSubscriptionForm({ plan_id, needs_year, covers_year, phone, payment_method, payment_reference } = {}) {
  if (!plan_id) return 'Choose a membership plan.'
  if (needs_year && !covers_year) return 'Choose the membership year you are paying for.'
  if (String(phone || '').trim().length < 5) return 'Enter a phone number we can reach you on.'
  if (!PAYMENT_METHODS.includes(payment_method)) return 'Choose how you paid.'
  if (!String(payment_reference || '').trim()) {
    return payment_method === ALREADY_PAID
      ? 'Tell us when and how you paid.'
      : 'Enter the transaction reference from your payment confirmation.'
  }
  return ''
}

// Builds the membership_applications row. Name, email and cohort always come from the member's record.
export function buildSubscriptionRow({ member, userEmail, tier, form }) {
  const alreadyPaid = form.payment_method === ALREADY_PAID
  const text = v => { const s = String(v ?? '').trim(); return s || null }
  return {
    member_id: member.id,
    plan_id: tier.id,
    plan_name: tier.name,
    amount_ugx: tier.price,
    covers_year: isAnnual(tier) && form.covers_year ? Number(form.covers_year) : null,
    name: member.name,
    phone: String(form.phone).trim(),
    email: member.email || userEmail,
    // MPS-only members' cohort is the year they started P1, so say so: the treasurer then never reads it as an S1 year.
    cohort: member.cohort != null ? (member.school === 'mps' ? `MPS ${member.cohort}` : String(member.cohort)) : null,
    payment_method: form.payment_method,
    payment_reference: String(form.payment_reference).trim().slice(0, 100),
    payment_phone: alreadyPaid ? null : text(form.payment_phone),
  }
}

// Turns a Supabase error into something a member can act on.
export function friendlySubmitError(error) {
  if (error?.code === '23505') return 'You already have a payment waiting for verification. The treasurer will confirm it soon.'
  if (error?.code === '42501') return 'Your membership must be active before you can submit a payment.'
  return 'We could not send your payment details. Please try again, or write to us from the Contact page.'
}
