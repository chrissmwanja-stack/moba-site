import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { ugx } from '../lib/format.js'
import { receiptDate } from '../lib/receipt.js'

// Hidden until the member has at least one receipt.
export default function MyReceipts() {
  const [rows, setRows] = useState([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    supabase.rpc('moba_my_receipts').then(({ data, error }) => { if (error) setFailed(true); else setRows(data || []) })
  }, [])
  if (failed) return <p className="mt-8 text-sm text-red-700">Your receipts could not be loaded. Refresh the page to try again.</p>
  if (!rows.length) return null
  return (
    <section aria-label="My receipts" className="mt-8">
      <h2 className="text-xl font-semibold text-brand">My receipts</h2>
      <ul className="mt-4 divide-y divide-ink/10 rounded-lg border border-brand/10 bg-white shadow-sm">
        {rows.map(r => (
          <li key={r.id} className="p-4">
            <Link className="font-semibold text-brand underline" to={`/receipt/${r.id}`}>{r.receipt_no}</Link>
            <p className="mt-1 text-sm text-ink/70">{r.description}, {ugx(r.amount_ugx)}, {receiptDate(r.issued_at)}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
