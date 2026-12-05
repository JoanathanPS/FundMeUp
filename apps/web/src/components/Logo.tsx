/** Mortarboard mark: gold board over a softer gold cap, tassel hanging off the right corner. */
export const Logo = () => (
  <svg viewBox="0 0 32 32" aria-hidden className="logo-mark">
    <rect width="32" height="32" rx="7" fill="var(--ink)" />
    <path d="M16 7 29 13.5 16 20 3 13.5Z" fill="var(--money)" />
    <path d="M9 17v5.2c0 1.6 3.1 3.3 7 3.3s7-1.7 7-3.3V17l-7 3.5Z" fill="var(--money)" opacity=".72" />
    <path d="M26 14.6v6.2" stroke="var(--money)" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

/** The poster's lettering in small: wide FUND, serif ME, and UP stacked the way the poster stacks it. */
export const Wordmark = () => (
  <span className="wordmark" aria-label="FundMeUp">
    <span>FUND</span>
    <em>ME</em>
    <span className="wm-up"><span>U</span><span>P</span></span>
  </span>
);
