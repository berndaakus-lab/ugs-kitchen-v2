import { rpc } from '@/lib/supabaseAdmin'
import { withAuth } from '@/lib/session'
import { broadcast } from '@/lib/broadcast'
import { sendPendingAlerts } from '@/lib/alerts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// POST { lines: [{stock_item_id, qty}], reason, type: 'good'|'spoilt' } — a branch sends stock back to
// the kitchen that supplies it. Managers only (same permission as waste and
// corrections). The kitchen confirms it like a delivery. A reason is required.
export default withAuth(async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ message: 'Method not allowed' })
  const { lines = [], reason, type } = req.body || {}
  const text = String(reason || '').trim()
  if (!text) return res.status(400).json({ message: 'Give a reason for the return.' })
  const clean = lines
    .filter(l => UUID.test(l.stock_item_id || '') && Number(l.qty) > 0)
    .map(l => ({ stock_item_id: l.stock_item_id, qty: Number(l.qty) }))
  if (!clean.length) return res.status(400).json({ message: 'Add at least one item with a quantity.' })

  const id = await rpc('inv_return_branch', { p_branch: req.user.branch_id, p_lines: clean, p_staff: req.user.sid, p_reason: text, p_type: type === 'spoilt' ? 'spoilt' : 'good' })
  await broadcast(req.user.branch_id, 'stock_changed', {})
  await sendPendingAlerts()
  return res.status(200).json({ id })
}, { perms: ['stock_adjust'], shift: true, branch: true })
