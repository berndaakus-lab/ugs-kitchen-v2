// Full data backup of the shared database (POS and website), server-only.
// Tables are read from Supabase's own schema list, so a new table is included
// without editing this file.

// Temporary login codes and device notification keys: not worth restoring.
const SKIP_TABLES = new Set(['web_login_codes', 'push_subscriptions'])
// Views: built from tables that are already in the backup.
const VIEWS = new Set(['sales_unified', 'inv_dish_cost'])
// PINs, passwords and one-time link tokens never leave the database.
const SECRET_COLUMN = /(^|_)(pin|pin_hash|password|password_hash|secret|token)$/i

const PAGE = 1000

// [{ name, columns, keys, omitted }] for every table to back up.
export async function listTables() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  const res = await fetch(`${url}/rest/v1/`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
  if (!res.ok) throw new Error(`Could not read the table list (${res.status}).`)
  const { definitions = {} } = await res.json()
  const tables = Object.entries(definitions)
    .filter(([name]) => !SKIP_TABLES.has(name) && !VIEWS.has(name))
    .map(([name, def]) => {
      const all = Object.entries(def.properties || {})
      const columns = all.map(([c]) => c).filter(c => !SECRET_COLUMN.test(c))
      const pk = all.filter(([, p]) => (p.description || '').includes('<pk/>')).map(([c]) => c)
      return { name, columns, keys: pk.length ? pk : columns, omitted: all.map(([c]) => c).filter(c => SECRET_COLUMN.test(c)) }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
  if (!tables.length) throw new Error('No tables found to back up.')
  return tables
}

// Every row, page by page in primary key order.
async function* tableRows(db, table) {
  for (let from = 0; ;) {
    let q = db.from(table.name).select(table.columns.join(','))
    for (const k of table.keys) q = q.order(k)
    const { data, error } = await q.range(from, from + PAGE - 1)
    if (error) throw new Error(`${table.name}: ${error.message}`)
    if (!data.length) return
    yield data
    from += data.length   // the project may cap a page below PAGE
  }
}

// The backup as pieces of one JSON document:
// { app, created_at, left_out, tables: { name: [rows] }, row_counts }
export async function* backupJson(db, tables) {
  const leftOut = {
    tables: [...SKIP_TABLES],
    columns: tables.flatMap(t => t.omitted.map(c => `${t.name}.${c}`)),
    files: 'Pictures in Supabase Storage are not included.',
  }
  yield `{"app":"ugs-kitchen","created_at":${JSON.stringify(new Date().toISOString())},"left_out":${JSON.stringify(leftOut)},"tables":{`
  const counts = {}
  for (const [i, table] of tables.entries()) {
    yield `${i ? ',' : ''}${JSON.stringify(table.name)}:[`
    let n = 0
    for await (const rows of tableRows(db, table)) {
      yield (n ? ',' : '') + rows.map(r => JSON.stringify(r)).join(',')
      n += rows.length
    }
    counts[table.name] = n
    yield ']'
  }
  yield `},"row_counts":${JSON.stringify(counts)}}`
}
