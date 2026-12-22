"use client";

import { AuthPip } from "./AuthPip";
import { authPip, useAuthPip } from "./store";
import type { AuthEmotion } from "./emotions";
import { copy } from "@content/microcopy";
import { cn } from "@/lib/utils";

const MOOD_STATUS: Partial<Record<AuthEmotion, string>> = {
  privacy: "Eyes covered · vault mode",
  peek: "Sneaking one eye…",
  alarmed: "Facing the wall!",
  juggle: "Juggling a 1px ember",
  hammer: "Tightening a loose pixel",
  shy: "Blushing in 12×12",
  thinking: "Checking the lock…",
  success: "Gate unlocked",
  sleepy: "Dozing on watch…",
  reading: "Reading politely",
};

/**
 * The forge gate. Two pixel pillars, a lintel, a faint grid, and PiP on
 * watch in front. The gate glows when the key fits, dims while a secret is
 * being typed, and stays quiet otherwise. On phones it collapses to a strip
 * with PiP beside his line so the form keeps the room.
 */
export function AuthStage() {
  const { state } = useAuthPip();
  const e = state.emotion;
  const open = e === "success" || e === "relieved";
  const statusLabel = MOOD_STATUS[e] ?? copy.auth.stageCaption;

  return (
    <aside className={cn("auth-stage", open && "auth-stage--open", state.secret && "auth-stage--secret", e === "error" && "auth-stage--shut", e === "sleepy" && "auth-stage--dim")} aria-label={copy.auth.stageAria} data-testid="auth-stage" data-emotion={e}>
      <div className="auth-stage__grid" aria-hidden="true" />
      <div className="auth-stage__gate" aria-hidden="true">
        <span className="auth-stage__glow" />
        <span className="auth-stage__lintel" />
        <span className="auth-stage__pillar auth-stage__pillar--l" />
        <span className="auth-stage__pillar auth-stage__pillar--r" />
        <span className="auth-stage__sill" />
      </div>
      <AuthPip className="auth-stage__pip" />
      <p className="auth-stage__caption" aria-hidden="true">
        <span className="auth-stage__dot" />
        {statusLabel}
      </p>
      <div className="hidden lg:flex items-center gap-1.5 absolute right-3 bottom-3 z-10">
        <button
          type="button"
          onClick={() => authPip.dispatch({ type: "fidget", activity: "juggle" })}
          disabled={state.secret || state.shown}
          className="rounded-pill border border-line bg-ink-900/80 px-2.5 py-1 text-[0.6875rem] font-medium text-bone-300 transition-colors hover:border-forge-500/60 hover:text-bone-50 disabled:opacity-40 disabled:cursor-not-allowed"
          title="Ask PiP to juggle their ember pixel"
        >
          Toss ember
        </button>
        <button
          type="button"
          onClick={() => authPip.dispatch({ type: "fidget", activity: "hammer" })}
          disabled={state.secret || state.shown}
          className="rounded-pill border border-line bg-ink-900/80 px-2.5 py-1 text-[0.6875rem] font-medium text-bone-300 transition-colors hover:border-forge-500/60 hover:text-bone-50 disabled:opacity-40 disabled:cursor-not-allowed"
          title="Ask PiP to hammer a loose pixel"
        >
          Hammer
        </button>
        <button
          type="button"
          onClick={() => authPip.dispatch({ type: "boop" })}
          className="rounded-pill border border-line bg-ink-900/80 px-2.5 py-1 text-[0.6875rem] font-medium text-bone-300 transition-colors hover:border-forge-500/60 hover:text-bone-50"
          title={state.secret ? "Tap PiP to make them sneak a peek" : "Boop PiP"}
        >
          {state.secret ? "Catch peeking" : "Boop PiP"}
        </button>
      </div>
    </aside>
  );
}
