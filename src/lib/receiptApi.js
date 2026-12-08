import { supabase } from './supabase.js'

export async function emailReceipt(receiptId) {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return { ok: false, error: 'Your sign-in has expired. Sign in again.' }
    const res = await fetch('/api/send-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ receiptId }),
    })
    const data = await res.json().catch(() => ({}))
    return res.ok && data.ok ? { ok: true } : { ok: false, error: data.error || 'The receipt could not be emailed.' }
  } catch {
    return { ok: false, error: 'Could not reach the website server.' }
  }
}

// Called after a status change: emails the receipt the database has just issued, if it is still waiting.
export async function emailPendingReceipt(table, sourceId) {
  const { data, error } = await supabase.from('receipts').select('id,email_status')
    .eq('source_table', table).eq('source_id', sourceId).is('voided_at', null).maybeSingle()
  if (error) return { ok: false, error: `Saved, but the receipt could not be checked: ${error.message}` }
  return data?.email_status === 'pending' ? emailReceipt(data.id) : { ok: true }
}
