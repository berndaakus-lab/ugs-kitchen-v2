import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { Bell, KeyRound, LogOut, Menu, PanelLeft, X, ChevronDown, Circle, LayoutGrid, Clock, CreditCard, UtensilsCrossed, Package, Warehouse, AlertTriangle, Tags, BookOpen, Truck, BarChart3, LineChart, Coins, Users, UserCog, ShieldCheck, MapPin } from 'lucide-react'
import { api, can, roleLabel, sectionsFor, sectionOf } from '@/lib/client'

// One icon per page (display only; routes and labels are unchanged).
export const PAGE_ICON = {
  '/home': LayoutGrid, '/shift': Clock, '/cashier': CreditCard, '/server': UtensilsCrossed,
  '/stock': Package, '/store': Warehouse, '/alerts': AlertTriangle,
  '/manager/items': Tags, '/manager/stock': BookOpen, '/manager/recipes': BookOpen, '/manager/suppliers': Truck,
  '/manager': BarChart3, '/manager/reports': LineChart, '/manager/costs': Coins, '/manager/customers': Users,
  '/manager/staff': UserCog, '/manager/roles': ShieldCheck, '/manager/locations': MapPin,
}

// People who work across branches (Admin, General manager) switch branch here.
function BranchSwitcher({ me }) {
  const [branches, setBranches] = useState([])
  useEffect(() => { api('branches').then(r => setBranches(r.branches)).catch(() => {}) }, [])

  async function change(e) {
    await api('auth/branch', { method: 'POST', body: { branch_id: e.target.value } })
    window.location.reload()
  }

  return (
    <select
      value={me.user.branch_id}
      onChange={change}
      className="rounded-lg bg-white/10 px-2 py-1.5 text-sm font-semibold text-white"
      aria-label="Branch"
    >
      {branches.map(b => <option key={b.id} value={b.id} className="text-black">{b.name}</option>)}
    </select>
  )
}

// `fill` = a full-screen work screen (Sell, Serve): the page is exactly the
// window height and its panels scroll inside it, so the pay buttons and the
// queue never slide off screen. Other pages scroll normally.
export default function Layout({ me, children, right, fill }) {
  const router = useRouter()
  const [changingPin, setChangingPin] = useState(false)
  const sections = me ? sectionsFor(me.user) : []
  const current = sectionOf(router.pathname)
  const subPages = (sections.find(sec => sec.key === current)?.pages) || []
  // the most specific page that matches (so /manager is not 'on' inside /manager/items)
  const onHref = subPages.map(pg => pg.href).filter(h => router.pathname === h || router.pathname.startsWith(`${h}/`)).sort((x, y) => y.length - x.length)[0]
  const isOn = href => href === onHref
  // Low-stock alerts for the places this person works at (Module 3).
  const [lowCount, setLowCount] = useState(0)
  const watchesStock = me && can(me.user, 'stock_send', 'stock_receive', 'stock_count', 'production', 'purchases', 'activity', 'reports')
  useEffect(() => {
    if (!watchesStock) return
    api('alerts').then(r => setLowCount(r.alerts.length)).catch(() => {})
  }, [watchesStock, router.pathname])

  async function logout() {
    await api('auth/logout', { method: 'POST' }).catch(() => {})
    router.replace('/login')
  }

  const [open, setOpen] = useState(false)          // phone drawer
  const [slim, setSlim] = useState(false)          // desktop: icons only
  const [folded, setFolded] = useState({})         // sections the person closed by hand
  useEffect(() => { setSlim(localStorage.getItem('pos_nav_slim') === '1') }, [])
  useEffect(() => { setOpen(false) }, [router.pathname])
  const toggleSlim = () => setSlim(v => { localStorage.setItem('pos_nav_slim', v ? '0' : '1'); return !v })
  const iconOf = href => PAGE_ICON[href] || Circle
  const badgeOf = href => (href === '/alerts' && lowCount > 0 ? lowCount : 0)
  const sideW = slim ? 'md:w-[72px]' : 'md:w-64'
  // The section you are in is always open; the others open when tapped.
  const isOpen = key => key === current ? folded[key] !== true : folded[key] === false
  const toggle = key => setFolded(f => ({ ...f, [key]: isOpen(key) }))

  const pageLink = pg => {
    const Icon = iconOf(pg.href)
    const on = pg.href === onHref
    const n = badgeOf(pg.href)
    return (
      <Link key={pg.href} href={pg.href} title={pg.desc || pg.label}
        className={`relative mb-0.5 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold ${slim ? 'md:justify-center md:px-0' : ''} ${on ? 'bg-brand-orange/20 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'}`}>
        {on && <span className="absolute -left-3 bottom-2 top-2 w-1 rounded-r bg-brand-orange" />}
        <Icon size={19} className={on ? 'text-brand-orange' : ''} />
        <span className={`flex-1 ${slim ? 'md:hidden' : ''}`}>{pg.label}</span>
        {n > 0 && <span className={`min-w-[20px] rounded-full bg-brand-orange px-1.5 text-center text-[11px] font-black leading-5 text-brand-dark ${slim ? 'md:absolute md:right-1 md:top-0.5 md:min-w-[16px] md:text-[9px] md:leading-4' : ''}`}>{n}</span>}
      </Link>
    )
  }

  const sidebar = (
    <aside className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-brand-dark text-white transition-transform md:static md:z-auto md:translate-x-0 md:transition-[width] ${sideW} ${open ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className={`flex items-center gap-3 px-4 py-4 ${slim ? 'md:justify-center md:px-2' : ''}`}>
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-orange text-sm font-black text-brand-dark">UG</div>
        <div className={slim ? 'md:hidden' : ''}>
          <div className="font-black leading-tight">UGs POS</div>
          <div className="text-[11px] text-white/50">Back office</div>
        </div>
        <button onClick={() => setOpen(false)} className="ml-auto rounded-lg p-2 hover:bg-white/10 md:hidden" aria-label="Close menu"><X size={18} /></button>
      </div>
      {me && (
        <div className={`mx-3 mb-2 ${slim ? 'md:hidden' : ''}`}>
          {me.user.scopeAll
            ? <BranchSwitcher me={me} />
            : <div className="truncate rounded-lg bg-white/10 px-3 py-1.5 text-sm font-semibold">{me.user.branch_name}</div>}
        </div>
      )}
      <nav className="no-scrollbar flex-1 overflow-y-auto px-3 pb-3" aria-label="Menu">
        {sections.map(sec => {
          // Icon-only rail, or a section with one page: no dropdown needed.
          const flat = slim || sec.pages.length === 1
          const expanded = isOpen(sec.key)
          return (
            <div key={sec.key} className="pt-1">
              {sec.pages.length === 1 ? null : (
                <button onClick={() => toggle(sec.key)} aria-expanded={expanded}
                  className={`flex w-full items-center justify-between rounded-lg px-2 pb-1 pt-3 text-[11px] font-black uppercase tracking-wider ${sec.key === current ? 'text-brand-orange' : 'text-white/40 hover:text-white/70'} ${slim ? 'md:pointer-events-none md:mx-2 md:mt-2 md:border-t md:border-white/10 md:p-0 md:text-[0px]' : ''}`}>
                  <span>{sec.label}</span>
                  <ChevronDown size={14} className={`transition-transform ${expanded ? '' : '-rotate-90'} ${slim ? 'md:hidden' : ''}`} />
                </button>
              )}
              {(flat || expanded) && sec.pages.map(pageLink)}
            </div>
          )
        })}
      </nav>
      <div className={`flex items-center gap-2 border-t border-white/10 p-3 ${slim ? 'md:flex-col' : ''}`}>
        {me && (
          <div className={`min-w-0 flex-1 ${slim ? 'md:hidden' : ''}`}>
            <div className="truncate text-sm font-bold">{me.user.name}</div>
            <div className="truncate text-xs text-white/50">{roleLabel(me.user)}</div>
          </div>
        )}
        {me && <button onClick={() => setChangingPin(true)} className="rounded-lg p-2 hover:bg-white/10" aria-label="Change my PIN" title="Change my PIN"><KeyRound size={18} /></button>}
        <button onClick={logout} className="rounded-lg p-2 hover:bg-white/10" aria-label="Log out" title="Log out"><LogOut size={18} /></button>
      </div>
    </aside>
  )

  return (
    <div className="flex h-[100dvh] overflow-hidden">
      {sidebar}
      {open && <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={() => setOpen(false)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center gap-2 border-b border-brand-muted bg-white px-3 py-2 md:px-4">
          <button onClick={() => setOpen(true)} className="rounded-lg p-2 hover:bg-brand-muted md:hidden" aria-label="Open menu"><Menu size={20} /></button>
          <button onClick={toggleSlim} className="hidden rounded-lg p-2 hover:bg-brand-muted md:block" aria-label="Shrink or widen the menu" title="Shrink or widen the menu"><PanelLeft size={20} /></button>
          <div className="min-w-0 truncate text-sm text-gray-500">
            {sections.find(s => s.key === current)?.label}
            {onHref && <> <span className="text-gray-300">/</span> <b className="text-brand-dark">{subPages.find(p => p.href === onHref)?.label}</b></>}
          </div>
          <div className="ml-auto flex items-center gap-1 sm:gap-3">
            {right}
            {watchesStock && (
              <Link href="/alerts" className="relative rounded-lg p-2 hover:bg-brand-muted" aria-label={`Low stock: ${lowCount}`} title="Low stock">
                <Bell size={18} />
                {lowCount > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-brand-orange px-1 text-center text-[11px] font-black leading-[18px] text-white">{lowCount}</span>}
              </Link>
            )}
          </div>
        </header>
        {me?.user.runsShift && !me.shift && router.pathname !== '/shift' && (
          <Link href="/shift" className="block shrink-0 bg-amber-100 px-4 py-2 text-center text-sm font-semibold text-amber-900">
            You're not on shift. Start your shift →
          </Link>
        )}
        <main className={`min-h-0 flex-1 ${fill ? '' : 'overflow-y-auto'}`}>{me ? children : <div className="p-8 text-center text-gray-400">Loading…</div>}</main>
      </div>
      {changingPin && <ChangePinModal onClose={() => setChangingPin(false)} />}
    </div>
  )
}

function ChangePinModal({ onClose }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const digits = setter => e => setter(e.target.value.replace(/\D/g, '').slice(0, 6))

  async function submit(e) {
    e.preventDefault()
    if (next !== confirmPin) return setError('The new PINs do not match.')
    setBusy(true)
    setError('')
    try {
      await api('auth/pin', { method: 'POST', body: { current_pin: current, new_pin: next } })
      setDone(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <Modal title="PIN changed" onClose={onClose}>
        <p className="mb-4 text-sm text-gray-600">Use your new PIN the next time you sign in.</p>
        <button className="btn-primary w-full" onClick={onClose}>Done</button>
      </Modal>
    )
  }

  return (
    <Modal title="Change my PIN" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <input className="input tracking-[0.4em]" type="password" inputMode="numeric" autoComplete="current-password"
          placeholder="Current PIN" value={current} onChange={digits(setCurrent)} autoFocus />
        <input className="input tracking-[0.4em]" type="password" inputMode="numeric" autoComplete="new-password"
          placeholder="New PIN (4–6 digits)" value={next} onChange={digits(setNext)} />
        <input className="input tracking-[0.4em]" type="password" inputMode="numeric" autoComplete="new-password"
          placeholder="Repeat new PIN" value={confirmPin} onChange={digits(setConfirmPin)} />
        <ErrorText>{error}</ErrorText>
        <button className="btn-primary w-full" disabled={busy || current.length < 4 || next.length < 4 || confirmPin.length < 4}>
          {busy ? 'Saving…' : 'Change PIN'}
        </button>
      </form>
    </Modal>
  )
}

export function Modal({ title, onClose, children, wide }) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className={`card max-h-[90dvh] w-full overflow-y-auto ${wide ? 'max-w-2xl' : 'max-w-md'}`} onClick={e => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-black">{title}</h2>
          {onClose && <button onClick={onClose} className="text-2xl leading-none text-gray-400 hover:text-black">×</button>}
        </div>
        {children}
      </div>
    </div>
  )
}

export function ErrorText({ children }) {
  return children ? <div className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{children}</div> : null
}

export function Stat({ label, value, tone, sub }) {
  return (
    <div className={`relative overflow-hidden rounded-2xl border border-brand-muted p-4 shadow-sm ${tone || 'bg-white'}`}>
      <div className="text-xs font-bold uppercase tracking-wide text-gray-500">{label}</div>
      <div className="mt-1 text-2xl font-black tracking-tight md:text-3xl">{value}</div>
      {sub && <div className="mt-0.5 text-xs font-semibold text-gray-500">{sub}</div>}
    </div>
  )
}

export const STATUS_STYLE = {
  preparing:        'bg-orange-100 text-orange-800',
  ready:            'bg-teal-100 text-teal-800',
  delivered:        'bg-green-100 text-green-800',
  pending_payment:  'bg-yellow-100 text-yellow-800',
  paid:             'bg-blue-100 text-blue-800',
  partially_served: 'bg-purple-100 text-purple-800',
  served:           'bg-green-100 text-green-800',
  voided:           'bg-red-100 text-red-700',
  failed:           'bg-gray-200 text-gray-600',
}

export function StatusBadge({ status }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_STYLE[status] || ''}`}>
      {status.replace('_', ' ')}
    </span>
  )
}
