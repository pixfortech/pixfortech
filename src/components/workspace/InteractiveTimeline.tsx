"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AppButton, Badge, Card, CardHeader, fmtDate, humanise, statusTone } from "@/components/app/primitives";
import type { MilestoneItem } from "./Milestones";
import type { DecryptedChangelog } from "@/server/services/changelogs";
import type { SharedCommitItem } from "./SiteViewer";
import { cn } from "@/lib/utils";

export type TimelineMediaFile = {
  id: string;
  name: string;
  mimeType: string;
  createdAt: Date | string;
};

type RepoDayResponse = {
  date: string;
  repo: string | null;
  branch: string;
  commits: Array<{
    sha: string;
    shortSha: string;
    message: string;
    author: string;
    date: string;
    files: string[];
  }>;
  note: string | null;
};

function toIsoDay(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

/**
 * Interactive Daily Change Timeline:
 * - Scrubber of active project days + custom date picker to inspect any day
 * - Live GitHub repository commits & changed files fetched for that exact day
 * - Screenshots (with lightbox) & video clips uploaded on that day
 * - Live rendered view of the site / shared commit build for that day
 */
export function InteractiveTimeline({
  projectId,
  projectTitle,
  area,
  githubRepo,
  defaultBranch,
  previewUrl,
  publicLiveUrl,
  milestones,
  changelogs,
  mediaFiles,
  sharedCommits,
}: {
  projectId: string;
  projectTitle: string;
  area: "admin" | "portal";
  githubRepo: string | null;
  defaultBranch: string | null;
  previewUrl: string | null;
  publicLiveUrl?: string | null;
  milestones: MilestoneItem[];
  changelogs: DecryptedChangelog[];
  mediaFiles: TimelineMediaFile[];
  sharedCommits: SharedCommitItem[];
}) {
  const isClientView = area === "portal";
  // Collect all interesting days (descending) from milestones, changelogs, media, shared commits, plus today
  const days = useMemo(() => {
    const set = new Set<string>();
    const today = new Date().toISOString().slice(0, 10);
    set.add(today);
    for (const m of milestones) {
      const d = toIsoDay(m.dueDate ?? m.startDate);
      if (d) set.add(d);
    }
    for (const c of changelogs) {
      const d = toIsoDay(c.publishedAt);
      if (d) set.add(d);
    }
    for (const f of mediaFiles) {
      const d = toIsoDay(f.createdAt);
      if (d) set.add(d);
    }
    for (const s of sharedCommits) {
      const d = toIsoDay(s.createdAt);
      if (d) set.add(d);
    }
    return [...set].sort((a, b) => b.localeCompare(a)).slice(0, 14);
  }, [milestones, changelogs, mediaFiles, sharedCommits]);

  const [selectedDay, setSelectedDay] = useState<string>(days[0] ?? new Date().toISOString().slice(0, 10));
  const [repoData, setRepoData] = useState<RepoDayResponse | null>(null);
  const [loadingRepo, setLoadingRepo] = useState(false);
  const [lightbox, setLightbox] = useState<{ src: string; name: string } | null>(null);
  const [showLiveFrame, setShowLiveFrame] = useState(false);
  const [fullScreenPreview, setFullScreenPreview] = useState(false);
  const [frameDevice, setFrameDevice] = useState<"desktop" | "phone">("desktop");

  useEffect(() => {
    if (!fullScreenPreview) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullScreenPreview(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [fullScreenPreview]);

  // Fetch that day's updates whenever selectedDay changes
  useEffect(() => {
    let cancelled = false;
    async function loadDay() {
      setLoadingRepo(true);
      try {
        const res = await fetch(`/api/projects/${projectId}/timeline-day?date=${encodeURIComponent(selectedDay)}`, { cache: "no-store" });
        if (!cancelled && res.ok) {
          setRepoData((await res.json()) as RepoDayResponse);
        }
      } catch {
        if (!cancelled) setRepoData(null);
      } finally {
        if (!cancelled) setLoadingRepo(false);
      }
    }
    void loadDay();
    return () => { cancelled = true; };
  }, [projectId, selectedDay]);

  const dayMilestones = milestones.filter((m) => toIsoDay(m.dueDate ?? m.startDate) === selectedDay);
  const dayChangelogs = changelogs.filter((c) => toIsoDay(c.publishedAt) === selectedDay);
  const dayMedia = mediaFiles.filter((f) => toIsoDay(f.createdAt) === selectedDay);
  const allMediaFallback = dayMedia.length ? dayMedia : mediaFiles.slice(0, 6);
  const dayShared = sharedCommits.find((s) => toIsoDay(s.createdAt) === selectedDay) ?? null;
  const activePreviewUrl = dayShared?.previewUrl ?? previewUrl;

  const screenshots = allMediaFallback.filter((f) => f.mimeType.startsWith("image/"));
  const clips = allMediaFallback.filter((f) => f.mimeType.startsWith("video/"));

  return (
    <Card className="mt-6" data-testid="interactive-timeline">
      <CardHeader
        title="Interactive daily progress"
        description={
          isClientView
            ? "Pick any day to view milestones, build updates, screenshots, clips, and a live full-screen preview."
            : githubRepo
              ? `Pick any day to inspect commits from ${githubRepo} (${defaultBranch ?? "main"}), screenshots, clips, and rendered views.`
              : "Pick any day to view milestones, screenshots, clips, and rendered site views. Connect a GitHub repo on Overview to pull daily commits."
        }
        action={
          <div className="flex items-center gap-2">
            <label htmlFor="tl-date-pick" className="sr-only">Jump to date</label>
            <input
              id="tl-date-pick"
              type="date"
              value={selectedDay}
              onChange={(e) => e.target.value && setSelectedDay(e.target.value)}
              className="rounded-md border border-line bg-ink-900 px-2.5 py-1 text-[0.75rem] text-bone-100 focus:border-forge-500 focus:outline-none"
            />
            <AppButton size="sm" variant="secondary" href={`/${area}/projects/${projectId}/files`}>
              Upload screenshot / clip
            </AppButton>
          </div>
        }
      />

      <div className="space-y-5 px-5 pb-5">
        {/* Interactive Day Scrubber */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {days.map((d) => {
            const active = d === selectedDay;
            const hasMedia = mediaFiles.some((f) => toIsoDay(f.createdAt) === d);
            const hasLog = changelogs.some((c) => toIsoDay(c.publishedAt) === d);
            const hasMs = milestones.some((m) => toIsoDay(m.dueDate ?? m.startDate) === d);
            return (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDay(d)}
                className={cn(
                  "shrink-0 rounded-md border px-3 py-1.5 text-left text-[0.75rem] transition-colors cursor-pointer",
                  active
                    ? "border-forge-500 bg-forge-500/15 text-bone-50"
                    : "border-line bg-ink-900/70 text-bone-400 hover:border-line-strong hover:text-bone-100",
                )}
              >
                <span className="block font-mono font-medium">{fmtDate(new Date(d + "T12:00:00Z"))}</span>
                <span className="mt-0.5 flex items-center gap-1">
                  {hasMs && <span className="h-1.5 w-1.5 rounded-full bg-[#7ed0a2]" title="Milestone" />}
                  {hasLog && <span className="h-1.5 w-1.5 rounded-full bg-forge-500" title="Changelog update" />}
                  {hasMedia && <span className="h-1.5 w-1.5 rounded-full bg-[#8b96ff]" title="Screenshot / clip" />}
                </span>
              </button>
            );
          })}
        </div>

        {/* Daily Build / Repository Updates */}
        <section className="rounded-md border border-line bg-ink-900/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[0.8125rem] font-semibold text-bone-50">
              {isClientView ? "Build updates" : "Repository activity"} on {fmtDate(new Date(selectedDay + "T12:00:00Z"))}
            </h3>
            {!isClientView && repoData?.repo && (
              <span className="font-mono text-[0.6875rem] text-bone-400">
                {repoData.repo} · {repoData.branch}
              </span>
            )}
          </div>
          {loadingRepo ? (
            <p className="mt-2 text-[0.75rem] text-bone-400">
              {isClientView ? `Loading updates for ${selectedDay}…` : `Fetching commits for ${selectedDay}…`}
            </p>
          ) : repoData?.commits.length ? (
            <ul className="mt-3 divide-y divide-line-faint">
              {repoData.commits.map((c) => (
                <li key={c.sha} className="py-2.5 text-[0.8125rem] first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-bone-50">
                      {!isClientView && c.shortSha && <span className="mr-2 font-mono text-forge-300">{c.shortSha}</span>}
                      {c.message}
                    </span>
                    <span className="num text-[0.6875rem] text-bone-400">{c.author}</span>
                  </div>
                  {!isClientView && c.files.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {c.files.map((f) => (
                        <span key={f} className="rounded bg-ink-950 px-1.5 py-0.5 font-mono text-[0.6875rem] text-bone-400">
                          {f}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[0.75rem] text-bone-400">
              {repoData?.note ?? (isClientView ? `No build updates recorded on ${selectedDay}.` : `No commits recorded on ${selectedDay}.`)}
            </p>
          )}
        </section>

        {/* Rendered Live View of Changes */}
        {activePreviewUrl && (
          <section className="rounded-md border border-line bg-ink-900/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[0.8125rem] font-semibold text-bone-50">
                  {dayShared
                    ? isClientView
                      ? "Earlier build snapshot"
                      : `Rendered build from ${dayShared.commitSha.slice(0, 7)}`
                    : "Live preview"}
                </h3>
                {!isClientView && (
                  <p className="font-mono text-[0.6875rem] text-bone-400">{activePreviewUrl}</p>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {showLiveFrame && (
                  <>
                    {(["desktop", "phone"] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setFrameDevice(d)}
                        className={cn(
                          "rounded-pill border px-2.5 py-0.5 text-[0.6875rem] capitalize cursor-pointer",
                          frameDevice === d ? "border-forge-500 bg-forge-500/15 text-bone-50" : "border-line text-bone-400",
                        )}
                      >
                        {d}
                      </button>
                    ))}
                  </>
                )}
                <AppButton size="sm" variant="secondary" onClick={() => setShowLiveFrame((v) => !v)}>
                  {showLiveFrame ? "Hide preview" : "Show preview"}
                </AppButton>
                <AppButton size="sm" onClick={() => setFullScreenPreview(true)}>
                  Full screen ⛶
                </AppButton>
                {publicLiveUrl && (
                  <a href={publicLiveUrl} target="_blank" rel="noopener noreferrer" className="text-[0.75rem] text-forge-300 hover:underline">
                    Open live site ↗
                  </a>
                )}
              </div>
            </div>
            {showLiveFrame && (
              <div className="mt-3 flex justify-center">
                <div className={cn("overflow-hidden rounded-md border border-line bg-white transition-all", frameDevice === "phone" ? "w-full max-w-[390px]" : "w-full")}>
                  <iframe
                    src={activePreviewUrl}
                    title={`${projectTitle} timeline view`}
                    className="h-[420px] w-full border-0 bg-white"
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                    referrerPolicy="no-referrer"
                  />
                </div>
              </div>
            )}
          </section>
        )}

        {fullScreenPreview && activePreviewUrl && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${projectTitle} full-screen preview`}
            className="fixed inset-0 z-[100] flex flex-col bg-ink-950"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-ink-900 px-4 py-2.5">
              <div className="flex items-center gap-2.5">
                <span className="font-display text-[0.9375rem] font-semibold text-bone-50">{projectTitle}</span>
                <Badge tone="good" dot>{dayShared ? "Earlier build" : "Latest build"}</Badge>
              </div>
              <div className="flex items-center gap-1.5">
                {(["desktop", "phone"] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setFrameDevice(d)}
                    className={cn(
                      "rounded-pill border px-2.5 py-1 text-[0.75rem] capitalize cursor-pointer",
                      frameDevice === d ? "border-forge-500 bg-forge-500/15 text-bone-50" : "border-line text-bone-400 hover:text-bone-50",
                    )}
                  >
                    {d}
                  </button>
                ))}
                <AppButton size="sm" variant="secondary" onClick={() => setFullScreenPreview(false)}>
                  Exit full screen
                </AppButton>
              </div>
            </div>
            <div className="flex flex-1 justify-center overflow-hidden bg-ink-950 p-0 sm:p-2">
              <div className={cn("h-full overflow-hidden bg-white transition-all", frameDevice === "phone" ? "w-full max-w-[390px] sm:rounded-lg sm:border sm:border-line" : "w-full")}>
                <iframe
                  src={activePreviewUrl}
                  title={`${projectTitle} full-screen timeline preview`}
                  className="h-full w-full border-0 bg-white"
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>
          </div>
        )}

        {/* Screenshots & Video Clips */}
        <section className="rounded-md border border-line bg-ink-900/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[0.8125rem] font-semibold text-bone-50">
              {dayMedia.length ? `Screenshots & clips from ${selectedDay}` : "Recent project screenshots & clips"}
            </h3>
            <Link href={`/${area}/projects/${projectId}/files`} className="text-[0.75rem] text-forge-300 hover:underline">
              All media →
            </Link>
          </div>
          {screenshots.length === 0 && clips.length === 0 ? (
            <p className="mt-2 text-[0.75rem] text-bone-400">
              No screenshots or video clips uploaded yet. Upload PNG/JPG screenshots or MP4/WebM walkthrough clips in Files to showcase visual progress here.
            </p>
          ) : (
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {screenshots.map((img) => {
                const src = `/api/files/${img.id}`;
                return (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setLightbox({ src, name: img.name })}
                    className="group overflow-hidden rounded-md border border-line bg-ink-950 text-left transition-colors hover:border-forge-500 cursor-pointer"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt={img.name} loading="lazy" className="h-36 w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                    <p className="truncate px-2.5 py-1.5 text-[0.75rem] text-bone-200">{img.name}</p>
                  </button>
                );
              })}
              {clips.map((vid) => (
                <div key={vid.id} className="overflow-hidden rounded-md border border-line bg-ink-950">
                  <video controls preload="metadata" className="h-36 w-full bg-black object-cover" src={`/api/files/${vid.id}`} />
                  <p className="truncate px-2.5 py-1.5 text-[0.75rem] text-bone-200">{vid.name}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Milestones & Encrypted Changelogs on this day */}
        {(dayMilestones.length > 0 || dayChangelogs.length > 0) && (
          <section className="grid gap-3 sm:grid-cols-2">
            {dayMilestones.map((m) => (
              <div key={m.id} className="rounded-md border border-line bg-ink-900/60 p-3 text-[0.8125rem]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-bone-50">{m.title}</span>
                  <Badge tone={statusTone(m.status)}>{humanise(m.status)}</Badge>
                </div>
                {m.description && <p className="mt-1 text-[0.75rem] text-bone-400">{m.description}</p>}
              </div>
            ))}
            {dayChangelogs.map((c) => (
              <div key={c.id} className="rounded-md border border-forge-500/35 bg-ink-900/60 p-3 text-[0.8125rem]">
                <div className="flex items-center gap-2">
                  <Badge tone="hot">{c.version}</Badge>
                  <span className="font-medium text-bone-50">{c.payload.summary}</span>
                </div>
              </div>
            ))}
          </section>
        )}
      </div>

      {/* Screenshot Lightbox */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.name}
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[90vh] max-w-5xl overflow-hidden rounded-lg border border-line bg-ink-900 p-3" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between gap-4">
              <p className="truncate text-sm font-medium text-bone-100">{lightbox.name}</p>
              <AppButton size="sm" variant="secondary" onClick={() => setLightbox(null)}>Close</AppButton>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={lightbox.src} alt={lightbox.name} className="max-h-[78vh] w-auto rounded object-contain" />
          </div>
        </div>
      )}
    </Card>
  );
}
