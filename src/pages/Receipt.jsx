import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { receiptView } from '../lib/receipt.js'
import { ugx } from '../lib/format.js'

export default function Receipt() {
  const { id } = useParams()
  const [receipt, setReceipt] = useState(undefined) // undefined while loading, null if not available

  useEffect(() => {
    let live = true
    if (!supabase) { setReceipt(null); return }
    supabase.rpc('moba_get_receipt', { p_id: id }).then(({ data, error }) => { if (live) setReceipt(error ? null : data) })
    return () => { live = false }
  }, [id])

  if (receipt === undefined) return <p className="mx-auto max-w-2xl px-4 py-12">Loading receipt…</p>
  if (!receipt) return <p className="mx-auto max-w-2xl px-4 py-12">This receipt is not available. <Link className="underline" to="/member/login">Sign in</Link> with the account it belongs to.</p>

  const v = receiptView(receipt)
  return (
    <article className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-2xl font-semibold text-brand">Mwiri Old Boys Association</h1>
      <p className="mt-1">Official receipt {v.no}, {v.date}</p>
      {v.voided && <p className="mt-3 font-semibold text-red-700">VOID: {v.voidReason}</p>}
      <p className="mt-4">Received from {v.payer.name}</p>
      {v.reference && <p>Reference: {v.reference}</p>}
      <table className="mt-4 w-full text-left">
        <thead><tr><th>Item</th><th>Qty</th><th className="text-right">Amount</th></tr></thead>
        <tbody>
          {v.lines.map((l, i) => <tr key={i} className="border-t border-ink/10"><td className="py-2">{l.label}</td><td>{l.qty}</td><td className="text-right">{ugx(l.total)}</td></tr>)}
        </tbody>
      </table>
      <p className="mt-3 text-right text-lg font-semibold">Total received: {ugx(v.total)}</p>
      {v.method && <p>Payment method: {v.method}</p>}
      {v.paymentRef && <p>Payment reference: {v.paymentRef}</p>}
      <p className="mt-6 text-sm text-ink/70">This receipt was issued electronically and is valid without a signature.</p>
      <button onClick={() => window.print()} className="mt-6 rounded-md bg-brand px-4 py-2 font-semibold text-white print:hidden">Print or save as PDF</button>
    </article>
  )
}
