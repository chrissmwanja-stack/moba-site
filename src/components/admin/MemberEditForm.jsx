import { useState } from 'react'
import { houses } from '../../data/content.js'
import { HELP_OPTIONS, memberFormFromRow, memberFormProblems, numberCorrectionDefaults, numberCorrectionProblems } from '../../lib/memberEdit.js'

const input = 'mt-1 w-full rounded-md border border-ink/30 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand disabled:bg-ink/5 disabled:text-ink/60'

// Admin-only form to correct a member's details. `onSave(form)` resolves to true when the save worked.
export default function MemberEditForm({ row, onSave, onCancel, onCorrectNumber }) {
  const [form, setForm] = useState(() => memberFormFromRow(row))
  const [saving, setSaving] = useState(false)
  const [problems, setProblems] = useState([])
  const locked = Boolean(row.moba_number)
  const mps = row.school === 'mps'
  const set = (field, value) => setForm(f => ({ ...f, [field]: value }))
  const toggleHelp = v => setForm(f => ({ ...f, help_with: f.help_with.includes(v) ? f.help_with.filter(x => x !== v) : [...f.help_with, v] }))

  async function submit(e) {
    e.preventDefault()
    const found = memberFormProblems(form, row)
    setProblems(found)
    if (found.length) return
    setSaving(true)
    const ok = await onSave(form)
    setSaving(false)
    if (ok) onCancel()
  }

  return (
    <>
    <form onSubmit={submit} className="space-y-4 rounded-lg border-2 border-brand/20 bg-brand/5 p-4" aria-label={`Edit details for ${row.name}`}>
      <p className="text-sm text-ink/75">Correct this member’s details. Changes are saved to the register straight away and recorded in the activity log.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">Full name
          <input required minLength={2} maxLength={120} value={form.name} onChange={e => set('name', e.target.value)} className={input} />
        </label>
        <label className="block text-sm font-medium">Phone
          <input maxLength={30} value={form.phone} onChange={e => set('phone', e.target.value)} className={input} />
        </label>
        <label className="block text-sm font-medium sm:col-span-2">Contact email
          <input type="email" maxLength={254} value={form.email} onChange={e => set('email', e.target.value)} className={input} />
          <span className="text-xs font-normal text-ink/65">Fixes the email shown in the register. It does not change the address the member signs in with.</span>
        </label>
        <label className="block text-sm font-medium">{mps ? 'Cohort year (started P1)' : 'Cohort year'}
          <input inputMode="numeric" maxLength={4} value={form.cohort} onChange={e => set('cohort', e.target.value)} disabled={locked} className={input} />
        </label>
        {!mps && <label className="block text-sm font-medium">House
          <select value={form.house} onChange={e => set('house', e.target.value)} disabled={locked} className={input}>
            <option value="">Not set</option>
            {houses.map(h => <option key={h}>{h}</option>)}
          </select>
        </label>}
        {locked && <p className="rounded-md bg-gold/15 p-3 text-sm text-ink/80 sm:col-span-2">{mps ? 'The cohort year is' : 'Cohort and house are'} locked because this member has a permanent MOBA number ({row.moba_number}). Use the secretary’s verified number-correction process if they are wrong.</p>}
        <label className="block text-sm font-medium">Year left
          <input inputMode="numeric" maxLength={4} value={form.year_left} onChange={e => set('year_left', e.target.value)} className={input} />
        </label>
        <label className="block text-sm font-medium">Location
          <input maxLength={120} value={form.location} onChange={e => set('location', e.target.value)} className={input} />
        </label>
        <label className="block text-sm font-medium sm:col-span-2">Profession
          <input maxLength={160} value={form.profession} onChange={e => set('profession', e.target.value)} className={input} />
        </label>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Happy to help with</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {HELP_OPTIONS.map(opt => (
            <label key={opt} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.help_with.includes(opt)} onChange={() => toggleHelp(opt)} className="h-4 w-4 accent-brand" />{opt}
            </label>
          ))}
        </div>
      </fieldset>
      {problems.length > 0 && (
        <ul role="alert" className="list-disc rounded-md border border-red-300 bg-red-50 py-3 pl-8 pr-4 text-sm text-red-800">
          {problems.map(p => <li key={p}>{p}</li>)}
        </ul>
      )}
      <div className="flex flex-wrap gap-3">
        <button disabled={saving} className="rounded-md bg-brand px-5 py-2 font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save changes'}</button>
        <button type="button" onClick={onCancel} disabled={saving} className="rounded-md border-2 border-brand px-5 py-2 font-semibold text-brand disabled:opacity-50">Cancel</button>
      </div>
    </form>
    {locked && <NumberCorrection row={row} onCorrect={onCorrectNumber} onDone={onCancel} />}
    </>
  )
}

// Fixing a wrong cohort or house after a MOBA number was issued. This reissues the number, so it is a separate,
// deliberate step with a reason and a confirmation.
function NumberCorrection({ row, onCorrect, onDone }) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(() => numberCorrectionDefaults(row))
  const [saving, setSaving] = useState(false)
  const [problems, setProblems] = useState([])
  const mps = row.school === 'mps'
  const set = (field, value) => setForm(f => ({ ...f, [field]: value }))

  async function submit(e) {
    e.preventDefault()
    const found = numberCorrectionProblems(form, row)
    setProblems(found)
    if (found.length) return
    if (!window.confirm(`Change ${row.name} to cohort ${form.cohort.trim()}${mps ? '' : `, ${form.house} House`}?\n\nTheir current number ${row.moba_number} will be retired and a NEW MOBA number issued. Tell the member their new number. This is recorded in the activity log.`)) return
    setSaving(true)
    const ok = await onCorrect(form)
    setSaving(false)
    if (ok) onDone()
  }

  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="rounded-md border-2 border-red-700/60 px-4 py-2 text-sm font-semibold text-red-800 hover:bg-red-50">Correct cohort or house (issues a new MOBA number)</button>
  }
  return (
    <form onSubmit={submit} className="space-y-4 rounded-lg border-2 border-red-700/40 bg-red-50/60 p-4" aria-label={`Correct cohort or house for ${row.name}`}>
      <p className="text-sm text-ink/80">Only use this when the register was wrong from the start. The current number <strong>{row.moba_number}</strong> is retired (kept in the history) and a new number is issued for the corrected cohort and house.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">Correct cohort year
          <input inputMode="numeric" maxLength={4} value={form.cohort} onChange={e => set('cohort', e.target.value)} className={input} />
        </label>
        {!mps && <label className="block text-sm font-medium">Correct house
          <select value={form.house} onChange={e => set('house', e.target.value)} className={input}>
            <option value="">Choose a house</option>
            {houses.map(h => <option key={h}>{h}</option>)}
          </select>
        </label>}
        <label className="block text-sm font-medium sm:col-span-2">Reason (kept in the history)
          <input maxLength={500} value={form.reason} onChange={e => set('reason', e.target.value)} placeholder="e.g. Member confirmed he joined in 1995" className={input} />
        </label>
      </div>
      {problems.length > 0 && (
        <ul role="alert" className="list-disc rounded-md border border-red-300 bg-red-50 py-3 pl-8 pr-4 text-sm text-red-800">
          {problems.map(p => <li key={p}>{p}</li>)}
        </ul>
      )}
      <div className="flex flex-wrap gap-3">
        <button disabled={saving} className="rounded-md bg-red-800 px-5 py-2 font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Correct and issue new number'}</button>
        <button type="button" onClick={() => setOpen(false)} disabled={saving} className="rounded-md border-2 border-brand px-5 py-2 font-semibold text-brand disabled:opacity-50">Cancel</button>
      </div>
    </form>
  )
}
