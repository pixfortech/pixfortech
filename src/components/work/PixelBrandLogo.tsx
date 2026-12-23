"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type PixelDot = {
  /** Target position in logo box (0..1 normalized) */
  tx: number;
  ty: number;
  /** Scattered start position (0..1 normalized, may exceed bounds) */
  sx: number;
  sy: number;
  /** Target RGB */
  r: number;
  g: number;
  b: number;
  /** Stagger delay 0..1 */
  delay: number;
  /** Grid column 0..1 for scanline wipe */
  col: number;
};

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
};

const FORGE_ORANGE: [number, number, number] = [255, 90, 44];
const FORGE_HOT: [number, number, number] = [255, 176, 138];

function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * PixelBrandLogo
 *
 * Samples the real brand logo into a crisp Pixel Forge pixel grid, animates
 * molten Pixel Forge squares flying into exact pixel-art formation, holds the
 * pixelated brand mark briefly, and then sweeps a molten forge scanline across
 * the exact same bounding box to reveal the crisp original brand logo in place.
 *
 * Built for 60Hz / 120Hz / 144Hz / 240Hz displays (dt-normalized, desynchronized
 * 2D canvas, pauses automatically when off-screen or hidden, honors reduced motion).
 */
export function PixelBrandLogo({
  src,
  alt,
  title,
  accent = "#ff5a2c",
  className,
  size = "card",
}: {
  src: string;
  alt: string;
  title: string;
  accent?: string;
  className?: string;
  size?: "card" | "hero";
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [phaseLabel, setPhaseLabel] = useState<"Forging pixels…" | "Pixel mark forged" | "Exact brand revealed">("Forging pixels…");
  const [replayNonce, setReplayNonce] = useState(0);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    const imgEl = imgRef.current;
    if (!host || !canvas || !imgEl) return;

    const ctx = canvas.getContext("2d", { alpha: true, desynchronized: true });
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let destroyed = false;
    if (reduced) {
      imgEl.style.opacity = "1";
      imgEl.style.clipPath = "inset(0 0 0 0)";
      queueMicrotask(() => {
        if (!destroyed) setPhaseLabel("Exact brand revealed");
      });
      return () => { destroyed = true; };
    }

    let visible = false;
    let raf = 0;
    let last = 0;
    let elapsed = 0;
    let dots: PixelDot[] = [];
    let gridCols = 42;
    const sparks: Spark[] = [];
    let boxW = 0;
    let boxH = 0;
    let dpr = 1;
    let lastPhase = "";

    // Cycle timing (seconds):
    // 0.0 -> 1.55 : scattered molten pixels fly in & forge pixel-art logo
    // 1.55 -> 2.75 : hold crisp Pixel Forge pixel-art logo
    // 2.75 -> 3.65 : molten scanline sweeps left->right, revealing exact logo in-place
    // 3.65 -> 7.40 : hold exact revealed logo
    // 7.40 -> 8.10 : gentle dissolve back to pixels for seamless loop
    const ASSEMBLE_END = 1.55;
    const HOLD_PIXEL_END = 2.75;
    const REVEAL_END = 3.65;
    const HOLD_LOGO_END = 7.4;
    const CYCLE_END = 8.1;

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

    // Load & sample logo pixels into a crisp grid
    const sampler = new Image();
    sampler.crossOrigin = "anonymous";
    sampler.src = src;
    sampler.onload = () => {
      if (destroyed) return;
      const g = size === "hero" ? 48 : 40;
      gridCols = g;
      const off = document.createElement("canvas");
      off.width = g;
      off.height = g;
      const octx = off.getContext("2d");
      if (!octx) return;
      octx.clearRect(0, 0, g, g);
      // Fit image identically to object-contain inside square box
      const ratio = Math.min(g / sampler.naturalWidth, g / sampler.naturalHeight);
      const dw = sampler.naturalWidth * ratio;
      const dh = sampler.naturalHeight * ratio;
      const ox = (g - dw) / 2;
      const oy = (g - dh) / 2;
      octx.drawImage(sampler, ox, oy, dw, dh);
      const data = octx.getImageData(0, 0, g, g).data;

      const sampled: PixelDot[] = [];
      let seed = 1885;
      const rnd = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };

      for (let y = 0; y < g; y++) {
        for (let x = 0; x < g; x++) {
          const idx = (y * g + x) * 4;
          const a = data[idx + 3];
          if (a < 60) continue;
          const tx = (x + 0.5) / g;
          const ty = (y + 0.5) / g;
          const angle = rnd() * Math.PI * 2;
          const dist = 0.28 + rnd() * 0.52;
          sampled.push({
            tx,
            ty,
            sx: tx + Math.cos(angle) * dist,
            sy: ty + Math.sin(angle) * dist - 0.12,
            r: data[idx],
            g: data[idx + 1],
            b: data[idx + 2],
            delay: (x / g) * 0.42 + (y / g) * 0.24 + rnd() * 0.18,
            col: x / g,
          });
        }
      }
      dots = sampled;
    };

    const setPhase = (label: "Forging pixels…" | "Pixel mark forged" | "Exact brand revealed") => {
      if (lastPhase === label) return;
      lastPhase = label;
      setPhaseLabel(label);
    };

    const frame = (now: number) => {
      if (destroyed || !visible) {
        raf = 0;
        return;
      }
      const dt = last ? Math.min(0.05, Math.max(0.001, (now - last) / 1000)) : 1 / 60;
      last = now;
      elapsed = (elapsed + dt) % CYCLE_END;

      ctx.clearRect(0, 0, boxW, boxH);

      const cellW = boxW / gridCols;
      const cellH = boxH / gridCols;
      const gap = Math.max(0.7, cellW * 0.14);

      if (elapsed < ASSEMBLE_END) {
        setPhase("Forging pixels…");
        imgEl.style.opacity = "0";
        imgEl.style.clipPath = "inset(0 100% 0 0)";

        for (let i = 0; i < dots.length; i++) {
          const d = dots[i];
          const localT = Math.max(0, Math.min(1, (elapsed - d.delay * 0.85) / 0.72));
          const p = easeOutCubic(localT);
          const cx = (d.sx + (d.tx - d.sx) * p) * boxW;
          const cy = (d.sy + (d.ty - d.sy) * p) * boxH;
          const heat = 1 - p;
          const rr = Math.round(d.r + (FORGE_ORANGE[0] - d.r) * heat);
          const gg = Math.round(d.g + (FORGE_ORANGE[1] - d.g) * heat);
          const bb = Math.round(d.b + (FORGE_ORANGE[2] - d.b) * heat);
          const s = (cellW - gap) * (0.45 + 0.55 * p);
          ctx.fillStyle = `rgba(${rr},${gg},${bb},${0.25 + 0.75 * p})`;
          ctx.fillRect(cx - s / 2, cy - s / 2, s, s);

          if (localT > 0.82 && localT < 0.9 && sparks.length < 28 && Math.random() < 0.08) {
            sparks.push({
              x: cx,
              y: cy,
              vx: (Math.random() - 0.5) * 65,
              vy: -25 - Math.random() * 55,
              life: 1,
              size: Math.max(2, cellW * 0.45),
            });
          }
        }
      } else if (elapsed < HOLD_PIXEL_END) {
        setPhase("Pixel mark forged");
        imgEl.style.opacity = "0";
        imgEl.style.clipPath = "inset(0 100% 0 0)";
        const shimmer = (elapsed - ASSEMBLE_END) / (HOLD_PIXEL_END - ASSEMBLE_END);

        for (let i = 0; i < dots.length; i++) {
          const d = dots[i];
          const cx = d.tx * boxW;
          const cy = d.ty * boxH;
          const wave = Math.max(0, 1 - Math.abs(d.col - shimmer) * 6);
          const rr = Math.round(d.r + (FORGE_HOT[0] - d.r) * wave * 0.45);
          const gg = Math.round(d.g + (FORGE_HOT[1] - d.g) * wave * 0.45);
          const bb = Math.round(d.b + (FORGE_HOT[2] - d.b) * wave * 0.45);
          const s = cellW - gap;
          ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
          ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
        }
      } else if (elapsed < REVEAL_END) {
        setPhase("Exact brand revealed");
        const sweep = easeOutCubic((elapsed - HOLD_PIXEL_END) / (REVEAL_END - HOLD_PIXEL_END));
        const rightInset = Math.max(0, (1 - sweep) * 100);
        imgEl.style.opacity = "1";
        imgEl.style.clipPath = `inset(0 ${rightInset.toFixed(2)}% 0 0)`;

        // Draw remaining pixel blocks to the right of the molten forge scanline
        for (let i = 0; i < dots.length; i++) {
          const d = dots[i];
          if (d.col < sweep - 0.03) continue;
          const cx = d.tx * boxW;
          const cy = d.ty * boxH;
          const edge = Math.max(0, 1 - Math.abs(d.col - sweep) * 16);
          const rr = Math.round(d.r + (FORGE_ORANGE[0] - d.r) * edge);
          const gg = Math.round(d.g + (FORGE_ORANGE[1] - d.g) * edge);
          const bb = Math.round(d.b + (FORGE_ORANGE[2] - d.b) * edge);
          const s = (cellW - gap) * (1 + edge * 0.22);
          ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
          ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
        }

        // Glowing forge scanline
        const lineX = sweep * boxW;
        const grad = ctx.createLinearGradient(lineX - 14, 0, lineX + 6, 0);
        grad.addColorStop(0, "rgba(255,90,44,0)");
        grad.addColorStop(0.75, "rgba(255,90,44,0.85)");
        grad.addColorStop(1, "rgba(255,215,170,0.95)");
        ctx.fillStyle = grad;
        ctx.fillRect(lineX - 14, 0, 20, boxH);

        if (sparks.length < 24 && Math.random() < 0.45) {
          sparks.push({
            x: lineX,
            y: Math.random() * boxH,
            vx: 25 + Math.random() * 60,
            vy: (Math.random() - 0.5) * 70,
            life: 1,
            size: Math.max(2, cellH * 0.4),
          });
        }
      } else if (elapsed < HOLD_LOGO_END) {
        setPhase("Exact brand revealed");
        imgEl.style.opacity = "1";
        imgEl.style.clipPath = "inset(0 0 0 0)";
      } else {
        // Gentle pixel dissolve back to restart the forge animation
        const p = (elapsed - HOLD_LOGO_END) / (CYCLE_END - HOLD_LOGO_END);
        imgEl.style.opacity = String(Math.max(0, 1 - p * 1.4));
        imgEl.style.clipPath = "inset(0 0 0 0)";
        for (let i = 0; i < dots.length; i++) {
          const d = dots[i];
          const spread = easeOutCubic(p);
          const cx = (d.tx + (d.sx - d.tx) * spread * 0.65) * boxW;
          const cy = (d.ty + (d.sy - d.ty) * spread * 0.65) * boxH;
          const s = (cellW - gap) * (1 - spread * 0.55);
          const rr = Math.round(d.r + (FORGE_ORANGE[0] - d.r) * spread);
          const gg = Math.round(d.g + (FORGE_ORANGE[1] - d.g) * spread);
          const bb = Math.round(d.b + (FORGE_ORANGE[2] - d.b) * spread);
          ctx.fillStyle = `rgba(${rr},${gg},${bb},${Math.max(0, 1 - spread * 0.9)})`;
          ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
        }
      }

      // Render dt-normalized ember sparks
      const drag = Math.pow(0.94, dt * 60);
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life -= dt * 1.9;
        if (sp.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        sp.vy += 120 * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vx *= drag;
        ctx.fillStyle = `rgba(255,140,80,${Math.max(0, sp.life)})`;
        ctx.fillRect(sp.x - sp.size / 2, sp.y - sp.size / 2, sp.size, sp.size);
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
      { threshold: 0.1 },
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
  }, [src, size, replayNonce]);

  return (
    <div
      ref={hostRef}
      data-testid="pixel-brand-logo"
      className={cn(
        "relative flex h-full w-full items-center justify-center overflow-hidden bg-[#0e0e12]",
        className,
      )}
    >
      {/* Subtle architectural pixel grid & warm forge glow */}
      <div
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(244,241,234,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(244,241,234,0.06) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(circle at 50% 50%, ${accent}26 0%, rgba(14,14,18,0.15) 52%, rgba(11,11,13,0.92) 100%)`,
        }}
        aria-hidden="true"
      />

      {/* Exact-position brand logo stage: pixel canvas & crisp logo share identical bounding box */}
      <div
        className={cn(
          "relative z-10 flex items-center justify-center rounded-2xl border border-[#f4f1ea]/15 bg-[#faf8f4] shadow-[0_24px_60px_rgba(0,0,0,0.55)]",
          size === "hero" ? "h-56 w-56 p-6 sm:h-72 sm:w-72 sm:p-8" : "h-44 w-44 p-5 sm:h-52 sm:w-52 sm:p-6",
        )}
      >
        <div className="relative h-full w-full">
          {/* Exact brand logo locked to the exact same position */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={src}
            alt={alt}
            className="pointer-events-none absolute inset-0 h-full w-full object-contain transition-none"
            style={{ opacity: 0, clipPath: "inset(0 100% 0 0)" }}
          />
          {/* Pixel Forge animated pixel-art canvas locked to the exact same position */}
          <canvas
            ref={canvasRef}
            aria-label={`${title} animated pixel forge logo`}
            className="absolute inset-0 h-full w-full"
          />
        </div>
      </div>

      {/* Subtle status & replay chip */}
      <div className="absolute left-3.5 top-3.5 z-20 flex items-center gap-2 rounded-pill border border-[#f4f1ea]/15 bg-[#101013]/85 px-3 py-1 text-[0.6875rem] font-medium text-bone-200 backdrop-blur-md">
        <span className="h-1.5 w-1.5 bg-forge-500" aria-hidden="true" />
        <span>{phaseLabel}</span>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setReplayNonce((n) => n + 1);
        }}
        className="absolute bottom-3.5 left-3.5 z-20 rounded-pill border border-[#f4f1ea]/15 bg-[#101013]/85 px-3 py-1 text-[0.6875rem] font-medium text-bone-300 backdrop-blur-md transition-colors hover:border-forge-500 hover:text-bone-50 cursor-pointer"
        title="Replay pixel forge animation"
      >
        Replay forge ↻
      </button>
    </div>
  );
}
