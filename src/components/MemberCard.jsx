import { isMpsOnly, isSubscribed, longDate, showNumber } from '../lib/members.js'

// Gold life-member card: the leopard-spot texture is cut from the approved card design
// (/card-leopard.webp, transparent) and sits in the top-right, above the navy bars.
function LeopardTexture() {
  return (
    <img
      src="/card-leopard.webp"
      alt=""
      aria-hidden="true"
      draggable="false"
      className="pointer-events-none absolute right-0 top-0 block h-[66.8%] w-[47.6%] select-none"
    />
  )
}

// Sheen sampled from the approved gold design: light bands near the left and at about three quarters across.
const GOLD = 'linear-gradient(90deg, #e3bb4b 0%, #f3cb5f 14%, #fbd978 24%, #f0c964 33%, #e3bb4c 43%, #e3bb4c 52%, #eec55b 62%, #f1c967 71%, #edc45b 80%, #e6bd49 90%, #e3bb4b 100%)'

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
      style={life ? { background: GOLD } : undefined}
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
