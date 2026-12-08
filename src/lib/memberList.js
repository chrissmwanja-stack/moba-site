// Printable member lists for the secretary: life members, standard (subscribed) members, or members whose subscription has lapsed.
// Kept free of the Supabase client so it can be unit-tested on its own.
import { showNumber } from './schools.js'

export const MEMBERSHIP_FILTERS = [
  { id: 'all', label: 'All members' },
  { id: 'life', label: 'Life members' },
  { id: 'standard', label: 'Standard members (subscribed)' },
  { id: 'lapsed', label: 'Not subscribed' },
]

const todayIso = () => new Date().toISOString().slice(0, 10)

// Only active members belong on these lists. Life members never need a subscription.
export function membershipKind(m, today = todayIso()) {
  if (!m || m.status !== 'active') return null
  if (m.life_member) return 'life'
  return m.paid_until && m.paid_until >= today ? 'standard' : 'lapsed'
}

export const kindTitle = id => ({
  life: 'MOBA Life Members',
  standard: 'MOBA Standard Members (subscribed)',
  lapsed: 'MOBA Members without a current subscription',
}[id] || 'MOBA Members')

const byCohortThenName = (a, b) =>
  (Number(a.cohort) || 9999) - (Number(b.cohort) || 9999) || String(a.name || '').localeCompare(String(b.name || ''))

export const sortForList = rows => [...rows].sort(byCohortThenName)

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const shortDate = iso => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

// The complete HTML document for the print window. Names and contacts are typed by members, so everything is escaped.
export function buildMemberListHtml({ kind, rows, withContact = false, generatedOn = new Date() }) {
  const list = sortForList(rows)
  const showSub = kind !== 'life'
  const heads = ['No.', 'Name', 'MOBA number', 'Cohort', 'House', ...(showSub ? ['Subscribed until'] : []), ...(withContact ? ['Phone', 'Email'] : [])]
  const body = list.map((m, i) => `<tr><td>${i + 1}</td><td>${esc(m.name)}</td><td>${esc(showNumber(m.moba_number))}</td><td>${esc(m.cohort)}</td><td>${esc(m.school === 'mps' ? 'MPS' : m.house)}</td>${showSub ? `<td>${esc(shortDate(m.paid_until))}</td>` : ''}${withContact ? `<td>${esc(m.phone)}</td><td>${esc(m.email)}</td>` : ''}</tr>`).join('')
  const date = generatedOn.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(kindTitle(kind))}</title><style>
body{font:13px/1.4 Arial,Helvetica,sans-serif;color:#111;margin:24px}
h1{font-size:20px;margin:0 0 4px;color:#0a2a5e}p{margin:0 0 14px;color:#444}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:5px 8px;text-align:left;vertical-align:top}
th{background:#eee}thead{display:table-header-group}tr{page-break-inside:avoid}
@media print{body{margin:10mm}}
</style></head><body><h1>${esc(kindTitle(kind))}</h1><p>${list.length} member${list.length === 1 ? '' : 's'} · printed ${esc(date)}</p>
<table><thead><tr>${heads.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></body></html>`
}

// Opens the list in a new window and starts the browser's print dialog. Returns false if the browser blocked the window.
export function printMemberList(options) {
  const win = window.open('', '_blank')
  if (!win) return false
  win.opener = null
  win.document.open()
  win.document.write(buildMemberListHtml(options))
  win.document.close()
  win.focus()
  setTimeout(() => win.print(), 300)
  return true
}
