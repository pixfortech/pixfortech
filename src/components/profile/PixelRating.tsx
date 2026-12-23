"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { submitStaffReviewAction } from "@/server/actions/profile";
import { cn } from "@/lib/utils";

const PIXEL_LABELS = [
  "",
  "1 pixel · Needs work",
  "2 pixels · Fair",
  "3 pixels · Good",
  "4 pixels · Great",
  "5 pixels · Forged to perfection",
];

/**
 * PixelRating
 *
 * Replaces traditional stars with crisp Pixel Forge pixel blocks (1–5 pixels).
 * Supports fractional values (e.g. 4.6) for average ratings and interactive
 * selection for leaving a review.
 */
export function PixelRating({
  value,
  max = 5,
  size = "md",
  showValue = true,
  className,
}: {
  value: number;
  max?: number;
  size?: "sm" | "md" | "lg";
  showValue?: boolean;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(max, value));
  const pxSize = size === "sm" ? "h-3 w-3" : size === "lg" ? "h-5 w-5" : "h-4 w-4";

  return (
    <span
      className={cn("inline-flex items-center gap-1.5", className)}
      aria-label={`${clamped.toFixed(1)} out of ${max} pixels`}
    >
      <span className="inline-flex items-center gap-1" aria-hidden="true">
        {Array.from({ length: max }).map((_, idx) => {
          const fill = Math.max(0, Math.min(1, clamped - idx));
          return (
            <span
              key={idx}
              className={cn(
                "relative inline-block overflow-hidden border transition-transform",
                pxSize,
                fill > 0
                  ? "border-forge-400/80 bg-ink-900 shadow-[0_0_8px_rgba(255,90,44,0.35)]"
                  : "border-line-strong bg-ink-900/70",
              )}
              style={{ borderRadius: "2px" }}
            >
              {fill > 0 && (
                <span
                  className="block h-full bg-gradient-to-br from-[#ff8a5c] via-forge-500 to-[#d93f14]"
                  style={{ width: `${Math.round(fill * 100)}%` }}
                />
              )}
              {fill >= 0.99 && (
                <span className="pointer-events-none absolute left-[2px] top-[2px] h-[3px] w-[3px] bg-white/55" />
              )}
            </span>
          );
        })}
      </span>
      {showValue && (
        <span className="num text-[0.8125rem] font-semibold text-bone-100">
          {clamped.toFixed(1)}
          <span className="font-normal text-bone-400"> / {max} px</span>
        </span>
      )}
    </span>
  );
}

export function PixelReviewForm({
  staffUserId,
  staffName,
  projects,
  signedIn,
}: {
  staffUserId: string;
  staffName: string;
  projects: { id: string; title: string }[];
  signedIn: boolean;
}) {
  const router = useRouter();
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();

  if (!signedIn) {
    return (
      <div className="rounded-lg border border-dashed border-line-strong bg-ink-900/50 p-5 text-[0.875rem] text-bone-300">
        Sign in to your client portal to rate <span className="font-medium text-bone-50">{staffName}</span> with Pixels and share a review.
      </div>
    );
  }

  const active = hoverRating || rating;

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    start(async () => {
      setError(null);
      setDone(false);
      const res = await submitStaffReviewAction({
        staffUserId,
        projectId,
        pixelRating: rating,
        comment,
      });
      if (!res.ok) {
        setError(res.error ?? "Could not submit review.");
        return;
      }
      setComment("");
      setDone(true);
      router.refresh();
    });
  };

  return (
    <form onSubmit={onSubmit} className="grid gap-4 rounded-lg border border-line bg-ink-900/70 p-5" data-testid="pixel-review-form">
      <div>
        <p className="text-[0.875rem] font-semibold text-bone-50">Rate {staffName} in Pixels</p>
        <p className="mt-0.5 text-[0.75rem] text-bone-400">
          Pick 1 to 5 Pixels instead of stars to score communication, clarity, and delivery.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div
          className="inline-flex items-center gap-1.5"
          role="radiogroup"
          aria-label="Pixel rating"
          onMouseLeave={() => setHoverRating(0)}
        >
          {[1, 2, 3, 4, 5].map((n) => {
            const lit = n <= active;
            return (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={rating === n}
                aria-label={`${n} out of 5 pixels`}
                onMouseEnter={() => setHoverRating(n)}
                onClick={() => setRating(n)}
                className={cn(
                  "relative h-7 w-7 border transition-all duration-150 cursor-pointer",
                  lit
                    ? "scale-105 border-forge-400 bg-gradient-to-br from-[#ff8a5c] via-forge-500 to-[#d93f14] shadow-[0_0_12px_rgba(255,90,44,0.45)]"
                    : "border-line-strong bg-ink-950 hover:border-forge-500/60",
                )}
                style={{ borderRadius: "3px" }}
              >
                {lit && <span className="pointer-events-none absolute left-1 top-1 h-1.5 w-1.5 bg-white/60" />}
              </button>
            );
          })}
        </div>
        <span className="text-[0.8125rem] font-medium text-forge-300">{PIXEL_LABELS[active]}</span>
      </div>

      {projects.length > 0 && (
        <div className="grid gap-1.5">
          <label htmlFor="pr-project" className="text-[0.75rem] font-medium text-bone-300">Project</label>
          <select
            id="pr-project"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="w-full rounded-md border border-line bg-ink-950 px-3 py-2 text-[0.8125rem] text-bone-100 focus:border-forge-500 focus:outline-none sm:max-w-xs"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.title}</option>
            ))}
          </select>
        </div>
      )}

      <div className="grid gap-1.5">
        <label htmlFor="pr-comment" className="text-[0.75rem] font-medium text-bone-300">Your review</label>
        <textarea
          id="pr-comment"
          rows={3}
          required
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder={`How has ${staffName.split(" ")[0]} handled milestones, updates, and delivery?`}
          className="w-full rounded-md border border-line bg-ink-950 px-3 py-2 text-[0.8125rem] text-bone-100 placeholder:text-bone-500 focus:border-forge-500 focus:outline-none"
        />
      </div>

      {error && <p role="alert" className="text-[0.8125rem] text-forge-300">{error}</p>}
      {done && <p className="text-[0.8125rem] text-[#7ed0a2]">Thank you — your Pixel review has been published!</p>}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending || comment.trim().length < 6}
          className="inline-flex h-9 items-center rounded-pill bg-forge-500 px-5 text-[0.8125rem] font-medium text-white transition-colors hover:bg-forge-400 disabled:opacity-50 cursor-pointer"
        >
          {pending ? "Publishing…" : "Publish Pixel review"}
        </button>
      </div>
    </form>
  );
}
