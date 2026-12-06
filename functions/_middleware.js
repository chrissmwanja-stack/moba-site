// Cloudflare Pages Function. It runs in front of the static site for page addresses (images, scripts and
// other files skip it, see public/_routes.json) and writes the right title, description and share picture
// into the HTML. The site is a single-page app, so without this every address, including every news
// story, hands WhatsApp, Facebook and search engines the same generic home page tags.
//
// News, projects and archive records come from Supabase, so a story published in the admin area is
// previewed correctly within a few minutes, with no rebuild. If Supabase cannot be reached, the content
// that ships with the site is used.
//
// Optional runtime variables (Pages > Settings > Variables and secrets, for Production):
//   SUPABASE_URL, SUPABASE_ANON_KEY   the same public values as VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.
// Never put a service-role key here.
import { build } from '../src/lib/contentModel.js'
import { metaFor, titleFor, defaultDescription, isKnownPath } from '../src/lib/pageMeta.js'

const ORIGIN = 'https://www.mwirian.org'
const DEFAULT_IMAGE = `${ORIGIN}/og-image.jpg`
const CACHE_KEY = 'https://moba-content.internal/site-content-v1'
const CACHE_SECONDS = 300
const FETCH_TIMEOUT_MS = 2500

const escape = text => String(text ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// The published content rows, shared by every visitor for a few minutes. Returns null when Supabase is
// not configured or does not answer; the built-in content is used then.
async function loadState(env, waitUntil) {
  const base = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
  const key = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || ''
  if (!base || !key) return null

  const cache = caches.default
  const cached = await cache.match(CACHE_KEY)
  if (cached) return cached.json()

  try {
    const headers = { apikey: key, 'Content-Type': 'application/json' }
    if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}` // sb_publishable_ keys are not JWTs
    const res = await fetch(`${base}/rest/v1/rpc/site_content_public`, {
      method: 'POST', headers, body: '{}', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    if (!res.ok) return null
    const data = await res.json()
    if (!data || !Array.isArray(data.rows) || !Array.isArray(data.managed)) return null
    waitUntil(cache.put(CACHE_KEY, new Response(JSON.stringify(data), { headers: { 'Cache-Control': `max-age=${CACHE_SECONDS}` } })))
    return data
  } catch {
    return null
  }
}

const isDetailPath = path => /^\/(news|projects|archives)\/[^/]+$/.test(path)

export async function onRequest({ request, env, next, waitUntil }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return next()

  const url = new URL(request.url)
  const path = url.pathname.replace(/\/$/, '') || '/'
  if (path.includes('.')) return next() // a file, not a page

  const response = await next()
  if (!(response.headers.get('content-type') || '').includes('text/html')) return response

  // Not a page this site has: keep showing the friendly not-found screen, but with a real 404 status.
  if (!isKnownPath(path)) {
    const page = new HTMLRewriter()
      .on('head', { element: el => el.append('<meta name="robots" content="noindex">', { html: true }) })
      .transform(response)
    return new Response(page.body, { status: 404, statusText: 'Not Found', headers: page.headers })
  }

  let m
  try {
    if (isDetailPath(path)) {
      const content = build(await loadState(env, waitUntil))
      m = metaFor(path, content.news, content.projects, content.archives)
    } else {
      m = metaFor(path, [], [], [])
    }
  } catch {
    m = undefined
  }
  if (!m) return response // staff screens, or a detail page we cannot find: leave the default tags

  const title = titleFor(path, m)
  const description = m.description || defaultDescription
  const canonical = `${ORIGIN}${path === '/' ? '/' : path}`
  let image = DEFAULT_IMAGE
  if (m.image) {
    try { image = new URL(m.image, url.origin).href } catch { /* keep the default picture */ }
  }
  const customImage = image !== DEFAULT_IMAGE
  const set = value => ({ element: el => el.setAttribute('content', value) })

  return new HTMLRewriter()
    .on('title', { element: el => el.setInnerContent(title) })
    .on('meta[name="description"]', set(description))
    .on('meta[property="og:title"]', set(title))
    .on('meta[property="og:description"]', set(description))
    .on('meta[property="og:url"]', set(canonical))
    .on('meta[property="og:type"]', set(m.type || 'website'))
    .on('meta[property="og:image"]', set(image))
    // The home page picture is 1200 x 630; another picture has other dimensions and its own description.
    .on('meta[property="og:image:width"]', { element: el => { if (customImage) el.remove() } })
    .on('meta[property="og:image:height"]', { element: el => { if (customImage) el.remove() } })
    .on('meta[property="og:image:alt"]', { element: el => { if (customImage) el.setAttribute('content', title) } })
    .on('head', {
      element: el => el.append(
        `<link rel="canonical" href="${escape(canonical)}">`
        + `<meta name="twitter:title" content="${escape(title)}">`
        + `<meta name="twitter:description" content="${escape(description)}">`
        + `<meta name="twitter:image" content="${escape(image)}">`,
        { html: true },
      ),
    })
    .transform(response)
}
