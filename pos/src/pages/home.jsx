import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, BookOpen, ChevronRight, Clock, PackageCheck } from 'lucide-react'
import Layout, { PAGE_ICON } from '@/components/Layout'
import BackupCard from '@/components/BackupCard'
import { api, can, sectionsFor, useMe } from '@/lib/client'

// Start page: everything this person can do, as big buttons grouped like the
// menu, with today's to-dos (start shift, deliveries to confirm, low stock) on top.
export default function Home() {
  const [me] = useMe()
  const [todo, setTodo] = useState({ low: 0, branchIncoming: 0, storeIncoming: 0 })
  const u = me?.user

  useEffect(() => {
    if (!u) return
    const jobs = []
    if (can(u, 'stock_send', 'stock_receive', 'stock_count', 'production', 'purchases', 'activity', 'reports')) {
      jobs.push(api('alerts').then(r => ({ low: r.alerts.length })).catch(() => ({})))
    }
    if (can(u, 'stock_receive') && (u.scopeAll || (u.scopes || []).includes('branch'))) {
      jobs.push(api('stock/incoming').then(r => ({ branchIncoming: (r.pending || []).length })).catch(() => ({})))
    }
    if (can(u, 'stock_receive') && u.storeRole) {
      jobs.push(api('store').then(r => ({ storeIncoming: (r.incoming || []).filter(d => d.status === 'sent').length })).catch(() => ({})))
    }
    Promise.all(jobs).then(parts => setTodo(Object.assign({ low: 0, branchIncoming: 0, storeIncoming: 0 }, ...parts)))
  }, [u])

  // the Home section shows its other pages (My shift) as "You"
  const sections = sectionsFor(u).map(s => (s.key === 'home' ? { ...s, label: 'You', pages: s.pages.filter(p => p.href !== '/home') } : s)).filter(s => s.pages.length)
  const todos = [
    u?.runsShift && !me.shift && { href: '/shift', icon: Clock, text: 'Start your shift', tone: 'bg-amber-100 text-amber-900' },
    todo.branchIncoming > 0 && { href: '/stock', icon: PackageCheck, text: `Confirm ${todo.branchIncoming} deliver${todo.branchIncoming === 1 ? 'y' : 'ies'} at the branch`, tone: 'bg-blue-100 text-blue-900' },
    todo.storeIncoming > 0 && { href: '/store?tab=incoming', icon: PackageCheck, text: `Confirm ${todo.storeIncoming} deliver${todo.storeIncoming === 1 ? 'y' : 'ies'} at your kitchen / warehouse`, tone: 'bg-blue-100 text-blue-900' },
    todo.low > 0 && { href: '/alerts', icon: AlertTriangle, text: `${todo.low} item${todo.low === 1 ? ' is' : 's are'} running low`, tone: 'bg-red-100 text-red-800' },
  ].filter(Boolean)

  return (
    <Layout me={me}>
      <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
        <div>
          <h1 className="page-title">Hello{u?.name ? `, ${u.name.split(' ')[0]}` : ''}</h1>
          <p className="text-sm text-gray-600">Tap what you want to do. The same pages are in the menu on the left.</p>
        </div>

        {todos.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {todos.map(t => (
              <Link key={t.href + t.text} href={t.href} className={`flex items-center gap-3 rounded-2xl p-4 text-base font-bold ${t.tone}`}>
                <t.icon size={22} /> <span className="flex-1">{t.text}</span> <ChevronRight size={20} />
              </Link>
            ))}
          </div>
        )}

        {sections.map(sec => (
          <section key={sec.key} className="space-y-2">
            <h2 className="text-sm font-black uppercase tracking-wide text-gray-500">{sec.label}</h2>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {sec.pages.map(pg => (
                <Link key={pg.href} href={pg.href} className="card group flex items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:border-brand-orange hover:shadow-md">
                  {(() => { const Icon = PAGE_ICON[pg.href]; return Icon ? <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-cream text-brand-orange"><Icon size={22} /></span> : null })()}
                  <div className="min-w-0 flex-1">
                    <div className="text-lg font-black">{pg.label}</div>
                    <div className="text-sm text-gray-600">{pg.desc}</div>
                  </div>
                  <ChevronRight size={20} className="shrink-0 text-gray-400" />
                </Link>
              ))}
            </div>
          </section>
        ))}

        {u?.isAdmin && (
          <section className="space-y-2">
            <h2 className="text-sm font-black uppercase tracking-wide text-gray-500">Owner</h2>
            <BackupCard />
          </section>
        )}

        <section className="space-y-2">
          <h2 className="text-sm font-black uppercase tracking-wide text-gray-500">Help</h2>
          <a href="/training-guide.html" target="_blank" rel="noreferrer" className="card group flex items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:border-brand-orange hover:shadow-md sm:max-w-md">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-cream text-brand-orange"><BookOpen size={22} /></span>
            <div className="min-w-0 flex-1">
              <div className="text-lg font-black">Training guide</div>
              <div className="text-sm text-gray-600">How every part of the POS works, step by step</div>
            </div>
            <ChevronRight size={20} className="shrink-0 text-gray-400" />
          </a>
        </section>
      </div>
    </Layout>
  )
}
