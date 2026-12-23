import { useState } from 'react'
import { DatabaseBackup, Download } from 'lucide-react'
import { ErrorText } from '@/components/Layout'

// Owner only (Start page). Fetched rather than linked, so a failure shows here
// instead of saving a broken file.
export default function BackupCard() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  async function download() {
    setBusy(true); setError(''); setDone('')
    try {
      const res = await fetch('/api/pos/backup')
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.message || 'Backup failed.')
      const name = res.headers.get('Content-Disposition')?.match(/filename="(.+)"/)?.[1] || 'ugs-backup.json.gz'
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
      setDone(`Saved ${name} to your downloads.`)
    } catch (err) {
      setError(err instanceof TypeError ? 'The download stopped part way. Try again.' : err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card flex flex-wrap items-center gap-3 p-4">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-cream text-brand-orange"><DatabaseBackup size={22} /></span>
      <div className="min-w-0 flex-1 basis-60">
        <div className="text-lg font-black">Data backup</div>
        <div className="text-sm text-gray-600">All POS and website data in one file. It holds customer phone numbers, so keep it somewhere private. Pictures are not included.</div>
        {done && <div className="text-sm font-bold text-green-700">{done}</div>}
        <ErrorText>{error}</ErrorText>
      </div>
      <button type="button" className="btn-ghost flex items-center gap-2 px-4 py-2 text-sm" onClick={download} disabled={busy}>
        <Download size={16} /> {busy ? 'Preparing…' : 'Download backup'}
      </button>
    </div>
  )
}
