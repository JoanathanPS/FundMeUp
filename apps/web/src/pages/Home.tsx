import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { eth } from "../lib/format";
import { Jars } from "../components/Jars";
import { Ledger } from "../components/Ledger";
import { ScholarshipRow } from "../components/ScholarshipRow";

export default function Home() {
  const list = useQuery({ queryKey: ["scholarships"], queryFn: () => api.scholarships() });
  const feed = useQuery({ queryKey: ["feed", "home"], queryFn: () => api.feed({ limit: 8 }), refetchInterval: 6000 });
  const stats = useQuery({ queryKey: ["stats"], queryFn: api.stats, refetchInterval: 10000 });

  // Hero specimen: a real scholarship with at least one released milestone.
  const specimen =
    list.data?.find((s) => s.isDemo && s.status === "active" && s.approvedBps > 0) ?? list.data?.[0];

  // One orchestrated moment: jars fill, then the stamp lands.
  const [phase, setPhase] = useState<"empty" | "filled" | "stamped">("empty");
  useEffect(() => {
    if (!specimen) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return setPhase("stamped");
    const a = setTimeout(() => setPhase("filled"), 250);
    const b = setTimeout(() => setPhase("stamped"), 1500);
    return () => (clearTimeout(a), clearTimeout(b));
  }, [specimen?.id]);

  const shown = specimen && {
    ...specimen,
    milestones: specimen.milestones.map((m) => (phase !== "stamped" && m.state === "approved" ? { ...m, state: "pending" as const } : m)),
  };
  const landing = phase === "stamped" ? (specimen?.milestones.findIndex((m) => m.state === "approved") ?? null) : null;

  return (
    <>
      <section className="hero wrap">
        <div className="hero-copy">
          <h1>Money that moves only when the student does.</h1>
          <p className="lede">
            Donors fund a student's scholarship into an escrow contract. Each share is released only after the
            student proves a milestone (a fee paid, a semester passed) and a verifier signs off. Every step is a
            public transaction.
          </p>
          <div className="row" style={{ gap: 12 }}>
            <Link className="btn money" to={specimen ? `/s/${specimen.id}` : "/scholarships"}>Try it without a wallet</Link>
            <Link className="btn ghost" to="/about">How it's built</Link>
          </div>
        </div>

        <figure className="specimen">
          {shown ? (
            <>
              <div className="specimen-head">
                <div>
                  <strong>{specimen.metadata?.studentName}</strong>
                  <span className="faint"> {specimen.metadata?.program}, {specimen.metadata?.institution}</span>
                </div>
                <span className="small num">{eth(specimen.raised)} / {eth(specimen.goal)} ETH</span>
              </div>
              <Jars s={shown} height={220} landing={landing} fillOverride={phase === "empty" ? 0 : undefined} />
              <figcaption className="tiny faint">
                Live from the contract. Each jar is a milestone, sized by its share. Blue means released to the student.
              </figcaption>
            </>
          ) : (
            <div className="skeleton" style={{ height: 300 }} />
          )}
        </figure>
      </section>

      <section className="wrap steps-sec">
        <h2>How a gift travels</h2>
        <ol className="steps">
          <li>
            <h3>Fund</h3>
            <p>You pick a student and send money to the FundMeUp contract. It sits in escrow; nobody, including us, can move it on a whim.</p>
          </li>
          <li>
            <h3>Prove</h3>
            <p>The student uploads a fee receipt or marksheet. An AI check reads it and flags anything off: wrong college, wrong name, a reused file.</p>
          </li>
          <li>
            <h3>Release</h3>
            <p>A verifier approves, and the contract unlocks that milestone's share. If the student drops out, unreleased money goes back to donors.</p>
          </li>
        </ol>
      </section>

      <section className="wrap roles">
        <div className="roles-intro">
          <h2>Play every part</h2>
          <p className="muted">No wallet needed. The demo signs real testnet transactions for you, so you can follow one scholarship from first donation to release.</p>
        </div>
        <ul className="role-list">
          <li>
            <Link to={specimen ? `/s/${specimen.id}` : "/scholarships"}>
              <strong>Donor</strong>
              <span>Put test ETH into a student's escrow and watch the jars fill.</span>
            </Link>
          </li>
          <li>
            <Link to="/student">
              <strong>Student</strong>
              <span>Submit a sample fee receipt and see what the AI check makes of it.</span>
            </Link>
          </li>
          <li>
            <Link to="/verify">
              <strong>Verifier</strong>
              <span>Review flagged proofs, then stamp them approved or send them back.</span>
            </Link>
          </li>
        </ul>
      </section>

      <section className="wrap split">
        <div>
          <div className="row" style={{ alignItems: "baseline", marginBottom: 18 }}>
            <h2>The ledger</h2>
            <span className="spacer" />
            <Link to="/ledger" className="small">Full ledger</Link>
          </div>
          {stats.data && (
            <p className="muted" style={{ marginBottom: 18 }}>
              {eth(stats.data.escrowed)} ETH held in escrow across {stats.data.scholarships} scholarships.{" "}
              {stats.data.milestonesApproved} {stats.data.milestonesApproved === 1 ? "milestone has" : "milestones have"} been approved so far.
            </p>
          )}
          <Ledger events={feed.data} />
        </div>
        <div>
          <div className="row" style={{ alignItems: "baseline", marginBottom: 18 }}>
            <h2>Students</h2>
            <span className="spacer" />
            <Link to="/scholarships" className="small">All scholarships</Link>
          </div>
          <div className="srows compact">
            {list.data?.slice(0, 3).map((s) => <ScholarshipRow key={s.id} s={s} />) ?? <div className="skeleton" style={{ height: 240 }} />}
          </div>
        </div>
      </section>
    </>
  );
}
