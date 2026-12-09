import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import PageHeader from '../components/PageHeader.jsx'
import { supabase } from '../lib/supabase.js'
import { TABS, toCsv, when } from '../lib/adminTables.js'
import { houses } from '../data/content.js'
import { SCHOOLS } from '../lib/members.js'
import { getRole } from '../lib/contentAdmin.js'
import { canOpen, homeFor } from '../lib/roles.js'
import { effectiveRole } from '../lib/staffLevels.js'
import { MEMBERSHIP_FILTERS, membershipKind, printMemberList } from '../lib/memberList.js'
import EditorGate from '../components/admin/EditorGate.jsx'
import { stopEditing } from '../lib/editors.js'
import MemberEditForm from '../components/admin/MemberEditForm.jsx'
import { memberRpcArgs, numberCorrectionArgs, rowChangesFromForm } from '../lib/memberEdit.js'
import ReceiptPanel from '../components/admin/ReceiptPanel.jsx'
import { emailPendingReceipt } from '../lib/receiptApi.js'
import { orderConfirmation } from '../lib/orderConfirmation.js'
import ReplyForm from '../components/admin/ReplyForm.jsx'
import { defaultReplySubject, replyEmailFor, replyNameFor } from '../lib/adminReply.js'

const LIMIT = 500
const EMPTY_ROWS = []

// Staff-only notes live in their own tables so the member who owns a row can never read them.
const NOTE_SOURCES = {
  register: { table: 'member_admin_notes', key: 'member_id', rpc: 'moba_set_member_admin_note', arg: 'p_member_id' },
  profile_requests: { table: 'member_profile_change_admin_notes', key: 'request_id', rpc: 'moba_set_profile_request_admin_note', arg: 'p_request_id' },
  contributions: { table: 'member_contribution_admin_notes', key: 'contribution_id', rpc: 'moba_set_contribution_admin_note', arg: 'p_contribution_id' },
}

export default function Admin() {
  const navigate = useNavigate()
  const [user, setUser] = useState(null) // null while checking
  const [role, setRole] = useState('admin') // 'admin' or 'approver' once checked
  const [level, setLevel] = useState(null) // shared login only: 'full', 'dashboard' or null until someone is chosen
  const [tabId, setTabId] = useState(TABS[0].id)
  const [rows, setRows] = useState({}) // { [tabId]: row[] }
  const [counts, setCounts] = useState({}) // new (unread) per tab
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('all') // register only: all | life | standard | lapsed
  const [withContact, setWithContact] = useState(false)
  const [state, setState] = useState('loading') // loading | ready | error
  const [notice, setNotice] = useState('')
  const tab = TABS.find(t => t.id === tabId)

  // Sign-in check: a session AND a place on the admin allowlist.
  useEffect(() => {
    let live = true
    async function check() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { navigate('/admin/login', { replace: true }); return }
      const { role } = await getRole()
      if (!live) return
      if (role === 'editor') { navigate(homeFor(role), { replace: true }); return } // editors manage content only
      if (!canOpen(role, 'dashboard')) { await supabase.auth.signOut(); navigate('/admin/login', { replace: true }); return }
      setRole(role)
      setUser(session.user)
    }
    check()
    const { data: listener } = supabase.auth.onAuthStateChange((_e, session) => { if (!session) navigate('/admin/login', { replace: true }) })
    return () => { live = false; listener.subscription.unsubscribe() }
  }, [navigate])

  const loadCounts = useCallback(async () => {
    const out = {}
    await Promise.all(TABS.map(async t => {
      const { count } = await supabase.from(t.table).select('id', { count: 'exact', head: true }).eq('status', t.newStatus || 'new')
      out[t.id] = count || 0
    }))
    setCounts(out)
  }, [])

  const load = useCallback(async t => {
    setState('loading')
    const { data, error } = await supabase.from(t.table).select('*').order('created_at', { ascending: false }).limit(LIMIT)
    if (error) { setState('error'); setNotice(error.message); return }
    let rows = data || []
    const noteSource = NOTE_SOURCES[t.id]
    if (noteSource && rows.length) {
      const { table: noteTable, key } = noteSource
      const { data: notes, error: notesError } = await supabase.from(noteTable).select(`${key},admin_notes`).in(key, rows.map(x => x.id))
      if (notesError) { setState('error'); setNotice(`Could not load private admin notes: ${notesError.message}`); return }
      const byRow = new Map((notes || []).map(n => [n[key], n.admin_notes]))
      rows = rows.map(x => ({ ...x, admin_notes: byRow.get(x.id) || '' }))
    }
    if (t.id === 'register' && rows.length) {
      // Profile fields live in member_profiles (one row per login); merge them in so the edit form can show them.
      const { data: profiles, error: profilesError } = await supabase.from('member_profiles')
        .select('user_id,year_left,location,profession,help_with').in('user_id', rows.map(x => x.user_id))
      if (profilesError) { setState('error'); setNotice(`Could not load member profiles: ${profilesError.message}`); return }
      const byUser = new Map((profiles || []).map(p => [p.user_id, p]))
      rows = rows.map(x => { const p = byUser.get(x.user_id); return p ? { ...x, year_left: p.year_left, location: p.location, profession: p.profession, help_with: p.help_with || [] } : x })
    }
    setRows(r => ({ ...r, [t.id]: rows }))
    setState('ready'); setNotice('')
  }, [])

  useEffect(() => { if (user) { load(tab); loadCounts() } }, [user, tab, load, loadCounts])

  const current = rows[tabId] || EMPTY_ROWS
  const totalNew = Object.values(counts).reduce((sum, n) => sum + n, 0)
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return current.filter(r =>
      (filter === 'all' || r.status === filter) &&
      (tab.id !== 'register' || kind === 'all' || membershipKind(r) === kind) &&
      (!q || JSON.stringify(r).toLowerCase().includes(q)))
  }, [current, filter, query, kind, tab.id])
  const kindCounts = useMemo(() => {
    const n = { life: 0, standard: 0, lapsed: 0 }
    if (tabId === 'register') for (const r of current) { const k = membershipKind(r); if (k) n[k] += 1 }
    return n
  }, [current, tabId])

  async function patch(row, changes) {
    if (NOTE_SOURCES[tab.id] && 'admin_notes' in changes) {
      const { rpc, arg } = NOTE_SOURCES[tab.id]
      const { error } = await supabase.rpc(rpc, { [arg]: row.id, p_admin_notes: changes.admin_notes })
      if (error) { setNotice(`Could not save private note: ${error.message}`); return false }
      setRows(r => ({ ...r, [tabId]: r[tabId].map(x => (x.id === row.id ? { ...x, ...changes } : x)) }))
      setNotice('')
      return true
    }
    if (tab.id === 'register' && 'school' in changes) {
      const { data, error } = await supabase.rpc('moba_admin_set_member_school', { p_member_id: row.id, p_school: changes.school })
      if (error) { setNotice(`Could not update school: ${error.message}`); return false }
      const updated = Array.isArray(data) ? data[0] : data
      setRows(r => ({ ...r, [tabId]: r[tabId].map(x => (x.id === row.id ? { ...x, ...updated } : x)) }))
      setNotice('')
      return true
    }
    if (tab.id === 'register' && ('cohort' in changes || 'house' in changes)) {
      const { data, error } = await supabase.rpc('moba_admin_update_member_identity', {
        p_member_id: row.id,
        p_cohort: 'cohort' in changes ? changes.cohort : row.cohort,
        p_house: 'house' in changes ? changes.house : row.house,
      })
      if (error) { setNotice(`Could not update cohort/house: ${error.message}`); return false }
      const updated = Array.isArray(data) ? data[0] : data
      setRows(r => ({ ...r, [tabId]: r[tabId].map(x => (x.id === row.id ? { ...x, ...updated } : x)) }))
      setNotice('')
      return true
    }
    if (tab.statusRpc && 'status' in changes) {
      let args
      if (tab.statusRpc === true || tab.statusRpc === 'moba_set_member_status') args = { p_member_id: row.id, p_status: changes.status }
      else if (tab.statusRpc === 'moba_set_member_update_status') args = { p_update_id: row.id, p_status: changes.status }
      else args = { p_request_id: row.id, p_status: changes.status, p_admin_notes: row.admin_notes || null }
      const rpc = tab.statusRpc === true ? 'moba_set_member_status' : tab.statusRpc
      const { data, error } = await supabase.rpc(rpc, args)
      if (error) { setNotice(`Could not change status: ${error.message}`); return false }
      const updated = Array.isArray(data) ? data[0] : data
      setRows(r => ({ ...r, [tabId]: r[tabId].map(x => (x.id === row.id ? { ...x, ...updated } : x)) }))
      setNotice(''); loadCounts()
      return true
    }
    const { error } = await supabase.from(tab.table).update(changes).eq('id', row.id)
    if (error) { setNotice(`Could not save: ${error.message}`); return false }
    setRows(r => ({ ...r, [tabId]: r[tabId].map(x => (x.id === row.id ? { ...x, ...changes } : x)) }))
    setNotice('')
    if ('status' in changes) {
      loadCounts()
      if (tab.id === 'orders' && changes.status === 'confirmed' && row.status !== 'confirmed') await sendOrderConfirmation(row)
      if (changes.status === tab.receiptStatus) {
        const result = await emailPendingReceipt(tab.table, row.id)
        if (!result.ok) setNotice(result.error)
        setRows(r => ({ ...r, [tabId]: r[tabId].map(x => (x.id === row.id ? { ...x, receiptTick: Date.now() } : x)) }))
      }
    }
    return true
  }

  // Admin correction of a member's details (name, contact, cohort/house before a number exists, profile fields).
  async function saveDetails(row, form) {
    const { data, error } = await supabase.rpc('moba_admin_update_member_details', memberRpcArgs(row.id, form))
    if (error) { setNotice(`Could not save member details: ${error.message}`); return false }
    const saved = Array.isArray(data) ? data[0] : data
    setRows(r => ({ ...r, register: r.register.map(x => (x.id === row.id ? { ...x, ...saved, ...rowChangesFromForm(form) } : x)) }))
    setNotice('')
    return true
  }

  // Wrong cohort/house on a member who already has a number: reissues the number (see the migration).
  async function correctNumber(row, form) {
    const { data, error } = await supabase.rpc('moba_admin_correct_member_number', numberCorrectionArgs(row.id, form))
    if (error) { setNotice(`Could not correct the MOBA number: ${error.message}`); return false }
    const saved = Array.isArray(data) ? data[0] : data
    setRows(r => ({ ...r, register: r.register.map(x => (x.id === row.id ? { ...x, ...saved } : x)) }))
    setNotice('')
    return true
  }

  // Sent once per order: the email log shows whether it has already gone.
  async function sendOrderConfirmation(row) {
    const mark = text => setRows(r => ({ ...r, orders: r.orders.map(x => (x.id === row.id ? { ...x, confirmationNote: text } : x)) }))
    if (!replyEmailFor(row)) { setNotice(`Order ${row.ref} is confirmed, but it has no email address, so no message was sent.`); return }
    const mail = orderConfirmation(row)
    const { data, error } = await supabase.from('admin_email_log').select('id')
      .eq('source_id', row.id).eq('subject', mail.subject).eq('status', 'sent').limit(1)
    if (error) { setNotice(`Order confirmed, but the message was not sent: ${error.message}`); return }
    if (data.length) { mark('Confirmation email was already sent.'); return }
    const result = await sendReply(row, mail)
    if (result.ok) mark('Confirmation email sent.')
    else setNotice(`Order ${row.ref} is confirmed, but the message was not sent: ${result.error}`)
  }

  // Emails the person on this card. The server function checks that the caller is an administrator.
  async function sendReply(row, { subject, message }) {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return { ok: false, error: 'Your sign-in has expired. Sign in again.' }
      const res = await fetch('/api/admin-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ to: replyEmailFor(row), name: replyNameFor(row), subject, message, table: tab.table, recordId: row.id }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.ok) return { ok: true }
      return { ok: false, error: data.error || 'The reply could not be sent.', unavailable: Boolean(data.unavailable) }
    } catch {
      return { ok: false, error: 'Could not reach the website server. Check your connection and try again.' }
    }
  }

  async function remove(row) {
    const isMember = tab.id === 'register'
    const warning = isMember
      ? ' This also removes their login, profile and any contributions they sent, so they can register again from scratch. Store orders and other submissions are kept.'
      : ''
    if (!window.confirm(`Delete "${tab.title(row)}" permanently${tab.files ? ', including its files' : ''}?${warning} This cannot be undone.`)) return
    if (tab.files && Array.isArray(row.files) && row.files.length) {
      await supabase.storage.from('member-contributions').remove(row.files.map(f => f.path))
    }
    // Members go through moba_delete_member() so the login is removed too; deleting only the register row
    // would leave the email registered and stop the person applying again.
    const { error } = isMember
      ? await supabase.rpc('moba_delete_member', { p_member_id: row.id })
      : await supabase.from(tab.table).delete().eq('id', row.id)
    if (error) { setNotice(`Could not delete: ${error.message}`); return }
    setRows(r => ({ ...r, [tabId]: r[tabId].filter(x => x.id !== row.id) }))
    loadCounts()
  }

  function download() {
    const blob = new Blob([toCsv(tab, shown)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `moba-${tab.id}-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  function printList() {
    if (!printMemberList({ kind, rows: shown, withContact })) setNotice('Your browser blocked the print window. Allow pop-ups for this site and try again.')
  }

  async function signOut() { await stopEditing(); await supabase.auth.signOut(); navigate('/admin/login', { replace: true }) }

  if (!user) return <><PageHeader variant="functional" title="MOBA Administration" /><p className="max-w-4xl mx-auto px-4 py-12">Checking administrator access…</p></>

  return (
    <EditorGate role={role} onLevel={setLevel}>
      <PageHeader variant="functional" title="MOBA Administration" subtitle={`Signed in as ${user.email}`} />
      <section className="max-w-6xl mx-auto px-4 py-8 md:py-10">
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-brand/10 bg-white p-5 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-ink/55">New across all queues</p>
            <p className="mt-2 font-display text-3xl font-bold text-brand">{totalNew}</p>
            <p className="mt-1 text-sm text-ink/65">Items awaiting attention</p>
          </div>
          <div className="rounded-xl border border-brand/10 bg-white p-5 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-ink/55">Current queue</p>
            <p className="mt-2 font-display text-3xl font-bold text-brand">{current.length}</p>
            <p className="mt-1 text-sm text-ink/65">{tab.label} records</p>
          </div>
          <div className="rounded-xl border border-brand/10 bg-brand p-5 text-white shadow-sm">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-white/65">Filtered results</p>
            <p className="mt-2 font-display text-3xl font-bold text-gold">{shown.length}</p>
            <p className="mt-1 text-sm text-white/75">Matching your search and status</p>
          </div>
        </div>

        <div className="rounded-xl border border-brand/10 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div role="tablist" aria-label="Submissions" className="flex max-w-full flex-wrap gap-2">
            {TABS.map(t => (
              <button key={t.id} role="tab" aria-selected={t.id === tabId}
                onClick={() => { setTabId(t.id); setFilter('all'); setQuery(''); setKind('all') }}
                className={`rounded-md border-2 px-4 py-2 font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${t.id === tabId ? 'border-brand bg-brand text-white' : 'border-brand/30 bg-white text-brand hover:border-brand'}`}>
                {t.label}
                {counts[t.id] > 0 && <span className="ml-2 rounded-full bg-gold px-2 py-0.5 text-xs font-bold text-brand-dark">{counts[t.id]} new</span>}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-4 text-sm">
            {canOpen(effectiveRole(role, level), 'content') && <Link to="/admin/content" className="text-brand underline">Website content</Link>}
            {canOpen(effectiveRole(role, level), 'stock') && <Link to="/admin/stock" className="text-brand underline">Store stock</Link>}
            <Link to="/" className="text-brand underline">View website</Link>
            <button onClick={signOut} className="rounded-md bg-brand px-4 py-2 font-semibold text-white">Sign out</button>
          </div>
        </div>

        {tab.note && <p className="mt-4 rounded-md bg-gold/15 p-3 text-sm text-ink/80">{tab.note}</p>}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <input type="search" aria-label="Search submissions" placeholder="Search by name, phone, email…" value={query} onChange={e => setQuery(e.target.value)}
            className="min-w-[14rem] flex-1 rounded-md border border-ink/30 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand" />
          <select aria-label="Filter by status" value={filter} onChange={e => setFilter(e.target.value)}
            className="rounded-md border border-ink/30 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand">
            <option value="all">All statuses</option>
            {tab.statuses.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          {tab.id === 'register' && (
            <select aria-label="Filter by membership" value={kind} onChange={e => setKind(e.target.value)}
              className="rounded-md border border-ink/30 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand">
              {MEMBERSHIP_FILTERS.map(f => <option key={f.id} value={f.id}>{f.id === 'all' ? f.label : `${f.label} (${kindCounts[f.id]})`}</option>)}
            </select>
          )}
          <button onClick={() => load(tab)} className="rounded-md border-2 border-brand px-4 py-2 font-semibold text-brand hover:bg-brand hover:text-white">Refresh</button>
          <button onClick={download} disabled={!shown.length} className="rounded-md border-2 border-brand px-4 py-2 font-semibold text-brand hover:bg-brand hover:text-white disabled:opacity-50">Download CSV</button>
          {tab.id === 'register' && (
            <>
              <button onClick={printList} disabled={!shown.length} className="rounded-md bg-brand px-4 py-2 font-semibold text-white hover:bg-brand-dark disabled:opacity-50">Print list</button>
              <label className="flex items-center gap-2 text-sm text-ink/80">
                <input type="checkbox" checked={withContact} onChange={e => setWithContact(e.target.checked)} className="h-4 w-4 accent-brand" />
                Include phone and email
              </label>
            </>
          )}
        </div>
        {tab.id === 'register' && kind !== 'all' && <p className="mt-3 text-sm text-ink/70">Showing active members only. Print list prints exactly what is shown below, so the search box and status filter also apply.</p>}
        </div>

        {notice && <p role="alert" className="mt-4 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-red-800">{notice}</p>}
        {state === 'loading' && <p className="mt-6 text-ink/70">Loading…</p>}
        {state === 'ready' && !shown.length && <p className="mt-6 text-ink/70">{current.length ? 'Nothing matches that search or filter.' : tab.empty}</p>}
        {state === 'ready' && current.length >= LIMIT && <p className="mt-4 text-sm text-ink/70">Showing the latest {LIMIT}. Older submissions are still in the database.</p>}

        <ul className="mt-6 space-y-4">
          {shown.map(r => <Card key={r.id} row={r} tab={tab} onPatch={patch} onDelete={remove} onSaveDetails={saveDetails} onCorrectNumber={correctNumber} onReply={sendReply} />)}
        </ul>
      </section>
    </EditorGate>
  )
}

// Files a member sent are private: each Open button asks for a short-lived link first.
function FileLinks({ files }) {
  const [problem, setProblem] = useState('')
  async function open(file) {
    setProblem('')
    const win = window.open('', '_blank') // opened now so the browser does not block it
    if (win) win.opener = null
    const { data, error } = await supabase.storage.from('member-contributions').createSignedUrl(file.path, 300)
    if (error || !data?.signedUrl) { if (win) win.close(); setProblem('Could not open that file. It may have been removed.'); return }
    if (win) win.location.href = data.signedUrl
    else window.location.href = data.signedUrl
  }
  const size = n => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-ink/60">Files</p>
      <ul className="mt-1 space-y-1">
        {(Array.isArray(files) ? files : []).map(f => (
          <li key={f.path} className="flex items-center justify-between gap-3 rounded-md bg-brand/5 px-3 py-2 text-sm">
            <span className="min-w-0 truncate">{f.name} <span className="text-ink/60">({size(f.size || 0)})</span></span>
            <button onClick={() => open(f)} className="shrink-0 font-semibold text-brand underline">Open</button>
          </li>
        ))}
      </ul>
      {problem && <p className="mt-1 text-sm text-red-700">{problem}</p>}
    </div>
  )
}

function Card({ row, tab, onPatch, onDelete, onSaveDetails, onCorrectNumber, onReply }) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [replying, setReplying] = useState(false)
  const [replied, setReplied] = useState('')
  const replyTo = replyEmailFor(row)
  const [notes, setNotes] = useState(row.admin_notes || '')
  const [saving, setSaving] = useState(false)
  const fresh = row.status === (tab.newStatus || 'new')

  async function saveNotes() {
    if (notes === (row.admin_notes || '')) return
    setSaving(true); await onPatch(row, { admin_notes: notes.trim() || null }); setSaving(false)
  }

  return (
    <li className={`rounded-xl border border-brand/10 bg-white p-5 shadow-sm transition hover:shadow-md border-l-4 ${fresh ? 'border-l-gold' : 'border-l-brand/20'}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-lg font-semibold text-brand">{tab.title(row)}</p>
          <p className="text-sm text-ink/70">{when(row.created_at)}{tab.summary(row) ? `, ${tab.summary(row)}` : ''}</p>
        </div>
        {tab.amountField && (
          <label className="ml-auto text-sm font-medium">
            {tab.amountField[1]}
            <input key={row[tab.amountField[0]] ?? ''} inputMode="numeric" defaultValue={row[tab.amountField[0]] ?? ''}
              disabled={row.status === tab.receiptStatus || row.status === 'active'}
              onBlur={e => {
                const v = e.target.value.replace(/[,\s]/g, '')
                if (v && !/^\d+$/.test(v)) { window.alert('Enter the amount in whole shillings, digits only.'); return }
                const next = v ? Number(v) : null
                if (next !== (row[tab.amountField[0]] ?? null)) onPatch(row, { [tab.amountField[0]]: next })
              }}
              className="ml-2 w-32 rounded-md border border-ink/30 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand" />
          </label>
        )}
        <label className="text-sm font-medium">
          <span className="sr-only">Status</span>
          <select value={row.status} onChange={e => onPatch(row, { status: e.target.value })}
            className="rounded-md border border-ink/30 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand">
            {tab.statuses.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
      </div>

      {row.confirmationNote && <p role="status" className="mt-2 text-sm font-semibold text-green-800">{row.confirmationNote}</p>}

      <button onClick={() => setOpen(o => !o)} aria-expanded={open} className="mt-4 rounded-md bg-brand/5 px-3 py-1.5 text-sm font-semibold text-brand hover:bg-brand/10">
        {open ? 'Hide details' : 'Show details'}
      </button>

      {open && (
        <div className="mt-4 space-y-4">
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {tab.fields.map(([label, get]) => {
              const v = get(row)
              if (v === null || v === undefined || v === '') return null
              return (
                <div key={label} className={String(v).includes('\n') || String(v).length > 60 ? 'sm:col-span-2' : ''}>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink/60">{label}</dt>
                  <dd className="whitespace-pre-line break-words">
                    {label === 'Phone' ? <a className="text-brand underline" href={`tel:${String(v).replace(/[^\d+]/g, '')}`}>{v}</a>
                      : label === 'Email' ? <a className="text-brand underline" href={`mailto:${v}`}>{v}</a> : v}
                  </dd>
                </div>
              )
            })}
          </dl>
          {tab.receiptStatus && <ReceiptPanel key={`${row.status}-${row.receiptTick || ''}`} table={tab.table} sourceId={row.id} />}
          {tab.files && <FileLinks files={row.files} />}
          {replyTo && (replying
            ? <ReplyForm to={replyTo} name={replyNameFor(row)} defaultSubject={defaultReplySubject(tab.id, row)}
                onSend={m => onReply(row, m)} onCancel={() => setReplying(false)}
                onSent={() => {
                  setReplying(false); setReplied(`Reply sent to ${replyTo}.`)
                  if (tab.id === 'messages' && row.status === 'new') onPatch(row, { status: 'answered' })
                }} />
            : <div className="flex flex-wrap items-center gap-3">
                <button onClick={() => { setReplied(''); setReplying(true) }} className="rounded-md border-2 border-brand px-4 py-2 text-sm font-semibold text-brand hover:bg-brand hover:text-white">Reply by email</button>
                {replied && <p role="status" className="text-sm font-semibold text-green-800">{replied}</p>}
              </div>)}
          {tab.id === 'register' && row.moba_number && <p className="rounded-md bg-gold/15 p-3 text-sm text-ink/80">Cohort and house are locked because this member has a permanent MOBA number. Use the secretary’s verified number-correction process if the register is wrong.</p>}
          {tab.id === 'register' && (editing
            ? <MemberEditForm row={row} onSave={form => onSaveDetails(row, form)} onCorrectNumber={form => onCorrectNumber(row, form)} onCancel={() => setEditing(false)} />
            : <button onClick={() => setEditing(true)} className="rounded-md border-2 border-brand px-4 py-2 text-sm font-semibold text-brand hover:bg-brand hover:text-white">Edit member details</button>)}
          {tab.edit && (
            <div className="grid gap-3 sm:grid-cols-3">
              {tab.edit.filter(([key]) => !(tab.id === 'register' && ((row.moba_number && ['school', 'cohort', 'house'].includes(key)) || (row.school === 'mps' && key === 'house')))).map(([key, label, kind]) => (
                <label key={key} className="block text-sm font-medium">
                  {label}
                  {kind === 'checkbox' ? (
                    <span className="mt-1 flex items-center gap-2 rounded-md border border-ink/30 px-3 py-2 font-normal">
                      <input type="checkbox" checked={Boolean(row[key])} onChange={e => onPatch(row, { [key]: e.target.checked })} className="h-4 w-4 accent-brand" />
                      Yes, a life member
                    </span>
                  ) : kind === 'school' ? (
                    <select value={row[key] || 'bcm'} onChange={e => onPatch(row, { [key]: e.target.value })}
                      className="mt-1 w-full rounded-md border border-ink/30 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand">
                      {SCHOOLS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </select>
                  ) : kind === 'house' ? (
                    <select value={row[key] || ''} onChange={e => onPatch(row, { [key]: e.target.value || null })}
                      className="mt-1 w-full rounded-md border border-ink/30 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand">
                      <option value="">Not set</option>
                      {houses.map(h => <option key={h}>{h}</option>)}
                    </select>
                  ) : (
                    <input key={row[key] ?? ''} type={kind === 'date' ? 'date' : 'text'} inputMode={kind === 'year' ? 'numeric' : undefined}
                      maxLength={kind === 'year' ? 4 : undefined} defaultValue={row[key] ?? ''}
                      onBlur={e => {
                        const v = e.target.value.trim()
                        const next = kind === 'year' ? (/^\d{4}$/.test(v) ? Number(v) : null) : (v || null)
                        if (next !== (row[key] ?? null)) onPatch(row, { [key]: next })
                      }}
                      className="mt-1 w-full rounded-md border border-ink/30 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand" />
                  )}
                </label>
              ))}
            </div>
          )}
          <label className="block text-sm font-medium">
            Admin notes (only staff see these)
            <textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} onBlur={saveNotes} maxLength={2000}
              className="mt-1 w-full rounded-md border border-ink/30 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand" />
            <span className="text-xs text-ink/60">{saving ? 'Saving…' : 'Saved when you click away.'}</span>
          </label>
          <button onClick={() => onDelete(row)} className="text-sm font-semibold text-red-700 underline">Delete this submission</button>
        </div>
      )}
    </li>
  )
}
