import { CheckCircle2, XCircle } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader, Select, Stat, cx } from '../components/ui'
import { useData } from '../data/store'
import { platformTotals, unbalancedTxns } from '../domain/escrow'
import type { LedgerEntry, LedgerKind } from '../domain/types'
import { formatDate, inr } from '../lib/format'

const KIND_LABEL: Record<LedgerKind, string> = {
  donation: 'Gift',
  match: 'Pool match',
  pool_funding: 'Pool funded',
  release: 'Release',
  refund: 'Refund',
}
const PAGE = 40

export default function Ledger() {
  const ds = useData()
  const [kind, setKind] = useState<'' | LedgerKind>('')
  const [limit, setLimit] = useState(PAGE)
  const totals = platformTotals(ds)
  const bad = unbalancedTxns(ds.ledger)

  const txns = useMemo(() => {
    const map = new Map<string, LedgerEntry[]>()
    for (const e of ds.ledger) {
      if (kind && e.kind !== kind) continue
      map.set(e.txnId, [...(map.get(e.txnId) ?? []), e])
    }
    return [...map.values()].sort((a, b) => b[0].createdAt.localeCompare(a[0].createdAt))
  }, [ds.ledger, kind])

  const accountLabel = (acct: string) => {
    const [type, id] = acct.split(':')
    if (type === 'escrow' || type === 'payout') {
      const c = ds.campaigns.find((x) => x.id === id)
      const st = ds.profiles.find((p) => p.id === c?.studentId)
      return (
        <>
          <span className="text-ink-3">{type}:</span>
          <Link to={`/c/${c?.slug}`} className="hover:underline">
            {st?.displayName ?? id.slice(0, 8)}
          </Link>
        </>
      )
    }
    if (type === 'pool') {
      const p = ds.pools.find((x) => x.id === id)
      return (
        <>
          <span className="text-ink-3">pool:</span>
          <Link to={`/pools/${id}`} className="hover:underline">
            {p?.name ?? id.slice(0, 8)}
          </Link>
        </>
      )
    }
    return <span className="text-ink-3">{type}</span>
  }

  return (
    <>
      <PageHeader eyebrow="Public ledger" title="Every rupee, traceable">
        FundMeUp keeps a double-entry journal. Each transaction has two legs that sum to zero — money leaves one account and enters
        another. Balances are never stored; they’re recomputed from these rows. <Link to="/how-it-works#ledger" className="underline">How to read it</Link>
      </PageHeader>

      <div className="mt-8 grid grid-cols-2 gap-6 rounded-lg border border-line bg-surface p-6 sm:grid-cols-4">
        <Stat label="Raised" value={inr(totals.raised)} />
        <Stat label="Released" value={inr(totals.released)} tone="money" />
        <Stat label="In escrow" value={inr(totals.escrow)} tone="escrow" />
        <Stat label="Refunded" value={inr(totals.refunded)} />
      </div>

      <div
        className={cx(
          'mt-4 flex items-center gap-2 rounded-md px-4 py-3 text-sm',
          bad.length ? 'bg-danger-soft text-danger' : 'bg-money-soft text-money',
        )}
      >
        {bad.length ? <XCircle size={16} /> : <CheckCircle2 size={16} />}
        {bad.length
          ? `${bad.length} transaction(s) do not balance`
          : `Integrity check: all ${new Set(ds.ledger.map((e) => e.txnId)).size} transactions balance to ₹0, recomputed in your browser just now.`}
      </div>

      <div className="mt-8 flex items-center justify-between gap-4">
        <div className="text-sm text-ink-3">{txns.length} transactions</div>
        <Select value={kind} onChange={(e) => setKind(e.target.value as LedgerKind | '')} className="max-w-[12rem]" aria-label="Filter">
          <option value="">All kinds</option>
          {Object.entries(KIND_LABEL).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm">
          <thead className="text-left text-xs text-ink-3">
            <tr className="border-b border-line">
              <th className="py-2 pr-3 font-normal">Date</th>
              <th className="py-2 pr-3 font-normal">Kind</th>
              <th className="py-2 pr-3 font-normal">Account</th>
              <th className="py-2 pr-3 text-right font-normal">Debit</th>
              <th className="py-2 pr-3 text-right font-normal">Credit</th>
              <th className="py-2 font-normal">Memo</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {txns.slice(0, limit).map((legs) =>
              legs
                .sort((a, b) => a.amount - b.amount)
                .map((e, i) => (
                  <tr key={e.id} className={cx(i === 0 && 'border-t border-line')}>
                    <td className="py-1.5 pr-3 text-ink-3">{i === 0 ? formatDate(e.createdAt) : ''}</td>
                    <td className="py-1.5 pr-3">{i === 0 ? KIND_LABEL[e.kind] : ''}</td>
                    <td className="py-1.5 pr-3 font-mono text-xs">{accountLabel(e.account)}</td>
                    <td className="py-1.5 pr-3 text-right font-mono">{e.amount < 0 ? inr(-e.amount) : ''}</td>
                    <td className="py-1.5 pr-3 text-right font-mono text-money">{e.amount > 0 ? inr(e.amount) : ''}</td>
                    <td className="py-1.5 text-ink-2">{i === 0 ? e.memo : ''}</td>
                  </tr>
                )),
            )}
          </tbody>
        </table>
      </div>
      {limit < txns.length && (
        <button className="mt-4 text-sm text-ink-2 underline underline-offset-2 hover:text-ink" onClick={() => setLimit(limit + PAGE)}>
          Show more
        </button>
      )}
    </>
  )
}
