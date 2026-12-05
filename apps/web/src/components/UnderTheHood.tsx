import { useConfig, AddressLink } from "../lib/hooks";

/**
 * The engineering story, as the last chapter of the home page rather than a page of its own:
 * architecture, the four things worth knowing and credits. The author's note closes the page.
 */
export function UnderTheHood() {
  const { data: cfg } = useConfig();
  return (
    <section id="under-the-hood" className="wrap about" aria-labelledby="uth-title">
      <header className="page-head">
        <h2 id="uth-title" className="page-title">Under the hood</h2>
        <p className="muted">
          FundMeUp began as a weekend hackathon project. This version keeps the idea, the name and the pages, and
          rebuilds everything underneath: contracts, backend, indexer and interface.
        </p>
      </header>

      <section className="arch" aria-label="Architecture">
        <div className="arch-col">
          <div className="arch-box"><strong>Web app</strong><span>React, Vite, wagmi and viem. Wallet sign-in, live ledger, verifier desk.</span></div>
        </div>
        <div className="arch-arrow" aria-hidden>reads / uploads</div>
        <div className="arch-col">
          <div className="arch-box"><strong>API</strong><span>Hono on Node. Sign-In with Ethereum, file store with IPFS CIDs, AI proof checks, gasless demo relayer.</span></div>
          <div className="arch-box"><strong>Indexer</strong><span>Copies every contract event into Postgres and rebuilds the read model from it.</span></div>
          <div className="arch-box quiet"><strong>Postgres</strong><span>Events, projections, files, AI reviews.</span></div>
        </div>
        <div className="arch-arrow" aria-hidden>transactions / logs</div>
        <div className="arch-col">
          <div className="arch-box chain"><strong>FundMeUp.sol</strong><span>Milestone escrow on Base Sepolia.</span></div>
          <div className="arch-box chain"><strong>StudentIdentity.sol</strong><span>Soulbound enrolment credential (ERC-5192).</span></div>
        </div>
      </section>
      {cfg && (
        <p className="small faint" style={{ marginTop: 12 }}>
          Escrow contract <AddressLink address={cfg.fundMeUp}>{cfg.fundMeUp}</AddressLink>. Proof extraction: {cfg.aiExtractor === "rules-v1" ? "rule-based" : cfg.aiExtractor}.
        </p>
      )}

      <section className="facts">
        <article>
          <h3>The escrow</h3>
          <p>Milestones carry weights that add up to 100%. Released money is derived, never stored: <code>raised × approved share</code>, minus a 10% completion bonus held until the last milestone. Payouts are pull-based and guarded against reentrancy. If a student drops out or the deadline passes, anyone can trigger refunds, so donors never wait on an admin.</p>
        </article>
        <article>
          <h3>Proven, not promised</h3>
          <p>39 Foundry tests, including fuzzing and an invariant suite that throws random sequences of donations, approvals, cancellations and refunds at the contract and checks after every call that no wei is created or lost and that everyone owed money can be paid. It caught a real bug before launch.</p>
        </article>
        <article>
          <h3>An indexer you can replay</h3>
          <p>Contract events are appended to a table and every other table is a projection of it. The test suite deletes the projections, replays the log and checks the rebuilt state matches the contract field for field. Reads trigger catch-up passes under a Postgres advisory lock, so it runs serverless.</p>
        </article>
        <article>
          <h3>AI that shows its work</h3>
          <p>Uploaded receipts are stored by content hash and read into structured fields (by Claude when an API key is set, otherwise a rule-based PDF parser). Then plain rules compare them with the record: the on-chain enrolment credential, the student's name, the date, and every file submitted before. The verifier sees each rule, passed or failed, with the values it compared. No black-box score.</p>
        </article>
      </section>

      <section className="credits">
        <h3>Team Slackly</h3>
        <p>
          FundMeUp was first built by Team Slackly at a hackathon. The rebuild is by Joanathan Packia Singh, who led the
          original. The hackathon version still runs at{" "}
          <a href="https://fundmeup.vercel.app" target="_blank" rel="noreferrer">fundmeup.vercel.app</a>, and its code lives
          on the <a href="https://github.com/JoanathanPS/FundMeUp/tree/v1-hackathon" target="_blank" rel="noreferrer">v1-hackathon branch</a>.
        </p>
      </section>
    </section>
  );
}

/** The last word on the page, after the cap has come back down. */
export function AuthorNote() {
  return (
    <div className="wrap note-wrap">
      <section id="note" className="note" aria-labelledby="note-title">
        <h3 id="note-title" className="note-label">The author's note</h3>
        <p>
          FundMeUp started at a hackathon with Team Slackly. The question was simple: when you pay toward a student's
          education, why does the money vanish the moment it leaves your account? We wanted a gift that moves only when the
          student does (a fee paid, a semester passed), on a record nobody can quietly edit.
        </p>
        <p>
          That's why it runs on a blockchain. Honestly, Web3 isn't ready for this yet: most students don't have wallets,
          rupees aren't on-chain, and the rules haven't caught up. So the money here is testnet money. But the escrow logic
          is real, every release is public, and the contract does exactly what it says. FundMeUp is my case for what
          education funding could look like once the rails exist.
        </p>
        <div className="note-sign">
          <span className="sig">Joanathan</span>
          <a href="https://www.joanathan.in/" target="_blank" rel="noreferrer">Read my résumé →</a>
        </div>
      </section>
    </div>
  );
}
