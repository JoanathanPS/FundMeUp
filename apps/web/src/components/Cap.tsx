import { forwardRef } from "react";

/**
 * Mortarboard in three-quarter view, drawn from the Team Slackly poster: black board,
 * skull cap underneath, gold cord and tassel. Colours come from theme tokens so the
 * board picks up a gold rim in dark mode instead of vanishing into the background.
 */
export const Cap = forwardRef<SVGSVGElement, { className?: string; style?: React.CSSProperties }>(function Cap(
  { className, style },
  ref,
) {
  return (
    <svg ref={ref} viewBox="0 0 400 330" className={className} style={style} aria-hidden>
      {/* skull cap */}
      <path d="M112 168v70c0 26 40 52 88 52s88-26 88-52v-70l-88 44Z" fill="var(--cap)" />
      <path d="M112 238c0 26 40 52 88 52s88-26 88-52" fill="none" stroke="var(--cap-edge)" strokeWidth="2" opacity=".6" />
      {/* board thickness, then the board */}
      <path d="M18 128 200 219 382 128v10L200 229 18 138Z" fill="var(--cap-edge)" />
      <path d="M200 37 382 128 200 219 18 128Z" fill="var(--cap)" stroke="var(--cap-edge)" strokeWidth="2" strokeLinejoin="round" />
      {/* button and cord */}
      <ellipse cx="200" cy="128" rx="12" ry="7" fill="var(--cap-edge)" />
      <path d="M206 131c40 16 86 26 132 30" fill="none" stroke="var(--money)" strokeWidth="4" strokeLinecap="round" />
      {/* tassel */}
      <path d="M338 161v58" stroke="var(--money)" strokeWidth="5" strokeLinecap="round" />
      <path d="M330 214h16l5 62h-26Z" fill="var(--money)" />
      <path d="M330 228h16M329 240h18" stroke="var(--cap)" strokeWidth="1.5" opacity=".35" />
    </svg>
  );
});
