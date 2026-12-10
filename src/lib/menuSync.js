// Every branch has its own category and dish rows. These helpers apply one
// menu change to several branches, matching rows by name.

import { adminDb } from './adminDb'

const same = (a, b) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()
// Exact, case-insensitive match with ilike (so % and _ in names aren't wildcards).
const exact = s => s.trim().replace(/[\\%_]/g, '\\$&')

async function run(query) {
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data
}

// The branch's category called `name`, or a new one copied from `template`.
async function categoryIn(branchId, name, template, categories) {
  const found = categories.find(c => c.branch_id === branchId && same(c.name, name))
  if (found) return found.id
  const made = await run(adminDb.from('categories').insert({
    branch_id:   branchId,
    name:        template.name,
    description: template.description ?? null,
    image:       template.image ?? null,
    sort_order:  template.sort_order ?? 0,
  }).select('id, name, branch_id').single())
  categories.push(made)
  return made.id
}

const allCategories = () =>
  run(adminDb.from('categories').select('id, name, description, branch_id, image, sort_order'))

// Save a dish to every branch in `branchIds`.
//   payload  — the menu_items columns; branch_id/category_id are the "home" branch's
//   original — the row being edited (null when adding)
// Branches that already have the dish are updated (their own Available switch is
// kept); the others get it added.
export async function saveDishToBranches({ payload, original, branchIds }) {
  const categories = await allCategories()
  const chosen     = categories.find(c => c.id === payload.category_id) ?? null
  const before     = original ? categories.find(c => c.id === original.category_id) ?? null : chosen
  const home       = payload.branch_id

  // Home branch first: the row being edited, or the new one.
  if (original) await run(adminDb.from('menu_items').update(payload).eq('id', original.id))
  else          await run(adminDb.from('menu_items').insert(payload))

  const matchName = original?.name ?? payload.name   // find renamed dishes by their old name
  for (const branchId of branchIds.filter(id => id !== home)) {
    const categoryId = chosen ? await categoryIn(branchId, chosen.name, chosen, categories) : null
    const rows = await run(adminDb.from('menu_items')
      .select('id, category_id')
      .eq('branch_id', branchId)
      .ilike('name', exact(matchName)))
    // The same name can exist in two categories, so the category must match too.
    const matches = rows.filter(r => {
      const name = categories.find(c => c.id === r.category_id)?.name
      return same(name, before?.name) || same(name, chosen?.name)
    })
    const row = { ...payload, branch_id: branchId, category_id: categoryId }
    if (matches.length) {
      const { is_available, ...changes } = row
      for (const m of matches) await run(adminDb.from('menu_items').update(changes).eq('id', m.id))
    } else {
      await run(adminDb.from('menu_items').insert(row))
    }
  }
}

// Apply { name?, description?, image? } to a category and to the category of the
// same name in each of `branchIds` (created there if missing).
export async function saveCategoryToBranches({ category, changes, branchIds }) {
  const categories = await allCategories()
  const template   = { ...category, ...changes }
  const ids        = [category.id]
  for (const branchId of branchIds.filter(id => id !== category.branch_id)) {
    ids.push(await categoryIn(branchId, category.name, template, categories))
  }
  for (const id of ids) await run(adminDb.from('categories').update(changes).eq('id', id))
}
