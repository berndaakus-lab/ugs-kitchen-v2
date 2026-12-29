import { db } from '@/lib/supabaseAdmin'
import { withAuth, can } from '@/lib/session'
import { UNITS, ITEM_KINDS, duplicateName } from '@/lib/stock'
import { PLACES } from '@/lib/places'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const count = (rows, key) => (rows || []).reduce((m, r) => { m[r[key]] = (m[r[key]] || 0) + 1; return m }, {})

// An item added without a category belongs to the built-in one for its kind.
const categoryOf = (item, categories) => item.category_id || categories.find(c => c.builtin && c.kind === item.kind)?.id || null

// Stock items and their categories: add, change, archive or restore.
// GET → items with where each is used, units, types and categories
// POST { action: 'save', item: {id?, name, kind, unit, batch_label, batch_yield, low_level, unit_cost?, is_active,
//        category_id?, places?} }
//      New: Stock items / Purchases / Recipes people (so the warehouse can add
//      an item while buying). Change: Stock items people only.
// POST { action: 'delete', id }   Stock items people only. Archives the item:
//      nothing is ever deleted for good, so past records keep their name.
// POST { action: 'restore', id }  Stock items people only. Archived → in use.
// POST { action: 'category_add', name, kind } / { action: 'category_delete', id }
//      Stock items people only. A removed category is archived; it must have no
//      items in use.
export default withAuth(async (req, res) => {
  const u = req.user
  const showCost = can(u, 'food_cost', 'purchases')

  if (req.method === 'GET') {
    const [items, links, recipeOut, recipeIn, balances, categories] = await Promise.all([
      db.from('inv_stock_items').select('*').order('name'),
      db.from('inv_menu_usage').select('stock_item_id'),
      db.from('inv_recipes').select('output_item'),
      db.from('inv_recipe_lines').select('input_item'),
      db.from('inv_balances').select('stock_item_id, on_hand'),
      db.from('inv_categories').select('*').order('sort').order('name'),
    ])
    for (const r of [items, links, recipeOut, recipeIn, balances, categories]) if (r.error) throw r.error
    const dishes = count(links.data, 'stock_item_id')
    const recipes = count([...recipeOut.data.map(r => ({ id: r.output_item })), ...recipeIn.data.map(r => ({ id: r.input_item }))], 'id')
    const held = {}
    for (const b of balances.data) held[b.stock_item_id] = (held[b.stock_item_id] || 0) + Number(b.on_hand)
    return res.status(200).json({
      units: UNITS,
      kinds: ITEM_KINDS,
      categories: categories.data,
      show_cost: showCost,
      can_edit: can(u, 'stock_setup'),
      can_add: can(u, 'stock_setup', 'purchases', 'recipes'),
      items: items.data.map(({ unit_cost, ...i }) => ({
        ...i,
        category_id: categoryOf(i, categories.data),
        ...(showCost ? { unit_cost: Number(unit_cost) } : {}),
        used_in_dishes: dishes[i.id] || 0,
        used_in_recipes: recipes[i.id] || 0,
        in_stock: Math.round((held[i.id] || 0) * 100) / 100,
      })),
    })
  }

  if (req.method !== 'POST') return res.status(405).json({ message: 'Method not allowed' })
  const { action } = req.body || {}

  if (action === 'save') {
    const it = req.body.item || {}
    const isNew = !UUID.test(it.id || '')
    if (isNew ? !can(u, 'stock_setup', 'purchases', 'recipes') : !can(u, 'stock_setup')) {
      return res.status(403).json({ message: 'Ask a manager to change stock items.' })
    }
    const name = String(it.name || '').trim().slice(0, 60)
    if (!name) return res.status(400).json({ message: 'Give the item a name.' })
    if (!UNITS.includes(it.unit)) return res.status(400).json({ message: 'Choose what it is counted in.' })
    const batchYield = it.batch_yield === '' || it.batch_yield == null ? null : Number(it.batch_yield)
    if (batchYield !== null && !(batchYield > 0)) return res.status(400).json({ message: 'Bag / batch size must be more than 0.' })
    const row = {
      name, unit: it.unit,
      kind: ITEM_KINDS.includes(it.kind) ? it.kind : 'cooked',
      batch_label: String(it.batch_label || '').trim() || null,
      batch_yield: batchYield,
      low_level: Math.max(0, Number(it.low_level ?? 5) || 0),
      is_active: it.is_active !== false,
    }
    if (UUID.test(it.category_id || '')) {
      const { data: cat } = await db.from('inv_categories').select('id, kind').eq('id', it.category_id).maybeSingle()
      if (!cat) return res.status(400).json({ message: 'Choose a category.' })
      row.category_id = cat.id
      row.kind = cat.kind
    }
    if (Array.isArray(it.places)) {
      row.places = PLACES.map(([k]) => k).filter(k => it.places.includes(k))
      if (!row.places.length) return res.status(400).json({ message: 'Choose at least one place the item is kept.' })
      if (!isNew && !row.places.includes('branch')) {
        const { count: dishes, error } = await db.from('inv_menu_usage').select('menu_item_id', { count: 'exact', head: true }).eq('stock_item_id', it.id)
        if (error) throw error
        if (dishes) return res.status(409).json({ message: `Dishes use "${name}", so branches must keep it. Unlink it from them first (Dish ingredients).` })
      }
    }
    if (it.unit_cost !== undefined && it.unit_cost !== '' && showCost) {
      const c = Number(it.unit_cost)
      if (!(c >= 0)) return res.status(400).json({ message: 'Cost must be 0 or more.' })
      row.unit_cost = c
    }
    const q = isNew
      ? db.from('inv_stock_items').insert(row).select().single()
      : db.from('inv_stock_items').update(row).eq('id', it.id).select().single()
    const { data, error } = await q
    if (error?.code === '23505') return res.status(409).json({ message: await duplicateName(name) })
    if (error) throw error
    await db.from('pos_audit_log').insert({ actor_id: u.sid, action: isNew ? 'item_add' : 'item_update', meta: { id: data.id, name } })
    const { unit_cost, ...pub } = data
    return res.status(200).json({ item: showCost ? { ...pub, unit_cost: Number(unit_cost) } : pub })
  }

  if (action === 'restore') {
    if (!can(u, 'stock_setup')) return res.status(403).json({ message: 'Ask a manager to change stock items.' })
    const id = req.body.id
    if (!UUID.test(id || '')) return res.status(400).json({ message: 'Item not found.' })
    const { data: item, error } = await db.from('inv_stock_items').update({ is_active: true }).eq('id', id).select('id, name').maybeSingle()
    if (error) throw error
    if (!item) return res.status(404).json({ message: 'Item not found.' })
    await db.from('pos_audit_log').insert({ actor_id: u.sid, action: 'item_restore', meta: { id, name: item.name } })
    return res.status(200).json({ ok: true })
  }

  if (action === 'category_add' || action === 'category_delete') {
    if (!can(u, 'stock_setup')) return res.status(403).json({ message: 'Ask a manager to change categories.' })

    if (action === 'category_add') {
      const name = String(req.body.name || '').trim().slice(0, 40)
      if (!name) return res.status(400).json({ message: 'Give the category a name.' })
      if (!ITEM_KINDS.includes(req.body.kind)) return res.status(400).json({ message: 'Choose what kind it is.' })
      const { data: all, error: e1 } = await db.from('inv_categories').select('*')
      if (e1) throw e1
      const old = all.find(c => c.name.toLowerCase() === name.toLowerCase())
      if (old?.is_active) return res.status(409).json({ message: `There is already a category called "${old.name}".` })
      // A name removed earlier comes back as it was, with its archived items.
      const q = old
        ? db.from('inv_categories').update({ is_active: true }).eq('id', old.id).select().single()
        : db.from('inv_categories').insert({ name, kind: req.body.kind }).select().single()
      const { data, error } = await q
      if (error) throw error
      await db.from('pos_audit_log').insert({ actor_id: u.sid, action: 'category_add', meta: { id: data.id, name: data.name } })
      return res.status(200).json({ category: data })
    }

    const id = req.body.id
    if (!UUID.test(id || '')) return res.status(400).json({ message: 'Category not found.' })
    const [categories, items] = await Promise.all([
      db.from('inv_categories').select('*'),
      db.from('inv_stock_items').select('category_id, kind').eq('is_active', true),
    ])
    if (categories.error || items.error) throw categories.error || items.error
    const cat = categories.data.find(c => c.id === id)
    if (!cat) return res.status(404).json({ message: 'Category not found.' })
    const inUse = items.data.filter(i => categoryOf(i, categories.data) === id).length
    if (inUse) return res.status(409).json({ message: `${inUse} item${inUse === 1 ? ' is' : 's are'} in "${cat.name}". Move ${inUse === 1 ? 'it' : 'them'} to another category first.` })
    if (categories.data.filter(c => c.is_active).length <= 1) return res.status(409).json({ message: 'Keep at least one category.' })
    const { error } = await db.from('inv_categories').update({ is_active: false }).eq('id', id)
    if (error) throw error
    await db.from('pos_audit_log').insert({ actor_id: u.sid, action: 'category_delete', meta: { id, name: cat.name } })
    return res.status(200).json({ ok: true })
  }

  if (action === 'delete') {
    if (!can(u, 'stock_setup')) return res.status(403).json({ message: 'Ask a manager to remove stock items.' })
    const id = req.body.id
    if (!UUID.test(id || '')) return res.status(400).json({ message: 'Item not found.' })
    const { data: item, error } = await db.from('inv_stock_items').update({ is_active: false }).eq('id', id).select('id, name').maybeSingle()
    if (error) throw error
    if (!item) return res.status(404).json({ message: 'Item not found.' })
    await db.from('pos_audit_log').insert({ actor_id: u.sid, action: 'item_archive', meta: { id, name: item.name } })
    return res.status(200).json({ removed: 'archived' })
  }

  return res.status(400).json({ message: 'Unknown action.' })
}, { perms: ['stock_setup', 'purchases', 'recipes'] })
