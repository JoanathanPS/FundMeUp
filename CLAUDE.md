# FundMeUp — notes for Claude Code sessions

Proof-of-progress crowdfunding for education. Gifts sit in escrow and are
released milestone by milestone after a verifier approves proof. See README.md
for the product; this file is the working context.

## Commands
```bash
npm install
npm run dev          # http://localhost:5173, sandbox mode (no setup)
npm test             # Vitest domain suite (src/domain/domain.test.ts)
npm run db:test      # throwaway Postgres 16: migrations + seed + supabase/tests/*.sql
npm run typecheck
npm run build
npm run db:seed-sql  # regenerate supabase/seed.sql after editing src/data/seed.ts
```
`db:test` needs Postgres binaries in /usr/lib/postgresql/*/bin (or set PGBIN).

## Architecture rules
- **All business rules live in `src/domain/`** (pure TS, no React/IO).
  `operations.ts` = state transitions, `escrow.ts` = balances + derived tranche
  states, `matching.ts` = pools + recommendations, `trust.ts` = trust score +
  proof checks.
- **Money is integer paise.** Never floats for stored amounts.
- **Balances are never stored.** They're sums over the double-entry ledger;
  every transaction's legs must sum to 0. Tranche states other than
  released/refunded are derived, not persisted.
- **Two backends behind `src/data/backend.ts`:** `sandbox.ts` runs the domain
  ops in-browser on seeded data; `supabase.ts` reads tables and writes via RPC.
  Supabase is used only when `VITE_BACKEND=supabase` (plus URL/key).
- **SQL mirrors the domain.** Any rule change in `operations.ts` must be made in
  the PL/pgSQL functions in `supabase/migrations/` too, with tests on both sides.
  Add a new migration file; don't edit applied ones. New functions must be
  revoked from PUBLIC and granted explicitly.
- Seed data is built by running real operations (`src/data/seed.ts`), so it
  always balances. People/institutions are fictional.

## UI conventions
Paper/ink palette with CSS-variable tokens (`src/index.css`, `tailwind.config.js`):
money=released, escrow=held, review=in review. Serif headlines (Newsreader),
IBM Plex Sans/Mono, tabular numbers. No gradients, glow, glassmorphism or emoji.
Shared primitives in `src/components/ui.tsx`; the core visual is `TrancheBar`.

## State (2026-12)
- Branch `claude/app-restructure-product-vision-so6u0l` holds the rebuild; not
  merged, no PR yet.
- Vercel project `fundmeup` (team "Joanathan Packia Singh's projects"): Root
  Directory was changed from `frontend` to the repo root. A push to `main`
  will fail until this branch is merged. Previews run in sandbox mode.
- The Vercel project still has old `VITE_SUPABASE_URL`/`ANON_KEY` env vars from
  the previous app; harmless now because `VITE_BACKEND` isn't set.
- No Supabase project for FundMeUp yet. To go live: apply
  `supabase/migrations/*` then `supabase/seed.sql`, enable email auth, set
  `VITE_BACKEND=supabase` + URL/key on Vercel, and promote a verifier with
  `update profiles set role='verifier' where email='…'`.

## Not built yet
- Real payments: `donate()` is test mode. In production, call it from a
  Razorpay/Stripe webhook with the service role and revoke it from `anon`.
- Bank payouts to institutions (payouts are ledger entries only).
- Institution registry (identity is email domain + manual verifier check).
