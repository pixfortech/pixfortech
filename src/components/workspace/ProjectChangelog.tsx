"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AppButton, Badge, Card, CardHeader, Field, inputCls } from "@/components/app/primitives";
import { useRealtime } from "@/components/app/RealtimeProvider";
import { publishChangelogAction, rotateChangelogShareTokenAction } from "@/server/actions/projects";
import type { DecryptedChangelog } from "@/server/services/changelogs";

function formatStamp(d: Date | string, tz: string) {
  const date = typeof d === "string" ? new Date(d) : d;
  try {
    return `${date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: tz })} (${tz})`;
  } catch {
    return date.toISOString();
  }
}

export function ProjectChangelog({
  projectId,
  entries,
  shareToken,
  siteOrigin,
  canPublish,
}: {
  projectId: string;
  entries: DecryptedChangelog[];
  shareToken: string | null;
  siteOrigin: string;
  canPublish: boolean;
}) {
  const router = useRouter();
  const { toast } = useRealtime();
  const [token, setToken] = useState(shareToken);
  const [copied, setCopied] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const shareUrl = token ? `${siteOrigin.replace(/\/$/, "")}/changelog/${token}` : null;

  const copyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast({ title: "Shareable update-log link copied", body: "Recipients see only the update log — never internal data.", kind: "success" });
    } catch {
      setError("Could not copy automatically. Copy the link from the box below.");
    }
  };

  const rotateLink = () =>
    start(async () => {
      setError(null);
      const res = await rotateChangelogShareTokenAction({ projectId });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (typeof res.data === "string") setToken(res.data);
      toast({ title: "Update-log link regenerated", body: "Previous share links no longer work.", kind: "success" });
      router.refresh();
    });

  const submitUpdate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const form = e.currentTarget;
    start(async () => {
      setError(null);
      const res = await publishChangelogAction({
        projectId,
        version: String(fd.get("version") ?? ""),
        summary: String(fd.get("summary") ?? ""),
        added: String(fd.get("added") ?? ""),
        improved: String(fd.get("improved") ?? ""),
        fixed: String(fd.get("fixed") ?? ""),
        testingNotes: String(fd.get("testingNotes") ?? ""),
        timezone: "Asia/Kolkata",
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      form.reset();
      setShowForm(false);
      toast({ title: "Encrypted changelog published", body: "Project managers and clients have been notified by email and in-app.", kind: "success" });
      router.refresh();
    });
  };

  return (
    <Card data-testid="project-changelog">
      <CardHeader
        title="Encrypted update log & changelog"
        description="AES-256-GCM encrypted at rest · shared with project managers and clients with date & time stamps."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="good" dot>
              Encrypted
            </Badge>
            {canPublish && (
              <AppButton size="sm" variant="secondary" onClick={() => setShowForm((v) => !v)}>
                {showForm ? "Cancel" : "Publish update"}
              </AppButton>
            )}
          </div>
        }
      />

      <div className="grid gap-4 px-5 pb-5">
        {error && (
          <p role="alert" className="rounded-md border border-forge-500/40 bg-forge-500/10 px-3 py-2 text-[0.8125rem] text-forge-300">
            {error}
          </p>
        )}

        {/* Shareable Update-Log-Only Link */}
        <div className="flex flex-col gap-2 rounded-md border border-line bg-ink-900/80 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[0.75rem] font-medium text-bone-200">Shareable update-log-only link</p>
            <p className="truncate font-mono text-[0.6875rem] text-bone-400">
              {shareUrl ?? "Generate a link to share read-only changelog updates."}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {shareUrl && (
              <>
                <AppButton size="sm" variant="secondary" onClick={copyLink}>
                  {copied ? "Copied!" : "Copy link"}
                </AppButton>
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[0.75rem] text-forge-300 hover:underline"
                >
                  Open ↗
                </a>
              </>
            )}
            {canPublish && (
              <AppButton size="sm" variant="ghost" disabled={pending} onClick={rotateLink}>
                {shareUrl ? "Rotate" : "Generate link"}
              </AppButton>
            )}
          </div>
        </div>

        {/* Publish New Encrypted Update Form (Admin/PM) */}
        {canPublish && showForm && (
          <form onSubmit={submitUpdate} className="grid gap-3 rounded-md border border-forge-500/40 bg-ink-900/90 p-4" noValidate>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Version" htmlFor="cl-version">
                <input id="cl-version" name="version" placeholder="v1.1" required className={inputCls} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Summary" htmlFor="cl-summary">
                  <input id="cl-summary" name="summary" placeholder="Short plain-language summary of what shipped" required className={inputCls} />
                </Field>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Added (one per line)" htmlFor="cl-added" optional>
                <textarea id="cl-added" name="added" rows={3} placeholder="New Kurti size filter" className={inputCls} />
              </Field>
              <Field label="Improved (one per line)" htmlFor="cl-improved" optional>
                <textarea id="cl-improved" name="improved" rows={3} placeholder="Faster handbag gallery load" className={inputCls} />
              </Field>
              <Field label="Fixed (one per line)" htmlFor="cl-fixed" optional>
                <textarea id="cl-fixed" name="fixed" rows={3} placeholder="Mobile cart close button" className={inputCls} />
              </Field>
            </div>
            <Field label="Please test" htmlFor="cl-test" optional>
              <input id="cl-test" name="testingNotes" placeholder="Open the Women → Kurti page on mobile and test filtering." className={inputCls} />
            </Field>
            <div className="flex justify-end">
              <AppButton type="submit" size="sm" disabled={pending}>
                {pending ? "Encrypting & notifying…" : "Publish & notify PM + clients"}
              </AppButton>
            </div>
          </form>
        )}

        {/* Entries */}
        {entries.length === 0 ? (
          <p className="text-[0.8125rem] text-bone-400">No changelog updates published yet.</p>
        ) : (
          <ol className="grid gap-3">
            {entries.map((e) => (
              <li key={e.id} className="rounded-md border border-line bg-ink-900/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge tone="hot">{e.version}</Badge>
                    <span className="text-[0.875rem] font-medium text-bone-50">{e.payload.summary}</span>
                  </div>
                  <span className="num text-[0.6875rem] text-bone-400">
                    {formatStamp(e.publishedAt, e.timezone)}
                    {e.publishedByName ? ` · ${e.publishedByName}` : ""}
                  </span>
                </div>
                <div className="mt-3 grid gap-2 text-[0.8125rem] text-bone-200">
                  {e.payload.added.length > 0 && (
                    <div>
                      <span className="font-semibold text-[#9fe0bb]">Added: </span>
                      <span>{e.payload.added.join(" · ")}</span>
                    </div>
                  )}
                  {e.payload.improved.length > 0 && (
                    <div>
                      <span className="font-semibold text-[#a5b0ff]">Improved: </span>
                      <span>{e.payload.improved.join(" · ")}</span>
                    </div>
                  )}
                  {e.payload.fixed.length > 0 && (
                    <div>
                      <span className="font-semibold text-[#ffb08a]">Fixed: </span>
                      <span>{e.payload.fixed.join(" · ")}</span>
                    </div>
                  )}
                  {e.payload.testingNotes && (
                    <p className="mt-1 rounded border border-line bg-ink-950/70 px-3 py-2 text-[0.75rem] text-bone-300">
                      <strong className="text-bone-100">Please test:</strong> {e.payload.testingNotes}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Card>
  );
}
