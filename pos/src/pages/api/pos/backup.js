import { Readable } from 'stream'
import { pipeline } from 'stream/promises'
import { createGzip } from 'zlib'
import { withAuth } from '@/lib/session'
import { db } from '@/lib/supabaseAdmin'
import { backupJson, listTables } from '@/lib/backup'

// Streamed, so the size limit for ordinary API replies does not apply.
export const config = { api: { responseLimit: false }, maxDuration: 60 }

// GET — the owner downloads all POS and website data as one .json.gz file.
export default withAuth(async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ message: 'Method not allowed.' })
  if (!req.user.isAdmin) return res.status(403).json({ message: 'Only the owner can download a backup.' })

  const tables = await listTables()
  await db.from('pos_audit_log').insert({ actor_id: req.user.sid, action: 'backup_download' })

  res.setHeader('Content-Type', 'application/gzip')
  res.setHeader('Content-Disposition', `attachment; filename="ugs-backup-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.json.gz"`)
  res.setHeader('Cache-Control', 'no-store')
  try {
    await pipeline(Readable.from(backupJson(db, tables)), createGzip(), res)
  } catch (err) {
    // The download has started, so the pipeline cuts it off: the browser reports
    // a failed download instead of saving half a backup.
    console.error('[pos] backup failed:', err.message)
  }
})
