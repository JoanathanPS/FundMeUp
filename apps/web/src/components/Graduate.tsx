import { Cap } from "./Cap";

/**
 * The poster's graduate, seen from behind: short dark hair, black gown, gold stole.
 * Drawn as vector (the poster photo is Canva stock and can't ship on the web).
 * The cap is a sibling of the body, not a child, so it can be thrown on its own and
 * fly over the lettering while he stays behind it. Sizes all derive from --gw in styles.css.
 */
export function Graduate({ bodyRef, capRef }: { bodyRef?: React.Ref<HTMLDivElement>; capRef?: React.Ref<SVGSVGElement> }) {
  return (
    <div className="grad" aria-hidden>
      <div className="grad-body" ref={bodyRef}>
        <svg viewBox="0 0 600 520">
          {/* gown */}
          <path d="M18 520C34 418 132 352 300 342c168 10 266 76 282 178Z" fill="var(--gown)" />
          <path d="M18 520C34 418 132 352 300 342c168 10 266 76 282 178" fill="none" stroke="var(--cap-edge)" strokeWidth="2" opacity=".55" />
          {/* gown folds */}
          <path d="M150 520c8-50 22-90 40-118M450 520c-8-50-22-90-40-118" fill="none" stroke="var(--gown-fold)" strokeWidth="3" strokeLinecap="round" />
          {/* stole: gold band over the shoulders, meeting in a V down the back */}
          <path d="M156 372c50-16 96-22 144-22s94 6 144 22L338 486c-18 22-58 22-76 0Z" fill="var(--money)" />
          <path d="M300 356c-26 0-56 4-86 11l66 98c10 12 30 12 40 0l66-98c-30-7-60-11-86-11Z" fill="var(--gown)" />
          {/* collar */}
          <path d="M246 328c16 9 36 13 54 13s38-4 54-13l8 22c-19 10-41 14-62 14s-43-4-62-14Z" fill="var(--collar)" />
          {/* neck */}
          <path d="M264 236h72l8 100c-13 9-28 13-44 13s-31-4-44-13Z" fill="var(--skin)" />
          <path d="M270 300c19 9 41 9 60 0" fill="none" stroke="var(--skin-shade)" strokeWidth="3" strokeLinecap="round" opacity=".55" />
          {/* ears */}
          <ellipse cx="223" cy="196" rx="15" ry="26" fill="var(--skin)" />
          <ellipse cx="377" cy="196" rx="15" ry="26" fill="var(--skin)" />
          <path d="M219 186c4 8 4 18 0 26M381 186c-4 8-4 18 0 26" fill="none" stroke="var(--skin-shade)" strokeWidth="3" strokeLinecap="round" opacity=".6" />
          {/* back of the head: hair, with a cleaner fade at the nape */}
          <path d="M222 190c-6-74 30-104 78-104s84 30 78 104c-4 52-34 74-78 74s-74-22-78-74Z" fill="var(--hair)" />
          <path d="M248 246c15 12 33 17 52 17s37-5 52-17" fill="none" stroke="var(--hair-edge)" strokeWidth="4" strokeLinecap="round" />
        </svg>
      </div>
      <Cap className="grad-cap" ref={capRef} />
    </div>
  );
}
