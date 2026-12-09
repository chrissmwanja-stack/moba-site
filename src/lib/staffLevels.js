// What each person on the shared admin login may do. The administrator sets it per person (Activity > Editors).
// The database enforces it on every change (supabase/migrations/202612090001_staff_access_levels.sql);
// the screens only hide what the person cannot use.
export const LEVELS = [
  {
    id: 'dashboard',
    label: 'Dashboard only',
    blurb: 'Approve and activate members, handle orders, messages and the other lists. Cannot edit the website, change store stock, add people or open this Activity page.',
  },
  {
    id: 'full',
    label: 'Full access',
    blurb: 'Everything, including website content, store stock, the people on this page and the activity log.',
  },
]

export const levelLabel = id => LEVELS.find(l => l.id === id)?.label || 'Full access'

// Until the migration is run nobody has a level, which means full access, exactly as before.
export const normalizeLevel = level => (level === 'dashboard' ? 'dashboard' : 'full')

// The role the screens should behave as. A dashboard-only person on the shared admin login works like an
// approver: the whole dashboard, but no links to website content, stock or the activity log.
export const effectiveRole = (accountRole, level) => (accountRole === 'admin' && level === 'dashboard' ? 'approver' : accountRole)
