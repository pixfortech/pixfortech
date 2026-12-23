"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type PixelCell = {
  /** Normalized center position inside the logo stage (0..1) */
  x: number;
  y: number;
  /** Original pixel color */
  r: number;
  g: number;
  b: number;
  a: number;
  /** Deterministic phase offset for gentle idle shimmer */
  phase: number;
  /** Normalized radial distance from center (0..1) for smooth reveal wave */
  dist: number;
};

/**
 * PixelBrandLogo
 *
 * Uses the complete card/hero background to showcase a client's brand logo:
 * - Default (not hovering): renders the logo in crisp Pixel Forge pixel-art blocks
 *   with a subtle ambient shimmer, locked to the exact position of the original mark.
 * - On hover / focus / tap: smoothly transitions in-place to reveal the crisp original
 *   brand logo with zero layout shift and zero border/scanline artifacts.
 * - On leave: smoothly pixelates back into the Pixel Forge pixel mark.
 *
 * High-refresh-rate ready (60Hz / 120Hz / 144Hz / 240Hz via dt-normalized animation),
 * pauses automatically when off-screen or hidden, and honors prefers-reduced-motion.
 */
export function PixelBrandLogo({
  src,
  alt,
  title,
  accent = "#ff5a2c",
  className,
  size = "card",
  revealed,
}: {
  src: string;
  alt: string;
  title: string;
  accent?: string;
  className?: string;
  size?: "card" | "hero";
  /** Optional external hover/reveal control (e.g. from parent ProjectCard) */
  revealed?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [selfHovered, setSelfHovered] = useState(false);
  const [touchToggled, setTouchToggled] = useState(false);

  const isRevealed = Boolean(revealed || selfHovered || touchToggled);
  const targetRevealRef = useRef(isRevealed ? 1 : 0);

  useEffect(() => {
    targetRevealRef.current = isRevealed ? 1 : 0;
  }, [isRevealed]);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    const imgEl = imgRef.current;
    if (!host || !canvas || !imgEl) return;

    const ctx = canvas.getContext("2d", { alpha: true, desynchronized: true });
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let destroyed = false;
    let visible = false;
    let raf = 0;
    let last = 0;
    let time = 0;
    let revealProgress = targetRevealRef.current;

    let cells: PixelCell[] = [];
    let gridCols = size === "hero" ? 44 : 34;
    let gridRows = size === "hero" ? 44 : 34;
    let imgNatW = 1;
    let imgNatH = 1;
    let boxW = 0;
    let boxH = 0;
    let dpr = 1;

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      boxW = Math.max(1, Math.round(r.width));
      boxH = Math.max(1, Math.round(r.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(boxW * dpr);
      canvas.height = Math.round(boxH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    // Sample the exact brand logo at crisp pixel-art resolution
    const sampler = new Image();
    sampler.crossOrigin = "anonymous";
    sampler.src = src;
    sampler.onload = () => {
      if (destroyed) return;
      imgNatW = Math.max(1, sampler.naturalWidth);
      imgNatH = Math.max(1, sampler.naturalHeight);
      const baseGrid = size === "hero" ? 46 : 34;
      if (imgNatW >= imgNatH) {
        gridCols = baseGrid;
        gridRows = Math.max(12, Math.round((baseGrid * imgNatH) / imgNatW));
      } else {
        gridRows = baseGrid;
        gridCols = Math.max(12, Math.round((baseGrid * imgNatW) / imgNatH));
      }

      const off = document.createElement("canvas");
      off.width = gridCols;
      off.height = gridRows;
      const octx = off.getContext("2d");
      if (!octx) return;
      octx.clearRect(0, 0, gridCols, gridRows);
      octx.drawImage(sampler, 0, 0, gridCols, gridRows);
      const data = octx.getImageData(0, 0, gridCols, gridRows).data;

      const sampled: PixelCell[] = [];
      let seed = 4099;
      const rnd = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };

      for (let y = 0; y < gridRows; y++) {
        for (let x = 0; x < gridCols; x++) {
          const idx = (y * gridCols + x) * 4;
          const a = data[idx + 3];
          if (a < 45) continue;
          const nx = (x + 0.5) / gridCols;
          const ny = (y + 0.5) / gridRows;
          const dx = nx - 0.5;
          const dy = ny - 0.5;
          const dist = Math.min(1, Math.hypot(dx, dy) * 1.42);
          sampled.push({
            x: nx,
            y: ny,
            r: data[idx],
            g: data[idx + 1],
            b: data[idx + 2],
            a: a / 255,
            phase: rnd() * Math.PI * 2,
            dist,
          });
        }
      }
      cells = sampled;
    };

    const frame = (now: number) => {
      if (destroyed || !visible) {
        raf = 0;
        return;
      }
      const dt = last ? Math.min(0.05, Math.max(0.001, (now - last) / 1000)) : 1 / 60;
      last = now;
      time += dt;

      const target = targetRevealRef.current;
      if (reduced) {
        revealProgress = target;
      } else {
        // Smooth, frame-rate independent ease (snappy ~280ms transition on any Hz)
        const speed = target > revealProgress ? 7.5 : 6.2;
        const alpha = 1 - Math.exp(-speed * dt);
        revealProgress += (target - revealProgress) * alpha;
        if (Math.abs(target - revealProgress) < 0.002) revealProgress = target;
      }

      // Fade exact original logo in/out in the exact same bounding box
      imgEl.style.opacity = revealProgress.toFixed(3);

      ctx.clearRect(0, 0, boxW, boxH);

      // Compute object-contain rectangle matching <img> exactly
      const fitScale = Math.min(boxW / imgNatW, boxH / imgNatH);
      const drawW = imgNatW * fitScale;
      const drawH = imgNatH * fitScale;
      const offX = (boxW - drawW) / 2;
      const offY = (boxH - drawH) / 2;

      const pixelOpacity = Math.max(0, 1 - revealProgress * 1.15);

      if (pixelOpacity > 0.005 && cells.length > 0) {
        const cellW = drawW / gridCols;
        const cellH = drawH / gridRows;
        const gap = Math.max(1.1, Math.min(cellW, cellH) * 0.17);
        const pw = Math.max(1.5, cellW - gap);
        const ph = Math.max(1.5, cellH - gap);

        for (let i = 0; i < cells.length; i++) {
          const c = cells[i];
          // Per-pixel staggered dissolve from center outward when revealing
          const localReveal = Math.max(0, Math.min(1, (revealProgress * 1.45) - c.dist * 0.45));
          const cellAlpha = (1 - localReveal) * c.a;
          if (cellAlpha <= 0.01) continue;

          // Subtle living pixel pulse when idle (pixelated state)
          const pulse = reduced ? 1 : 0.92 + 0.08 * Math.sin(time * 2.1 + c.phase);
          const scale = 1 - localReveal * 0.25;
          const w = pw * scale;
          const h = ph * scale;
          const cx = offX + c.x * drawW;
          const cy = offY + c.y * drawH;

          ctx.fillStyle = `rgba(${c.r},${c.g},${c.b},${(cellAlpha * pulse).toFixed(3)})`;
          ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
        }
      }

      raf = requestAnimationFrame(frame);
    };

    const startLoop = () => {
      if (!raf && visible && !destroyed) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    const stopLoop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting && !document.hidden;
        if (visible) startLoop();
        else stopLoop();
      },
      { threshold: 0.05 },
    );
    io.observe(host);

    const onVis = () => {
      visible = !document.hidden;
      if (visible) startLoop();
      else stopLoop();
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      destroyed = true;
      stopLoop();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [src, size]);

  return (
    <div
      ref={hostRef}
      data-testid="pixel-brand-logo"
      data-revealed={isRevealed ? "true" : "false"}
      onPointerEnter={(e) => {
        if (e.pointerType !== "touch") setSelfHovered(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "touch") setSelfHovered(false);
      }}
      className={cn(
        "relative flex h-full w-full items-center justify-center overflow-hidden bg-[#f6f4ef]",
        className,
      )}
    >
      {/* Full-bleed studio backdrop with soft brand-tinted ambient glow & subtle pixel grid */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(circle at 50% 48%, #ffffff 0%, #f6f4ef 62%, ${accent}1f 100%)`,
        }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          backgroundImage:
            "radial-gradient(rgba(17,17,22,0.08) 1px, transparent 1px)",
          backgroundSize: "18px 18px",
        }}
        aria-hidden="true"
      />

      {/* Full-space logo stage: pixel canvas & crisp original logo locked to identical bounds */}
      <div
        className={cn(
          "relative z-10 h-full w-full",
          size === "hero" ? "p-10 sm:p-14 lg:p-16" : "p-7 sm:p-9 lg:p-11",
        )}
      >
        <div className="relative h-full w-full">
          {/* Exact original brand logo (visible on hover) */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={src}
            alt={alt}
            className="pointer-events-none absolute inset-0 h-full w-full object-contain"
            style={{ opacity: 0 }}
          />
          {/* Pixel Forge animated pixel-art canvas (visible when not hovering) */}
          <canvas
            ref={canvasRef}
            aria-label={`${title} pixelated brand logo`}
            className="absolute inset-0 h-full w-full"
          />
        </div>
      </div>

      {/* Clean interactive status pill (also works as tap toggle on touch devices) */}
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setTouchToggled((v) => !v);
        }}
        className="absolute left-3.5 top-3.5 z-20 flex items-center gap-2 rounded-pill border border-[#101013]/12 bg-[#101013]/82 px-3 py-1 text-[0.6875rem] font-medium text-bone-100 backdrop-blur-md transition-colors hover:bg-[#101013] cursor-pointer"
        title="Hover or tap to toggle between pixelated and original logo"
      >
        <span
          className={cn(
            "h-1.5 w-1.5 transition-colors duration-300",
            isRevealed ? "bg-[#7ed0a2]" : "bg-forge-500",
          )}
          aria-hidden="true"
        />
        <span>{isRevealed ? "Original logo" : "Hover to reveal"}</span>
      </button>
    </div>
  );
}
