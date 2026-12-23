"use client";

import { useEffect, useRef } from "react";

/**
 * Subtle magnetic pull toward the pointer. Only active for fine pointers with
 * hover capability and when reduced motion is not requested. Touch devices
 * and keyboard users get a normal, static control.
 */
export function useMagnetic<T extends HTMLElement>(enabled = true, strength = 0.28) {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    if (typeof window === "undefined") return;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine || reduce) return;

    let raf = 0;
    let tx = 0, ty = 0, cx = 0, cy = 0;
    let active = false;
    let last = 0;
    let rect: DOMRect | null = null;

    const tick = (now: number) => {
      const dt = last ? Math.min(0.05, Math.max(0.001, (now - last) / 1000)) : 1 / 60;
      last = now;
      const k = 1 - Math.exp(-12 * dt);
      cx += (tx - cx) * k;
      cy += (ty - cy) * k;
      el.style.transform = `translate3d(${cx.toFixed(2)}px, ${cy.toFixed(2)}px, 0)`;
      if (Math.abs(tx - cx) > 0.05 || Math.abs(ty - cy) > 0.05 || active) raf = requestAnimationFrame(tick);
      else { raf = 0; last = 0; el.style.transform = ""; }
    };

    const onEnter = () => { rect = el.getBoundingClientRect(); };
    const onMove = (e: PointerEvent) => {
      const r = rect ?? (rect = el.getBoundingClientRect());
      tx = (e.clientX - (r.left + r.width / 2)) * strength;
      ty = (e.clientY - (r.top + r.height / 2)) * strength;
      active = true;
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    };
    const onLeave = () => {
      tx = 0; ty = 0; active = false; rect = null;
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    };

    el.addEventListener("pointerenter", onEnter, { passive: true });
    el.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerleave", onLeave, { passive: true });
    return () => {
      el.removeEventListener("pointerenter", onEnter);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      if (raf) cancelAnimationFrame(raf);
      el.style.transform = "";
    };
  }, [enabled, strength]);

  return ref;
}
