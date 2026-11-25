# FundMeUp

**Crowdfunding for education where the money unlocks with progress.**

Gifts to a student don't go to the student up front. They sit in escrow, split into milestones: semester fees, an exam, a laptop. A milestone is released only after the student uploads proof and a verifier approves it, and usually it's paid straight to the college's fee account. If the student stops, or wins another scholarship, whatever is still in escrow is refunded pro-rata to the people and matching pools who gave it.

Live demo: **https://fundmeup.joanathan.in** (runs in sandbox mode; pick any student, donor or verifier from the bar at the top).

---

## Why this exists

Most education crowdfunding works like this: a donor sends money, the student receives a lump sum, and the donor hopes for the best. That's fine for an emergency. It's a poor fit for a degree, which is a multi-year commitment that can change halfway through. FundMeUp makes three trust guarantees:

| | Typical crowdfunding | FundMeUp |
|---|---|---|
| When money moves | All at once | One milestone at a time, after proof |
| If the student drops out | Money is gone | Unreleased money is refunded pro-rata |
| Where it's paid | A personal account | Usually the college's fee account |
| What a donor can check | A progress bar | Every rupee, on a public double-entry ledger |

## How a gift moves

```mermaid
sequenceDiagram
    actor D as Donor
    participant E as escrow:campaign
    participant P as pool:sponsor
    actor S as Student
    actor V as Verifier
    participant O as payout:campaign
    D->>E: gift ₹3,000
    P->>E: match ₹3,000 (pool rules: field, state, ratio, cap)
    Note over E: milestone 1 fully covered → "ready"
    S->>V: upload fee receipt (SHA-256 fingerprinted, auto-checked)
    V->>O: approve → exactly the milestone amount moves escrow → payout
    Note over E,O: if the campaign closes early:<br/>escrow → donors / pools, pro-rata
```

## Features

- **Milestone escrow.** Money fills milestones strictly in order. A milestone's state (`funding → ready → in review → released`) is *derived* from the ledger, never stored, so the UI can't disagree with the money.
- **Double-entry ledger.** Every movement is a transaction whose legs sum to zero. In Postgres, a deferred constraint trigger rejects unbalanced transactions at commit, and the table is append-only. The public `/ledger` page re-runs the balance check in your browser.
- **Matching pools.** Sponsors fund a pool with rules (fields, states, ratio, per-student cap). Each gift is matched by the most generous qualifying pool: `floor(min(gift × ratio, cap left, pool balance, goal left))`.
- **Proof checks before a human looks.** These checks run on every upload:
  - a duplicate-file check, comparing the SHA-256 against every earlier proof
  - an amount mismatch of more than 10%
  - an unexpected file type
  - a suspiciously tiny file

  High-risk proofs go to the top of the verifier queue.
- **Transparent trust score (0–100).** It's a sum of five checkable signals:
  - account email on the college's domain (+25)
  - enrolment document reviewed (+25)
  - payout direct to the institution (+15)
  - proof approval rate (+25)
  - a recent update (+10)

  No hidden model.
- **Pro-rata refunds.** When a campaign closes, everything left in escrow is refunded with `floor(escrow × share)`, and the rounding remainder goes to the largest contribution so escrow lands on exactly ₹0. Matched money goes back into its pool to match someone else.
- **Explainable recommendations.** "For you" ranks campaigns by interest match, momentum toward the next unlock, and trust. Every rank comes with its reasons.
- **Story coach.** A rubric runs instantly in the browser. An optional LLM editor (`api/coach.ts`, Gemini) is used when a key is configured.
- **Milestone pledges.** Recurring giving tied to progress rather than the calendar: "give ₹1,000 each time this student unlocks a milestone." Pledges fire inside the same database transaction as the release.
- **Concerns.** Anyone who gave can flag a campaign or a specific milestone. A verifier must answer publicly, on the campaign page.
- **Pay-it-forward pledge.** Students can make a non-binding promise to fund a future student once they're earning.
- **Donor portfolio.** Shows your share of what's been released, what's in escrow and what's been refunded, plus a downloadable CSV statement.

## Architecture

```
src/
  domain/        pure TypeScript: the rules (no React, no I/O)
    types.ts       data model — all money is integer paise
    escrow.ts      balances, tranche states, campaign/pool summaries
    operations.ts  donate, createCampaign, submitProof, reviewProof, abandon, createPool…
    matching.ts    pool quotes + explainable recommendations
    trust.ts       trust score + automated proof checks
    coach.ts       story rubric
  data/
    backend.ts     the one interface the UI talks to
    sandbox.ts     in-browser backend: runs domain/operations.ts on seeded data
    supabase.ts    Supabase backend: reads tables, writes via RPC
    seed.ts        seed built by *running the real operations* (so it always balances)
  pages/ components/   React UI
supabase/
  migrations/      schema, RLS, SECURITY DEFINER functions mirroring operations.ts
  seed.sql         generated from src/data/seed.ts
  tests/           SQL behaviour tests
api/coach.ts       optional Vercel function (LLM story feedback)
```

**Two backends, one set of rules.** The UI depends only on `Backend`. By default the app runs the **sandbox**: the domain functions run against a seeded dataset kept in your browser, so anyone can play every role end to end. With `VITE_BACKEND=supabase` plus `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, it uses **Supabase**:
- tables are world-readable through RLS (transparency is the product), but no table is directly writable
- every write is an RPC into a `SECURITY DEFINER` function that re-checks who the caller is
- `SELECT … FOR UPDATE` row locks serialise concurrent gifts, so caps and goals can't be raced past

All derived numbers (raised, escrow, trust, tranche state) are computed by the same TypeScript functions for both backends.

### Data model

`profiles`, `institutions`, `campaigns` → `tranches` → `proofs`, `donations` (a pool match is a donation row with `pool_id` and `match_of`), `pools`, `pledges`, `concerns`, `updates`, and `ledger_entries (txn_id, account, amount, kind, …)`.

The ledger accounts are:
- `external`: the payment rail
- `escrow:<campaign>`
- `payout:<campaign>`
- `pool:<pool>`

## Run it

```bash
npm install
npm run dev          # http://localhost:5173 — sandbox mode, no setup
```

Tests:

```bash
npm test             # domain rules (Vitest)
npm run db:test      # boots a throwaway Postgres 16, applies the migration + seed, runs supabase/tests
npm run typecheck
```

### Connect Supabase

1. Apply `supabase/migrations/*` (`supabase db push`, or paste them into the SQL editor), then `supabase/seed.sql`.
2. Copy `.env.example` to `.env` and set `VITE_BACKEND=supabase`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Turn on email (magic link) auth. Promote a verifier with `update profiles set role = 'verifier' where email = '…'`.
4. Optional: set `GEMINI_API_KEY` on Vercel to enable the AI story editor.

Regenerate the seed after changing `src/data/seed.ts` with `npm run db:seed-sql`.

## Status

What works: the full loop, in both backends. A student creates a campaign; donors give and pools match; the student submits proof; a verifier approves and the milestone is released; or the campaign closes and escrow is refunded.

Not built yet:
- **Real payments.** Gifts are in test mode. In production, `donate()` should be called by the payment provider's webhook (Razorpay or Stripe) with the service role after capture, and revoked from `anon`.
- **Bank payouts.** Payouts are ledger entries; wiring them to institution bank transfers is next.
- **Institution registry.** Institution identity relies on email domains plus a manual verifier check.

All people and institutions in the seed data are fictional.

## License

MIT
