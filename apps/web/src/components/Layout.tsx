import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { Logo, Wordmark } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { WalletButton } from "./WalletButton";
import { useConfig } from "../lib/hooks";

const NAV = [
  ["/scholarships", "Fund a student"],
  ["/student", "I'm a student"],
  ["/verify", "Receipts, please"],
  ["/ledger", "Follow the money"],
  ["/about", "Under the hood"],
] as const;

export function Layout() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { data: cfg } = useConfig();
  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
  }, [pathname]);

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
              <li><Link to="/about">Under the hood</Link></li>
              <li><a href="https://github.com/JoanathanPS/FundMeUp" target="_blank" rel="noreferrer">Source on GitHub</a></li>
              <li><Link to="/about#note">Author's note</Link></li>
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
