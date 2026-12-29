import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react'
import Layout, { ErrorText, Stat } from '@/components/Layout'
import ItemModal from '@/components/ItemModal'
import { api, ghs, useMe } from '@/lib/client'
import { PLACES, keptAt } from '@/lib/places'
import Loader from '@/components/Loader'

const ROLES = ['stock_setup', 'purchases', 'recipes']   // permissions that open this page
const KIND_COLOR = { raw: 'bg-green-100 text-green-800', prepared: 'bg-blue-100 text-blue-800', cooked: 'bg-orange-100 text-orange-800' }
const fmt = n => Number(Number(n || 0).toFixed(2))

// Every ingredient and food kept in stock: add, change, archive or restore.
export default function Items() {
  const [me] = useMe(ROLES)
  const [data, setData] = useState(null)
  const [editing, setEditing] = useState(null)   // {} = new
  const [kind, setKind] = useState('all')
  const [q, setQ] = useState('')
  const [archived, setArchived] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(() => api('items').then(setData).catch(e => setError(e.message)), [])
  useEffect(() => { if (me) load() }, [me, load])

  const shown = useMemo(() => (data?.items || []).filter(i =>
    (archived || i.is_active) && (kind === 'all' || i.category_id === kind) &&
    (!q.trim() || i.name.toLowerCase().includes(q.trim().toLowerCase()))), [data, kind, q, archived])
  const categories = (data?.categories || []).filter(c => c.is_active)
  const categoryName = i => data.categories.find(c => c.id === i.category_id)?.name || '—'
  const archivedCount = (data?.items || []).filter(i => !i.is_active).length

  async function remove(item) {
    if (!confirm(`Archive "${item.name}"? You can restore it any time.`)) return
    setError(''); setMsg('')
    try {
      await api('items', { method: 'POST', body: { action: 'delete', id: item.id } })
      setMsg(`"${item.name}" was archived. Use "Restore" below to bring it back.`)
      setArchived(true)
      load()
    } catch (err) { setError(err.message) }
  }

  async function restore(item) {
    setError(''); setMsg('')
    try {
      await api('items', { method: 'POST', body: { action: 'restore', id: item.id } })
      setMsg(`"${item.name}" is back in use.`)
      load()
    } catch (err) { setError(err.message) }
  }

  return (
    <Layout me={me}>
      <div className="mx-auto max-w-5xl space-y-5 p-4 md:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <div>
            <h1 className="page-title">Stock items</h1>
            <p className="text-sm text-gray-600">Everything you keep in stock: raw ingredients, prepared items and cooked food.</p>
          </div>
          {data?.can_add && <button className="btn-primary ml-auto px-3 py-2 text-sm" onClick={() => setEditing({})}><Plus size={16} /> New item</button>}
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link href="/manager/stock" className="btn-ghost px-3 py-1.5">What each dish uses →</Link>
          <Link href="/manager/recipes" className="btn-ghost px-3 py-1.5">Recipes →</Link>
          <Link href="/store" className="btn-ghost px-3 py-1.5">Warehouse & kitchens →</Link>
        </div>
        {data && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="All items" value={data.items.filter(i => i.is_active).length} tone="border-0 bg-gradient-to-br from-brand-dark to-[#3a2412] text-white [&_div]:text-white" />
            {categories.slice(0, 3).map(c => <Stat key={c.id} label={c.name} value={data.items.filter(i => i.is_active && i.category_id === c.id).length} />)}
          </div>
        )}
        {msg && <div className="rounded-xl bg-green-50 p-3 text-sm font-semibold text-green-800">{msg}</div>}
        <ErrorText>{error}</ErrorText>

        <div className="card space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input className="input py-2 pl-10" placeholder="Search items" value={q} onChange={e => setQ(e.target.value)} />
            </div>
            <div className="no-scrollbar flex gap-1 overflow-x-auto">
              {[['all', 'All'], ...categories.map(c => [c.id, c.name])].map(([k, l]) => (
                <button key={k} onClick={() => setKind(k)} className={`chip whitespace-nowrap py-1.5 ${kind === k ? 'bg-brand-dark text-white' : 'bg-brand-muted hover:bg-brand-muted/70'}`}>{l}</button>
              ))}
            </div>
            {archivedCount > 0 && (
              <label className="flex items-center gap-2 text-sm text-gray-600"><input type="checkbox" checked={archived} onChange={e => setArchived(e.target.checked)} /> Show archived ({archivedCount})</label>
            )}
          </div>

          {!data ? <Loader label="Loading stock items…" /> : (
            <div className="divide-y divide-brand-muted/70 text-sm">
              {shown.map(i => (
                <div key={i.id} className="-mx-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-2 py-3 hover:bg-brand-cream/60">
                  <div className="min-w-0 flex-1">
                    <b className="text-[15px]">{i.name}</b> <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${KIND_COLOR[i.kind]}`}>{categoryName(i)}</span>{!i.is_active && <span className="ml-1 text-xs font-bold text-red-600">archived</span>}
                    <div className="text-xs text-gray-500">
                      per {i.unit}
                      {i.batch_yield ? ` · ${i.batch_label || '1 batch'} = ${fmt(i.batch_yield)} ${i.unit}s` : ''}
                      {` · warn at ${fmt(i.low_level)}`}
                      {i.unit_cost !== undefined && ` · ${ghs(i.unit_cost)}/${i.unit}`}
                      {` · kept at: ${PLACES.filter(([k]) => keptAt(i, k)).map(([, l]) => l.split(' (')[0]).join(', ')}`}
                    </div>
                    <div className="text-xs text-gray-500">
                      In stock everywhere: {fmt(i.in_stock)} {i.unit}
                      {i.used_in_dishes > 0 && <> · <Link href={`/manager/stock?q=${encodeURIComponent(i.name)}`} className="font-semibold text-brand-brown">used by {i.used_in_dishes} dish{i.used_in_dishes === 1 ? '' : 'es'}</Link></>}
                      {i.used_in_recipes > 0 && <> · <Link href="/manager/recipes" className="font-semibold text-brand-brown">in {i.used_in_recipes} recipe{i.used_in_recipes === 1 ? '' : 's'}</Link></>}
                    </div>
                  </div>
                  {data.can_edit && (
                    <>
                      <button className="btn-ghost px-3 py-1.5 text-sm" onClick={() => setEditing(i)}><Pencil size={14} /> Change</button>
                      {!i.is_active && <button className="btn-primary px-3 py-1.5 text-sm" onClick={() => restore(i)}><RotateCcw size={14} /> Restore</button>}
                      {i.is_active && <button className="rounded-lg p-2 text-red-600 hover:bg-red-50" onClick={() => remove(i)} aria-label={`Archive ${i.name}`} title="Archive"><Trash2 size={16} /></button>}
                    </>
                  )}
                </div>
              ))}
              {!shown.length && <div className="py-6 text-center text-gray-400">No items here yet.{data.can_add && ' Use "New item" to add one.'}</div>}
            </div>
          )}
        </div>
      </div>
      {editing && data && (
        <ItemModal item={editing.id ? editing : { category_id: categories.find(c => c.id === kind)?.id }} units={data.units} showCost={data.show_cost} defaultKind={categories.find(c => c.id === kind)?.kind || 'raw'}
          onClose={() => { setEditing(null); load() }}
          onSaved={it => { setEditing(null); setMsg(`"${it.name}" saved.`); load() }} />
      )}
    </Layout>
  )
}
