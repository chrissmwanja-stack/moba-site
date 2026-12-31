import { formatDate } from '../lib/format.js'
import { isFlipbook, isNewsletter } from '../lib/news.js'
import { safeUrl } from '../lib/safeUrl.js'

// One headline per line in the admin "What's inside" box.
const lines = text => String(text || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)

const readButton =
  'inline-flex items-center justify-center rounded bg-gold px-6 py-3.5 text-[15px] font-bold text-brand-dark transition hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand'
const downloadButton =
  'inline-flex items-center justify-center rounded border border-white px-6 py-3.5 text-[15px] font-semibold text-white transition hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand'
const rowLink =
  'font-semibold text-brand underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand'

// Current newsletters are News & Events items with a PDF. Historical copies stay in Archives.
// The newest issue is the featured block; every issue, newest first, is listed under it.
export default function NewsletterList({ items }) {
  const newsletters = items
    .filter(item => isNewsletter(item) && safeUrl(item.file))
    .sort((a, b) => b.date.localeCompare(a.date))
  const [latest] = newsletters

  return (
    <section className="mt-16 md:mt-20" aria-labelledby="newsletters-heading">
      <h2 id="newsletters-heading" className="sr-only">Current newsletters</h2>

      {!latest ? (
        <div className="mx-auto max-w-6xl border-t border-brand/15 px-4 pb-4 pt-12">
          <p className="rounded-md border border-brand/10 bg-white p-6 text-ink/70">No current newsletters have been published yet. Check back soon.</p>
        </div>
      ) : (
        <>
          <Featured item={latest} />
          <div className="mx-auto max-w-6xl px-4 pb-4 pt-14 md:pb-8 md:pt-16">
            <h3 className="font-display text-3xl font-bold text-brand">All editions</h3>
            <ul className="mt-5 border-t border-brand/15">
              {newsletters.map(item => {
                const file = safeUrl(item.file)
                return (
                  <li key={item._id || `${item.title}-${item.date}`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-brand/15 py-[18px]">
                    <span className="min-w-0">
                      <strong className="font-semibold text-brand">{item.title}</strong>
                      <time dateTime={item.date} className="ml-3 text-sm text-ink/70">{formatDate(item.date)}</time>
                    </span>
                    <span className="flex gap-5 text-sm">
                      <a href={file} target="_blank" rel="noopener noreferrer" className={rowLink}>
                        Read PDF<span className="sr-only">: {item.title}</span>
                      </a>
                      <a href={file} download target="_blank" rel="noopener noreferrer" className={rowLink}>
                        Download<span className="sr-only"> {item.title} PDF</span>
                        {item.size && <span className="font-normal text-ink/70"> ({item.size})</span>}
                      </a>
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        </>
      )}
    </section>
  )
}

function Featured({ item }) {
  const file = safeUrl(item.file)
  const cover = safeUrl(item.image)
  const highlights = lines(item.highlights)
  const flipbook = isFlipbook(item.link?.to) ? safeUrl(item.link.to) : null

  return (
    <div className="border-t-4 border-gold bg-brand text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-10 px-4 py-14 md:gap-12 md:py-20">
        {cover && (
          <a
            href={file}
            target="_blank"
            rel="noopener noreferrer"
            className="block w-full min-w-[260px] max-w-[380px] shadow-[0_18px_40px_rgba(0,0,0,0.35)] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-brand sm:flex-[0_1_380px]"
          >
            <img src={cover} alt={`Cover of ${item.title}`} loading="lazy" decoding="async" className="block h-auto w-full" />
          </a>
        )}

        <div className="flex min-w-0 flex-1 basis-[300px] flex-col gap-4 md:basis-[460px] md:gap-[18px]">
          <p className="text-[13px] font-bold uppercase tracking-[0.24em] text-gold">The MOBA Newsletter</p>
          <h3 className="font-display text-3xl font-bold leading-[1.12] md:text-[44px]">{item.title}</h3>
          <div className="h-[3px] w-14 bg-gold" aria-hidden="true" />
          {item.excerpt && <p className="text-[17px] leading-[1.7] text-[#e6e8ec]">{item.excerpt}</p>}

          {highlights.length > 0 && (
            <ul className="flex flex-col gap-2">
              {highlights.map(line => (
                <li key={line} className="flex gap-2.5 text-[15px] leading-normal text-[#e6e8ec]">
                  <span aria-hidden="true" className="mt-[9px] h-1.5 w-1.5 flex-none bg-gold" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap gap-3 pt-1.5">
            {flipbook && (
              <a href={flipbook} className={readButton}>
                Read the flipbook<span className="sr-only">: {item.title}</span>
              </a>
            )}
            <a href={file} target="_blank" rel="noopener noreferrer" className={flipbook ? downloadButton : readButton}>
              Read PDF<span className="sr-only">: {item.title}</span>
            </a>
            <a href={file} download target="_blank" rel="noopener noreferrer" className={downloadButton}>
              Download the PDF{item.size ? ` (${item.size})` : ''}<span className="sr-only"> {item.title}</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
