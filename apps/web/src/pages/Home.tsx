import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { ScholarshipDTO } from "@fundmeup/shared";
import { api } from "../lib/api";
import { eth } from "../lib/format";
import { prefersReducedMotion, span, useScrollProgress } from "../lib/scroll";
import { Cap } from "../components/Cap";
import { Milestones } from "../components/Milestones";
import { Ledger } from "../components/Ledger";
import { ScholarshipRow } from "../components/ScholarshipRow";
import { AuthorNote, UnderTheHood } from "../components/UnderTheHood";

export default function Home() {
  const list = useQuery({ queryKey: ["scholarships"], queryFn: () => api.scholarships() });
  const feed = useQuery({ queryKey: ["feed", "home"], queryFn: () => api.feed({ limit: 8 }), refetchInterval: 6000 });
  const stats = useQuery({ queryKey: ["stats"], queryFn: api.stats, refetchInterval: 10000 });

  // A real scholarship to tell the story with: one that already has a released milestone.
  const specimen =
    list.data?.find((s) => s.isDemo && s.status === "active" && s.approvedBps > 0) ?? list.data?.[0];
  const tryHref = specimen ? `/s/${specimen.id}` : "/scholarships";

  return (
    <>
      <PosterHero tryHref={tryHref} />
      <GiftStory specimen={specimen} />

      <section className="wrap roles">
        <div className="roles-intro">
          <h2>Play every part</h2>
          <p className="muted">No wallet needed. The demo signs real testnet transactions for you, so you can follow one scholarship from first donation to release.</p>
        </div>
        <ul className="role-list">
          <li>
            <Link to={tryHref}>
              <strong>Donor</strong>
              <span>Put test ETH into a student's escrow and watch the escrow fill.</span>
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
            <h2>Ledger</h2>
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

      <UnderTheHood />
      <CapsOff tryHref={tryHref} />
      <AuthorNote />
    </>
  );
}

/**
 * The poster, then the throw. The section is pinned for a little under two screens of
 * scrolling: the cap flies up spinning, FUND / ME / UP drift apart, and the pitch
 * settles into the space they leave.
 */
function PosterHero({ tryHref }: { tryHref: string }) {
  const section = useRef<HTMLElement>(null);
  const cap = useRef<SVGSVGElement>(null);
  const fund = useRef<HTMLSpanElement>(null);
  const me = useRef<HTMLSpanElement>(null);
  const up = useRef<HTMLSpanElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const cue = useRef<HTMLParagraphElement>(null);

  useScrollProgress(
    section,
    (p) => {
      if (prefersReducedMotion()) return;
      const toss = span(p, 0.02, 0.5);
      const apart = span(p, 0.06, 0.45);
      const pitch = span(p, 0.3, 0.6);
      if (cap.current) {
        // A frisbee, not a coin: the board stays level and spins flat (horizontal squash = spin
        // about the vertical axis), banks a little into the curve, and shrinks as it sails off
        // up and to the right. Every term is a smooth function of t, so there are no snaps.
        const t = toss;
        const x = 34 * t + 10 * Math.sin(t * Math.PI);
        const y = -78 * Math.pow(t, 1.15) - 6 * Math.sin(t * Math.PI);
        const spin = 0.7 + 0.3 * Math.cos(t * Math.PI * 5);
        const bank = -10 * Math.sin(t * Math.PI) - 6 * t;
        const scale = 1 - 0.55 * t;
        cap.current.style.transform = `translate(${x}vw, ${y}vh) rotate(${bank}deg) scale(${scale * spin}, ${scale})`;
        cap.current.style.opacity = String(1 - span(p, 0.42, 0.5));
      }
      const fade = String(1 - apart * 0.88);
      if (fund.current) (fund.current.style.transform = `translateX(${-apart * 26}vw)`), (fund.current.style.opacity = fade);
      if (up.current) (up.current.style.transform = `translateX(${apart * 26}vw)`), (up.current.style.opacity = fade);
      if (me.current) (me.current.style.transform = `translateY(${apart * 8}vh)`), (me.current.style.opacity = fade);
      if (cue.current) cue.current.style.opacity = String(1 - span(p, 0, 0.06));
      if (copy.current) {
        copy.current.style.opacity = String(pitch);
        copy.current.style.transform = `translateY(${(1 - pitch) * 36}px)`;
        copy.current.style.pointerEvents = pitch > 0.5 ? "auto" : "none";
      }
    },
    { pinned: true, smooth: 0.12 },
  );

  return (
    <section className="toss" ref={section}>
      <div className="toss-stage">
        <h1 className="sr">FundMeUp: money that moves only when the student does</h1>
        <div className="poster" aria-hidden>
          <span className="p-fund" ref={fund}>FUND</span>
          <span className="p-me" ref={me}>ME</span>
          <span className="p-up" ref={up}><span>U</span><span>P</span></span>
          <Cap className="p-cap" ref={cap} />
        </div>
        <p className="toss-cue" ref={cue}>Scroll to throw the cap</p>

        <div className="toss-copy" ref={copy}>
          <p className="toss-title">Money that moves only when the student does.</p>
          <p className="lede">
            Donors fund a student's scholarship into an escrow contract. Each share is released only after the student
            proves a milestone (a fee paid, a semester passed) and a verifier signs off. Every step is a public
            transaction.
          </p>
          <div className="row" style={{ gap: 12, justifyContent: "center" }}>
            <Link className="btn money" to={tryHref}>Try it without a wallet</Link>
            <Link className="btn ghost" to="/#under-the-hood">Under the hood</Link>
          </div>
        </div>
      </div>
    </section>
  );
}

const STEPS = [
  {
    title: "Fund",
    body: "You pick a student and send money to the FundMeUp contract. It sits in escrow; nobody, including us, can move it on a whim.",
  },
  {
    title: "Prove",
    body: "The student uploads a fee receipt or marksheet. An AI check reads it and flags anything off: wrong college, wrong name, a reused file.",
  },
  {
    title: "Release",
    body: "A verifier approves, and the contract unlocks that milestone's share. If the student drops out, unreleased money goes back to donors.",
  },
] as const;

/**
 * Three steps on the left, one real scholarship pinned on the right. Whichever step is
 * in the middle of the screen decides what the milestones show: filled, proof in review, released.
 */
function GiftStory({ specimen }: { specimen?: ScholarshipDTO }) {
  const [step, setStep] = useState(-1);
  const items = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    if (prefersReducedMotion()) return setStep(2);
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setStep(Number((e.target as HTMLElement).dataset.step));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    items.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  const shown =
    specimen &&
    ({
      ...specimen,
      milestones: specimen.milestones.map((m, i) => ({
        ...m,
        state: i === 0 && step === 1 ? "submitted" : i === 0 && step >= 2 ? "approved" : "pending",
      })),
    } as ScholarshipDTO);

  return (
    <section className="wrap story-sec">
      <div className="story-steps">
        <h2>How a gift travels</h2>
        <ol>
          {STEPS.map((s, i) => (
            <li key={s.title} data-step={i} ref={(el) => void (items.current[i] = el)} className={step === i ? "on" : ""}>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
      <div className="story-pin">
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
              <Milestones s={shown} landing={step === 2 ? 0 : null} fillOverride={step < 0 ? 0 : undefined} />
              <figcaption className="tiny faint">
                {step < 1
                  ? "Each segment is a milestone, sized by its share. Gold is money held in escrow."
                  : step === 1
                    ? "A receipt is in review. Nothing moves until a verifier decides."
                    : "Approved: that share is released to the student. The rest stays in escrow."}
              </figcaption>
            </>
          ) : (
            <div className="skeleton" style={{ height: 300 }} />
          )}
        </figure>
      </div>
    </section>
  );
}

/** Bookend: when the last milestone clears, the cap comes back down. */
function CapsOff({ tryHref }: { tryHref: string }) {
  const section = useRef<HTMLElement>(null);
  const cap = useRef<SVGSVGElement>(null);
  useScrollProgress(
    section,
    (p) => {
      if (!cap.current || prefersReducedMotion()) return;
      const fall = span(p, 0.1, 0.9);
      // drops from above the fold, unspinning, with a small settle at the end
      const settle = Math.sin(span(p, 0.82, 1) * Math.PI) * 2.5;
      // floats back down the way it left: spinning flat, slowing as it lands
      const spin = 0.7 + 0.3 * Math.cos((1 - fall) * Math.PI * 4);
      cap.current.style.transform = `translate(${(1 - fall) * 18}vw, ${(1 - fall) * -60 - settle}vh) rotate(${(1 - fall) * 12}deg) scale(${spin}, 1)`;
      cap.current.style.opacity = String(span(p, 0, 0.2));
    },
    { endAt: 0.2, smooth: 0.12 },
  );
  return (
    <section className="caps-off" ref={section}>
      <div className="wrap">
        <Cap className="caps-off-cap" ref={cap} />
        <h2>The last milestone brings the cap down.</h2>
        <p className="muted">
          When the final proof is approved, the 10% completion bonus held back from every milestone is released and
          the scholarship is complete. Pick a student and move their money one step closer.
        </p>
        <div className="row" style={{ gap: 12, justifyContent: "center" }}>
          <Link className="btn money" to={tryHref}>Fund a student</Link>
          <Link className="btn ghost" to="/scholarships">See all scholarships</Link>
        </div>
      </div>
    </section>
  );
}
