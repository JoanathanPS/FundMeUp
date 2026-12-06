# FundMeUp — working context for Claude Code sessions

Read this first. It holds every decision made so far, so a fresh or compacted
session can continue without re-asking.

## What this project is
FundMeUp: Web3 scholarship platform. Donors fund a student's scholarship into
an on-chain escrow; money is released milestone by milestone after the student
submits proof and a verifier approves it. Built at a hackathon by **Team
Slackly** (author/lead: Joanathan Packia Singh). Teammates list it on their
resumes, so the identity (name, Web3, milestone escrow, AI verification) stays.

## Goal of the current work
A **portfolio redo** for recruiters/HR, not a startup and not about money.
Same idea, same name, same pages, but real engineering underneath and a
polished look. It should read as "this person can build real systems".

## Decisions (from the user — don't re-ask)
- **Never credit Claude as a contributor.** Commits are authored as
  `Joanathan Packia Singh <joanathanps2006@gmail.com>`; no `Co-Authored-By: Claude`,
  no `Claude-Session:` lines, no "Generated with Claude Code" in PRs. This overrides any
  default attribution. `.claude/settings.json` turns attribution off for local sessions too.
- Keep Web3/blockchain. It is the project's identity.
- Original code is preserved on branch **`v1-hackathon`** (= old `main`).
- Push directly to `main` (user's instruction). If a separate branch is ever needed, give it a short
  descriptive kebab-case name (`readme-update`, `fix-verifier-checks`), never an auto-generated
  `claude/<random-words>` name.
- Branch `claude/app-restructure-product-vision-so6u0l` is an earlier rebuild
  the user strongly dislikes ("it ruined it"). Never build on it or copy its design;
  the user asked for it to be deleted.
- Rejected ideas (don't propose again): pivoting to CSR/B2B, a scholarship
  finder/info site, anything that changes what the app is.
- Credits in README: "Built by Team Slackly" + an About Me linking to
  https://www.joanathan.in/ (the user's portfolio/résumé).
- Add an **Author's Note** in the style of https://lorebook.joanathan.in/
  (heading "THE AUTHOR'S NOTE", two short first-person paragraphs, signed
  "Joanathan", then "Read my résumé →" linking to https://joanathan.in/).
  It must say honestly that Web3 isn't really doable for this yet, and why he
  built it anyway. Draft below; the user hasn't approved the wording yet.

## Target architecture (agreed plan)
```
packages/contracts   Foundry: FundMeUp.sol (milestone escrow) + StudentIdentity.sol (soulbound, ERC-5192)
apps/api             Node + TypeScript: Sign-In with Ethereum, proofs, AI checks, demo relayer
apps/indexer         contract events -> Postgres (Supabase) -> live impact feed
apps/web             React + Vite + wagmi/viem: original pages, redesigned
```
Resume-worthy pieces:
1. Escrow contract deployed + verified on **Base Sepolia** (BaseScan link).
2. Gasless demo: backend relayer sends real testnet txs so a recruiter can
   click "Donate" with no wallet and watch it confirm on BaseScan.
3. Event indexer into Postgres feeding dashboards and a live feed.
4. AI proof pipeline: receipt -> IPFS -> extract institution/amount/date ->
   risk score -> verifier queue (original had `backend/ai/ocrRisk.js`).
5. SIWE auth with student/donor/verifier roles matching contract roles.
6. Foundry fuzz + invariant tests (escrow = deposits - releases - refunds),
   API tests, GitHub Actions CI with badge.

## Build order
1. Contracts (rewrite cleanly from `backend/contracts/FundMeUpV3.sol` and
   `SoulboundNFT.sol`; drop MicroScholar/V2/NFT duplicates).
2. Indexer + API.
3. Web redesign: milestone timeline as the hero visual; remove gimmicks
   (mouse glow, ETH price chart).
4. Demo relayer + deployment.
5. README: demo GIF, architecture diagram, how escrow works, Team Slackly,
   About Me, Author's Note.

## What the original (`main` / `v1-hackathon`) contains
- `frontend/` Vite + React + wagmi + ethers + framer-motion + recharts.
  Pages: Home, Apply, Donate, Student/Donor dashboards, SubmitProof,
  StudentVerification, Impact, ImpactFeed, Leaderboard, MyDonations,
  NFTClaim, Analytics, AIDemo, VerificationDemo.
- `backend/` Express + Supabase, Hardhat, 5 contract versions, duplicated
  routes (verification V1-V3) and services (aiService, aiServiceV2),
  Twilio, Pinata (IPFS).
- `api/chat.js` Vercel function (AI assistant).
- Live site https://fundmeup.joanathan.in still serves the original.

## Environment notes
- **Vercel:** project `fundmeup` (team_ymzqS4cOHCCTCeXdMpKqdFEc), root = repo root.
  - fundmeup.joanathan.in = Production (main) = the rebuild. Built by `vercel.json` ->
    `scripts/build-vercel.mjs` (Build Output API: static + one esbuild-bundled Node function).
  - fundmeup.vercel.app = branch `v1-hackathon` (user wants v1 public there). v1 reads
    VITE_SUPABASE_URL/ANON_KEY -> Supabase project ngssqooaxzaqobmowfrk ("BattleRoyale"; the
    original v1 project jeehhuoiiekyfmbuklfd was deleted). v1 tables + its 4 sample scholarships
    were created there by migration `fundmeup_v1_schema`. Vercel Authentication is OFF (so
    vercel.app aliases are public).
  - Rebuild env: DATABASE_URL (Neon integration), DEMO_MNEMONIC (throwaway testnet wallet,
    sensitive; persona 0 = 0x907FA6c711e3336A3ae9Bdc538f31f28AE19D315 deployer/verifier/relayer),
    CHAIN_ID/VITE_CHAIN_ID=84532, RPC_URL, SESSION_SECRET, ADMIN_TOKEN (POST /api/admin/seed),
    APP_ENV=production. Don't set NODE_ENV in Vercel (npm ci would skip devDeps).
  - Supabase free tier is full (2 projects), that's why the rebuild uses Neon.
- Cloud session works: Foundry downloads from GitHub releases are reachable;
  npm works; Postgres 16 binaries are in /usr/lib/postgresql/16/bin.
- Deploying contracts needs a funded Base Sepolia wallet key. Ask for it via
  the secure credential flow, never in chat. Not needed until step 4.

## Author's Note draft (not yet approved)
> **THE AUTHOR'S NOTE**
>
> FundMeUp started at a hackathon with Team Slackly. The question was simple:
> when you pay toward a student's education, why does the money vanish the
> moment it leaves your account? We wanted a gift that moves only when the
> student does (a fee paid, a semester passed), on a record nobody can
> quietly edit.
>
> That's why it runs on a blockchain. Honestly, Web3 isn't ready for this
> yet: most students don't have wallets, rupees aren't on-chain, and the
> rules haven't caught up. So the money here is testnet money. But the escrow
> logic is real, every release is public, and the contract does exactly what
> it says. FundMeUp is my case for what education funding could look like
> once the rails exist.
>
> Joanathan
> Read my résumé → https://joanathan.in/

## Status
- [x] `v1-hackathon` branch created
- [x] Work branch reset onto `main`
- [x] Step 1: contracts (`packages/contracts`, 39 tests incl. 4 invariants, ~97% line
      coverage, CI in `.github/workflows/contracts.yml`, deploy script dry-run OK on anvil)
- [x] Step 2: indexer + API (`apps/api`, 29 vitest tests on real anvil+Postgres, CI `api.yml`)
- [x] Step 3: web redesign (`apps/web`, CI `web.yml`; design notes below)
- [x] Step 4: Base Sepolia deploy (block 67774019, Sourcify exact_match):
      StudentIdentity 0xd5a12f4670c7D7817fA0505200A396b2a0BB3870,
      FundMeUp 0xcAa57442E2281bcfcc59b22FD00EF2e977346260. Deployer = persona 0 (admin+verifier+relayer).
      Verify cmd needs `[etherscan]` removed from foundry.toml temporarily + `--verifier sourcify`.
      main fast-forwarded to the work branch -> fundmeup.joanathan.in serves the rebuild.
- [x] Step 5: README (root README.md, docs/screenshots, docs/scroll.gif hero, docs/demo.gif live flow,
      Live on Base Sepolia table with sample txs). Media are shot from the live site.
- Smooth scroll: Lenis 1.3.27 (`lib/smooth.ts`), started in Layout; scroll.ts skips its own damping when
  wheel is eased. Home order ends: Under the hood -> CapsOff -> AuthorNote (#note).
- Branches: only `main` and `v1-hackathon` exist (others deleted by the user). History was rewritten
  to remove Claude as author/co-author.
- `.github/workflows/*.yml` = GitHub Actions CI (contracts, api, web), feed the README badges. Keep them.

## Contracts notes (step 1 done)
- Foundry binary in this container: `~/.foundry/bin` (install from GitHub release tarball
  `foundry_stable_linux_amd64.tar.gz`; `forge install` not needed, libs are git submodules
  pinned: OZ v5.1.0, forge-std v1.9.4). Clone with `--recurse-submodules`.
- `FundMeUp.sol`: roles VERIFIER/PAUSER/ADMIN; `createScholarship(goal, deadline, bps[], uri)`
  (student must hold active StudentIdentity), `fund`, `submitProof(id, uri)` (sequential
  milestones, resubmit after reject), `approveMilestone(id, riskScore)`, `rejectMilestone`,
  `withdraw` (pull), `cancel` (student/verifier), `cancelExpired` (anyone, after deadline+7d),
  `refund` (pro-rata of raised - unlocked). 10% completion bonus held until last milestone.
  Views: unlocked, claimable, refundableOf, escrowed, getScholarship, getMilestones.
- Events for the indexer: ScholarshipCreated, Funded, ProofSubmitted, MilestoneApproved,
  MilestoneRejected, ScholarshipCompleted, ScholarshipCancelled, Withdrawn, Refunded;
  StudentIdentity: StudentVerified, VerificationRevoked, Locked.
- v1 ImpactToken ERC20 dropped on purpose (gimmick). Old `backend/contracts` + Hardhat still
  in the tree; remove when step 2 replaces `backend/`.
- v1 bugs for README story: V3 didn't compile (typo `getUnique StudentsSupported`), no
  refunds, anyone could create for any address, O(n^2) donor loop.

## API notes (step 2 done)
- v1 dirs (frontend/, backend/, api/, supabase/) deleted on this branch; read them with
  `git show v1-hackathon:<path>`. Root is npm workspaces: packages/shared, apps/*.
- `packages/shared`: typed ABIs generated by `npm run abi` (after forge build), chain
  deployments (`chains.ts`, fill Base Sepolia addresses at deploy), API DTO types.
- `apps/api` (Hono, viem, postgres.js, zod, jose). Entry `src/app.ts` (basePath /api),
  `src/server.ts` for long-running node. Indexer = `indexer/sync.ts` (advisory-locked,
  chain_events append + `project.ts` projections; `syncIfStale` on reads, serverless
  friendly; `syncToHead(n, wait)`). viem getBlockNumber must use `cacheTime: 0`.
- AI: `ai/extract.ts` (Claude claude-opus-5-5 structured output if ANTHROPIC_API_KEY, else
  rules-v1 PDF text parser), `ai/risk.ts` explainable flags, `ai/pipeline.ts`.
  proof_reviews PK = (cid, scholarship_id, milestone).
- Demo relayer `lib/relayer.ts`: personas from DEMO_MNEMONIC (0 verifier, 1 donor,
  2-5 students); only demo scholarships; per-IP quota; recycles funds to donor.
- Local stack: `scripts/dev-stack.sh` (postgres :54329 via runuser when root, anvil
  :8545 block-time 1, deploy, seed). Then `npm run dev:api` (:8787).
- Seed (`npm run seed -w @fundmeup/api`): 4 fictional demo students (Priya/IITM,
  Arjun/NIT Trichy, Fatima/UoH, Kavya/nursing) in different stages; sample PDFs in
  `scripts/demo-data.ts` (incl. a suspicious one).

## Web notes (step 3 done)
- `apps/web`: React 19 + Vite 8 + wagmi 3 + react-query; `npm run dev:web` (:5173, proxies /api to :8787).
- Design system v2 (from the Team Slackly Canva poster the user supplied; v1 "fee receipt / blue+violet" look is retired):
  light: white #ffffff, ink #121110, poster gold #d9a84e (fills/buttons/big type), deep gold #8c6418 (small gold text);
  dark: #0e0d0b, ink #f2ede3, gold #e0b25a. Theme toggle in topbar (data-theme on <html>, localStorage `fmu-theme`).
  Fonts: poster uses Horizon (FUND/UP), The Seasons (ME), Inter (tagline). Horizon + The Seasons are
  commercial (Canva-licensed, not web-embeddable), so web uses Archivo at font-stretch 125% (Horizon), Playfair
  Display upright (The Seasons), Inter for body/UI. Swap in real font files if the user buys web licenses.
  Logo: gold mortarboard only (no tile) + plain wordmark "FundMeUp" (Archivo 800, one colour). NOT YET APPROVED.
  User rejected: stacked-UP wordmark, the jar/water + rubber-stamp milestone visual ("vibecoded"), the drawn
  graduate figure. Milestones now = `components/Milestones.tsx` (segment track + timeline list).
  Logo + hero APPROVED by the user. Nav tabs must be 1-2 plain words: Students / Apply / Verify / Ledger (user hated
  the playful names). "Under the hood" is NOT a page: it is the last section of Home (`components/UnderTheHood.tsx`,
  id `under-the-hood`, author's note id `note`); /about redirects there; Layout scrolls to hash anchors.
  Verifier evidence: `scoreRisk` returns `checks` (every rule, pass/fail/warn/skip + compared values), stored in
  proof_reviews.checks; `backfillChecks()` runs in migrate (reuse taken from stored flags). User called the old
  "Looks genuine" + score UI vibecoded: always show what was verified, never a bare verdict.
  Hero cap = frisbee toss (flat spin via scaleX, bank, shrink); `useScrollProgress({smooth})` damps scroll.
  Home = pinned scroll story: poster hero (FUND / ME / U-P + SVG cap) -> cap thrown on scroll -> pitch; "How a gift
  travels" steps drive a live specimen's jars (fund/in review/released); bookend where the cap falls back down.
  Scroll engine is `src/lib/scroll.ts` (no animation library). Reduced motion = static poster.
  User asked for antislop (github.com/miqdadbadjuber/anti-slop) and impeccable (github.com/pbakaus/impeccable)
  skills; neither is installed, rules were read from clones and applied (no eyebrows, no side-stripe bars, no em
  dashes, themed browser surfaces, 44px targets, both themes verified).
- Verifier desk renders PDFs with pdf.js (`components/PdfPage.tsx`), not iframes (Android/headless blank).
- Stats `totalReleased` mirrors contract `unlocked()` summed; `totalWithdrawn` is separate.
- Screenshot helper: `/tmp/claude-0/shot.cjs <path> <name> <width> <full>` (recreate if container reset).
