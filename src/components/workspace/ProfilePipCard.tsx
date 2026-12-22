"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Avatar, Badge } from "@/components/app/primitives";
import { MASCOT_GRID } from "@/pixel/mascot/sprites";
import { authCells, type AuthCell, type AuthEmotion } from "@/pixel/auth/emotions";
import { useAuthPip } from "@/pixel/auth/store";
import { cn } from "@/lib/utils";

const subscribeMotion = (cb: () => void) => {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const readMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const FILL: Record<AuthCell["k"], string> = {
  body: "#5a5a68",
  foot: "#3a3a46",
  arm: "#6b6b7a",
  hand: "#8a8a9a",
  eye: "#f4f1ea",
  pupil: "#101013",
  lid: "#5a5a68",
  mouth: "#16161a",
  brow: "#26262e",
  ember: "#ff5a2c",
  fx: "#ffb08a",
};

export type ProfileMood = "idle" | "editing" | "bio" | "checking" | "available" | "saved" | "juggle" | "shy";

const MOOD_TO_EMOTION: Record<ProfileMood, AuthEmotion> = {
  idle: "idle",
  editing: "reading",
  bio: "attentive",
  checking: "thinking",
  available: "success",
  saved: "success",
  juggle: "juggle",
  shy: "shy",
};

const MOOD_QUIP: Record<ProfileMood, string> = {
  idle: "Your forge pass, freshly stamped. Boop me if you need moral support.",
  editing: "Ooh, main-character energy. I'm taking notes.",
  bio: "Short, sharp, forged to spec. I won't judge a tasteful humblebrag.",
  checking: "Checking the grand registry of handles…",
  available: "Nobody claimed that one yet. Quick, hammer it in!",
  saved: "Every pixel bolted down. Looking ridiculously sharp.",
  juggle: "Juggling a 1px ember while you polish your bio.",
  shy: "Hey! Ticklish near the chipped corner.",
};

const ROLE_LABELS: Record<string, string> = {
  super_admin: "Forge Owner",
  admin: "Studio Admin",
  project_manager: "Project Manager",
  team_member: "Forge Engineer",
  client_admin: "Client Admin",
  client_member: "Client Partner",
};

export function ProfilePipCard({
  name,
  displayName,
  username,
  title,
  timezone,
  role,
  image,
  bio,
  published,
  canPublish,
  mood,
  onMoodChange,
}: {
  name: string;
  displayName: string;
  username: string;
  title: string;
  timezone: string;
  role: string;
  image: string | null;
  bio: string;
  published: boolean;
  canPublish: boolean;
  mood: ProfileMood;
  onMoodChange: (m: ProfileMood) => void;
}) {
  const { state: authState, line: authLine } = useAuthPip();
  const reduced = useSyncExternalStore(subscribeMotion, readMotion, () => false);
  const [frame, setFrame] = useState(0);
  const [look, setLook] = useState<[number, number]>([0.4, 0.2]);

  // If the user is interacting with the Change Password card, PiP switches to vault privacy mode!
  const passwordActive = authState.secret || authState.shown || authState.emotion === "peek" || authState.emotion === "alarmed";
  const emotion: AuthEmotion = passwordActive ? authState.emotion : MOOD_TO_EMOTION[mood];

  useEffect(() => {
    if (reduced || passwordActive) return;
    const onMove = (e: PointerEvent) => {
      const nx = Math.max(-1, Math.min(1, (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1));
      setLook([nx, ny]);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [reduced, passwordActive]);

  useEffect(() => {
    if (reduced || (emotion !== "juggle" && emotion !== "hammer")) return;
    let n = 0;
    const t = window.setInterval(() => {
      n += 1;
      setFrame(n);
      if (n >= 10) clearInterval(t);
    }, 260);
    return () => clearInterval(t);
  }, [emotion, reduced]);

  const cells = useMemo(() => authCells(emotion, look, frame), [emotion, look, frame]);

  const checks = [
    Boolean((displayName || name).trim()),
    Boolean(title.trim()),
    Boolean(bio.trim()),
    Boolean(username.trim()),
    Boolean(image),
  ];
  const forgedCount = checks.filter(Boolean).length;
  const meterQuip =
    forgedCount === 5
      ? "5/5 pixels forged — certified Forge legend."
      : !bio.trim()
        ? `${forgedCount}/5 pixels forged — add a bio before PiP makes one up for you.`
        : !image
          ? `${forgedCount}/5 pixels forged — drop a photo so you're not just a mysterious monogram.`
          : `${forgedCount}/5 pixels forged — almost museum-grade.`;

  const bubbleText = passwordActive
    ? authLine?.text ?? (authState.shown ? "It's visible! Facing the wall." : authState.emotion === "peek" ? "Just one eye! Not reading, promise!" : "Eyes covered. Type your new combination.")
    : MOOD_QUIP[mood];

  const handleLabel = (displayName || name || "Forger").trim();

  return (
    <section
      aria-label="Forge identity pass and PiP companion"
      data-testid="profile-pip-card"
      data-emotion={emotion}
      className="relative overflow-hidden rounded-lg border border-line bg-ink-850/90 p-5 sm:p-6 shadow-2"
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-forge-500/80 via-[#ffb08a]/60 to-transparent" aria-hidden="true" />
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        {/* Live Forge Pass */}
        <div className="flex min-w-0 items-center gap-4">
          <Avatar name={handleLabel} image={image} size={56} />
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate font-display text-[1.125rem] font-semibold tracking-[-0.02em] text-bone-50">
                {handleLabel}
              </p>
              <Badge tone="muted">{ROLE_LABELS[role] ?? "Member"}</Badge>
              {canPublish && (
                <Badge tone={published ? "good" : "muted"} dot>
                  {published ? "Public" : "Private"}
                </Badge>
              )}
            </div>
            <p className="truncate font-mono text-[0.75rem] text-bone-400">
              {username ? `@${username}` : "@unclaimed"}
              {title ? ` · ${title}` : ""}
              {timezone ? ` · ${timezone}` : ""}
            </p>
            {/* Forge Completion Pixel Meter */}
            <div className="flex items-center gap-2 pt-1">
              <div className="flex items-center gap-1" aria-hidden="true">
                {checks.map((done, idx) => (
                  <span
                    key={idx}
                    className={cn(
                      "h-2 w-4 rounded-[1px] transition-colors duration-300",
                      done ? "bg-forge-500" : "bg-ink-950 border border-line",
                    )}
                  />
                ))}
              </div>
              <span className="text-[0.75rem] text-bone-400">{meterQuip}</span>
            </div>
          </div>
        </div>

        {/* Live Interactive PiP Companion */}
        <div className="flex items-center gap-3 self-end sm:self-auto shrink-0">
          <div className="max-w-[14rem] rounded-md border border-line bg-ink-900/90 px-3 py-2 text-[0.75rem] leading-snug text-bone-200">
            <p>{bubbleText}</p>
          </div>
          <button
            type="button"
            onClick={() => onMoodChange(mood === "juggle" ? "shy" : "juggle")}
            aria-label="Boop PiP on your profile"
            title="Click PiP for a quick trick"
            className={cn(
              "group relative h-16 w-16 shrink-0 rounded-md border border-line bg-ink-900/80 p-1.5 transition-colors hover:border-forge-500/60 focus-visible:outline-2 focus-visible:outline-forge-400 cursor-pointer",
              `pf-authpip--${emotion}`,
              reduced && "pf-authpip--still",
            )}
          >
            <svg viewBox={`0 0 ${MASCOT_GRID} ${MASCOT_GRID}`} width="100%" height="100%" aria-hidden="true" focusable="false" className="pf-authpip__svg">
              {cells.map((c) => (
                <rect
                  key={c.id}
                  className={`pf-authpip__c pf-authpip__c--${c.k}`}
                  x={c.x + 0.06}
                  y={c.y + 0.06}
                  width={0.88}
                  height={0.88}
                  rx={0.12}
                  fill={FILL[c.k]}
                />
              ))}
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
}
