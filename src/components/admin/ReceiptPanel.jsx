import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase.js'
import { emailState } from '../../lib/receipt.js'
import { emailReceipt } from '../../lib/receiptApi.js'

export default function ReceiptPanel({ table, sourceId }) {
  const [receipts, setReceipts] = useState([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('receipts').select('*')
      .eq('source_table', table).eq('source_id', sourceId).order('issued_at', { ascending: false })
    if (error) setMessage(`Could not load receipts: ${error.message}`)
    else setReceipts(data || [])
  }, [table, sourceId])
  useEffect(() => { load() }, [load])

  async function send(r) {
    setBusy(true); setMessage('')
    const result = await emailReceipt(r.id)
    setMessage(result.ok ? 'Receipt emailed.' : result.error)
    await load(); setBusy(false)
  }
  async function voidIt(r) {
    const reason = window.prompt(`Why is ${r.receipt_no} being voided?`)
    if (reason === null) return
    const { error } = await supabase.rpc('moba_void_receipt', { p_id: r.id, p_reason: reason })
    setMessage(error ? `Could not void: ${error.message}` : 'Receipt voided.')
    load()
  }

  if (!receipts.length && !message) return null
  return (
    <div className="rounded-md bg-brand/5 p-3 text-sm">
      {receipts.map(r => (
        <div key={r.id} className="flex flex-wrap items-center gap-3 py-1">
          <Link className="font-semibold text-brand underline" to={`/receipt/${r.id}`}>{r.receipt_no}</Link>
          {r.voided_at ? <span className="text-red-700">Voided: {r.void_reason}</span> : (
            <>
              <span>{emailState(r)?.label}</span>
              {r.payer_email && <button disabled={busy} onClick={() => send(r)} className="font-semibold text-brand underline">{r.email_status === 'sent' ? 'Resend' : 'Send'}</button>}
              <button onClick={() => voidIt(r)} className="text-red-700 underline">Void</button>
            </>
          )}
        </div>
      ))}
      {message && <p role="status" className="mt-1">{message}</p>}
    </div>
  )
}
