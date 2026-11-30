import PageHeader from '../components/PageHeader.jsx'
import { useContent } from '../lib/siteContent.js'
import ProjectCard from '../components/ProjectCard.jsx'
import { sortProjects } from '../lib/projects.js'
import { projectSpotlights, projectClaimsSpotlight, spotlightForProject } from '../data/projectSpotlights.js'

export default function Projects() {
  const { projects } = useContent()
  const cards = [
    ...sortProjects(projects).map(project => ({ ...project, spotlight: spotlightForProject(project) })),
    // Include image-led spotlights that do not yet have a project record, without inventing year or status.
    ...projectSpotlights
      .filter(spotlight => !projects.some(project => projectClaimsSpotlight(project, spotlight)))
      .map(spotlight => ({
        title: spotlight.projectTitle,
        summary: spotlight.description,
        status: spotlight.tag,
        year: null,
        spotlightOnly: true,
        spotlight,
      })),
  ]

  return (
    <>
      <PageHeader title="Projects" subtitle="Explore MOBA projects and work. Open a spotlighted project to see its story and images." image="/projects/court-aerial.webp" position="50% 50%" />

      <section className="mx-auto mt-10 max-w-6xl px-4 pb-14 lg:mt-12" aria-labelledby="projects-list-heading">
        <div className="mb-5">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-gold-dark">Projects &amp; work</p>
          <h2 id="projects-list-heading" className="mt-1 font-display text-3xl font-bold text-brand">Explore our projects</h2>
          <p className="mt-2 max-w-3xl text-sm text-ink/70">Spotlight pages are available for selected projects; more can be added as their stories and images are ready.</p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map(project => <ProjectCard key={project.title} project={project} />)}
        </div>
      </section>
    </>
  )
}
