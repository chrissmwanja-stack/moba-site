// Order projects for display: current work first, then finished work, newest year first within each group.
// Within the same group and year the original list order is kept, so editors can still arrange ties by hand.
// Nothing is removed; every project is still returned.

const isCompleted = project => String(project?.status || '').trim().toLowerCase() === 'completed'
const isOngoing = project => String(project?.status || '').trim().toLowerCase() === 'ongoing'

// 0 = ongoing, 1 = planned or any other current status, 2 = completed
const rank = project => (isOngoing(project) ? 0 : isCompleted(project) ? 2 : 1)

export function sortProjects(projects) {
  return (projects || [])
    .map((project, index) => ({ project, index }))
    .sort((a, b) => {
      const byGroup = rank(a.project) - rank(b.project)
      if (byGroup) return byGroup
      const yearA = Number.isFinite(Number(a.project.year)) && a.project.year != null ? Number(a.project.year) : -Infinity
      const yearB = Number.isFinite(Number(b.project.year)) && b.project.year != null ? Number(b.project.year) : -Infinity
      if (yearA !== yearB) return yearB - yearA
      return a.index - b.index
    })
    .map(entry => entry.project)
}
