import { isMpsOnly, isSubscribed, longDate, showNumber } from '../lib/members.js'

// Leopard-rosette texture for the gold life-member card. Generated once with a fixed seed so the
// card looks the same every time; spots are dense in the top-right corner and fade out diagonally.
const SPOTS = (() => {
  let seed = 11
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const out = []
  for (let i = 0; i < 700; i++) {
    const x = rnd() * 160
    const y = rnd() * 100
    const d = Math.hypot((160 - x) / 160, y / 100) // 0 at the top-right corner
    const weight = 1 - d / 0.8
    if (weight <= 0 || rnd() > weight) continue
    out.push({
      x, y,
      rx: 1.4 + rnd() * 2.6,
      ry: 1 + rnd() * 1.8,
      rot: Math.round(rnd() * 180),
      w: 0.8 + rnd() * 1.1,
      o: 0.1 + weight * 0.25,
      dot: rnd() > 0.5,
    })
  }
  return out
})()

function LeopardTexture() {
  return (
    <svg aria-hidden="true" viewBox="0 0 160 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
      {SPOTS.map((s, i) => (
        <g key={i} transform={`rotate(${s.rot} ${s.x} ${s.y})`} opacity={s.o}>
          <ellipse cx={s.x} cy={s.y} rx={s.rx} ry={s.ry} fill="none" stroke="#8a6410" strokeWidth={s.w} />
          {s.dot && <circle cx={s.x + s.rx * 0.2} cy={s.y} r={s.ry * 0.3} fill="#8a6410" />}
        </g>
      ))}
    </svg>
  )
}

// The digital membership card. Pass a register row (from public.members), or `sample` for a
// labelled example on public pages. Standard members get the navy card; life members get gold.
export default function MemberCard({ member, sample = false }) {
  const m = sample
    ? { name: '[Member Name]', cohort: 1995, house: 'Hannington', moba_number: 'MWI-1995-HAN-023', paid_until: '2999-01-01' }
    : member
  const subscribed = isSubscribed(m)
  const mps = isMpsOnly(m.school)
  const life = Boolean(m.life_member) && !sample
  const line = [m.cohort && (mps ? `Mwiri Primary School · Cohort Year ${m.cohort}` : `Class Cohort Year ${m.cohort}`), m.house, m.life_member ? 'Life Member' : subscribed ? 'Subscribed Member' : 'Member'].filter(Boolean).join(' · ')

  return (
    <div
      role="img"
      aria-label={sample
        ? 'Example digital membership card'
        : `MOBA membership card for ${m.name}, number ${showNumber(m.moba_number)}. ${line}.`}
      className={`relative w-full max-w-md aspect-[1.6] overflow-hidden rounded-2xl p-5 sm:p-7 shadow-xl flex flex-col justify-between ${life ? 'text-brand-dark shadow-gold/40' : 'bg-brand text-white shadow-brand/30'}`}
      style={life ? { background: 'linear-gradient(115deg, #e2b13a 0%, #f3d46e 28%, #f8e08c 46%, #ecc552 66%, #e6b93f 84%, #dba92f 100%)' } : undefined}
    >
      {life && <LeopardTexture />}
      <div
        aria-hidden="true"
        className="absolute -right-8 -bottom-8 h-44 w-44"
        style={{
          background: `repeating-linear-gradient(45deg, transparent 0 18px, ${life ? '#0a2a5e' : '#e8b838'} 18px 26px, transparent 26px 40px)`,
          clipPath: 'polygon(100% 0, 100% 100%, 0 100%)',
        }}
      />
      <div className="relative flex items-center gap-3">
        <img src="/moba-shield.webp" alt="" className="h-10 w-auto" />
        <span className="font-display font-bold text-2xl sm:text-[26px] leading-none">MOBA</span>
        {sample && <span className="ml-auto text-[10px] font-semibold tracking-widest text-gold">EXAMPLE</span>}
      </div>
      <div className="relative flex flex-col gap-1.5">
        <span className="font-display text-xl sm:text-[22px] leading-tight break-words">{m.name}</span>
        <span className={`font-bold text-lg sm:text-xl tracking-wide ${life ? 'text-brand' : 'text-gold'}`}>{showNumber(m.moba_number)}</span>
        <span className={`text-xs ${life ? 'text-brand-dark/90' : 'text-white/85'}`}>{line}</span>
        {subscribed && !sample && !m.life_member && <span className="text-[11px] text-white/70">Subscription valid to {longDate(m.paid_until)}</span>}
      </div>
    </div>
  )
}
