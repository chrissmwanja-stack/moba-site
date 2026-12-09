import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import PageHeader from '../components/PageHeader.jsx'
import EditorGate from '../components/admin/EditorGate.jsx'
import { supabase } from '../lib/supabase.js'
import { getRole } from '../lib/contentAdmin.js'
import { stopEditing } from '../lib/editors.js'
import { useContent } from '../lib/siteContent.js'
import { sizesOf } from '../lib/stock.js'

const input = 'w-24 rounded-md border border-ink/30 px-3 py-2 text-right focus:outline-none focus:ring-2 focus:ring-brand'
const btn = 'rounded-md px-4 py-2 font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50'

// One editable line per product, or per size for sized products. Empty = not tracked (always available).
const keyOf = (id, size) => `${id}\u0000${size}`

export default function AdminStock() {
  const navigate = useNavigate()
  const { products } = useContent()
  const [role, setRole] = useState(null)
  const [saved, setSaved] = useState({})   // key -> number, what the database holds
  const [draft, setDraft] = useState({})   // key -> string, what the page shows
  const [state, setState] = useState('loading') // loading | ready | error
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [ok, setOk] = useState('')

  useEffect(() => {
    let live = true
    async function check() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { navigate('/admin/login', { replace: true }); return }
      const { role: r } = await getRole()
      if (!live) return
      if (!r) { await supabase.auth.signOut(); navigate('/admin/login', { replace: true }); return }
      if (r === 'approver') { navigate('/admin', { replace: true }); return } // approvers work in the dashboard only
      setRole(r)
    }
    check()
    const { data: listener } = supabase.auth.onAuthStateChange((_e, session) => { if (!session) navigate('/admin/login', { replace: true }) })
    return () => { live = false; listener.subscription.unsubscribe() }
  }, [navigate])

  const load = useCallback(async () => {
    setState('loading'); setNotice('')
    const { data, error } = await supabase.from('product_stock').select('product_id, size, qty')
    if (error) {
      setState('error')
      setNotice(/product_stock/.test(error.message || '') ? 'The stock table is not set up yet. Run migration 202612060001_store_stock_and_order_function.sql in the Supabase SQL Editor.' : 'Could not load stock. Please refresh.')
      return
    }
    const map = {}
    for (const r of data || []) map[keyOf(r.product_id, r.size)] = r.qty
    setSaved(map)
    setDraft(Object.fromEntries(Object.entries(map).map(([k, v]) => [k, String(v)])))
    setState('ready')
  }, [])
  useEffect(() => { if (role) load() }, [role, load])

  const lines = useMemo(() => products.flatMap(p => {
    if (p.availability === 'coming-soon') return []
    const sizes = sizesOf(p)
    return (sizes.length ? sizes : ['']).map(size => ({ product: p, size, key: keyOf(p.id, size) }))
  }), [products])

  const problems = key => {
    const v = (draft[key] ?? '').trim()
    return v !== '' && !/^\d{1,6}$/.test(v)
  }
  const changed = lines.filter(l => (draft[l.key] ?? '').trim() !== (saved[l.key] === undefined ? '' : String(saved[l.key])))
  const invalid = lines.some(l => problems(l.key))

  async function save() {
    setBusy(true); setNotice(''); setOk('')
    const toSet = changed.filter(l => (draft[l.key] ?? '').trim() !== '')
      .map(l => ({ product_id: l.product.id, size: l.size, qty: parseInt(draft[l.key], 10) }))
    const toClear = changed.filter(l => (draft[l.key] ?? '').trim() === '' && saved[l.key] !== undefined)
    let failed = false
    if (toSet.length) {
      const { error } = await supabase.from('product_stock').upsert(toSet, { onConflict: 'product_id,size' })
      if (error) failed = true
    }
    for (const l of toClear) {
      const { error } = await supabase.from('product_stock').delete().eq('product_id', l.product.id).eq('size', l.size)
      if (error) failed = true
    }
    setBusy(false)
    if (failed) setNotice('Some changes could not be saved. Please try again.')
    else setOk('Stock saved. The Store page shows the new counts straight away.')
    load()
  }

  async function signOut() { await stopEditing(); await supabase.auth.signOut(); navigate('/admin/login', { replace: true }) }

  if (!role) return <><PageHeader variant="functional" title="Store stock" /><p className="mx-auto max-w-4xl px-4 py-12">Checking access…</p></>

  return (
    <EditorGate role={role} fullOnly>
      <PageHeader variant="functional" title="Store stock" subtitle="How many of each item you have in hand." />
      <section className="mx-auto max-w-4xl px-4 py-8 md:py-10">
        <div className="rounded-xl border border-brand/10 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <p className="max-w-xl text-ink/80">Type how many you have. Each order reduces the count automatically, and cancelling an order puts its items back. At zero the item (or size) shows as sold out. <strong>Leave a box empty</strong> if you do not want to count that item: it stays available until you tick Sold out on the product.</p>
            <div className="flex items-center gap-4">
              {role === 'admin' && <Link to="/admin" className="text-brand underline">Submissions &amp; members</Link>}
              <Link to="/admin/content" className="text-brand underline">Website content</Link>
              <button onClick={signOut} className={`${btn} bg-brand text-white hover:bg-brand-dark`}>Sign out</button>
            </div>
          </div>
          {notice && <p role="alert" className="mt-4 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-red-800">{notice}</p>}
          {ok && <p role="status" className="mt-4 rounded-md border border-green-300 bg-green-50 px-4 py-3 text-green-900">{ok}</p>}
          {state === 'loading' && <p className="mt-6 text-ink/70">Loading…</p>}
          {state === 'ready' && (
            <>
              <ul className="mt-6 divide-y divide-ink/10">
                {lines.map(({ product: p, size, key }) => (
                  <li key={key} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-medium">{p.name}{size ? `, size ${size}` : ''}</p>
                      <p className="text-sm text-ink/70">{[p.variant, p.availability === 'preorder' && 'Pre-order (not limited by stock)', p.soldOut && 'Marked sold out'].filter(Boolean).join(' · ')}</p>
                    </div>
                    <label className="flex items-center gap-2 text-sm">
                      <span className="sr-only">Units in hand for {p.name}{size ? `, size ${size}` : ''}</span>
                      <input inputMode="numeric" placeholder="Not counted" value={draft[key] ?? ''} onChange={e => setDraft(d => ({ ...d, [key]: e.target.value }))}
                        aria-invalid={problems(key)} className={`${input} ${problems(key) ? 'border-red-500' : ''}`} />
                    </label>
                  </li>
                ))}
              </ul>
              {lines.length === 0 && <p className="mt-6 text-ink/70">No products to count yet.</p>}
              <div className="mt-6 flex items-center gap-4">
                <button onClick={save} disabled={busy || invalid || changed.length === 0} className={`${btn} bg-brand text-white hover:bg-brand-dark`}>{busy ? 'Saving…' : `Save stock${changed.length ? ` (${changed.length} change${changed.length === 1 ? '' : 's'})` : ''}`}</button>
                {invalid && <span className="text-sm text-red-700">Use whole numbers only.</span>}
              </div>
            </>
          )}
        </div>
      </section>
    </EditorGate>
  )
}
