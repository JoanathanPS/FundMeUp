import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Button, Field, Input, PageHeader, Select, Textarea, cx } from '../components/ui'
import { useStore } from '../data/store'
import { FIELDS, STATES } from '../domain/types'
import { inr, toPaise } from '../lib/format'

export default function NewPool() {
  const { me, run } = useStore()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [budget, setBudget] = useState('50000')
  const [ratio, setRatio] = useState('1')
  const [cap, setCap] = useState('10000')
  const [fields, setFields] = useState<string[]>([])
  const [states, setStates] = useState<string[]>([])
  if (!me) return <Navigate to="/signin?role=donor" replace />
  if (me.role !== 'donor') return <PageHeader title="Pools are sponsored from donor accounts" />

  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const chip = (on: boolean) =>
    cx('rounded-full border px-3 py-1 text-sm', on ? 'border-ink bg-ink text-paper' : 'border-line-2 text-ink-2 hover:border-ink-3')
  const students = Math.floor(toPaise(budget || 0) / Math.max(1, toPaise(cap || 0)))

  return (
    <>
      <PageHeader eyebrow="New matching pool" title="Set the rules, we’ll do the matching">
        Your budget is moved into the pool’s ledger account now. Each qualifying gift draws from it; anything unused can be
        redirected later.
      </PageHeader>
      <form
        className="mt-8 max-w-2xl space-y-5"
        onSubmit={async (e) => {
          e.preventDefault()
          const id = await run(
            (b) =>
              b.createPool({ name, description, budget: toPaise(budget), ratio: Number(ratio), capPerCampaign: toPaise(cap), fields, states }),
            'Pool created',
          )
          if (id) navigate(`/pools/${id}`)
        }}
      >
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Odisha Women in Engineering" />
        </Field>
        <Field label="Why this pool">
          <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="Budget (₹)">
            <Input inputMode="numeric" className="tabular" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d]/g, ''))} />
          </Field>
          <Field label="Match per ₹1 given">
            <Select value={ratio} onChange={(e) => setRatio(e.target.value)}>
              <option value="0.5">₹0.50 (1:2)</option>
              <option value="1">₹1 (1:1)</option>
              <option value="2">₹2 (2:1)</option>
            </Select>
          </Field>
          <Field label="Cap per student (₹)">
            <Input inputMode="numeric" className="tabular" value={cap} onChange={(e) => setCap(e.target.value.replace(/[^\d]/g, ''))} />
          </Field>
        </div>
        <p className="text-sm text-ink-2">
          Reaches at least <span className="text-ink">{students}</span> student{students === 1 ? '' : 's'} at the full cap. A ₹1,000 gift
          becomes {inr(toPaise(1000) * (1 + Number(ratio)))}.
        </p>
        <div>
          <div className="mb-2 text-sm font-medium">Fields <span className="font-normal text-ink-3">(none = any)</span></div>
          <div className="flex flex-wrap gap-2">
            {FIELDS.map((f) => (
              <button type="button" key={f} className={chip(fields.includes(f))} onClick={() => setFields(toggle(fields, f))}>
                {f}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-2 text-sm font-medium">States <span className="font-normal text-ink-3">(none = all India)</span></div>
          <div className="flex flex-wrap gap-2">
            {STATES.map((s) => (
              <button type="button" key={s} className={chip(states.includes(s))} onClick={() => setStates(toggle(states, s))}>
                {s}
              </button>
            ))}
          </div>
        </div>
        <Button type="submit" disabled={name.trim().length < 4}>
          Fund pool with {inr(toPaise(budget || 0))}
        </Button>
        <p className="text-xs text-ink-3">Test mode — no real payment is taken.</p>
      </form>
    </>
  )
}
