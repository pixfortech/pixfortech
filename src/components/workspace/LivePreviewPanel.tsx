"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { AppButton, Badge, Card, CardHeader, Field, fmtDate, inputCls, selectCls, statusTone, timeAgo } from "@/components/app/primitives";
import { useRealtime } from "@/components/app/RealtimeProvider";
import { createRequestAction } from "@/server/actions/requests";
import { approveReleaseAction, markReleaseReadAction, retryReleaseNotificationsAction, rollbackReleaseAction, updateReleaseNotesAction, withdrawReleaseAction } from "@/server/actions/releases";
import { FileDropzone } from "./FileDropzone";
import { Modal } from "./Modal";
import { cn } from "@/lib/utils";
import type { ChangelogEntries } from "@/server/services/changelog-generator";

export type ReleaseView = {
  id: string;
  version: string;
  deploymentId: string;
  environment: string;
  releaseStage: "ready_for_review" | "live_in_production";
  status: string;
  summary: string;
  entries: ChangelogEntries;
  testingInstructions: string | null;
  linkedRequestIds: string[];
  needsEnrichment: boolean;
  isRollback: boolean;
  timezone: string;
  publishedAt: Date | null;
  deployedAt: Date;
  expiresAt: Date | null;
  isActive: boolean;
  isExpired: boolean;
  isUnread: boolean;
  previewAvailable: boolean;
  embedMode: "iframe" | "new_tab";
};

export type StagingConfigSummary = {
  enabled: boolean;
  provider: string;
  environment: string;
  branchRule: string;
  embedMode: "iframe" | "new_tab";
  lastError: string | null;
} | null;

type ViewportPreset = "full" | "desktop" | "tablet" | "phone";

const PRESET_WIDTH: Record<ViewportPreset, string> = {
  full: "100%",
  desktop: "1280px",
  tablet: "768px",
  phone: "390px",
};

export function LivePreviewPanel({
  project,
  area,
  staff,
  canApprove,
  config,
  releases,
  latestBuilding,
  latestFailed,
  releaseApprovals,
}: {
  project: { id: string; code: string; title: string };
  area: "portal" | "admin";
  staff: boolean;
  canApprove: boolean;
  config: StagingConfigSummary;
  releases: ReleaseView[];
  latestBuilding: { version: string; deploymentId: string } | null;
  latestFailed: { version: string; deploymentId: string } | null;
  releaseApprovals: Record<string, { status: string; decidedAt: Date | null }>;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useRealtime();
  const [pending, start] = useTransition();

  const initialSelected = releases.find((r) => r.isActive) ?? releases[0] ?? null;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = (selectedId ? releases.find((r) => r.id === selectedId) : null) ?? initialSelected;

  const autoOpen = searchParams.get("test") === "1";
  const [previewOpen, setPreviewOpen] = useState(autoOpen);
  const [fullWindow, setFullWindow] = useState(false);
  const [preset, setPreset] = useState<ViewportPreset>("full");
  const [frameKey, setFrameKey] = useState(0);
  const [frameBlocked, setFrameBlocked] = useState(false);

  // Issue report modal state
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueFiles, setIssueFiles] = useState<File[]>([]);
  const [issueError, setIssueError] = useState<string | null>(null);

  // Approval modal state
  const [approveModal, setApproveModal] = useState<"approved" | "changes_requested" | null>(null);
  const [approveComment, setApproveComment] = useState("");

  // Staff enrichment modal state
  const [editRelease, setEditRelease] = useState<ReleaseView | null>(null);

  if (!config || (!config.enabled && !staff)) return null;

  const markRead = (rel: ReleaseView) => {
    if (!rel.isUnread) return;
    start(async () => {
      await markReleaseReadAction({ releaseId: rel.id });
      router.refresh();
    });
  };

  const openPreview = () => {
    setFrameBlocked(false);
    setPreviewOpen(true);
    if (selected) markRead(selected);
  };

  const previewSrc = selected ? `/api/preview/${selected.id}` : null;
  const selectedApproval = selected ? releaseApprovals[selected.id] ?? null : null;

  const submitIssue = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selected) return;
    const fd = new FormData(e.currentTarget);
    const title = String(fd.get("title") ?? "").trim();
    const description = String(fd.get("description") ?? "").trim();
    const pagePath = String(fd.get("pagePath") ?? "").trim();
    const stepsToReproduce = String(fd.get("stepsToReproduce") ?? "").trim();
    const expectedResult = String(fd.get("expectedResult") ?? "").trim();
    const actualResult = String(fd.get("actualResult") ?? "").trim();
    const priority = String(fd.get("priority") ?? "medium");

    setIssueError(null);
    start(async () => {
      const res = await createRequestAction({
        projectId: project.id,
        title,
        type: "bug",
        description,
        area: pagePath || `Version ${selected.version}`,
        priority,
        releaseId: selected.id,
        pagePath,
        stepsToReproduce,
        expectedResult,
        actualResult,
      });
      if (!res.ok) {
        setIssueError(res.error);
        return;
      }
      const { id, ref } = res.data!;
      if (issueFiles.length > 0) {
        const up = new FormData();
        up.set("projectId", project.id);
        up.set("requestId", id);
        for (const f of issueFiles) up.append("files", f);
        await fetch("/api/upload", { method: "POST", body: up });
      }
      setIssueOpen(false);
      setIssueFiles([]);
      toast({ title: `${ref} reported on Version ${selected.version}`, body: "Linked to this exact build for the team.", kind: "success", href: `/${area}/requests/${id}` });
      router.refresh();
    });
  };

  const submitApproval = () => {
    if (!selected || !approveModal) return;
    start(async () => {
      const res = await approveReleaseAction({
        projectId: project.id,
        releaseId: selected.id,
        decision: approveModal,
        comment: approveComment,
      });
      if (!res.ok) {
        toast({ title: res.error, kind: "error" });
        return;
      }
      setApproveModal(null);
      setApproveComment("");
      toast({ title: approveModal === "approved" ? `Version ${selected.version} approved` : `Changes requested on Version ${selected.version}`, kind: "success" });
      router.refresh();
    });
  };

  const submitEnrichment = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editRelease) return;
    const fd = new FormData(e.currentTarget);
    const lines = (name: string) => String(fd.get(name) ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
    start(async () => {
      const res = await updateReleaseNotesAction({
        releaseId: editRelease.id,
        summary: String(fd.get("summary") ?? "").trim(),
        added: lines("added"),
        improved: lines("improved"),
        fixed: lines("fixed"),
        removed: lines("removed"),
        testingInstructions: String(fd.get("testingInstructions") ?? "").trim(),
      });
      if (!res.ok) toast({ title: res.error, kind: "error" });
      else {
        setEditRelease(null);
        toast({ title: "Release notes updated", kind: "success" });
        router.refresh();
      }
    });
  };

  const formatTs = (d: Date | null, tz: string) => {
    if (!d) return "—";
    try {
      return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: tz || "UTC" }).format(new Date(d));
    } catch {
      return fmtDate(d, true);
    }
  };

  return (
    <Card id="live-preview" className="border-forge-500/30">
      <CardHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span>Live preview &amp; what changed</span>
            {selected && <Badge tone="cool">Version {selected.version}</Badge>}
            {selected && (
              <Badge tone={selected.releaseStage === "live_in_production" ? "good" : "warn"}>
                {selected.releaseStage === "live_in_production" ? "Live in production" : "Ready for review"}
              </Badge>
            )}
            {selected?.isRollback && <Badge tone="muted">Rolled back</Badge>}
            {!config.enabled && staff && <Badge tone="muted">Disabled for clients</Badge>}
          </span>
        }
        description={
          <span>
            {project.code} · {project.title}
            {selected ? ` · ${selected.environment} · build ${selected.deploymentId}` : ` · ${config.environment} environment`}
          </span>
        }
        action={
          selected?.previewAvailable && previewSrc ? (
            <div className="flex flex-wrap items-center gap-2">
              {!previewOpen && (
                <AppButton size="sm" onClick={openPreview} data-testid="test-website-btn">
                  Test website
                </AppButton>
              )}
              <a
                href={previewSrc}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center rounded-md border border-line-strong px-2.5 text-[0.75rem] font-medium text-bone-50 hover:border-bone-50"
              >
                Open in new tab ↗
              </a>
            </div>
          ) : null
        }
      />

      <div className="flex flex-col gap-5 px-5 pb-5">
        {/* Status banners: building, failed, disabled */}
        {latestBuilding && (
          <div role="status" className="rounded-md border border-pixel-400/40 bg-pixel-400/10 px-3.5 py-2.5 text-[0.8125rem] text-bone-200">
            <strong className="text-bone-50">Building Version {latestBuilding.version}…</strong>{" "}
            {selected?.previewAvailable ? `Version ${selected.version} stays available for testing until the new build is ready.` : "The preview will appear automatically once ready."}
          </div>
        )}
        {latestFailed && (
          <div role="status" className="rounded-md border border-[#f0b35a]/40 bg-[#f0b35a]/10 px-3.5 py-2.5 text-[0.8125rem] text-[#f5c98a]">
            <strong>Latest build ({latestFailed.version}) failed.</strong>{" "}
            {selected?.previewAvailable ? `The last healthy build (Version ${selected.version}) remains active.` : "No healthy build is available yet."}
          </div>
        )}
        {!config.enabled && staff && (
          <div className="rounded-md border border-line bg-ink-900 px-3.5 py-2.5 text-[0.8125rem] text-bone-400">
            Client staging previews are currently turned off for this project.{" "}
            <Link href={`/admin/projects/${project.id}/settings`} className="text-forge-300 hover:underline">Enable in Settings →</Link>
          </div>
        )}

        {/* Empty state before first deployment */}
        {!selected && (
          <div className="rounded-lg border border-dashed border-line-strong px-5 py-8 text-center">
            <p className="font-medium text-bone-50">No preview deployed yet</p>
            <p className="mt-1 text-[0.8125rem] text-bone-400">
              As soon as a verified build finishes deploying to {config.environment}, the interactive preview and plain-language release notes will appear here automatically.
            </p>
          </div>
        )}

        {/* Interactive Preview Area (loaded on demand) */}
        {selected && (
          <div className="flex flex-col gap-4">
            {/* Toolbar when preview is open */}
            {previewOpen && (
              <div
                className={cn(
                  "flex flex-col overflow-hidden rounded-lg border border-line bg-ink-950",
                  fullWindow && "fixed inset-0 z-[90] rounded-none border-0",
                )}
                data-testid="live-preview-container"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-ink-900 px-3 py-2 text-[0.75rem]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-bone-50">{project.title}</span>
                    <Badge tone="cool">v{selected.version}</Badge>
                    <span className="hidden text-bone-400 sm:inline">{selected.environment} · {selected.deploymentId}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {/* Desktop viewport width controls */}
                    <div className="hidden items-center rounded-md border border-line bg-ink-850 p-0.5 md:flex" role="group" aria-label="Preview frame width">
                      {(["full", "desktop", "tablet", "phone"] as const).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setPreset(p)}
                          aria-pressed={preset === p}
                          className={cn("rounded-xs px-2 py-1 text-[0.6875rem] capitalize transition-colors", preset === p ? "bg-forge-500 text-ink-950 font-medium" : "text-bone-400 hover:text-bone-50")}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                    <AppButton size="sm" variant="ghost" onClick={() => { setFrameBlocked(false); setFrameKey((k) => k + 1); }}>
                      Refresh
                    </AppButton>
                    <AppButton size="sm" variant="ghost" onClick={() => setFullWindow((v) => !v)}>
                      {fullWindow ? "Exit full screen" : "Full screen"}
                    </AppButton>
                    {previewSrc && (
                      <a
                        href={previewSrc}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 items-center rounded-md border border-line px-2.5 text-[0.75rem] text-bone-200 hover:border-bone-50 hover:text-bone-50"
                      >
                        New tab ↗
                      </a>
                    )}
                    <AppButton size="sm" variant="secondary" onClick={() => setIssueOpen(true)} data-testid="report-issue-btn">
                      Report an issue
                    </AppButton>
                    <AppButton size="sm" variant="ghost" onClick={() => { setFullWindow(false); setPreviewOpen(false); }}>
                      Close
                    </AppButton>
                  </div>
                </div>

                {preset !== "full" && (
                  <p className="border-b border-line-faint bg-ink-900/70 px-3 py-1 text-[0.6875rem] text-bone-400">
                    Resized preview frame ({PRESET_WIDTH[preset]}). Layout matches this viewport width; test on a physical phone for native iOS Safari or Android Chrome behaviour.
                  </p>
                )}

                {/* Failure / blocked / expired states inside frame area */}
                {selected.isExpired ? (
                  <div className="p-8 text-center">
                    <p className="font-medium text-bone-50">This preview build has expired</p>
                    <p className="mt-1 text-[0.8125rem] text-bone-400">Release notes and history remain available below. Switch to the latest build to test.</p>
                  </div>
                ) : !selected.previewAvailable || !previewSrc ? (
                  <div className="p-8 text-center">
                    <p className="font-medium text-bone-50">Preview unavailable</p>
                    <p className="mt-1 text-[0.8125rem] text-bone-400">This build cannot be loaded right now.</p>
                  </div>
                ) : selected.embedMode === "new_tab" || frameBlocked ? (
                  <div className="p-8 text-center">
                    <p className="font-medium text-bone-50">In-page preview is blocked by this host</p>
                    <p className="mt-1 text-[0.8125rem] text-bone-400">
                      Open the protected staging build in a new tab instead. Access remains tied to your signed-in session.
                    </p>
                    <div className="mt-4">
                      <a
                        href={previewSrc}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center rounded-md bg-forge-500 px-4 text-[0.8125rem] font-medium text-ink-950 hover:bg-forge-400"
                      >
                        Open protected preview in new tab ↗
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className={cn("flex justify-center bg-ink-950", fullWindow ? "min-h-0 flex-1" : "h-[70vh] min-h-[420px] sm:h-[620px]")}>
                    <iframe
                      key={`${selected.id}-${frameKey}`}
                      src={previewSrc}
                      title={`${project.title} — Version ${selected.version} staging preview`}
                      sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                      referrerPolicy="no-referrer"
                      onError={() => setFrameBlocked(true)}
                      style={{ width: PRESET_WIDTH[preset], maxWidth: "100%" }}
                      className="h-full border-0 bg-white"
                      data-testid="live-preview-iframe"
                    />
                  </div>
                )}
              </div>
            )}

            {/* What changed — plain-language release notes for the selected build */}
            <div className="rounded-lg border border-line bg-ink-900/70 p-4" data-testid="release-notes-card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[0.9375rem] font-semibold text-bone-50">
                      Version {selected.version} · {selected.releaseStage === "live_in_production" ? "Live in production" : "Ready for review"}
                    </h3>
                    {selected.isUnread && <Badge tone="hot">New</Badge>}
                    {selected.isActive && <Badge tone="good">Active build</Badge>}
                    {selected.isExpired && <Badge tone="muted">Preview expired</Badge>}
                    {selectedApproval && (
                      <Badge tone={statusTone(selectedApproval.status)}>
                        Build {selectedApproval.status === "approved" ? "approved" : "changes requested"}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 text-[0.875rem] font-medium text-bone-200">{selected.summary}</p>
                  <p className="num mt-0.5 text-[0.75rem] text-bone-400">
                    Published {formatTs(selected.publishedAt ?? selected.deployedAt, selected.timezone)} ({selected.timezone}) · {timeAgo(selected.publishedAt ?? selected.deployedAt)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selected.isUnread && (
                    <AppButton size="sm" variant="ghost" disabled={pending} onClick={() => markRead(selected)}>
                      Mark read
                    </AppButton>
                  )}
                  <AppButton size="sm" variant="secondary" onClick={() => setIssueOpen(true)}>
                    Report an issue
                  </AppButton>
                  {canApprove && selected.status === "ready" && !selected.isExpired && (
                    <>
                      <AppButton size="sm" onClick={() => setApproveModal("approved")} disabled={pending} data-testid="approve-build-btn">
                        {selectedApproval?.status === "approved" ? `Approved v${selected.version}` : `Approve v${selected.version}`}
                      </AppButton>
                      <AppButton size="sm" variant="danger" onClick={() => setApproveModal("changes_requested")} disabled={pending}>
                        Request changes
                      </AppButton>
                    </>
                  )}
                </div>
              </div>

              {/* Structured Added / Improved / Fixed / Removed */}
              <div className="mt-4 flex flex-col gap-2 text-[0.875rem]">
                {(["added", "improved", "fixed", "removed"] as const).map((group) => {
                  const items = selected.entries[group];
                  if (!items || items.length === 0) return null;
                  const label = group.charAt(0).toUpperCase() + group.slice(1);
                  return (
                    <div key={group} className="flex flex-col gap-1">
                      {items.map((line, i) => (
                        <p key={`${group}-${i}`} className="text-bone-200">
                          <strong className="font-semibold text-bone-50">{label}</strong> — {line}
                        </p>
                      ))}
                    </div>
                  );
                })}
                {selected.testingInstructions && (
                  <p className="mt-2 rounded-md border border-line bg-ink-850 px-3 py-2 text-[0.8125rem] text-bone-200">
                    <strong className="font-semibold text-forge-300">Please test</strong> — {selected.testingInstructions}
                  </p>
                )}
              </div>

              {/* Staff enrichment / moderation controls */}
              {staff && (
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  {selected.needsEnrichment && <Badge tone="warn">Needs release details</Badge>}
                  <AppButton size="sm" variant="secondary" disabled={pending} onClick={() => setEditRelease(selected)}>
                    Edit notes
                  </AppButton>
                  {!selected.isActive && selected.status === "ready" && (
                    <AppButton
                      size="sm"
                      variant="secondary"
                      disabled={pending}
                      onClick={() => start(async () => {
                        const r = await rollbackReleaseAction({ projectId: project.id, targetReleaseId: selected.id });
                        toast({ title: r.ok ? `Rolled back to Version ${selected.version}` : r.error, kind: r.ok ? "success" : "error" });
                        if (r.ok) router.refresh();
                      })}
                    >
                      Roll back to v{selected.version}
                    </AppButton>
                  )}
                  <AppButton
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => start(async () => {
                      const r = await retryReleaseNotificationsAction({ releaseId: selected.id });
                      toast({ title: r.ok ? `Notification check complete (${r.data?.sent ?? 0} sent)` : r.error, kind: r.ok ? "success" : "error" });
                    })}
                  >
                    Retry notifications
                  </AppButton>
                  <AppButton
                    size="sm"
                    variant="danger"
                    disabled={pending}
                    onClick={() => start(async () => {
                      const r = await withdrawReleaseAction({ releaseId: selected.id });
                      toast({ title: r.ok ? `Version ${selected.version} withdrawn` : r.error, kind: r.ok ? "success" : "error" });
                      if (r.ok) router.refresh();
                    })}
                  >
                    Withdraw
                  </AppButton>
                </div>
              )}
            </div>

            {/* Release history list */}
            {releases.length > 1 && (
              <div>
                <p className="mb-2 text-[0.75rem] font-medium uppercase tracking-[0.08em] text-bone-400">Release history</p>
                <ul className="divide-y divide-line-faint rounded-md border border-line">
                  {releases.map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => { setSelectedId(r.id); setFrameBlocked(false); markRead(r); }}
                        className={cn(
                          "flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-[0.8125rem] transition-colors hover:bg-bone-50/[0.03]",
                          selected.id === r.id && "bg-bone-50/[0.05]",
                        )}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-bone-50">Version {r.version}</span>
                            {r.isActive && <Badge tone="good">Active</Badge>}
                            {r.isUnread && <Badge tone="hot">Unread</Badge>}
                            {r.isExpired && <Badge tone="muted">Expired</Badge>}
                            {releaseApprovals[r.id]?.status === "approved" && <Badge tone="good">Approved</Badge>}
                          </span>
                          <span className="mt-0.5 block truncate text-bone-400">{r.summary}</span>
                        </span>
                        <span className="num shrink-0 text-[0.75rem] text-bone-600">{fmtDate(r.publishedAt ?? r.deployedAt)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Report an issue modal linked to exact project + immutable build ID */}
      <Modal open={issueOpen} onClose={() => setIssueOpen(false)} title={selected ? `Report an issue on Version ${selected.version}` : "Report an issue"}>
        <form onSubmit={submitIssue} className="grid gap-3.5" noValidate>
          <p className="text-[0.75rem] text-bone-400">
            Linked automatically to <strong className="text-bone-200">{project.code}</strong> · build <span className="num text-bone-200">{selected?.deploymentId}</span>.
          </p>
          <Field label="Short title" htmlFor="iss-title"><input id="iss-title" name="title" required placeholder="e.g. Mobile menu stays open after tapping Catering" className={inputCls} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Page path" htmlFor="iss-path" optional hint="e.g. /catering"><input id="iss-path" name="pagePath" placeholder="/catering" className={inputCls} /></Field>
            <Field label="Priority" htmlFor="iss-prio">
              <select id="iss-prio" name="priority" defaultValue="medium" className={selectCls}>
                <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="urgent">Urgent</option>
              </select>
            </Field>
          </div>
          <Field label="What happened?" htmlFor="iss-desc"><textarea id="iss-desc" name="description" rows={3} required placeholder="Describe the problem you saw." className={inputCls} /></Field>
          <Field label="Steps to reproduce" htmlFor="iss-steps" optional><textarea id="iss-steps" name="stepsToReproduce" rows={2} placeholder="1. Open menu 2. Tap Catering" className={inputCls} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Expected result" htmlFor="iss-exp" optional><input id="iss-exp" name="expectedResult" placeholder="Menu closes on navigation" className={inputCls} /></Field>
            <Field label="Actual result" htmlFor="iss-act" optional><input id="iss-act" name="actualResult" placeholder="Menu remained open" className={inputCls} /></Field>
          </div>
          <div>
            <p className="mb-1.5 text-[0.75rem] font-medium text-bone-200">Screenshot <span className="text-bone-600">(optional)</span></p>
            <FileDropzone files={issueFiles} onChange={setIssueFiles} />
          </div>
          {issueError && <p role="alert" className="text-[0.8125rem] text-forge-300">{issueError}</p>}
          <div className="flex justify-end gap-2 border-t border-line pt-3">
            <AppButton variant="ghost" onClick={() => setIssueOpen(false)}>Cancel</AppButton>
            <AppButton type="submit" disabled={pending}>{pending ? "Submitting…" : "Submit issue"}</AppButton>
          </div>
        </form>
      </Modal>

      {/* Build-bound approval modal */}
      <Modal
        open={approveModal !== null}
        onClose={() => setApproveModal(null)}
        title={approveModal === "approved" ? `Approve Version ${selected?.version}` : `Request changes on Version ${selected?.version}`}
      >
        <div className="grid gap-4">
          <p className="text-[0.8125rem] text-bone-400">
            This decision applies only to build <span className="num text-bone-200">{selected?.deploymentId}</span> (Version {selected?.version}). Newer deployments will require their own review.
          </p>
          <Field label={approveModal === "approved" ? "Comment (optional)" : "What needs to change?"} htmlFor="rel-ap-comment">
            <textarea id="rel-ap-comment" rows={3} value={approveComment} onChange={(e) => setApproveComment(e.target.value)} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2">
            <AppButton variant="ghost" onClick={() => setApproveModal(null)}>Cancel</AppButton>
            <AppButton
              onClick={submitApproval}
              disabled={pending || (approveModal === "changes_requested" && !approveComment.trim())}
            >
              {pending ? "Saving…" : approveModal === "approved" ? "Confirm approval" : "Send feedback"}
            </AppButton>
          </div>
        </div>
      </Modal>

      {/* Staff release notes edit modal */}
      <Modal open={editRelease !== null} onClose={() => setEditRelease(null)} title={editRelease ? `Edit notes · Version ${editRelease.version}` : "Edit notes"}>
        {editRelease && (
          <form onSubmit={submitEnrichment} className="grid gap-3" noValidate>
            <Field label="Summary" htmlFor="ed-sum"><input id="ed-sum" name="summary" defaultValue={editRelease.summary} className={inputCls} /></Field>
            <Field label="Added (one per line)" htmlFor="ed-add" optional><textarea id="ed-add" name="added" rows={2} defaultValue={editRelease.entries.added.join("\n")} className={inputCls} /></Field>
            <Field label="Improved (one per line)" htmlFor="ed-imp" optional><textarea id="ed-imp" name="improved" rows={2} defaultValue={editRelease.entries.improved.join("\n")} className={inputCls} /></Field>
            <Field label="Fixed (one per line)" htmlFor="ed-fix" optional><textarea id="ed-fix" name="fixed" rows={2} defaultValue={editRelease.entries.fixed.join("\n")} className={inputCls} /></Field>
            <Field label="Removed (one per line)" htmlFor="ed-rem" optional><textarea id="ed-rem" name="removed" rows={2} defaultValue={editRelease.entries.removed.join("\n")} className={inputCls} /></Field>
            <Field label="Please test" htmlFor="ed-test" optional><textarea id="ed-test" name="testingInstructions" rows={2} defaultValue={editRelease.testingInstructions ?? ""} className={inputCls} /></Field>
            <div className="flex justify-end gap-2 border-t border-line pt-3">
              <AppButton variant="ghost" onClick={() => setEditRelease(null)}>Cancel</AppButton>
              <AppButton type="submit" disabled={pending}>{pending ? "Saving…" : "Save notes"}</AppButton>
            </div>
          </form>
        )}
      </Modal>
    </Card>
  );
}
