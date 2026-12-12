// The UGs loading animation: the logo breathing inside a spinning orange ring,
// with three dots under it. It fades in after a moment, so pages that load
// quickly never flash it. Animations are in globals.css (ugs-*) and stop for
// people who turn off motion on their phone or computer.
//
//   <Loader />                 inside a page (a card is loading)
//   <Loader full />            the whole screen, e.g. while checking the login
//   <Loader small label="" />  a compact one inside a list or panel
export default function Loader({ full, small, label = 'Loading…' }) {
  const size = small ? 44 : full ? 88 : 64
  return (
    <div
      role="status"
      aria-live="polite"
      className={`ugs-fade flex flex-col items-center justify-center gap-3 ${full ? 'min-h-[70dvh]' : small ? 'py-4' : 'py-10'}`}
    >
      <div className="relative" style={{ width: size + 16, height: size + 16 }}>
        {/* track + spinning arc */}
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden="true">
          <circle cx="50" cy="50" r="46" fill="none" stroke="#F5EDE0" strokeWidth="5" />
          <circle
            cx="50" cy="50" r="46" fill="none" stroke="#F38F1D" strokeWidth="5" strokeLinecap="round"
            strokeDasharray="80 210" className="ugs-spin" style={{ transformOrigin: '50px 50px' }}
          />
        </svg>
        <div className="absolute inset-2 overflow-hidden rounded-full bg-white shadow-sm">
          <img src="/logo-ugs.jpeg" alt="" className="ugs-breathe h-full w-full object-contain p-1" draggable="false" />
        </div>
      </div>
      {!small && (
        <div className="flex items-center gap-1" aria-hidden="true">
          <span className="ugs-dot h-1.5 w-1.5 rounded-full bg-brand-orange" />
          <span className="ugs-dot h-1.5 w-1.5 rounded-full bg-brand-orange [animation-delay:150ms]" />
          <span className="ugs-dot h-1.5 w-1.5 rounded-full bg-brand-orange [animation-delay:300ms]" />
        </div>
      )}
      {label && <div className={`font-semibold text-brand-brown ${small ? 'text-xs' : 'text-sm'}`}>{label}</div>}
    </div>
  )
}

// A thin orange bar across the top while the app moves to another screen.
export function RouteBar({ active }) {
  if (!active) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px]" aria-hidden="true">
      <div className="ugs-bar h-full rounded-r-full bg-brand-orange shadow-[0_0_8px_#F38F1D]" />
    </div>
  )
}
