"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AppButton, Badge, Card, CardHeader, Field, inputCls } from "@/components/app/primitives";
import { useRealtime } from "@/components/app/RealtimeProvider";
import { connectGithubRepoAction, revokeCommitShareAction, shareCommitForComparisonAction } from "@/server/actions/projects";
import type { GithubViewerSnapshot } from "@/server/services/github-viewer";
import { cn } from "@/lib/utils";

type Viewport = "desktop" | "tablet" | "phone";

const WIDTHS: Record<Viewport, string> = {
  desktop: "w-full",
  tablet: "w-full max-w-[768px]",
  phone: "w-full max-w-[390px]",
};

export type SharedCommitItem = {
  id: string;
  commitSha: string;
  commitMessage: string;
  branchName: string;
  previewUrl: string;
  createdAt: Date | string;
};

export function SiteViewer({
  projectId,
  projectTitle,
  previewUrl,
  publicLiveUrl,
  github,
  sharedCommits,
  isAdminUser,
  area,
  settingsHref,
}: {
  projectId: string;
  projectTitle: string;
  previewUrl: string | null;
  publicLiveUrl?: string | null;
  github: GithubViewerSnapshot;
  sharedCommits: SharedCommitItem[];
  isAdminUser: boolean;
  area: "admin" | "portal";
  settingsHref?: string;
}) {
  const router = useRouter();
  const { toast } = useRealtime();
  const [open, setOpen] = useState(Boolean(previewUrl));
  const [fullScreen, setFullScreen] = useState(false);
  const [viewport, setViewport] = useState<Viewport>("desktop");
  const [nonce, setNonce] = useState(0);
  // Defaults to "latest" (connected repository's latest default branch)
  const [selectedId, setSelectedId] = useState<string>("latest");
  const [compareSideBySide, setCompareSideBySide] = useState(false);
  const [showGithubPanel, setShowGithubPanel] = useState(false);
  const [shareDraft, setShareDraft] = useState<{ sha: string; message: string; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!fullScreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullScreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [fullScreen]);

  const isClientView = area === "portal";
  const selectedShared = sharedCommits.find((c) => c.id === selectedId) ?? null;
  const activeUrl = selectedShared ? selectedShared.previewUrl : previewUrl;
  const defaultBranchLabel =
    !isClientView && github.defaultBranch ? `Latest (${github.defaultBranch})` : "Latest build";

  const onConnectRepo = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => {
      setError(null);
      const res = await connectGithubRepoAction({
        projectId,
        repo: String(fd.get("repo") ?? ""),
        branch: String(fd.get("branch") ?? ""),
        previewUrl: String(fd.get("previewUrl") ?? ""),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setShowGithubPanel(false);
      toast({
        title: "GitHub repository connected",
        body: "Default latest branch selected automatically and brand logo synced when available.",
        kind: "success",
      });
      router.refresh();
    });
  };

  const onShareCommit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!shareDraft) return;
    start(async () => {
      setError(null);
      const res = await shareCommitForComparisonAction({
        projectId,
        commitSha: shareDraft.sha,
        commitMessage: shareDraft.message,
        branchName: github.defaultBranch ?? "main",
        previewUrl: shareDraft.url,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setShareDraft(null);
      toast({
        title: "Earlier version shared with client",
        body: "The client can now compare it against the latest build inside the preview.",
        kind: "success",
      });
      router.refresh();
    });
  };

  const onRevoke = (shareId: string) =>
    start(async () => {
      setError(null);
      const res = await revokeCommitShareAction({ projectId, shareId });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (selectedId === shareId) {
        setSelectedId("latest");
        setCompareSideBySide(false);
      }
      toast({ title: "Comparison access revoked", body: "Only the latest build is shown to the client now.", kind: "success" });
      router.refresh();
    });

  return (
    <Card className="overflow-hidden" data-testid="in-app-site-viewer">
      <CardHeader
        title="Live preview"
        description={
          isClientView
            ? `Interactive preview of ${projectTitle} — private to your device.`
            : github.repo
              ? `Connected to ${github.repo} · ${defaultBranchLabel} selected by default.`
              : "Connect a GitHub repository (defaults to latest branch) and preview the developed site right here."
        }
        action={
          <div className="flex flex-wrap items-center gap-1.5">
            {isAdminUser && !isClientView && (
              <AppButton size="sm" variant="secondary" onClick={() => setShowGithubPanel((v) => !v)}>
                {showGithubPanel ? "Close GitHub" : github.repo ? "GitHub & commits" : "Connect GitHub"}
              </AppButton>
            )}
            {activeUrl && (
              <>
                {(["desktop", "tablet", "phone"] as const).map((vp) => (
                  <button
                    key={vp}
                    type="button"
                    onClick={() => setViewport(vp)}
                    className={cn(
                      "rounded-pill border px-2.5 py-1 text-[0.75rem] capitalize transition-colors cursor-pointer",
                      viewport === vp
                        ? "border-forge-500 bg-forge-500/15 text-bone-50"
                        : "border-line text-bone-400 hover:text-bone-50",
                    )}
                  >
                    {vp}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setNonce((n) => n + 1)}
                  className="rounded-pill border border-line px-2.5 py-1 text-[0.75rem] text-bone-300 hover:border-bone-50 hover:text-bone-50 cursor-pointer"
                >
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(true);
                    setFullScreen(true);
                  }}
                  data-testid="site-viewer-fullscreen-btn"
                  className="rounded-pill border border-forge-500/60 bg-forge-500/15 px-3 py-1 text-[0.75rem] font-medium text-bone-50 hover:bg-forge-500/25 cursor-pointer"
                >
                  Full screen ⛶
                </button>
              </>
            )}
            {publicLiveUrl && (
              <a
                href={publicLiveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-pill border border-line bg-ink-900 px-2.5 py-1 text-[0.75rem] text-forge-300 hover:border-forge-500"
              >
                Open live site ↗
              </a>
            )}
            {!activeUrl && settingsHref && !isAdminUser && !isClientView && (
              <AppButton size="sm" variant="secondary" href={settingsHref}>
                Set preview URL
              </AppButton>
            )}
          </div>
        }
      />

      {error && (
        <p role="alert" className="mx-5 mb-3 rounded-md border border-forge-500/40 bg-forge-500/10 px-3 py-2 text-[0.8125rem] text-forge-300">
          {error}
        </p>
      )}

      {/* Admin-only GitHub Connection & Older Commit Comparison Sharing Panel */}
      {isAdminUser && showGithubPanel && (
        <div className="mx-5 mb-4 grid gap-4 rounded-md border border-forge-500/35 bg-ink-900/90 p-4">
          <form onSubmit={onConnectRepo} className="grid gap-3" noValidate>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[0.8125rem] font-semibold text-bone-50">Connect GitHub repository</p>
              <span className="text-[0.6875rem] text-bone-400">Latest branch is selected automatically by default</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Repository (owner/repo or URL)" htmlFor="gh-repo">
                <input id="gh-repo" name="repo" defaultValue={github.repo ?? ""} placeholder="pixfortech/ganguram-shopify-theme" required className={inputCls} />
              </Field>
              <Field label="Default branch (optional)" htmlFor="gh-branch" optional hint="Auto-detected if blank.">
                <input id="gh-branch" name="branch" defaultValue={github.defaultBranch ?? ""} placeholder="main" className={inputCls} />
              </Field>
              <Field label="Latest preview URL" htmlFor="gh-preview" optional>
                <input id="gh-preview" name="previewUrl" type="url" defaultValue={previewUrl ?? ""} placeholder="https://staging.example.com" className={inputCls} />
              </Field>
            </div>
            <div className="flex justify-end">
              <AppButton size="sm" type="submit" disabled={pending}>
                {pending ? "Connecting…" : "Save GitHub connection"}
              </AppButton>
            </div>
          </form>

          {/* Older commits (Admin-only list; share explicitly with client upon request) */}
          <div className="border-t border-line pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[0.8125rem] font-semibold text-bone-50">Older commits (admin-controlled sharing)</p>
              <span className="text-[0.6875rem] text-bone-400">Clients only see older commits you explicitly share for comparison.</span>
            </div>
            {github.fetchError && (
              <p className="mt-1.5 text-[0.75rem] text-forge-300">{github.fetchError}</p>
            )}
            {github.olderCommits.length > 0 ? (
              <ul className="mt-2 divide-y divide-line-faint rounded border border-line bg-ink-950/60">
                {github.olderCommits.map((c) => {
                  const alreadyShared = sharedCommits.find((s) => s.commitSha === c.sha);
                  return (
                    <li key={c.sha} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[0.75rem]">
                      <div className="min-w-0 flex-1">
                        <span className="font-mono text-forge-300">{c.shortSha}</span>{" "}
                        <span className="text-bone-100">{c.message}</span>
                      </div>
                      {alreadyShared ? (
                        <div className="flex items-center gap-2">
                          <Badge tone="good">Shared</Badge>
                          <button
                            type="button"
                            onClick={() => onRevoke(alreadyShared.id)}
                            className="text-bone-400 hover:text-forge-300 cursor-pointer"
                          >
                            Revoke
                          </button>
                        </div>
                      ) : (
                        <AppButton
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            setShareDraft({
                              sha: c.sha,
                              message: c.message,
                              url: previewUrl ?? "https://pixfortech.com",
                            })
                          }
                        >
                          Share for comparison
                        </AppButton>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded border border-dashed border-line p-3 text-[0.75rem] text-bone-400">
                <span>No older commits fetched automatically yet. You can still share a specific commit SHA manually.</span>
                <AppButton
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setShareDraft({
                      sha: "",
                      message: "",
                      url: previewUrl ?? "",
                    })
                  }
                >
                  Share commit manually
                </AppButton>
              </div>
            )}

            {shareDraft && (
              <form onSubmit={onShareCommit} className="mt-3 grid gap-3 rounded border border-forge-500/40 bg-ink-950/80 p-3" noValidate>
                <p className="text-[0.75rem] font-semibold text-bone-100">Share older commit with client for comparison</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Commit SHA" htmlFor="sc-sha">
                    <input id="sc-sha" value={shareDraft.sha} onChange={(e) => setShareDraft({ ...shareDraft, sha: e.target.value })} placeholder="a1b2c3d" required className={inputCls} />
                  </Field>
                  <Field label="Summary" htmlFor="sc-msg">
                    <input id="sc-msg" value={shareDraft.message} onChange={(e) => setShareDraft({ ...shareDraft, message: e.target.value })} placeholder="Previous homepage layout" required className={inputCls} />
                  </Field>
                  <Field label="Commit preview URL" htmlFor="sc-url">
                    <input id="sc-url" type="url" value={shareDraft.url} onChange={(e) => setShareDraft({ ...shareDraft, url: e.target.value })} placeholder="https://older-build.example.com" required className={inputCls} />
                  </Field>
                </div>
                <div className="flex justify-end gap-2">
                  <AppButton size="sm" variant="ghost" onClick={() => setShareDraft(null)}>Cancel</AppButton>
                  <AppButton size="sm" type="submit" disabled={pending}>
                    {pending ? "Sharing…" : "Share with client & notify"}
                  </AppButton>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Version / Comparison Bar (Latest build default + admin-shared earlier versions) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-ink-900/70 px-4 py-2.5 text-[0.75rem]">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="good" dot>
            {selectedShared
              ? isClientView
                ? "Comparing earlier version"
                : `Comparing ${selectedShared.commitSha.slice(0, 7)}`
              : defaultBranchLabel}
          </Badge>
          {!isClientView && github.latestCommit && !selectedShared && (
            <span className="hidden font-mono text-bone-400 sm:inline">
              {github.latestCommit.shortSha} · {github.latestCommit.message}
            </span>
          )}
          {sharedCommits.length > 0 && (
            <select
              aria-label="Select version to view"
              value={selectedId}
              onChange={(e) => {
                setSelectedId(e.target.value);
                if (e.target.value === "latest") setCompareSideBySide(false);
              }}
              className="rounded-pill border border-line bg-ink-950 px-3 py-1 text-[0.75rem] text-bone-100 focus:border-forge-500 focus:outline-none"
            >
              <option value="latest">{defaultBranchLabel} (Default)</option>
              {sharedCommits.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {isClientView
                    ? `Earlier version — ${sc.commitMessage}`
                    : `Shared commit ${sc.commitSha.slice(0, 7)} — ${sc.commitMessage}`}
                </option>
              ))}
            </select>
          )}
          {selectedShared && previewUrl && (
            <button
              type="button"
              onClick={() => setCompareSideBySide((v) => !v)}
              className={cn(
                "rounded-pill border px-2.5 py-1 text-[0.75rem] transition-colors cursor-pointer",
                compareSideBySide ? "border-forge-500 bg-forge-500/15 text-bone-50" : "border-line text-bone-300 hover:text-bone-50",
              )}
            >
              {compareSideBySide ? "Single view" : "Side-by-side compare"}
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          {area === "portal" && (
            <Link
              href={`/portal/requests/new?project=${projectId}`}
              className="text-forge-300 hover:underline"
            >
              Request earlier version comparison →
            </Link>
          )}
          {activeUrl && (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="shrink-0 text-bone-400 hover:text-bone-50 cursor-pointer"
            >
              {open ? "Collapse" : "Show preview"}
            </button>
          )}
        </div>
      </div>

      {activeUrl ? (
        <div className="bg-ink-950/80 px-4 py-4">
          {open && (
            compareSideBySide && selectedShared && previewUrl ? (
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="overflow-hidden rounded-lg border border-line bg-white">
                  <div className="flex items-center justify-between bg-ink-900 px-3 py-1.5 text-[0.6875rem] text-bone-200">
                    <span className="font-semibold text-[#9fe0bb]">{defaultBranchLabel}</span>
                    {!isClientView && <span className="truncate font-mono text-bone-400">{previewUrl}</span>}
                  </div>
                  <iframe
                    key={`latest-${previewUrl}-${nonce}`}
                    src={previewUrl}
                    title={`${projectTitle} latest build`}
                    className="h-[480px] w-full border-0 bg-white"
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="overflow-hidden rounded-lg border border-forge-500/40 bg-white">
                  <div className="flex items-center justify-between bg-ink-900 px-3 py-1.5 text-[0.6875rem] text-bone-200">
                    <span className="font-semibold text-[#ffb08a]">
                      {isClientView ? "Earlier version" : `Shared commit ${selectedShared.commitSha.slice(0, 7)}`}
                    </span>
                    {!isClientView && <span className="truncate font-mono text-bone-400">{selectedShared.previewUrl}</span>}
                  </div>
                  <iframe
                    key={`shared-${selectedShared.id}-${nonce}`}
                    src={selectedShared.previewUrl}
                    title={`${projectTitle} comparison build`}
                    className="h-[480px] w-full border-0 bg-white"
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                    referrerPolicy="no-referrer"
                  />
                </div>
              </div>
            ) : (
              <div className="flex justify-center">
                <div className={cn("overflow-hidden rounded-lg border border-line bg-white shadow-2 transition-all duration-300", WIDTHS[viewport])}>
                  <iframe
                    key={`${activeUrl}-${nonce}`}
                    src={activeUrl}
                    title={`${projectTitle} live preview`}
                    className="h-[520px] w-full border-0 bg-white"
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                    referrerPolicy="no-referrer"
                  />
                </div>
              </div>
            )
          )}
          <p className="mt-2.5 text-[0.6875rem] text-bone-500">
            {isClientView
              ? "Running privately on your device — use Full screen for a native app experience. Earlier versions can be shared on request."
              : `Defaulting to ${defaultBranchLabel}. Older commits remain private unless explicitly shared by an admin for comparison.`}
          </p>
        </div>
      ) : (
        <div className="px-5 py-4 text-[0.8125rem] text-bone-400">
          {isClientView
            ? "Your interactive live preview is being prepared and will appear here shortly."
            : isAdminUser
              ? "No preview URL configured yet. Click “Connect GitHub” above to link a repository and preview URL."
              : "No preview URL configured yet. An admin will connect the preview shortly."}
        </div>
      )}

      {/* Native Full-Screen Preview Overlay (private, local to this device) */}
      {fullScreen && activeUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${projectTitle} full-screen live preview`}
          data-testid="site-viewer-fullscreen-overlay"
          className="fixed inset-0 z-[100] flex flex-col bg-ink-950"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-ink-900 px-4 py-2.5">
            <div className="flex items-center gap-2.5">
              <span className="font-display text-[0.9375rem] font-semibold text-bone-50">{projectTitle}</span>
              <Badge tone="good" dot>
                {selectedShared ? (isClientView ? "Earlier version" : selectedShared.commitSha.slice(0, 7)) : defaultBranchLabel}
              </Badge>
              <span className="hidden text-[0.6875rem] text-bone-400 md:inline">Private device preview</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(["desktop", "tablet", "phone"] as const).map((vp) => (
                <button
                  key={vp}
                  type="button"
                  onClick={() => setViewport(vp)}
                  className={cn(
                    "rounded-pill border px-2.5 py-1 text-[0.75rem] capitalize transition-colors cursor-pointer",
                    viewport === vp
                      ? "border-forge-500 bg-forge-500/15 text-bone-50"
                      : "border-line text-bone-400 hover:text-bone-50",
                  )}
                >
                  {vp}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setNonce((n) => n + 1)}
                className="rounded-pill border border-line px-2.5 py-1 text-[0.75rem] text-bone-300 hover:border-bone-50 hover:text-bone-50 cursor-pointer"
              >
                Refresh
              </button>
              {publicLiveUrl && (
                <a
                  href={publicLiveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-pill border border-line bg-ink-950 px-2.5 py-1 text-[0.75rem] text-forge-300 hover:border-forge-500"
                >
                  Open live site ↗
                </a>
              )}
              <AppButton size="sm" variant="secondary" onClick={() => setFullScreen(false)}>
                Exit full screen
              </AppButton>
            </div>
          </div>
          <div className="flex flex-1 justify-center overflow-hidden bg-ink-950 p-0 sm:p-2">
            <div
              className={cn(
                "h-full overflow-hidden bg-white transition-all duration-200",
                viewport === "desktop" ? "w-full" : cn(WIDTHS[viewport], "sm:rounded-lg sm:border sm:border-line sm:shadow-2"),
              )}
            >
              <iframe
                key={`fs-${activeUrl}-${nonce}`}
                src={activeUrl}
                title={`${projectTitle} full-screen live preview`}
                className="h-full w-full border-0 bg-white"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
