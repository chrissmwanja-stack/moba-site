// Which admin area each role may open. The database is the real lock (see
// supabase/migrations/202612080002_dashboard_approvers.sql); this only decides what the screens show and where
// a person is sent, so nobody lands on a page that would refuse them.
//   admin    everything
//   editor   website content and store stock
//   approver the dashboard only (submissions, orders, member register); no content, stock or activity log
const AREAS = {
  admin: ['dashboard', 'content', 'stock', 'activity'],
  editor: ['content', 'stock'],
  approver: ['dashboard'],
}

export const canOpen = (role, area) => !!AREAS[role]?.includes(area)

// Where a signed-in person belongs, or null when the account has no staff role.
export function homeFor(role) {
  if (role === 'admin' || role === 'approver') return '/admin'
  if (role === 'editor') return '/admin/content'
  return null
}
