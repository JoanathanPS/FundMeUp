import { useEffect, type RefObject } from "react";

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
 * Styles are written directly by the callback, so React never re-renders per frame.
 */
export function useScrollProgress(
  ref: RefObject<HTMLElement | null>,
  onFrame: (p: number) => void,
  opts: { pinned?: boolean; endAt?: number } = {},
) {
  const { pinned = false, endAt = 0.35 } = opts;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      const p = pinned ? -r.top / Math.max(1, r.height - vh) : (vh - r.top) / Math.max(1, vh * (1 - endAt));
      onFrame(clamp01(p));
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
    };
    // onFrame is expected to be stable for the element's lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, pinned, endAt]);
}
