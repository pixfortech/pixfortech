"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type PixelTile = {
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
  phase: number;
  dist: number;
};

/**
 * PixelPortrait
 *
 * Displays a team member's DP as a crisp Pixel Forge pixel-art mosaic by default,
 * and smoothly reveals the real person in-place on hover (or tap on touch devices),
 * pixelating back when the pointer leaves.
 *
 * High-refresh-rate ready (60/120/144/240Hz dt-normalized) with zero layout shift.
 */
export function PixelPortrait({
  src,
  alt,
  size = "lg",
  showHint = true,
  className,
}: {
  src: string;
  alt: string;
  size?: "sm" | "lg";
  showHint?: boolean;
  className?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [hovered, setHovered] = useState(false);
  const [tapped, setTapped] = useState(false);

  const isRevealed = hovered || tapped;
  const targetRef = useRef(isRevealed ? 1 : 0);

  useEffect(() => {
    targetRef.current = isRevealed ? 1 : 0;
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
    let progress = targetRef.current;
    let tiles: PixelTile[] = [];
    const grid = size === "sm" ? 16 : 26;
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

    const sampler = new Image();
    sampler.crossOrigin = "anonymous";
    sampler.src = src;
    sampler.onload = () => {
      if (destroyed) return;
      const off = document.createElement("canvas");
      off.width = grid;
      off.height = grid;
      const octx = off.getContext("2d");
      if (!octx) return;

      // Center-crop square matching object-cover
      const minSide = Math.min(sampler.naturalWidth, sampler.naturalHeight);
      const sx = (sampler.naturalWidth - minSide) / 2;
      const sy = (sampler.naturalHeight - minSide) / 2;
      octx.drawImage(sampler, sx, sy, minSide, minSide, 0, 0, grid, grid);
      const data = octx.getImageData(0, 0, grid, grid).data;

      const next: PixelTile[] = [];
      let seed = 7331;
      const rnd = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };

      for (let y = 0; y < grid; y++) {
        for (let x = 0; x < grid; x++) {
          const idx = (y * grid + x) * 4;
          const nx = (x + 0.5) / grid;
          const ny = (y + 0.5) / grid;
          const dist = Math.min(1, Math.hypot(nx - 0.5, ny - 0.5) * 1.42);
          next.push({
            x: nx,
            y: ny,
            r: data[idx],
            g: data[idx + 1],
            b: data[idx + 2],
            phase: rnd() * Math.PI * 2,
            dist,
          });
        }
      }
      tiles = next;
    };

    const frame = (now: number) => {
      if (destroyed || !visible) {
        raf = 0;
        return;
      }
      const dt = last ? Math.min(0.05, Math.max(0.001, (now - last) / 1000)) : 1 / 60;
      last = now;
      time += dt;

      const target = targetRef.current;
      if (reduced) {
        progress = target;
      } else {
        const speed = target > progress ? 8.0 : 6.5;
        const alpha = 1 - Math.exp(-speed * dt);
        progress += (target - progress) * alpha;
        if (Math.abs(target - progress) < 0.002) progress = target;
      }

      imgEl.style.opacity = progress.toFixed(3);
      ctx.clearRect(0, 0, boxW, boxH);

      const pixelAlpha = Math.max(0, 1 - progress * 1.12);
      if (pixelAlpha > 0.005 && tiles.length > 0) {
        const cellW = boxW / grid;
        const cellH = boxH / grid;
        const gap = size === "sm" ? 0.5 : Math.max(0.8, cellW * 0.1);
        const pw = Math.max(1, cellW - gap);
        const ph = Math.max(1, cellH - gap);

        for (let i = 0; i < tiles.length; i++) {
          const t = tiles[i];
          const localReveal = Math.max(0, Math.min(1, progress * 1.45 - t.dist * 0.45));
          const a = 1 - localReveal;
          if (a <= 0.01) continue;

          const shimmer = reduced ? 1 : 0.94 + 0.06 * Math.sin(time * 2.0 + t.phase);
          const scale = 1 - localReveal * 0.2;
          const w = pw * scale;
          const h = ph * scale;
          const cx = t.x * boxW;
          const cy = t.y * boxH;

          ctx.fillStyle = `rgba(${t.r},${t.g},${t.b},${(a * shimmer).toFixed(3)})`;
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
      data-testid="pixel-portrait"
      data-revealed={isRevealed ? "true" : "false"}
      onPointerEnter={(e) => {
        if (e.pointerType !== "touch") setHovered(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "touch") setHovered(false);
      }}
      onClick={(e) => {
        if (size === "lg") {
          e.stopPropagation();
          setTapped((v) => !v);
        }
      }}
      className={cn("relative h-full w-full overflow-hidden bg-ink-900", size === "lg" && "cursor-pointer", className)}
    >
      {/* Exact person photo revealed in-place on hover */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        style={{ opacity: 0 }}
      />
      {/* Pixel Forge pixel-art portrait shown at rest */}
      <canvas
        ref={canvasRef}
        aria-label={`${alt} (pixelated)`}
        className="absolute inset-0 h-full w-full"
      />
      {showHint && size === "lg" && (
        <span
          className="pointer-events-none absolute left-2 top-2 z-10 inline-flex items-center gap-1.5 rounded-pill border border-white/15 bg-ink-950/80 px-2.5 py-0.5 text-[0.625rem] font-medium text-bone-100 backdrop-blur-md transition-opacity"
          aria-hidden="true"
        >
          <span className={cn("h-1.5 w-1.5", isRevealed ? "bg-[#7ed0a2]" : "bg-forge-500")} />
          {isRevealed ? "Revealed" : "Hover to reveal"}
        </span>
      )}
    </div>
  );
}
