import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { PackageCheck, Search, Settings } from 'lucide-react'
import Layout, { ErrorText, Modal, Stat } from '@/components/Layout'
import { api, can, dateTime, time, useBranchEvents, useMe } from '@/lib/client'
import Loader from '@/components/Loader'

const ROLES = ['stock_receive', 'stock_count', 'stock_adjust', 'stock_setup', 'activity']   // permissions that open this page
const fmt = n => (Number.isInteger(Number(n)) ? Number(n) : Number(n).toFixed(1))
const BADGE = {
  out: 'bg-red-100 text-red-700',
  low: 'bg-amber-100 text-amber-800',
  ok:  'bg-green-100 text-green-800',
}
const BADGE_LABEL = { out: 'Out', low: 'Low', ok: 'OK' }

// Branch stock: confirm deliveries from the kitchen, see what's left, and do
// the closing count (leftovers carry over to the next day).
export default function Stock() {
  const [me] = useMe(ROLES)
  const [items, setItems] = useState(null)
  const [incoming, setIncoming] = useState({ pending: [], recent: [] })
  const [receiving, setReceiving] = useState(null)
  const [counting, setCounting] = useState(false)
  const [adjusting, setAdjusting] = useState(null)
  const [history, setHistory] = useState(false)
  const [returning, setReturning] = useState(false)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')           // display-only filters for the table
  const [show, setShow] = useState('all')
  const u = me?.user
  const may = { setup: can(u, 'stock_setup'), adjust: can(u, 'stock_adjust'), history: can(u, 'activity'), receive: can(u, 'stock_receive'), count: can(u, 'stock_count'), ret: can(u, 'stock_adjust') }

  const load = useCallback(async () => {
    try {
      const [lv, inc] = await Promise.all([api('stock/levels'), api('stock/incoming')])
      setItems(lv.items)
      setIncoming(inc)
      setError('')
    } catch (err) {
      setError(err.message)
    }
  }, [])
  useEffect(() => { if (me) load() }, [me, load])
  useBranchEvents(me?.user.branch_id, () => load(), 30000) // new deliveries, sales, counts

  const count = st => (items || []).filter(i => i.status === st).length
  const shown = (items || []).filter(i => (show === 'all' || (show === 'attention' ? i.status !== 'ok' : i.status === show)) && i.name.toLowerCase().includes(q.trim().toLowerCase()))

  return (
    <Layout me={me}>
      <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <div>
            <h1 className="page-title">Branch stock · {me?.user.branch_name}</h1>
            <p className="text-sm text-gray-600">Confirm food that arrived, see what is left, and do the closing count.</p>
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            {may.setup && <Link href="/manager/stock" className="btn-ghost px-3 py-2 text-sm"><Settings size={16} /> What each dish uses</Link>}
            {may.setup && <Link href="/manager/items" className="btn-ghost px-3 py-2 text-sm">Stock items</Link>}
          </div>
        </div>
        <ErrorText>{error}</ErrorText>

        {items && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Items tracked" value={items.length} tone="border-0 bg-gradient-to-br from-brand-dark to-[#3a2412] text-white [&_div]:text-white" />
            <Stat label="In stock (OK)" value={count('ok')} />
            <Stat label="Running low" value={count('low')} tone={count('low') ? 'bg-amber-50' : 'bg-white'} />
            <Stat label="Out" value={count('out')} tone={count('out') ? 'bg-red-50' : 'bg-white'} />
          </div>
        )}

        {/* Deliveries waiting to be confirmed */}
        {incoming.pending.length > 0 && (
          <div className="card space-y-2 border-2 border-brand-orange bg-orange-50/40">
            <h2 className="text-lg font-black">Delivery from the kitchen — please confirm</h2>
            {incoming.pending.map(d => (
              <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-brand-cream p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-bold">Sent {dateTime(d.sent_at)}{d.sent_by ? ` by ${d.sent_by}` : ''}</div>
                  <div className="text-gray-600">{d.lines.map(l => `${fmt(l.qty_sent)} ${l.name}`).join(', ')}</div>
                  {d.note && <div className="text-xs text-gray-500">Note: {d.note}</div>}
                </div>
                <button className="btn-primary px-4 py-2" disabled={!may.receive} title={may.receive ? undefined : 'Your role cannot confirm deliveries'} onClick={() => setReceiving(d)}><PackageCheck size={18} /> Confirm</button>
              </div>
            ))}
          </div>
        )}

        {/* Stock now */}
        <div className="card">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-black">Stock now</h2>
            {may.count && <button className="btn-dark ml-auto px-3 py-2 text-sm" onClick={() => setCounting(true)} disabled={!items?.length}>Closing count</button>}
            {may.ret && <button className="btn-ghost px-3 py-2 text-sm" onClick={() => setReturning(true)} disabled={!items?.length}>Return to kitchen</button>}
            {may.history && <button className="btn-ghost px-3 py-2 text-sm" onClick={() => setHistory(true)}>History</button>}
          </div>
          {items?.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input className="input py-2 pl-9 text-sm" placeholder="Search an item…" value={q} onChange={e => setQ(e.target.value)} />
              </div>
              {[['all', 'All'], ['attention', 'Needs attention'], ['low', 'Low'], ['out', 'Out']].map(([k, label]) => (
                <button key={k} onClick={() => setShow(k)} className={`chip ${show === k ? 'bg-brand-dark text-white' : 'bg-brand-muted hover:bg-brand-muted/70'}`}>{label}</button>
              ))}
            </div>
          )}
          {!items ? <Loader label="Loading stock…" /> : !items.length ? (
            <p className="text-sm text-gray-500">Nothing is tracked yet.{may.setup ? ' Set it up under Setup.' : ' Ask a manager to set it up.'}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-white text-left text-xs uppercase tracking-wide text-gray-500">
                  <tr><th className="p-2">Item</th><th className="p-2 text-right">Left</th><th className="p-2 text-right">Received today</th><th className="p-2 text-right">Sold today</th><th className="p-2 text-right">Adjusted</th><th className="p-2" /></tr>
                </thead>
                <tbody className="divide-y divide-brand-muted/70">
                  {shown.map(i => (
                    <tr key={i.id} className="hover:bg-brand-cream/60">
                      <td className="p-2 font-semibold">{i.name} <span className="text-xs font-normal text-gray-500">({i.unit})</span></td>
                      <td className="p-2 text-right text-lg font-black">{fmt(i.on_hand)}</td>
                      <td className="p-2 text-right">{fmt(i.today.received)}</td>
                      <td className="p-2 text-right">{fmt(i.today.sold - i.today.returned)}</td>
                      <td className="p-2 text-right">{fmt(i.today.adjusted)}</td>
                      <td className="p-2 text-right">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${BADGE[i.status]}`}>{BADGE_LABEL[i.status]}</span>
                        {may.adjust && <button className="ml-2 text-xs font-semibold text-brand-brown" onClick={() => setAdjusting(i)}>Adjust</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!shown.length && <p className="py-6 text-center text-sm text-gray-400">No items match.</p>}
            </div>
          )}
        </div>

        {incoming.recent.length > 0 && (
          <div className="card">
            <h2 className="mb-2 font-black">Recent deliveries</h2>
            {incoming.recent.map(d => (
              <div key={d.id} className="border-b py-2 text-sm last:border-0">
                <b>{dateTime(d.received_at)}</b> confirmed by {d.received_by}
                {d.status === 'received_short' && <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">SHORT</span>}
                <div className="text-gray-600">
                  {d.lines.map(l => `${fmt(l.qty_received)}/${fmt(l.qty_sent)} ${l.name}`).join(', ')}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {receiving && <ReceiveModal dispatch={receiving} onClose={() => setReceiving(null)} onDone={() => { setReceiving(null); load() }} />}
      {counting && <CountModal items={items} onClose={() => setCounting(false)} onDone={load} />}
      {adjusting && <AdjustModal item={adjusting} onClose={() => setAdjusting(null)} onDone={() => { setAdjusting(null); load() }} />}
      {returning && <ReturnModal items={items} onClose={() => setReturning(false)} onDone={() => { setReturning(false); load() }} />}
      {history && <HistoryModal onClose={() => setHistory(false)} />}
    </Layout>
  )
}

function ReceiveModal({ dispatch, onClose, onDone }) {
  const [got, setGot] = useState(Object.fromEntries(dispatch.lines.map(l => [l.id, String(l.qty_sent)])))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const short = dispatch.lines.some(l => Number(got[l.id]) < l.qty_sent)

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await api('stock/receive', { method: 'POST', body: { dispatch_id: dispatch.id, lines: dispatch.lines.map(l => ({ line_id: l.id, qty_received: got[l.id] })) } })
      onDone()
    } catch (err) {
      setError(err.message); setBusy(false)
    }
  }

  return (
    <Modal title="Confirm what arrived" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-gray-600">Count what actually arrived. Change a number if something is missing.</p>
        {dispatch.lines.map(l => (
          <div key={l.id} className="flex items-center gap-2">
            <div className="min-w-0 flex-1 font-semibold">{l.name}<div className="text-xs font-normal text-gray-500">sent {fmt(l.qty_sent)} {l.unit}s</div></div>
            <input className={`input w-24 py-2 text-right text-lg font-bold ${Number(got[l.id]) < l.qty_sent ? 'border-red-400 text-red-700' : ''}`}
              type="number" min="0" step="any" inputMode="decimal" value={got[l.id]} onChange={e => setGot(g => ({ ...g, [l.id]: e.target.value }))} />
          </div>
        ))}
        {short && <div className="rounded-xl bg-red-50 p-2 text-sm font-semibold text-red-700">Less than sent — this will be flagged to the owner.</div>}
        <ErrorText>{error}</ErrorText>
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving…' : 'Confirm delivery'}</button>
      </form>
    </Modal>
  )
}

function CountModal({ items, onClose, onDone }) {
  const [counted, setCounted] = useState({})
  const [note, setNote] = useState('')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const lines = Object.entries(counted).filter(([, v]) => v !== '').map(([stock_item_id, v]) => ({ stock_item_id, counted: v }))
      const r = await api('stock/count', { method: 'POST', body: { lines, note } })
      setResult(r.lines)
      onDone()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (result) {
    return (
      <Modal title="Count saved" onClose={onClose}>
        <p className="mb-2 text-sm text-gray-600">These amounts carry over to tomorrow.</p>
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase text-gray-500"><tr><th className="p-1">Item</th><th className="p-1 text-right">Expected</th><th className="p-1 text-right">Counted</th><th className="p-1 text-right">Difference</th></tr></thead>
          <tbody className="divide-y">
            {result.map(l => (
              <tr key={l.name}><td className="p-1">{l.name}</td><td className="p-1 text-right">{fmt(l.expected)}</td><td className="p-1 text-right font-bold">{fmt(l.counted)}</td>
                <td className={`p-1 text-right font-bold ${l.variance < 0 ? 'text-red-600' : l.variance > 0 ? 'text-amber-700' : 'text-green-700'}`}>{l.variance > 0 ? '+' : ''}{fmt(l.variance)}</td></tr>
            ))}
          </tbody>
        </table>
        <button className="btn-primary mt-3 w-full" onClick={onClose}>Done</button>
      </Modal>
    )
  }

  return (
    <Modal title="Closing count" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-gray-600">Count what's left of each item. Leave blank to skip an item.</p>
        <div className="max-h-[50vh] space-y-2 overflow-y-auto">
          {items.map(i => (
            <div key={i.id} className="flex items-center gap-2">
              <div className="min-w-0 flex-1 font-semibold">{i.name} <span className="text-xs font-normal text-gray-500">({i.unit}s)</span></div>
              <input className="input w-24 py-2 text-right text-lg font-bold" type="number" min="0" step="any" inputMode="decimal" placeholder="—"
                value={counted[i.id] ?? ''} onChange={e => setCounted(c => ({ ...c, [i.id]: e.target.value }))} />
            </div>
          ))}
        </div>
        <input className="input py-2 text-base" placeholder="Note (optional)" value={note} onChange={e => setNote(e.target.value)} />
        <ErrorText>{error}</ErrorText>
        <button className="btn-dark w-full" disabled={busy || !Object.values(counted).some(v => v !== '')}>{busy ? 'Saving…' : 'Save count'}</button>
      </form>
    </Modal>
  )
}

const ReturnTypePick = ({ type, setType }) => (
  <div className="grid gap-2 sm:grid-cols-2">
    {[['good', 'Good stock', 'Added to their stock when they confirm.'], ['spoilt', 'Spoilt / waste', 'Recorded, but NOT added to their stock.']].map(([k, label, hint]) => (
      <button type="button" key={k} onClick={() => setType(k)} aria-pressed={type === k}
        className={`rounded-xl border p-3 text-left ${type === k ? 'border-brand-dark bg-brand-dark text-white' : 'border-brand-muted bg-white'}`}>
        <span className="block font-bold">{label}</span>
        <span className={`block text-xs ${type === k ? 'text-white/70' : 'text-gray-500'}`}>{hint}</span>
      </button>
    ))}
  </div>
)

// Send stock back to the kitchen that supplies this branch. Needs a reason; the
// kitchen confirms it like a delivery.
function ReturnModal({ items, onClose, onDone }) {
  const [qty, setQty] = useState({})
  const [reason, setReason] = useState('')
  const [type, setType] = useState('good')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const have = items.filter(i => i.on_hand > 0)
  const lines = Object.entries(qty).filter(([, v]) => Number(v) > 0).map(([stock_item_id, v]) => ({ stock_item_id, qty: Number(v) }))
  const tooMany = have.some(i => Number(qty[i.id]) > i.on_hand)

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await api('stock/return', { method: 'POST', body: { lines, reason, type } })
      onDone()
    } catch (err) {
      setError(err.message); setBusy(false)
    }
  }

  return (
    <Modal title="Return to the kitchen" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-gray-600">Send stock back to the kitchen that supplies this branch (wrong item, too much, spoilt on arrival). It comes off your stock now; the kitchen confirms it when it arrives.</p>
        <div className="max-h-[45vh] space-y-2 overflow-y-auto">
          {have.map(i => (
            <div key={i.id} className="flex items-center gap-2">
              <div className="min-w-0 flex-1 font-semibold">{i.name} <span className="text-xs font-normal text-gray-500">({fmt(i.on_hand)} {i.unit} here)</span></div>
              <input className={`input w-24 py-2 text-right text-lg font-bold ${Number(qty[i.id]) > i.on_hand ? 'border-red-400 text-red-700' : ''}`} type="number" min="0" step="any" inputMode="decimal" placeholder="—"
                value={qty[i.id] ?? ''} onChange={e => setQty(q => ({ ...q, [i.id]: e.target.value }))} />
            </div>
          ))}
          {!have.length && <p className="text-sm text-gray-500">Nothing in stock to return.</p>}
        </div>
        <ReturnTypePick type={type} setType={setType} />
        <input className="input py-2" placeholder="Reason (required)" value={reason} onChange={e => setReason(e.target.value)} />
        {tooMany && <p className="text-sm font-semibold text-red-700">You cannot return more than you have.</p>}
        <ErrorText>{error}</ErrorText>
        <button className="btn-primary w-full" disabled={busy || tooMany || !lines.length || !reason.trim()}>{busy ? 'Returning…' : 'Return stock'}</button>
      </form>
    </Modal>
  )
}

function AdjustModal({ item, onClose, onDone }) {
  const [kind, setKind] = useState('waste')
  const [qty, setQty] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await api('stock/adjust', { method: 'POST', body: { stock_item_id: item.id, qty, kind, note } })
      onDone()
    } catch (err) {
      setError(err.message); setBusy(false)
    }
  }

  return (
    <Modal title={`Adjust ${item.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {[['waste', 'Waste / spoilt'], ['manual', 'Correction']].map(([k, label]) => (
            <button type="button" key={k} onClick={() => setKind(k)} className={`btn ${kind === k ? 'bg-brand-dark text-white' : 'border border-brand-muted bg-white'}`}>{label}</button>
          ))}
        </div>
        <input className="input py-2" type="number" step="any" inputMode="decimal"
          placeholder={kind === 'waste' ? `How many ${item.unit}s were wasted` : 'Add (+) or remove (−), e.g. -2'}
          value={qty} onChange={e => setQty(e.target.value)} />
        <input className="input py-2" placeholder="Reason (required)" value={note} onChange={e => setNote(e.target.value)} />
        <p className="text-xs text-gray-500">Now {fmt(item.on_hand)} {item.unit}s.</p>
        <ErrorText>{error}</ErrorText>
        <button className="btn-primary w-full" disabled={busy || !Number(qty) || !note.trim()}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Modal>
  )
}

const KIND_LABEL = {
  receive: 'Delivery received', sale: 'Walk-in sale', sale_void: 'Sale voided', online_sale: 'Online order',
  online_cancel: 'Online order cancelled', return_out: 'Returned to kitchen', return_waste: 'Returned as spoilt', return_in: 'Return received', count_adjust: 'Closing count', waste: 'Waste', manual: 'Correction',
}

function HistoryModal({ onClose }) {
  const [rows, setRows] = useState(null)
  useEffect(() => { api('stock/movements').then(r => setRows(r.movements)) }, [])
  return (
    <Modal title="Stock history (last 100)" onClose={onClose} wide>
      {!rows ? <Loader label="Loading stock…" /> : (
        <div className="divide-y text-sm">
          {rows.map(m => (
            <div key={m.id} className="flex flex-wrap items-center gap-x-3 py-1.5">
              <span className="w-24 text-gray-500">{time(m.at)} {new Date(m.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
              <span className="min-w-0 flex-1">{m.name}</span>
              <span className="text-gray-600">{KIND_LABEL[m.kind] || m.kind}{m.by ? ` · ${m.by}` : ''}{m.note ? ` · ${m.note}` : ''}</span>
              <b className={m.qty < 0 ? 'text-red-600' : 'text-green-700'}>{m.qty > 0 ? '+' : ''}{fmt(m.qty)}</b>
            </div>
          ))}
          {!rows.length && <div className="py-4 text-center text-gray-400">No changes yet.</div>}
        </div>
      )}
    </Modal>
  )
}
