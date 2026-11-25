/**
 * POST /api/coach  { title, summary, story, tranches: [{ title, amount }] }
 * → { suggestions: string[] }
 *
 * Optional LLM pass over a campaign draft. The browser always runs the
 * deterministic rubric (src/domain/coach.ts); this endpoint only adds
 * free-text suggestions when GEMINI_API_KEY is configured on Vercel.
 */
type Req = { method?: string; body?: any }
type Res = { status: (n: number) => Res; json: (b: unknown) => void; setHeader: (k: string, v: string) => void }

const MODEL = process.env.GEMINI_MODEL ?? 'gemini-2.0-flash'

export default async function handler(req: Req, res: Res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  const key = process.env.GEMINI_API_KEY
  if (!key) return res.status(501).json({ error: 'AI coach not configured' })

  const { title = '', summary = '', story = '', tranches = [] } = req.body ?? {}
  if (typeof story !== 'string' || story.length > 8000) return res.status(400).json({ error: 'Invalid story' })

  const prompt = [
    'You are an editor helping an Indian student write a crowdfunding page for their education.',
    'Donors give into escrow; money is released milestone by milestone after the student uploads proof.',
    'Give 3 to 5 short, specific, kind suggestions to make the draft more trustworthy and concrete.',
    'Do not invent facts. Do not rewrite the whole story. Return JSON: {"suggestions": ["..."]}.',
    '',
    `Title: ${String(title).slice(0, 200)}`,
    `Summary: ${String(summary).slice(0, 400)}`,
    `Milestones: ${(Array.isArray(tranches) ? tranches : []).map((t: any) => `${t.title} (₹${Math.round((t.amount ?? 0) / 100)})`).join('; ')}`,
    'Story:',
    story,
  ].join('\n')

  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.4, maxOutputTokens: 600 },
      }),
    })
    if (!r.ok) return res.status(502).json({ error: `Upstream ${r.status}` })
    const data: any = await r.json()
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}'
    const parsed = JSON.parse(text)
    const suggestions = Array.isArray(parsed.suggestions) ? parsed.suggestions.map(String).slice(0, 5) : []
    res.setHeader('cache-control', 'no-store')
    return res.status(200).json({ suggestions })
  } catch (e) {
    return res.status(502).json({ error: 'Coach unavailable' })
  }
}
