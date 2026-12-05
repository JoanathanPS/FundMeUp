# FundMeUp contracts

Two contracts, written in Solidity and tested with Foundry.

| Contract | What it does |
|---|---|
| `StudentIdentity.sol` | A soulbound credential (ERC-721 + [ERC-5192](https://eips.ethereum.org/EIPS/eip-5192)) that a verifier mints to a student once their enrolment checks out. It can't be transferred, and its metadata (an SVG card) is stored fully on-chain. |
| `FundMeUp.sol` | Milestone escrow. Donors fund a scholarship. Each milestone's share is unlocked only after the student submits proof and a verifier approves it. |

## How the money moves

```
 donor ──fund()──▶ ┌──────────── escrow ────────────┐
                   │ milestone 1  50%  ✔ approved    │──▶ 45% claimable by student
                   │ milestone 2  30%  ⏳ submitted   │      (5% held as completion bonus)
                   │ milestone 3  20%  · pending     │
                   └─────────────────────────────────┘
   last milestone approved ──▶ everything left, bonus included, goes to the student
   cancelled / expired     ──▶ everything not yet unlocked goes back to donors, pro rata
```

- **Gated:** only a wallet with an active `StudentIdentity` can open a scholarship.
- **Weighted milestones:** shares are set up front in basis points and must total 100%.
- **Completion bonus:** 10% of each unlocked share is held back until the last milestone. (In v1 this was called "auto-savings".)
- **Refunds without permission:** once the deadline plus a 7-day review window has passed, *anyone* can call `cancelExpired`. Donors never have to wait on an admin.
- **Pull payments:** `withdraw` and `refund` follow checks-effects-interactions and are `nonReentrant`.
- **Pause stops money in, never money out:** `pause` blocks `fund`, `createScholarship` and `submitProof`. Withdrawals and refunds keep working.
- **Derived accounting:** `unlocked = raised × approvedBps / 10000`. Both inputs only ever grow, so the student's claimable balance can never go negative. Nothing is pushed or cached that could drift out of sync.

## Tests

```bash
forge test                       # unit + fuzz (1k runs) + invariants
FOUNDRY_PROFILE=ci forge test    # 10k fuzz runs, deeper invariant runs
forge coverage --no-match-coverage "(test|script)/"
```

The invariant suite (`test/invariant/`) drives the contract through random sequences of create, fund, submit, approve, reject, withdraw, cancel, refund, expire and time warps. After every call it checks four things:

1. `balance == deposits − student payouts − refunds` (no wei created or lost)
2. the `escrowed()` values of all scholarships add up to the contract balance
3. **solvency:** the student's claim plus every outstanding refund is always covered
4. a student is never paid more than was unlocked, and never more than was raised

It already caught one real bug. Calling `refundableOf` on a scholarship cancelled before any funding divided by zero. The regression test is `test_refundableOf_zeroWhenNothingRaised`.

## What changed from the hackathon version (v1)

The original `FundMeUpV3.sol` is preserved on the `v1-hackathon` branch. The rewrite fixes these problems:

| v1 | now |
|---|---|
| Didn't compile (a typo in a function name) | CI builds, formats and tests on every push |
| Anyone could open a scholarship for any address | The student opens their own, gated by a soulbound credential |
| Donors had no refund path if a student dropped out | Cancel, deadline expiry and pro-rata refunds |
| Milestones were split equally | Weighted milestones (e.g. tuition 50%, semester 30%, books 20%) |
| Push payments inside approval logic | Pull payments plus a reentrancy guard (tested with an attacker contract) |
| A single owner could do everything | Role-based access: admin, verifier, pauser |
| An O(n²) donor loop inside `fund()` | O(1) donor tracking |

## Deploy

```bash
cp .env.example .env   # PRIVATE_KEY, RELAYER, BASESCAN_API_KEY
source .env
forge script script/Deploy.s.sol --rpc-url base_sepolia --broadcast --verify
```
