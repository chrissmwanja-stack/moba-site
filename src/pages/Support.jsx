import { Link } from 'react-router-dom'
import PageHeader from '../components/PageHeader.jsx'

// Line icons (24 x 24), drawn in the colour of the circle they sit in.
const icon = d => (
  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
)
const ICONS = {
  heart: icon(<path d="M20.8 5.6a5.2 5.2 0 0 0-7.4 0L12 7l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 21.8l8.8-8.8a5.2 5.2 0 0 0 0-7.4z" />),
  bag: icon(<><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" /><path d="M3 6h18" /><path d="M16 10a4 4 0 0 1-8 0" /></>),
  people: icon(<><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.9" /><path d="M16 3.1a4 4 0 0 1 0 7.8" /></>),
}

// Navy and gold alternate, as on the home page action cards.
const tiles = [
  { to: '/donate', title: 'Donate', text: 'Give to a MOBA project, or let the executive direct your gift to the greatest need.', icon: 'heart', tone: 'navy' },
  { to: '/store', title: 'Shop memorabilia', text: 'Ties, blazers, caps and more. Wear the crest and support the association.', icon: 'bag', tone: 'gold' },
  { to: '/membership', title: 'Join MOBA', text: 'Become an annual or life member and stay connected to the brotherhood.', icon: 'people', tone: 'navy' },
]
const TONES = {
  navy: { bar: 'border-t-brand', circle: 'bg-brand text-gold' },
  gold: { bar: 'border-t-gold', circle: 'bg-gold text-brand' },
}

const steps = [
  { title: 'Choose your items', text: 'Browse the store and add what you like to your cart.' },
  { title: 'Place your order', text: 'Review your cart, then send your name, phone number and delivery address.' },
  { title: 'We confirm delivery', text: 'We call you to arrange delivery. You pay when your order arrives.' },
]

export default function Support() {
  return (
    <>
      <PageHeader title="Support MOBA" subtitle="Three ways to give back to the association and to Mwiri." image="/gallery/dedication-2025.webp" position="50% 30%" />

      <section className="max-w-6xl mx-auto px-4 mt-12 grid gap-6 md:grid-cols-3" aria-label="Ways to support MOBA">
        {tiles.map(t => (
          <Link
            key={t.to}
            to={t.to}
            className={`group flex items-start gap-5 border border-brand/10 border-t-4 ${TONES[t.tone].bar} bg-white p-6 transition hover:-translate-y-0.5 hover:shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand`}
          >
            <span aria-hidden="true" className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full ${TONES[t.tone].circle}`}>{ICONS[t.icon]}</span>
            <span className="block">
              <h2 className="font-display text-2xl font-bold leading-tight text-brand group-hover:underline">{t.title}</h2>
              <span className="mt-2 block text-ink/75">{t.text}</span>
            </span>
          </Link>
        ))}
      </section>

      <section className="max-w-6xl mx-auto px-4 mt-16" aria-labelledby="ordering-heading">
        <h2 id="ordering-heading" className="text-2xl font-bold text-brand">How ordering works</h2>
        <ol className="mt-6 grid gap-6 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-4">
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand font-bold text-gold">{i + 1}</span>
              <div>
                <h3 className="font-semibold text-brand">{s.title}</h3>
                <p className="mt-1 text-sm text-ink/80">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-6 text-sm text-ink/75">
          Questions? <Link to="/contact" className="font-medium text-brand underline">Write to us</Link>.
        </p>
      </section>
    </>
  )
}
