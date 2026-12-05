// Member subscription payment helpers. Pure functions only, so they can be unit tested without the browser.

// Labels match the database check constraint on membership_applications.payment_method.
export const PAYMENT_METHODS = ['MTN MoMoPay', 'Airtel Money', 'Bank transfer', 'Already paid']
export const ALREADY_PAID = 'Already paid'

const OPEN = ['new', 'contacted'] // not yet verified by the treasurer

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
export function validateSubscriptionForm({ plan_id, phone, payment_method, payment_reference } = {}) {
  if (!plan_id) return 'Choose a membership plan.'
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
    name: member.name,
    phone: String(form.phone).trim(),
    email: member.email || userEmail,
    cohort: member.cohort != null ? String(member.cohort) : null,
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
