import { Link } from 'react-router-dom'
import { ugx } from '../lib/format.js'

export default function ProjectCard({ project }) {
  const spotlight = project.spotlight
  const cover = spotlight?.images?.[0]
  const imageSrc = project.image || cover?.src
  const content = (
    <>
      <div className="relative flex aspect-2/1 items-center justify-center overflow-hidden bg-linear-to-br from-brand/10 to-gold/25">
        {imageSrc
          ? <img src={imageSrc} alt={cover?.alt || project.title} loading="lazy" decoding="async" className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]" />
          : <img src="/moba-shield.webp" alt="" className="h-20 w-auto opacity-80" />}
        {cover?.concept && (
          <span className="absolute left-3 top-3 rounded-sm bg-gold px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-brand-dark">
            {cover.badge || "Artist's impression"}
          </span>
        )}
      </div>
      <div className="p-5 md:p-6">
        <div className="flex justify-between gap-3 text-xs">
          {project.year != null ? <span className="font-semibold text-gold-dark">{project.year}</span> : <span />}
          <span className="text-right text-ink/70">{project.status}</span>
        </div>
        <h3 className="mt-2 font-display text-2xl font-semibold leading-snug text-brand">{project.title}</h3>
        <p className="mt-2 text-sm text-ink/70">{project.summary}</p>
        {project.funder && <p className="mt-2 text-sm text-ink/80">Funded by <strong>{project.funder}</strong></p>}
        {project.progress != null && (
          <div className="mt-4">
            <div className="flex justify-between text-xs text-ink/70"><span>Progress</span><span>{project.progress}%</span></div>
            <div className="mt-1 h-2 rounded-full bg-brand/15" role="progressbar" aria-label={`${project.title} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={project.progress}>
              <div className="h-2 rounded-full bg-gold" style={{ width: `${Math.min(100, Math.max(0, project.progress))}%` }} />
            </div>
          </div>
        )}
        {project.goal != null && (
          <p className="mt-3 text-sm text-ink/80">
            {project.raised != null ? <>Raised <strong>{ugx(project.raised)}</strong> of </> : <>Funding needed: </>}
            <strong>{ugx(project.goal)}</strong>
          </p>
        )}
        {spotlight && <span className="mt-4 inline-flex font-semibold text-brand underline underline-offset-2">View project spotlight →</span>}
      </div>
    </>
  )

  return (
    <article className="overflow-hidden rounded-md bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
      {spotlight
        ? <Link to={`/projects/${spotlight.id}`} className="group block rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-brand">{content}</Link>
        : <div>{content}</div>}
      {project.status === 'Ongoing' && !project.spotlightOnly && (
        <div className="px-5 pb-5 md:px-6 md:pb-6">
          <Link to={`/donate?project=${encodeURIComponent(project.title)}`} className="text-sm font-semibold text-brand underline hover:text-brand-dark">
            Support this project →
          </Link>
        </div>
      )}
    </article>
  )
}
