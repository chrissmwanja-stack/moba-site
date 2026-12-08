// Page titles and descriptions, shared by the browser (App.jsx) and the Cloudflare Pages function in
// functions/_middleware.js, which writes them into the HTML so WhatsApp, Facebook and search engines see them.
// Keep this file free of browser-only code.
import { site } from '../data/content.js'
import { findProjectSpotlight } from '../data/projectSpotlights.js'
import { newsSlug } from './news.js'
import { archiveStory, findArchive } from './archives.js'

// One title and description per page, so browser tabs, shares and search results are specific.
export const meta = {
  '/': { title: `${site.name} | ${site.fullName}` },
  '/about': { title: 'About MOBA', description: `Who we are, what we stand for and who leads the ${site.fullName}.` },
  '/history': { title: 'Our History', description: `The milestones that made ${site.name} what it is today.` },
  '/leadership': { title: 'Leadership', description: 'The executive committee serving MOBA.' },
  '/projects': { title: 'Projects', description: 'What the Mwiri Old Boys Association has built and supported over the years.' },
  '/news': { title: 'News & Events', description: 'Reunions, meetings and news from the MOBA family.' },
  '/gallery': { title: 'Photo Gallery', description: 'Moments from MOBA reunions, projects and events.' },
  '/store': { title: 'Store', description: 'MOBA memorabilia: ties, blazers, caps and more. Order online, pay on delivery.' },
  '/cart': { title: 'Your Cart' },
  '/membership': { title: 'Membership', description: 'Join the Mwiri Old Boys Association as an annual or life member.' },
  '/funeral-cover': { title: 'MOBA Group Last Expense Insurance', description: 'Group Last Expense Insurance for MOBA members and eligible family members, in partnership with Kenbright and Prudential.' },
  '/contact': { title: 'Contact Us', description: 'Write to the Mwiri Old Boys Association.' },
  '/cohorts': { title: 'Branches & Cohorts', description: 'Find your MOBA branch or your year group.' },
  '/support': { title: 'Support MOBA', description: 'Donate, shop for memorabilia or join the association.' },
  '/donate': { title: 'Donate', description: 'Give to MOBA projects and help build the Mwiri we want.' },
  '/archives': { title: 'Archives', description: 'MOBA reports, minutes, newsletters and records from across the years.' },
  '/prominent-mwirians': { title: 'Meet your fellow Mwirians', description: 'Old Boys whose service and achievements have made Mwiri proud.' },
  '/update-details': { title: 'Update Your Details', description: 'Keep your contact details current on the MOBA register.' },
  '/privacy': { title: 'Privacy' },
  '/member': { title: 'Your Membership' },
  '/member/profile': { title: 'My Member Profile' },
  '/member/login': { title: 'Member Login', description: 'Sign in or create your MOBA member account.' },
  '/member/reset': { title: 'Reset Password' },
}
export const defaultDescription = 'The home of the Mwiri Old Boys Association: our history, our projects and our community since 1911.'

// Fixed pages use the table above; each news article uses its own title and excerpt.
export function metaFor(pathname, news, projects, archives) {
  const path = pathname.replace(/\/$/, '') || '/'
  if (path.startsWith('/projects/')) {
    const item = findProjectSpotlight(path.slice('/projects/'.length), projects)
    return item && { title: item.title, description: item.description?.slice(0, 160), image: item.images?.[0]?.src, type: 'article' }
  }
  if (path.startsWith('/news/')) {
    const item = news.find(n => newsSlug(n) === path.slice('/news/'.length))
    return item && { title: item.title, description: item.excerpt?.slice(0, 160), image: item.image, type: 'article' }
  }
  if (path.startsWith('/archives/')) {
    const item = findArchive(archives, path.slice('/archives/'.length))
    return item && { title: item.title, description: (item.summary || archiveStory(item)[0] || '').slice(0, 160), image: item.cover, type: 'article' }
  }
  if (path.startsWith('/receipt/')) return { title: 'Receipt' }
  return meta[path]
}

// The browser tab / search result title for a page; a page that does not exist gets the not-found title.
export const titleFor = (pathname, m) =>
  !m ? `Page not found | ${site.name}` : pathname === '/' ? m.title : `${m.title} | ${site.name}`

// Staff screens are real pages but have no public title.
const staffPaths = ['/admin', '/admin/login', '/admin/content', '/admin/activity', '/admin/stock']
const isDetailPath = path => /^\/(projects|news|archives)\/[^/]+$/.test(path)

// True for an address the site serves: a fixed page, a staff screen, or a news/project/archive detail page.
export const isKnownPath = pathname => {
  const path = pathname.replace(/\/$/, '') || '/'
  return path in meta || staffPaths.includes(path) || isDetailPath(path) || /^\/receipt\/[0-9a-f-]{36}$/i.test(path)
}
