/** Mortarboard mark: the cap alone, in poster gold. */
export const Logo = () => (
  <svg viewBox="0 0 32 32" aria-hidden className="logo-mark">
    <path d="M16 5 31 12.5 16 20 1 12.5Z" fill="var(--money)" />
    <path d="M7.5 16v6c0 2 3.8 4 8.5 4s8.5-2 8.5-4v-6L16 20.3Z" fill="var(--money)" />
    <path d="M27 14v7.5" stroke="var(--money)" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="27" cy="23" r="1.6" fill="var(--money)" />
  </svg>
);

/** One typeface, one colour. */
export const Wordmark = () => <span className="wordmark">FundMeUp</span>;
