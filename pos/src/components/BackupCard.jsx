import { useCallback, useEffect, useState } from 'react'
import { DatabaseBackup, Download, Save } from 'lucide-react'
import { ErrorText } from '@/components/Layout'
import { api, dateTime } from '@/lib/client'

// Owner only (Start page). Files are fetched rather than linked, so a failure
// shows here instead of saving a broken file.
async function saveFile(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.message || 'Download failed.')
  const name = res.headers.get('Content-Disposition')?.match(/filename="(.+)"/)?.[1] || 'ugs-backup.json.gz'
  const href = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = href
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(href), 60000)
  return name
}

const size = n => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

export default function BackupCard() {
  const [saved, setSaved] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  const load = useCallback(() => api('backup/copies').then(setSaved).catch(err => setError(err.message)), [])
  useEffect(() => { load() }, [load])

  async function run(what, job) {
    setBusy(what); setError(''); setDone('')
    try {
      setDone(await job())
    } catch (err) {
      setError(err instanceof TypeError ? 'The download stopped part way. Try again.' : err.message)
    } finally {
      setBusy('')
    }
  }
  const download = url => run(url, async () => `Saved ${await saveFile(url)} to your downloads.`)
  const copyNow = () => run('now', async () => {
    try { await api('backup/copies', { method: 'POST' }) } finally { await load() }
    return 'Copy saved.'
  })

  const copies = saved?.copies || []
  const lastAuto = copies.find(c => c.kind === 'auto')
  const late = lastAuto && Date.now() - Date.parse(lastAuto.at) > 36 * 3600 * 1000
  const warning = !saved ? ''
    : !saved.keySet ? 'Daily copies are off: add BACKUP_KEY (16 characters or more) to the POS project, then redeploy.'
    : saved.failure ? `The last copy failed (${dateTime(saved.failure.at)}): ${saved.failure.error}`
    : late ? `No daily copy since ${dateTime(lastAuto.at)}.`
    : !lastAuto ? 'No daily copy yet. The first one is taken at 8 pm.'
    : ''

  return (
    <div className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-cream text-brand-orange"><DatabaseBackup size={22} /></span>
        <div className="min-w-0 flex-1 basis-60">
          <div className="text-lg font-black">Data backup</div>
          <div className="text-sm text-gray-600">A copy of all POS and website data is saved every day at 8 pm. Downloads hold customer phone numbers, so keep them somewhere private. Pictures are not included.</div>
        </div>
        <button type="button" className="btn-ghost flex items-center gap-2 px-4 py-2 text-sm" onClick={copyNow} disabled={!!busy || !saved?.keySet}>
          <Save size={16} /> {busy === 'now' ? 'Saving…' : 'Back up now'}
        </button>
        <button type="button" className="btn-ghost flex items-center gap-2 px-4 py-2 text-sm" onClick={() => download('/api/pos/backup')} disabled={!!busy}>
          <Download size={16} /> {busy === '/api/pos/backup' ? 'Preparing…' : 'Download backup'}
        </button>
      </div>
      {warning && <div className="rounded-xl bg-amber-100 p-3 text-sm font-bold text-amber-900">{warning}</div>}
      {done && <div className="text-sm font-bold text-green-700">{done}</div>}
      <ErrorText>{error}</ErrorText>
      {copies.length > 0 && (
        <div>
          <div className="text-sm font-black uppercase tracking-wide text-gray-500">Saved copies ({copies.length})</div>
          <ul className="max-h-64 overflow-y-auto">
            {copies.map(c => (
              <li key={c.name} className="flex items-center justify-between gap-2 border-t py-2 text-sm">
                <span>
                  <b>{dateTime(c.at)}</b>
                  <span className="text-gray-600"> · {c.kind === 'auto' ? 'Daily' : 'By hand'} · {size(c.size)}</span>
                </span>
                <button type="button" className="font-bold text-brand-orange disabled:opacity-50" onClick={() => download(`/api/pos/backup/copies?name=${c.name}`)} disabled={!!busy}>Download</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
