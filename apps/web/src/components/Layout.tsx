import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { Logo } from "./Logo";
import { WalletButton } from "./WalletButton";
import { useConfig } from "../lib/hooks";

const NAV = [
  ["/scholarships", "Scholarships"],
  ["/student", "For students"],
  ["/verify", "Verifier desk"],
  ["/ledger", "Ledger"],
  ["/about", "How it's built"],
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
          <span>
            Running on {cfg?.chainId === 84532 ? "Base Sepolia testnet" : "a local test chain"}. Real transactions, test money.
          </span>
          <span className="spacer" />
          {cfg?.explorer && (
            <a href={`${cfg.explorer}/address/${cfg.fundMeUp}`} target="_blank" rel="noreferrer">Escrow contract on BaseScan</a>
          )}
        </div>
      </div>
      <header className="topbar">
        <div className="wrap">
          <Link to="/" className="brand"><Logo /> FundMeUp</Link>
          <nav className={`nav ${open ? "open" : ""}`} aria-label="Main">
            {NAV.map(([to, label]) => (
              <NavLink key={to} to={to}>{label}</NavLink>
            ))}
          </nav>
          <span className="spacer" />
          <WalletButton />
          <button className="btn ghost small menu-btn" aria-expanded={open} onClick={() => setOpen(!open)}>Menu</button>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <footer className="site">
        <div className="wrap">
          <div className="stack" style={{ ["--stack" as string]: "8px" }}>
            <h4>FundMeUp</h4>
            <p>Scholarships held in escrow and released one milestone at a time. First built at a hackathon by Team Slackly; rebuilt by Joanathan.</p>
          </div>
          <div>
            <h4>Project</h4>
            <ul>
              <li><Link to="/about">How it's built</Link></li>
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
