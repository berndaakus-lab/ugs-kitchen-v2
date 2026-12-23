// Saved backup copies (server-only): one is taken every day, encrypted, and
// kept in a private Supabase Storage folder that only the service role reads.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto'
import { gunzipSync, gzipSync } from 'zlib'
import { db } from './supabaseAdmin'
import { backupJson, listTables } from './backup'

const BUCKET = 'backups'
const MAGIC = Buffer.from('UGB1')
const DAY = 86_400_000
// 2026-12-22_20-00-05-123_auto.bak
export const COPY_NAME = /^(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2})-(\d{2})-(\d{3})_(auto|manual)\.bak$/

export const keySet = () => (process.env.BACKUP_KEY?.length ?? 0) >= 16

function key() {
  if (!keySet()) throw new Error('Set BACKUP_KEY (16 characters or more) in the POS project, then redeploy.')
  return scryptSync(process.env.BACKUP_KEY, 'ugs-backup-v1', 32)
}

// "UGB1" + 12-byte IV + 16-byte tag + ciphertext
function seal(plain) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  const body = Buffer.concat([cipher.update(plain), cipher.final()])
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body])
}

function unseal(file) {
  if (!file.subarray(0, 4).equals(MAGIC)) throw new Error('That is not a backup file.')
  const decipher = createDecipheriv('aes-256-gcm', key(), file.subarray(4, 16))
  decipher.setAuthTag(file.subarray(16, 32))
  try {
    return Buffer.concat([decipher.update(file.subarray(32)), decipher.final()])
  } catch {
    throw new Error('Could not open this copy: BACKUP_KEY has changed since it was saved, or the file is damaged.')
  }
}

// Newest first. The time and kind are in the file name.
export async function listCopies() {
  const { data, error } = await db.storage.from(BUCKET).list('', { limit: 1000, sortBy: { column: 'name', order: 'desc' } })
  if (error) throw new Error(`Could not list the saved copies: ${error.message}`)
  return (data || []).flatMap(f => {
    const m = f.name.match(COPY_NAME)
    return m ? [{ name: f.name, kind: m[6], at: `${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`, size: f.metadata?.size || 0 }] : []
  }).sort((a, b) => b.at.localeCompare(a.at))
}

// Everything is kept for 30 days, then the first automatic copy of each month
// for a year. The newest copy is never thrown away.
export function toDelete(copies, now = Date.now()) {
  const oldest = [...copies].sort((a, b) => a.at.localeCompare(b.at))
  const newest = oldest.at(-1)
  const months = new Set()
  return oldest.filter(c => {
    const age = now - Date.parse(c.at)
    const month = c.at.slice(0, 7)
    const monthly = c.kind === 'auto' && !months.has(month)
    if (monthly) months.add(month)
    return c !== newest && age > 30 * DAY && !(monthly && age <= 366 * DAY)
  })
}

async function upload(name, file) {
  const put = () => db.storage.from(BUCKET).upload(name, file, { contentType: 'application/octet-stream' })
  let { error } = await put()
  if (error && /bucket not found/i.test(error.message)) {
    const made = await db.storage.createBucket(BUCKET, { public: false })
    if (made.error && !/already exists/i.test(made.error.message)) throw new Error(made.error.message)
    ;({ error } = await put())
  }
  if (error) throw new Error(`Could not save the copy: ${error.message}`)
}

// Take a copy now, then remove the old ones. A failure is written to the audit
// log so the owner screen can show it.
export async function saveCopy(kind, actorId = null) {
  try {
    key()   // fail before reading every table
    const parts = []
    for await (const part of backupJson(db, await listTables())) parts.push(part)
    const name = `${new Date().toISOString().replace('T', '_').replace(/[:.]/g, '-').replace('Z', '')}_${kind}.bak`
    await upload(name, seal(gzipSync(parts.join(''))))
    await db.from('pos_audit_log').insert({ actor_id: actorId, action: 'backup_saved', meta: { name, kind } })
    try {
      const old = toDelete(await listCopies()).map(c => c.name)
      if (old.length) await db.storage.from(BUCKET).remove(old)
    } catch (err) {
      console.error('[pos] could not remove old backups:', err.message)
    }
    return name
  } catch (err) {
    await db.from('pos_audit_log').insert({ actor_id: actorId, action: 'backup_failed', meta: { kind, error: String(err.message).slice(0, 300) } })
    throw err
  }
}

// The reason the latest attempt failed, or null if it worked.
export async function lastFailure() {
  const { data } = await db.from('pos_audit_log').select('action, meta, at')
    .in('action', ['backup_saved', 'backup_failed']).order('at', { ascending: false }).limit(1)
  const last = data?.[0]
  return last?.action === 'backup_failed' ? { at: last.at, error: last.meta?.error } : null
}

// The saved copy as ordinary gzipped JSON.
export async function readCopy(name) {
  if (!COPY_NAME.test(name)) throw new Error('No such copy.')
  const { data, error } = await db.storage.from(BUCKET).download(name)
  if (error) throw new Error('No such copy.')
  const gz = unseal(Buffer.from(await data.arrayBuffer()))
  gunzipSync(gz)   // refuse a damaged file rather than hand it over
  return gz
}
