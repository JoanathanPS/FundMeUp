import { Check, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { TrancheBar } from '../components/Tranches'
import { Button, ButtonLink, Field, Input, PageHeader, Select, Textarea, cx } from '../components/ui'
import { useData, useStore } from '../data/store'
import { coachStory } from '../domain/coach'
import type { TrancheView } from '../domain/escrow'
import { MAX_TRANCHES, validateCampaignInput, type CreateCampaignInput } from '../domain/operations'
import { FIELDS, type PayoutTarget } from '../domain/types'
import { inr, toPaise } from '../lib/format'

interface DraftTranche {
  title: string
  purpose: string
  rupees: string
  dueDate: string
}

const STEPS = ['About you', 'Your story', 'Milestones', 'Review']
const inMonths = (n: number) => {
  const d = new Date()
  d.setMonth(d.getMonth() + n)
  return d.toISOString().slice(0, 10)
}

function Coach({ input }: { input: CreateCampaignInput }) {
  const report = coachStory(input)
  const [ai, setAi] = useState<string[] | null>(null)
  const [aiState, setAiState] = useState<'idle' | 'loading' | 'unavailable'>('idle')
  return (
    <div className="rounded-lg border border-line bg-surface p-5">
      <div className="flex items-baseline justify-between">
        <div className="font-serif text-lg">Story coach</div>
        <div className="tabular font-serif text-2xl">{report.score}</div>
      </div>
      <ul className="mt-3 space-y-2.5 text-sm">
        {report.checks.map((c) => (
          <li key={c.key} className="flex gap-2">
            {c.ok ? <Check size={15} className="mt-0.5 shrink-0 text-money" /> : <X size={15} className="mt-0.5 shrink-0 text-ink-3" />}
            <div>
              <div className={c.ok ? '' : 'text-ink-2'}>{c.label}</div>
              {!c.ok && <div className="text-xs text-ink-3">{c.tip}</div>}
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-4 border-t border-line pt-4">
        <Button
          variant="ghost"
          className="h-8 px-2 text-xs"
          disabled={aiState === 'loading' || input.story.length < 50}
          onClick={async () => {
            setAiState('loading')
            try {
              const r = await fetch('/api/coach', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(input),
              })
              if (!r.ok) throw new Error()
              setAi((await r.json()).suggestions)
              setAiState('idle')
            } catch {
              setAiState('unavailable')
            }
          }}
        >
          <Sparkles size={14} /> {aiState === 'loading' ? 'Reading your draft…' : 'Ask the AI editor'}
        </Button>
        {aiState === 'unavailable' && <p className="mt-2 text-xs text-ink-3">The AI editor isn’t configured on this deployment — the checklist above still applies.</p>}
        {ai && (
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-2">
            {ai.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

export default function StartCampaign() {
  const ds = useData()
  const { me, run, backend } = useStore()
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [institutionId, setInstitutionId] = useState('')
  const [field, setField] = useState('')
  const [program, setProgram] = useState('')
  const [yearOfStudy, setYear] = useState(1)
  const [payoutTo, setPayoutTo] = useState<PayoutTarget>('institution')
  const [pledgeForward, setPledge] = useState(true)
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [story, setStory] = useState('')
  const [tranches, setTranches] = useState<DraftTranche[]>([
    { title: 'Semester fees', purpose: 'Tuition and exam fees', rupees: '40000', dueDate: inMonths(2) },
    { title: 'Next semester fees', purpose: 'Tuition and exam fees', rupees: '40000', dueDate: inMonths(8) },
  ])
  const [busy, setBusy] = useState(false)

  const input: CreateCampaignInput = useMemo(
    () => ({
      title,
      summary,
      story,
      field,
      program,
      yearOfStudy,
      institutionId,
      payoutTo,
      pledgeForward,
      tranches: tranches.map((t) => ({ title: t.title, purpose: t.purpose, amount: toPaise(t.rupees || 0), dueDate: t.dueDate })),
    }),
    [title, summary, story, field, program, yearOfStudy, institutionId, payoutTo, pledgeForward, tranches],
  )
  const errors = validateCampaignInput(input)
  const institution = ds.institutions.find((i) => i.id === institutionId)
  const emailMatches = !!me?.email && !!institution && me.email.toLowerCase().endsWith('@' + institution.emailDomain)
  const goal = input.tranches.reduce((s, t) => s + t.amount, 0)
  const preview: TrancheView[] = input.tranches.map((t, i) => ({
    ...t,
    id: String(i),
    campaignId: '',
    seq: i + 1,
    status: 'pending',
    releasedAt: null,
    state: i === 0 ? 'funding' : 'locked',
    covered: 0,
    progress: 0,
  }))

  if (!me || me.role !== 'student') {
    return (
      <>
        <PageHeader eyebrow="Start a campaign" title="Raise for your education, one milestone at a time">
          You’ll split what you need into milestones. Donors’ gifts wait in escrow and each milestone is paid — usually
          straight to your college — once you upload proof.
        </PageHeader>
        <div className="mt-8 max-w-xl rounded-lg border border-line bg-surface p-6 text-sm text-ink-2">
          {me ? (
            <>You’re signed in as a {me.role}. Campaigns are started from a student account.</>
          ) : backend.kind === 'sandbox' ? (
            <>
              In the sandbox, pick a student from the bar at the top. <strong className="text-ink">Arjun</strong> or{' '}
              <strong className="text-ink">Fathima</strong> have no active campaign, so they can start a new one.
            </>
          ) : (
            <>Sign up as a student — use your college email to be verified automatically.</>
          )}
          {backend.kind !== 'sandbox' && (
            <ButtonLink to="/signin?role=student" className="mt-4">
              Sign up as a student
            </ButtonLink>
          )}
        </div>
      </>
    )
  }

  const stepValid = [
    !!institutionId && !!field && program.trim().length > 1,
    title.trim().length >= 8 && summary.trim().length >= 20 && story.trim().length >= 200,
    errors.filter((e) => e.startsWith('Milestone') || e.includes('milestone')).length === 0,
    errors.length === 0,
  ]

  const setT = (i: number, patch: Partial<DraftTranche>) => setTranches((ts) => ts.map((t, j) => (j === i ? { ...t, ...patch } : t)))

  return (
    <>
      <PageHeader eyebrow="Start a campaign" title="Raise for your education, one milestone at a time" />

      <ol className="mt-8 flex flex-wrap gap-2 text-sm">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button
              onClick={() => i <= step && setStep(i)}
              className={cx(
                'rounded-full border px-3 py-1',
                i === step ? 'border-ink bg-ink text-paper' : i < step ? 'border-line-2 text-ink' : 'border-line text-ink-3',
              )}
            >
              {i + 1}. {s}
            </button>
          </li>
        ))}
      </ol>

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-5">
          {step === 0 && (
            <>
              <Field
                label="Institution"
                hint={
                  institution &&
                  (emailMatches ? (
                    <span className="text-money">Your account email is on {institution.emailDomain} — you’ll be verified automatically.</span>
                  ) : (
                    <>Your account email isn’t on {institution.emailDomain}. A verifier will check your enrolment instead.</>
                  ))
                }
              >
                <Select value={institutionId} onChange={(e) => setInstitutionId(e.target.value)}>
                  <option value="">Choose…</option>
                  {ds.institutions.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} — {i.city}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="grid gap-5 sm:grid-cols-3">
                <Field label="Field">
                  <Select value={field} onChange={(e) => setField(e.target.value)}>
                    <option value="">Choose…</option>
                    {FIELDS.map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Programme" className="sm:col-span-2">
                  <Input value={program} onChange={(e) => setProgram(e.target.value)} placeholder="e.g. B.Tech Civil Engineering" />
                </Field>
              </div>
              <Field label="Year of study">
                <Select value={yearOfStudy} onChange={(e) => setYear(Number(e.target.value))} className="max-w-[10rem]">
                  {[1, 2, 3, 4, 5, 6].map((y) => (
                    <option key={y} value={y}>
                      Year {y}
                    </option>
                  ))}
                </Select>
              </Field>
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Where should released money go?</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      ['institution', 'Straight to the college', 'Recommended. Adds 15 trust points — donors know fees get paid.'],
                      ['student', 'To me', 'For laptops, books or travel bought from several places. Post the bills.'],
                    ] as const
                  ).map(([v, l, d]) => (
                    <label
                      key={v}
                      className={cx('cursor-pointer rounded-lg border p-4 text-sm', payoutTo === v ? 'border-ink bg-surface' : 'border-line')}
                    >
                      <input type="radio" name="payout" className="sr-only" checked={payoutTo === v} onChange={() => setPayoutTo(v)} />
                      <div className="font-medium">{l}</div>
                      <div className="mt-1 text-ink-2">{d}</div>
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" checked={pledgeForward} onChange={(e) => setPledge(e.target.checked)} className="mt-1" />
                <span>
                  <span className="font-medium">Pledge to pay it forward.</span>{' '}
                  <span className="text-ink-2">A non-binding promise to fund a future student once you’re earning. Shown on your page.</span>
                </span>
              </label>
            </>
          )}

          {step === 1 && (
            <>
              <Field label="Title" hint="What you’re working towards, in a sentence.">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={90} placeholder="Finishing my civil engineering degree" />
              </Field>
              <Field label="One-line summary" hint="Shown on cards in Explore.">
                <Input value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={140} placeholder="Fees for my final year, paid to the college semester by semester." />
              </Field>
              <Field label="Your story" hint={`${story.trim().length} characters · at least 200`}>
                <Textarea rows={14} value={story} onChange={(e) => setStory(e.target.value)} placeholder={'Who you are and what you study.\n\nWhat’s in the way.\n\nWhat this degree lets you do next — and what proof you’ll share.'} />
              </Field>
            </>
          )}

          {step === 2 && (
            <>
              <p className="text-sm text-ink-2">
                Milestones fill in order. Each is released only after you upload proof and a verifier approves it. Keep each one to
                something you can show a receipt or marksheet for.
              </p>
              <ol className="space-y-4">
                {tranches.map((t, i) => (
                  <li key={i} className="rounded-lg border border-line bg-surface p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="tabular font-mono text-sm text-ink-3">{String(i + 1).padStart(2, '0')}</span>
                      {tranches.length > 1 && (
                        <button className="p-1 text-ink-3 hover:text-danger" aria-label="Remove milestone" onClick={() => setTranches((ts) => ts.filter((_, j) => j !== i))}>
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-[1.5fr_1fr_1fr]">
                      <Field label="Title">
                        <Input value={t.title} onChange={(e) => setT(i, { title: e.target.value })} />
                      </Field>
                      <Field label="Amount (₹)">
                        <Input inputMode="numeric" className="tabular" value={t.rupees} onChange={(e) => setT(i, { rupees: e.target.value.replace(/[^\d]/g, '') })} />
                      </Field>
                      <Field label="Due">
                        <Input type="date" value={t.dueDate} onChange={(e) => setT(i, { dueDate: e.target.value })} />
                      </Field>
                    </div>
                    <Field label="What it pays for" className="mt-3">
                      <Input value={t.purpose} onChange={(e) => setT(i, { purpose: e.target.value })} />
                    </Field>
                  </li>
                ))}
              </ol>
              {tranches.length < MAX_TRANCHES && (
                <Button
                  variant="secondary"
                  onClick={() => setTranches((ts) => [...ts, { title: '', purpose: '', rupees: '', dueDate: inMonths(6 * (ts.length + 1)) }])}
                >
                  <Plus size={15} /> Add milestone
                </Button>
              )}
              <div className="rounded-lg border border-line p-4">
                <TrancheBar tranches={preview} />
                <div className="mt-2 text-sm text-ink-2">
                  Total goal <span className="tabular font-medium text-ink">{inr(goal)}</span> across {tranches.length} milestones
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div className="rounded-lg border border-line bg-surface p-5">
                <div className="text-sm text-ink-3">
                  {program} · {institution?.name}
                </div>
                <h2 className="mt-1 text-3xl">{title || 'Untitled'}</h2>
                <p className="mt-2 text-ink-2">{summary}</p>
                <div className="mt-4">
                  <TrancheBar tranches={preview} height={12} />
                </div>
                <ul className="mt-4 divide-y divide-line text-sm">
                  {input.tranches.map((t, i) => (
                    <li key={i} className="flex justify-between py-2">
                      <span>{t.title}</span>
                      <span className="tabular font-mono">{inr(t.amount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {errors.length > 0 && (
                <ul className="list-disc space-y-1 rounded-lg border border-danger/30 bg-danger-soft/40 p-4 pl-8 text-sm text-danger">
                  {errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              )}
              <p className="text-sm text-ink-2">
                Publishing makes your page public. You can post updates any time; milestone amounts can’t be changed once people have given.
              </p>
            </div>
          )}

          <div className="flex gap-3 border-t border-line pt-5">
            {step > 0 && (
              <Button variant="secondary" onClick={() => setStep(step - 1)}>
                Back
              </Button>
            )}
            {step < 3 ? (
              <Button onClick={() => setStep(step + 1)} disabled={!stepValid[step]}>
                Continue
              </Button>
            ) : (
              <Button
                disabled={!stepValid[3] || busy}
                onClick={async () => {
                  setBusy(true)
                  const slug = await run((b) => b.createCampaign(input), 'Your campaign is live')
                  setBusy(false)
                  if (slug) navigate(`/c/${slug}`)
                }}
              >
                Publish campaign
              </Button>
            )}
          </div>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          {step === 1 || step === 3 ? (
            <Coach input={input} />
          ) : (
            <div className="rounded-lg border border-line bg-surface p-5 text-sm text-ink-2">
              <div className="font-serif text-lg text-ink">How you get paid</div>
              <ol className="mt-3 list-decimal space-y-2 pl-4">
                <li>Gifts fill milestone 1, then 2, and so on.</li>
                <li>When a milestone is fully funded, upload a receipt or marksheet.</li>
                <li>A verifier checks it — usually within two days.</li>
                <li>The amount is released to {payoutTo === 'institution' ? 'your college' : 'you'}.</li>
              </ol>
              <Link to="/how-it-works" className="mt-3 inline-block text-ink underline decoration-line-2 underline-offset-2">
                Read the details
              </Link>
            </div>
          )}
        </aside>
      </div>
    </>
  )
}
