import { sendPendingAlerts, sendDailySummary } from '@/lib/alerts'
import { saveCopy } from '@/lib/backupStore'

export const config = { maxDuration: 60 }

// GET — run by Vercel Cron once a day (pos/vercel.json, 20:00 GMT = Ghana time):
// sends alerts not sent yet (e.g. from online orders) and the evening
// low-stock summary, then saves the day's backup copy. Vercel sends
// "Authorization: Bearer <CRON_SECRET>".
export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ message: 'Unauthorized' })
  // A failed SMS must not cost the day's backup.
  const sms = await (async () => ({ alerts: await sendPendingAlerts(), ...(await sendDailySummary()) }))()
    .catch(err => { console.error('[pos] daily alerts failed:', err.message); return { alerts: null } })
  const backup = await saveCopy('auto').catch(err => { console.error('[pos] daily backup failed:', err.message); return null })
  return res.status(200).json({ ...sms, backup })
}
