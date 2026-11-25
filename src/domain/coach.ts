/**
 * Story coach rubric. Runs instantly in the browser and is also the fallback
 * for api/coach.ts when no LLM key is configured. Each check is something
 * donors told us (well — something any donor would tell you) makes them trust
 * a campaign: specifics, a plan, and why it matters.
 */
export interface CoachCheck {
  key: string
  ok: boolean
  label: string
  tip: string
}

export interface CoachReport {
  score: number
  checks: CoachCheck[]
  suggestions?: string[]
  source: 'rubric' | 'ai'
}

export function coachStory(input: { title: string; summary: string; story: string; tranches: { title: string }[] }): CoachReport {
  const s = input.story
  const words = s.trim().split(/\s+/).filter(Boolean).length
  const paras = s.split(/\n{2,}/).filter((p) => p.trim()).length

  const checks: CoachCheck[] = [
    {
      key: 'length',
      ok: words >= 120,
      label: 'Long enough to know you',
      tip: `${words} words. Aim for 120–400: who you are, what you study, what’s in the way.`,
    },
    {
      key: 'numbers',
      ok: /(₹|rs\.?|inr|\d{2,})/i.test(s),
      label: 'Uses real numbers',
      tip: 'Mention concrete figures — the fee, your marks, how many people you tutor.',
    },
    {
      key: 'context',
      ok: /\b(family|father|mother|parents|village|town|loan|income|job|work|farm)\b/i.test(s),
      label: 'Explains the gap',
      tip: 'Say briefly why you can’t cover this yourself. Donors give to a situation, not a slogan.',
    },
    {
      key: 'future',
      ok: /\b(want to|plan to|will|goal|become|after (i|graduat))\b/i.test(s),
      label: 'Says what happens next',
      tip: 'What will this degree let you do? A job offer, a career, people you’ll help.',
    },
    {
      key: 'proof',
      ok: /\b(receipt|marks|marksheet|result|update|post|share|proof|grade|sgpa|cgpa)\b/i.test(s),
      label: 'Promises proof',
      tip: 'Tell donors what you’ll upload when each milestone is due — a receipt, a marksheet.',
    },
    {
      key: 'structure',
      ok: paras >= 2,
      label: 'Easy to read',
      tip: 'Break it into 2–4 short paragraphs.',
    },
    {
      key: 'tone',
      ok: !/!!|[A-Z]{6,}|please help|urgent/i.test(s),
      label: 'Calm tone',
      tip: 'Skip capitals, “urgent” and repeated exclamation marks — specifics persuade better.',
    },
    {
      key: 'milestones',
      ok: input.tranches.length >= 2,
      label: 'More than one milestone',
      tip: 'Splitting the need into 2+ milestones lets donors see progress and builds trust.',
    },
  ]
  const score = Math.round((checks.filter((c) => c.ok).length / checks.length) * 100)
  return { score, checks, source: 'rubric' }
}
