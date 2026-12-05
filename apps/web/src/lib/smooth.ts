import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { prefersReducedMotion } from "./scroll";

/**
 * Page-wide smooth scrolling. Lenis eases the real window scroll position, so the
 * native scrollbar, keyboard, find-in-page and sticky positioning keep working, and
 * every scroll-driven animation (which reads window.scrollY) is smoothed for free.
 * Touch keeps the platform's own momentum; reduced motion gets plain scrolling.
 */
let lenis: Lenis | null = null;

export function startSmoothScroll() {
  if (lenis || typeof window === "undefined" || prefersReducedMotion()) return lenis;
  lenis = new Lenis({ autoRaf: true, lerp: 0.1, anchors: false, allowNestedScroll: true });
  return lenis;
}

export const smoothScroller = () => lenis;

/** Wheel input is already eased (desktop with Lenis), so scroll animations need no damping of their own. */
export const wheelIsSmoothed = () => !!lenis && !window.matchMedia("(pointer: coarse)").matches;

export function scrollToTop() {
  if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
  else window.scrollTo(0, 0);
}
