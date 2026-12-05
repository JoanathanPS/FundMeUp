import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useEffect, useRef } from "react";
import { scrollToTop, smoothScroller, startSmoothScroll } from "../lib/smooth";
import { Logo, Wordmark } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { WalletButton } from "./WalletButton";
import { useConfig } from "../lib/hooks";

const NAV = [
  ["/scholarships", "Students"],
  ["/student", "Apply"],
  ["/verify", "Verify"],
  ["/ledger", "Ledger"],
] as const;

export function Layout() {
  const [open, setOpen] = useState(false);
  const { pathname, hash } = useLocation();
  const { data: cfg } = useConfig();
  const lastPath = useRef<string | null>(null);
  useEffect(() => {
    startSmoothScroll();
  }, []);
  useEffect(() => {
    setOpen(false);
    // same page (a footer link to a section of Home): glide there; new page: land on it directly
    const glide = lastPath.current === pathname;
    lastPath.current = pathname;
    if (!hash) {
      scrollToTop();
      return;
    }
    // pages are lazy and data-driven, so the anchor may not exist yet: look for it for a couple of seconds
    // and content above it (lists, the live ledger) keeps loading, so keep it aligned until things settle
    let frames = 0;
    let found = 0;
    let raf = 0;
    const find = () => {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (el) {
        const want = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
        const lenis = smoothScroller();
        const top = el.getBoundingClientRect().top;
        if (lenis && glide && found === 0) {
          lenis.scrollTo(window.scrollY + top - want, { duration: 1.2 });
          return;
        }
        if (Math.abs(top - want) > 2) {
          if (lenis) lenis.scrollTo(window.scrollY + top - want, { immediate: true, force: true });
          else el.scrollIntoView({ block: "start" });
        }
        if (found++ > 90) return;
      } else if (frames > 180) return;
      frames++;
      raf = requestAnimationFrame(find);
    };
    const stop = () => cancelAnimationFrame(raf);
    window.addEventListener("wheel", stop, { once: true, passive: true });
    window.addEventListener("touchstart", stop, { once: true, passive: true });
    find();
    return () => {
      stop();
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
    };
  }, [pathname, hash]);

  return (
    <>
      <div className="network-note">
        <div className="wrap">
          <span className="note-text">
            {cfg?.chainId === 84532 ? "Base Sepolia testnet" : "Local test chain"}: real transactions, test money.
          </span>
          {cfg?.explorer && (
            <a href={`${cfg.explorer}/address/${cfg.fundMeUp}`} target="_blank" rel="noreferrer">
              <span className="long">Escrow contract on BaseScan</span>
              <span className="short">Contract</span>
            </a>
          )}
        </div>
      </div>
      <header className="topbar">
        <div className="wrap">
          <Link to="/" className="brand"><Logo /><Wordmark /></Link>
          <nav id="main-nav" className={`nav ${open ? "open" : ""}`} aria-label="Main">
            {NAV.map(([to, label]) => (
              <NavLink key={to} to={to}>{label}</NavLink>
            ))}
            <div className="nav-wallet"><WalletButton /></div>
          </nav>
          <span className="spacer" />
          <ThemeToggle />
          <div className="bar-wallet"><WalletButton /></div>
          <button className="btn ghost menu-btn" aria-expanded={open} aria-controls="main-nav" onClick={() => setOpen(!open)}>
            {open ? "Close" : "Menu"}
          </button>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <footer className="site">
        <div className="wrap">
          <div className="stack" style={{ ["--stack" as string]: "8px" }}>
            <h4><Wordmark /></h4>
            <p>Scholarships held in escrow and released one milestone at a time. First built at a hackathon by Team Slackly; rebuilt by Joanathan.</p>
          </div>
          <div>
            <h4>Project</h4>
            <ul>
              <li><Link to="/#under-the-hood">Under the hood</Link></li>
              <li><a href="https://github.com/JoanathanPS/FundMeUp" target="_blank" rel="noreferrer">Source on GitHub</a></li>
              <li><Link to="/#note">Author's note</Link></li>
            </ul>
          </div>
          <div>
            <h4>Author</h4>
            <ul>
              <li><a href="https://www.joanathan.in/" target="_blank" rel="noreferrer">joanathan.in</a></li>
            </ul>
          </div>
        </div>
      </footer>
    </>
  );
}
