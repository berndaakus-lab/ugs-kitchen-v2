import { useEffect, useState } from 'react'
import { Modal, ErrorText } from '@/components/Layout'
import { api } from '@/lib/client'
import { Plus, X } from 'lucide-react'
import { PLACES } from '@/lib/places'

const KINDS = [['raw', 'bought in, e.g. rice, oil, raw chicken'], ['prepared', 'made at the central kitchen'], ['cooked', 'ready food that branches sell']]
// Where a new item is kept until someone ticks otherwise.
const DEFAULT_PLACES = { raw: ['warehouse', 'central', 'satellite'], prepared: ['warehouse', 'central', 'satellite'], cooked: ['satellite', 'branch'] }
export const ALL_UNITS = ['plate', 'piece', 'pack', 'portion', 'scoop', 'can', 'kg', 'litre', 'bottle', 'bag', 'crate', 'tin', 'cylinder']

// One form to add or change a stock item, used on Stock items, Dish
// ingredients and the warehouse / kitchen screen (so nobody has to leave the
// page they're on to add a missing item). onSaved gets the saved item.
export default function ItemModal({ item = {}, units = ALL_UNITS, showCost, defaultKind = 'cooked', onClose, onSaved }) {
  const [f, setF] = useState({
    unit: defaultKind === 'raw' ? 'kg' : 'plate', low_level: 5, is_active: true, kind: defaultKind,
    places: DEFAULT_PLACES[item.kind || defaultKind],
    ...item, unit_cost: item.unit_cost ?? '', batch_yield: item.batch_yield ?? '', batch_label: item.batch_label ?? '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = patch => setF(v => ({ ...v, ...patch }))
  const [categories, setCategories] = useState([])
  const [canManage, setCanManage] = useState(false)
  const [newCat, setNewCat] = useState(null)   // {name, kind} while adding one
  const [placesTouched, setPlacesTouched] = useState(!!item.id)

  // Choosing a category also sets the usual places for a new item.
  const pick = c => set({ category_id: c.id, kind: c.kind, ...(placesTouched ? {} : { places: DEFAULT_PLACES[c.kind] }) })

  useEffect(() => {
    api('items').then(r => {
      setCategories(r.categories)
      setCanManage(r.can_edit)
      setF(v => (v.category_id ? v : { ...v, category_id: r.categories.find(c => c.is_active && c.kind === v.kind)?.id }))
    }).catch(e => setError(e.message))
  }, [])

  async function addCategory() {
    setBusy(true); setError('')
    try {
      const { category } = await api('items', { method: 'POST', body: { action: 'category_add', ...newCat } })
      setCategories(cs => [...cs.filter(c => c.id !== category.id), category])
      pick(category)
      setNewCat(null)
    } catch (err) { setError(err.message) }
    setBusy(false)
  }

  async function deleteCategory(cat) {
    if (!confirm(`Delete the category "${cat.name}"?`)) return
    setBusy(true); setError('')
    try {
      await api('items', { method: 'POST', body: { action: 'category_delete', id: cat.id } })
      const rest = categories.map(c => (c.id === cat.id ? { ...c, is_active: false } : c))
      setCategories(rest)
      if (f.category_id === cat.id) pick(rest.find(c => c.is_active))
    } catch (err) { setError(err.message) }
    setBusy(false)
  }

  const togglePlace = key => {
    setPlacesTouched(true)
    set({ places: f.places.includes(key) ? f.places.filter(p => p !== key) : [...f.places, key] })
  }

  async function save(e) {
    e.preventDefault()
    e.stopPropagation()
    if (newCat) return addCategory()
    setBusy(true); setError('')
    try {
      const { item: saved } = await api('items', { method: 'POST', body: { action: 'save', item: f } })
      onSaved(saved)
    } catch (err) {
      setError(err.message); setBusy(false)
    }
  }

  return (
    <Modal title={item.id ? `Change ${item.name}` : 'New stock item'} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <label className="block text-sm font-semibold">Name
          <input className="input mt-1 py-2" placeholder="e.g. Raw chicken, Jollof rice" value={f.name || ''} onChange={e => set({ name: e.target.value })} autoFocus />
        </label>
        <div>
          <div className="mb-1 text-sm font-semibold">Category</div>
          <div className="flex flex-wrap gap-2">
            {categories.filter(c => c.is_active || c.id === f.category_id).map(c => (
              <span key={c.id} className={`flex items-center rounded-xl border text-sm ${f.category_id === c.id ? 'border-brand-dark bg-brand-dark text-white' : 'border-brand-muted'}`}>
                <button type="button" className="px-3 py-1.5 font-bold" onClick={() => pick(c)}>{c.name}</button>
                {canManage && c.is_active && (
                  <button type="button" className="py-1.5 pr-2 opacity-60 hover:opacity-100" disabled={busy} onClick={() => deleteCategory(c)} aria-label={`Delete category ${c.name}`} title="Delete category"><X size={14} /></button>
                )}
              </span>
            ))}
            {canManage && !newCat && (
              <button type="button" className="rounded-xl border border-dashed border-brand-muted px-3 py-1.5 text-sm font-semibold text-brand-brown" onClick={() => setNewCat({ name: '', kind: 'raw' })}>
                <Plus size={14} className="inline" /> New category
              </button>
            )}
          </div>
          {newCat && (
            <div className="mt-2 space-y-2 rounded-xl border border-gray-200 p-3">
              <input className="input py-2" placeholder="Name, e.g. Drinks" autoFocus value={newCat.name} onChange={e => setNewCat(n => ({ ...n, name: e.target.value }))} />
              <select className="input py-2" value={newCat.kind} onChange={e => setNewCat(n => ({ ...n, kind: e.target.value }))}>
                {KINDS.map(([k, hint]) => <option key={k} value={k}>Items are {hint}</option>)}
              </select>
              <div className="flex gap-2">
                <button type="button" className="btn-ghost flex-1 py-2" onClick={() => setNewCat(null)}>Cancel</button>
                <button type="button" className="btn-primary flex-1 py-2" disabled={busy || !newCat.name.trim()} onClick={addCategory}>Add category</button>
              </div>
            </div>
          )}
        </div>
        <div>
          <div className="mb-1 text-sm font-semibold">Where is it kept?</div>
          <div className="grid gap-1 sm:grid-cols-2">
            {PLACES.map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={f.places.includes(key)} onChange={() => togglePlace(key)} /> {label}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-gray-500">It only shows at these places. Stock moves warehouse → kitchen → branch, so tick every stop on the way.</p>
        </div>
        <label className="block text-sm font-semibold">Counted in
          <select className="input mt-1 py-2" value={f.unit} onChange={e => set({ unit: e.target.value })}>
            {units.map(u => <option key={u} value={u}>{u}s</option>)}
          </select>
        </label>
        <div>
          <div className="text-sm font-semibold">Bag / batch size <span className="font-normal text-gray-500">(optional)</span></div>
          <div className="mt-1 flex gap-2">
            <input className="input py-2" placeholder="e.g. 5 kg bag of rice" value={f.batch_label} onChange={e => set({ batch_label: e.target.value })} />
            <input className="input w-28 py-2" type="number" min="0" step="any" placeholder={`${f.unit}s`} value={f.batch_yield} onChange={e => set({ batch_yield: e.target.value })} />
          </div>
        </div>
        {showCost && (
          <label className="block text-sm font-semibold">Cost per {f.unit} (GH₵) <span className="font-normal text-gray-500">— purchases and recipes keep it up to date</span>
            <input className="input mt-1 py-2" type="number" min="0" step="any" inputMode="decimal" value={f.unit_cost} onChange={e => set({ unit_cost: e.target.value })} />
          </label>
        )}
        <label className="block text-sm font-semibold">Warn when at or below
          <input className="input mt-1 py-2" type="number" min="0" step="any" value={f.low_level} onChange={e => set({ low_level: e.target.value })} />
        </label>
        {item.id && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.is_active} onChange={e => set({ is_active: e.target.checked })} /> In use (untick to archive)
          </label>
        )}
        <ErrorText>{error}</ErrorText>
        <button className="btn-primary w-full" disabled={busy || !!newCat || !f.places.length || !String(f.name || '').trim()}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Modal>
  )
}
