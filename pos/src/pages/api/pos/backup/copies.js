import { Readable } from 'stream'
import { pipeline } from 'stream/promises'
import { withAuth } from '@/lib/session'
import { db } from '@/lib/supabaseAdmin'
import { keySet, lastFailure, listCopies, readCopy, saveCopy } from '@/lib/backupStore'

export const config = { api: { responseLimit: false }, maxDuration: 60 }

// Owner only.
// GET            — the saved copies
// GET ?name=…    — download one, as .json.gz
// POST           — take a copy now
export default withAuth(async (req, res) => {
  if (!req.user.isAdmin) return res.status(403).json({ message: 'Only the owner can see backups.' })
  res.setHeader('Cache-Control', 'no-store')

  if (req.method === 'POST') {
    await saveCopy('manual', req.user.sid)
    return res.status(200).json({ ok: true })
  }
  if (req.method !== 'GET') return res.status(405).json({ message: 'Method not allowed.' })

  if (req.query.name) {
    const name = String(req.query.name)
    const gz = await readCopy(name)
    await db.from('pos_audit_log').insert({ actor_id: req.user.sid, action: 'backup_download', meta: { name } })
    res.setHeader('Content-Type', 'application/gzip')
    res.setHeader('Content-Disposition', `attachment; filename="ugs-backup-${name.replace('.bak', '.json.gz')}"`)
    return pipeline(Readable.from([gz]), res)
  }
  return res.status(200).json({ copies: await listCopies(), keySet: keySet(), failure: await lastFailure() })
})
