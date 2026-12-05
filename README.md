<h1>FundMeUp</h1>

<p><b>Scholarships held in an on-chain escrow and released one milestone at a time.</b><br>
A donor's gift moves only when the student does: a fee paid, a semester passed, checked by an AI reader and signed off by a verifier.</p>

[![contracts](https://github.com/JoanathanPS/FundMeUp/actions/workflows/contracts.yml/badge.svg)](https://github.com/JoanathanPS/FundMeUp/actions/workflows/contracts.yml)
[![api](https://github.com/JoanathanPS/FundMeUp/actions/workflows/api.yml/badge.svg)](https://github.com/JoanathanPS/FundMeUp/actions/workflows/api.yml)
[![web](https://github.com/JoanathanPS/FundMeUp/actions/workflows/web.yml/badge.svg)](https://github.com/JoanathanPS/FundMeUp/actions/workflows/web.yml)

**Live:** https://fundmeup.joanathan.in (Base Sepolia testnet; donate, submit a proof and approve it, no wallet needed)<br>
**Original hackathon build:** https://fundmeup.vercel.app (branch [`v1-hackathon`](https://github.com/JoanathanPS/FundMeUp/tree/v1-hackathon))

![Scrolling the home page: the cap is thrown, then one gift travels from escrow to release](docs/scroll.gif)

---

## Live on Base Sepolia

Both contracts are deployed and source-verified (Sourcify, exact match). Every button on the site ends in a transaction you can open.

| Contract | Address | |
|---|---|---|
| `FundMeUp` (milestone escrow) | [`0xcAa57442E2281bcfcc59b22FD00EF2e977346260`](https://sepolia.basescan.org/address/0xcAa57442E2281bcfcc59b22FD00EF2e977346260) | [verified source](https://repo.sourcify.dev/84532/0xcAa57442E2281bcfcc59b22FD00EF2e977346260) |
| `StudentIdentity` (soulbound credential) | [`0xd5a12f4670c7D7817fA0505200A396b2a0BB3870`](https://sepolia.basescan.org/address/0xd5a12f4670c7D7817fA0505200A396b2a0BB3870) | [verified source](https://repo.sourcify.dev/84532/0xd5a12f4670c7D7817fA0505200A396b2a0BB3870) |

One scholarship's life, as real transactions:

| Step | Event | Transaction |
|---|---|---|
| A verifier checks enrolment and mints the credential | `StudentVerified` | [0xde8e…f990](https://sepolia.basescan.org/tx/0xde8e470c5fc7948dd7bc95c62c7f9e31faa2675ef46d4649ac2294dcc976f990) |
| The student opens a scholarship with weighted milestones | `ScholarshipCreated` | [0xb0f0…b1d7](https://sepolia.basescan.org/tx/0xb0f0035760dc9bd2d640a569873f5c2d16af20e82af03df4da532103cef5b1d7) |
| A donor funds it; the ETH sits in escrow | `Funded` | [0x1e47…19b5](https://sepolia.basescan.org/tx/0x1e476ab79e2503ff3835bb90d5fc6e437bbf5d45c6592b1072375f418c5419b5) |
| The student submits a receipt (IPFS CID on-chain) | `ProofSubmitted` | [0xb82b…b244](https://sepolia.basescan.org/tx/0xb82be9b9fde2a1e8bf79d14eeb97c4ad6936eb1942428e1a55725f91cd6cb244) |
| A verifier sends a bad proof back | `MilestoneRejected` | [0xfb70…cfff](https://sepolia.basescan.org/tx/0xfb709dfa86c50b96bbfce220880df6310d4a29b8d7f0c2722ba9ee0d10f5cfff) |
| A verifier approves; that share unlocks | `MilestoneApproved` | [0x8675…91d4](https://sepolia.basescan.org/tx/0x86758d7075b1c6619942e0f7d55e54917907ed68a45dab7fcacb68a5decb91d4) |
| The student pulls the released money | `Withdrawn` | [0xe0d9…514f](https://sepolia.basescan.org/tx/0xe0d9679f8df93aa62d595c679e43a918f2fb026e900328a9f81ba2685f40514f) |

## What happens to a gift

1. **Fund.** A donor picks a student and sends ETH to the `FundMeUp` contract. It sits in escrow; nobody, including us, can move it on a whim.
2. **Prove.** The student uploads a fee receipt or marksheet for the next milestone. The file is stored by content hash (an IPFS CID), read into structured fields, and checked against the record.
3. **Release.** A verifier reviews the document next to the checks and approves. The contract unlocks that milestone's share. If the student drops out or the deadline passes, anyone can trigger pro-rata refunds.

![On the live site: a gasless donation confirms on-chain, a proof is submitted, and it lands on the verifier desk with every check shown](docs/demo.gif)

| | |
|---|---|
| ![Scholarship page](docs/screenshots/scholarship.png) | ![Verifier desk](docs/screenshots/verifier-desk.png) |
| A scholarship: the track shows each milestone's weight and how much of it is released, the timeline says what is locked, in review or paid. | The verifier desk: the document, the fields read from it, and every check with the values it compared. |
| ![How a gift travels](docs/screenshots/story.png) | ![Dark theme](docs/screenshots/home-dark.png) |
| The home page tells the escrow story with a real scholarship from the chain. | Light and dark themes. |

<p align="center">
  <img src="docs/screenshots/mobile-scholarship.png" width="260" alt="Scholarship on a phone">
  <img src="docs/screenshots/mobile-verify.png" width="260" alt="Verifier desk on a phone">
  <img src="docs/screenshots/mobile-home.png" width="260" alt="Home on a phone">
</p>

## How a proof is checked

No black-box "looks genuine" score. The extraction step reads the document (Claude with a typed schema when `ANTHROPIC_API_KEY` is set, a rule-based PDF parser otherwise); then plain, deterministic rules compare what was read with the record, and the verifier sees each one:

| Check | Compares |
|---|---|
| File not used before | The content hash against every proof on every scholarship |
| Readable | How many expected fields could be read |
| Right kind of document | Document type against the milestone (a marksheet doesn't prove a fee was paid) |
| Institution matches enrolment | The document's institution against the on-chain credential |
| Name matches student | The name on the document against the scholarship's student |
| Date is plausible | Not in the future, and within a year of the scholarship opening |
| Amount stated | Whether a fee receipt names an amount |

Each check is stored as pass / fail / warn / skip with the values it compared, and the risk score is just the sum of the weights of the checks that did not pass, capped at 100. The checks can't prove a document is authentic, so the desk says so and the verifier still opens it before deciding.

## Architecture

```mermaid
flowchart LR
  W["apps/web<br/>React, Vite, wagmi, viem"] -->|"reads, uploads, SIWE"| A["apps/api<br/>Hono on a Vercel function"]
  W -->|"wallet transactions"| C
  A -->|"demo relayer, gasless txs"| C["packages/contracts<br/>FundMeUp.sol + StudentIdentity.sol<br/>Base Sepolia"]
  C -->|"event logs"| I["indexer<br/>append chain_events, project tables"]
  I --> P[("Postgres<br/>Neon")]
  A --> P
  A -->|"receipts"| AI["AI extraction<br/>Claude or rule-based"]
```

| Piece | What is interesting about it |
|---|---|
| **Escrow contract** (`packages/contracts`) | Weighted milestones in basis points, derived accounting (`unlocked = raised × approved share`, nothing cached), pull payments with a reentrancy guard, a 10% completion bonus, permissionless expiry refunds, roles for admin, verifier and pauser. |
| **Soulbound credential** | ERC-721 + ERC-5192, minted by a verifier after an enrolment check, metadata and SVG fully on-chain. Only credential holders can open a scholarship. |
| **Indexer** (`apps/api/src/indexer`) | Event-sourced: every log is appended to `chain_events` and every other table is a projection. Runs under a Postgres advisory lock and is triggered by reads, so it works on serverless with no worker. The tests drop the projections, replay the log and compare with the contract field by field. |
| **AI proof pipeline** (`apps/api/src/ai`) | Receipt → CIDv1 content address → structured extraction (Claude with a typed schema when a key is set, a PDF text parser otherwise) → seven explainable checks against the record (see above), stored with the values they compared. |
| **Sign-In with Ethereum** | Nonce-based SIWE, JWT session cookie, roles read from the contract so the UI and the chain agree on who is a verifier. |
| **Gasless demo relayer** | Visitors without a wallet can donate, submit a proof and approve it. The API signs real testnet transactions from demo accounts, rate-limited per IP, and recycles released funds back to the demo donor. |
| **Deployment** | `scripts/build-vercel.mjs` writes Vercel's Build Output directly: the static site plus the API bundled by esbuild into one Node function. The database schema migrates itself on first request. |

## Tests

| Suite | What it covers |
|---|---|
| `forge test` (39 tests) | Unit tests, fuzzing, a reentrancy attacker contract, and a handler-based invariant suite: the balance always equals deposits − payouts − refunds, escrow sums match, every claim stays covered, no student is paid more than was unlocked. The invariant suite found a real divide-by-zero bug before launch. |
| `npm test -w @fundmeup/api` (31 tests) | Runs against a real anvil chain and real Postgres: SIWE and nonce replay, the full gasless demo loop, indexer replay equality, the AI checks and their backfill. |
| CI | Three GitHub Actions workflows: contracts (fmt, build, test, gas snapshot, coverage), API (Postgres service + anvil), web (typecheck + build). |

## Run it locally

Needs Node 22, [Foundry](https://getfoundry.sh) and Postgres 16.

```bash
git clone --recurse-submodules https://github.com/JoanathanPS/FundMeUp && cd FundMeUp
```

```bash
npm ci
```

```bash
bash scripts/dev-stack.sh   # Postgres on :54329, anvil on :8545, deploys contracts, seeds 4 demo students
```

```bash
npm run dev:api   # http://localhost:8787/api
```

```bash
npm run dev:web   # http://localhost:5173
```

Set `ANTHROPIC_API_KEY` in `apps/api/.env` to read receipts with Claude instead of the rule-based parser.

## What changed from the hackathon version

FundMeUp was first built in a weekend. That version is kept, untouched apart from its deploy config, on the `v1-hackathon` branch and at https://fundmeup.vercel.app. This rebuild keeps the idea, the name and the pages, and replaces what was underneath.

| Hackathon (v1) | Now |
|---|---|
| Five contract versions; the latest didn't compile | Two contracts, 39 tests, CI on every push |
| Anyone could open a scholarship for any address | Only the student, gated by a soulbound credential |
| No way for donors to get money back | Cancellation, deadline expiry and pro-rata refunds |
| Milestones split equally, push payments | Weighted milestones, pull payments, reentrancy guard |
| `ocrRisk.js` was an empty file | Content-addressed storage, structured extraction, explainable risk rules |
| Duplicated routes and services (V1–V3) | One typed API and an event-sourced indexer |
| A bare AI verdict | Every check shown with the values it compared |
| Mouse glow, price ticker | A milestone timeline you can actually read |

## Credits

Built by **Team Slackly** at a hackathon. Rebuilt by **Joanathan Packia Singh**, who led the original. The hackathon version still runs at [fundmeup.vercel.app](https://fundmeup.vercel.app), and its code lives on the [`v1-hackathon`](https://github.com/JoanathanPS/FundMeUp/tree/v1-hackathon) branch.

### About me

I'm Joanathan, a computer science student who likes building systems end to end, from contracts to the interface. More of my work: **https://www.joanathan.in/**

---

### THE AUTHOR'S NOTE

FundMeUp started at a hackathon with Team Slackly. The question was simple: when you pay toward a student's education, why does the money vanish the moment it leaves your account? We wanted a gift that moves only when the student does (a fee paid, a semester passed), on a record nobody can quietly edit.

That's why it runs on a blockchain. Honestly, Web3 isn't ready for this yet: most students don't have wallets, rupees aren't on-chain, and the rules haven't caught up. So the money here is testnet money. But the escrow logic is real, every release is public, and the contract does exactly what it says. FundMeUp is my case for what education funding could look like once the rails exist.

*Joanathan*

[Read my résumé →](https://joanathan.in/)

---

MIT License
