import { supabase } from './supabase.js'

// The signed-in member's own payment submissions, newest first. Returns [] if the migration is not applied yet.
export async function fetchMyPaymentSubmissions() {
  if (!supabase) return []
  const { data, error } = await supabase.rpc('moba_my_payment_submissions')
  return error || !Array.isArray(data) ? [] : data
}

// Saves a subscription payment submission as the signed-in member (row level security checks it is theirs).
export async function submitSubscriptionPayment(row) {
  if (!supabase) return { ok: false, error: null }
  const { error } = await supabase.from('membership_applications').insert(row)
  return { ok: !error, error }
}
