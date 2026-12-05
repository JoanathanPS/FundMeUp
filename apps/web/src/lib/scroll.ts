import { useEffect, type RefObject } from "react";
import { wheelIsSmoothed } from "./smooth";

export const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);
/** 0..1 over [a, b], eased (smoothstep). */
export const span = (p: number, a: number, b: number) => {
  const t = clamp01((p - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Calls `onFrame(progress)` once per animation frame while the page scrolls.
 * `pinned` sections report 0..1 across the distance the element stays stuck
 * (height minus one viewport); others report 0 as the top enters the viewport
 * bottom and 1 once it reaches `endAt` of the viewport height.
 *
 * `smooth` (0..1, per 60fps frame) eases the reported value toward the real scroll
 * position instead of jumping with it, the damping Lenis and GSAP's `scrub` use.
 * Mouse wheels move in 100px steps; without this a scroll-scrubbed animation stutters.
 * The factor is converted per frame time so it feels the same at 60Hz and 120Hz.
 * Styles are written directly by the callback, so React never re-renders per frame.
 */
export function useScrollProgress(
  ref: RefObject<HTMLElement | null>,
  onFrame: (p: number) => void,
  opts: { pinned?: boolean; endAt?: number; smooth?: number } = {},
) {
  const { pinned = false, endAt = 0.35, smooth = 0 } = opts;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    let shown = -1;
    let last = 0;
    const target = () => {
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      return clamp01(pinned ? -r.top / Math.max(1, r.height - vh) : (vh - r.top) / Math.max(1, vh * (1 - endAt)));
    };
    const tick = (now: number) => {
      raf = 0;
      const goal = target();
      if (!smooth || shown < 0 || prefersReducedMotion() || wheelIsSmoothed()) shown = goal;
      else {
        const dt = Math.min(64, now - (last || now - 16.7));
        shown += (goal - shown) * (1 - Math.pow(1 - smooth, dt / 16.7));
        if (Math.abs(goal - shown) < 0.0005) shown = goal;
      }
      last = now;
      onFrame(shown);
      if (shown !== goal) raf = requestAnimationFrame(tick);
      else last = 0;
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    tick(performance.now());
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
    };
    // onFrame is expected to be stable for the element's lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, pinned, endAt, smooth]);
}
