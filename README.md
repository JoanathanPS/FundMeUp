<h1>FundMeUp</h1>

<p><b>Scholarships held in an on-chain escrow and released one milestone at a time.</b><br>
A donor's gift moves only when the student does: a fee paid, a semester passed, checked by an AI reader and signed off by a verifier.</p>

[![contracts](https://github.com/JoanathanPS/FundMeUp/actions/workflows/contracts.yml/badge.svg)](https://github.com/JoanathanPS/FundMeUp/actions/workflows/contracts.yml)
[![api](https://github.com/JoanathanPS/FundMeUp/actions/workflows/api.yml/badge.svg)](https://github.com/JoanathanPS/FundMeUp/actions/workflows/api.yml)
[![web](https://github.com/JoanathanPS/FundMeUp/actions/workflows/web.yml/badge.svg)](https://github.com/JoanathanPS/FundMeUp/actions/workflows/web.yml)

**Live:** https://fundmeup.joanathan.in (Base Sepolia testnet; click Donate without a wallet)<br>
**Original hackathon build:** https://fundmeup.vercel.app (branch [`v1-hackathon`](https://github.com/JoanathanPS/FundMeUp/tree/v1-hackathon))

![A donation landing in escrow, then a verifier approving a milestone](docs/demo.gif)

---

## What happens to a gift

1. **Fund.** A donor picks a student and sends ETH to the `FundMeUp` contract. It sits in escrow.
2. **Prove.** The student uploads a fee receipt or marksheet for the next milestone. The file is stored by content hash (an IPFS CID), read into structured fields, and scored by plain risk rules.
3. **Release.** A verifier reviews the document next to the AI report and approves. The contract unlocks that milestone's share. If the student drops out or the deadline passes, anyone can trigger pro-rata refunds.

Every step is a public transaction you can open on the block explorer.

| | |
|---|---|
| ![Scholarship page](docs/screenshots/scholarship.png) | ![Verifier desk](docs/screenshots/verifier-desk.png) |
| Each milestone is a jar: width is its share, fill is funding, solid blue is released. | The verifier desk shows the receipt, what was read from it and every rule that fired. |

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
| **AI proof pipeline** (`apps/api/src/ai`) | Receipt → CIDv1 content address → structured extraction (Claude with a typed schema when a key is set, a PDF text parser otherwise) → explainable rules: institution or name mismatch, reused document, future date, wrong document type. Each fired rule is shown with its weight. |
| **Sign-In with Ethereum** | Nonce-based SIWE, JWT session cookie, roles read from the contract so the UI and the chain agree on who is a verifier. |
| **Gasless demo relayer** | Visitors without a wallet can donate, submit a proof and approve it. The API signs real testnet transactions from demo accounts, rate-limited per IP, and recycles released funds back to the demo donor. |
| **Deployment** | `scripts/build-vercel.mjs` writes Vercel's Build Output directly: the static site plus the API bundled by esbuild into one Node function. The database schema migrates itself on first request. |

## Tests

| Suite | What it covers |
|---|---|
| `forge test` (39 tests) | Unit tests, fuzzing, a reentrancy attacker contract, and a handler-based invariant suite: the balance always equals deposits − payouts − refunds, escrow sums match, every claim stays covered, no student is paid more than was unlocked. The invariant suite found a real divide-by-zero bug before launch. |
| `npm test -w @fundmeup/api` (26 tests) | Runs against a real anvil chain and real Postgres: SIWE and nonce replay, the full gasless demo loop, indexer replay equality, the AI risk rules. |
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
| Mouse glow, price ticker | A milestone timeline you can actually read |

## Credits

Built by **Team Slackly** at a hackathon. Rebuilt by **Joanathan Packia Singh**, who led the original.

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
