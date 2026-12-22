"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { rotateStagingSecretAction, saveStagingConfigAction } from "@/server/actions/releases";
import { AppButton, Badge, Field, inputCls, selectCls } from "@/components/app/primitives";
import { useRealtime } from "@/components/app/RealtimeProvider";

type ConfigData = {
  enabled: boolean;
  provider: string;
  repositoryId: string | null;
  projectSubdir: string | null;
  sharedDeps: string[];
  branchRule: string;
  environment: string;
  hostingProjectId: string | null;
  allowedOrigin: string | null;
  embedMode: "iframe" | "new_tab";
  hasWebhookSecret: boolean;
  lastError: string | null;
} | null;

export function StagingConfigForm({ projectId, config }: { projectId: string; config: ConfigData }) {
  const router = useRouter();
  const { toast } = useRealtime();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(config?.enabled ?? false);
  const [generatedSecret, setGeneratedSecret] = useState<string | null>(null);

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const sharedDeps = String(fd.get("sharedDeps") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    setError(null);
    start(async () => {
      const res = await saveStagingConfigAction({
        projectId,
        enabled,
        provider: String(fd.get("provider") ?? "custom"),
        repositoryId: String(fd.get("repositoryId") ?? ""),
        projectSubdir: String(fd.get("projectSubdir") ?? ""),
        sharedDeps,
        branchRule: String(fd.get("branchRule") ?? "staging"),
        environment: String(fd.get("environment") ?? "staging"),
        hostingProjectId: String(fd.get("hostingProjectId") ?? ""),
        allowedOrigin: String(fd.get("allowedOrigin") ?? ""),
        embedMode: String(fd.get("embedMode") ?? "iframe") as "iframe" | "new_tab",
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast({ title: enabled ? "Staging preview settings saved" : "Staging previews disabled for this project", kind: "success" });
      router.refresh();
    });
  };

  const rotateSecret = () => {
    start(async () => {
      const res = await rotateStagingSecretAction({ projectId });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setGeneratedSecret(res.data ?? null);
      toast({ title: "New webhook signing secret generated", body: "Copy it now — it will not be shown again.", kind: "success" });
      router.refresh();
    });
  };

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-ink-900 px-3.5 py-3">
        <label className="flex items-center gap-2.5 text-[0.875rem] font-medium text-bone-50">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="accent-forge-500"
          />
          Enable client staging preview &amp; automatic changelogs
        </label>
        <Badge tone={enabled ? "good" : "muted"}>{enabled ? "Enabled" : "Disabled"}</Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Hosting / CI provider" htmlFor="st-provider">
          <select id="st-provider" name="provider" defaultValue={config?.provider ?? "custom"} className={selectCls}>
            <option value="vercel">Vercel</option>
            <option value="netlify">Netlify</option>
            <option value="cloudflare">Cloudflare Pages</option>
            <option value="github_actions">GitHub Actions</option>
            <option value="custom">Custom webhook</option>
          </select>
        </Field>
        <Field label="Embed mode" htmlFor="st-embed">
          <select id="st-embed" name="embedMode" defaultValue={config?.embedMode ?? "iframe"} className={selectCls}>
            <option value="iframe">Interactive in-portal preview (recommended)</option>
            <option value="new_tab">Protected new-tab fallback only</option>
          </select>
        </Field>
        <Field label="Hosting project / site ID" htmlFor="st-hosting" optional hint="Explicit provider project ID">
          <input id="st-hosting" name="hostingProjectId" defaultValue={config?.hostingProjectId ?? ""} placeholder="prj_..." className={inputCls} />
        </Field>
        <Field label="Repository ID" htmlFor="st-repo" optional hint="Explicit owner/repo or provider repo ID">
          <input id="st-repo" name="repositoryId" defaultValue={config?.repositoryId ?? ""} placeholder="pixfortech/client-site" className={inputCls} />
        </Field>
        <Field label="Review environment" htmlFor="st-env">
          <input id="st-env" name="environment" defaultValue={config?.environment ?? "staging"} placeholder="staging" className={inputCls} />
        </Field>
        <Field label="Allowed branch rule" htmlFor="st-branch" hint="Exact name or glob, e.g. staging or release/*">
          <input id="st-branch" name="branchRule" defaultValue={config?.branchRule ?? "staging"} placeholder="staging" className={inputCls} />
        </Field>
        <Field label="Approved staging origin" htmlFor="st-origin" hint="Exact scheme + host (+ port). All other origins are rejected.">
          <input id="st-origin" name="allowedOrigin" defaultValue={config?.allowedOrigin ?? ""} placeholder="https://staging.client-site.example" className={inputCls} />
        </Field>
        <Field label="Shared-repo folder" htmlFor="st-subdir" optional hint="Leave blank for single-project repos">
          <input id="st-subdir" name="projectSubdir" defaultValue={config?.projectSubdir ?? ""} placeholder="apps/storefront" className={inputCls} />
        </Field>
      </div>

      <Field label="Shared dependency paths (comma-separated)" htmlFor="st-deps" optional hint="Paths in a monorepo that also trigger updates for this project">
        <input id="st-deps" name="sharedDeps" defaultValue={config?.sharedDeps?.join(", ") ?? ""} placeholder="packages/ui, packages/theme" className={inputCls} />
      </Field>

      <div className="rounded-md border border-line bg-ink-900 p-3.5 text-[0.8125rem]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-medium text-bone-50">Deployment webhook</p>
            <p className="mt-0.5 font-mono text-[0.75rem] text-bone-400">POST /api/integrations/deployments</p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={config?.hasWebhookSecret ? "good" : "muted"}>
              {config?.hasWebhookSecret ? "Per-project secret set" : "Using global secret"}
            </Badge>
            <AppButton size="sm" variant="secondary" disabled={pending} onClick={rotateSecret}>
              {config?.hasWebhookSecret ? "Rotate secret" : "Generate secret"}
            </AppButton>
          </div>
        </div>
        {generatedSecret && (
          <div className="mt-3 rounded-md border border-forge-500/40 bg-forge-500/10 p-2.5 text-[0.75rem]">
            <p className="font-medium text-forge-300">Copy this HMAC-SHA256 signing secret now (shown once):</p>
            <code className="mt-1 block break-all font-mono text-bone-50">{generatedSecret}</code>
          </div>
        )}
        {config?.lastError && (
          <p className="mt-2 text-[0.75rem] text-[#f5c98a]">Last deployment error: {config.lastError}</p>
        )}
      </div>

      {error && <p role="alert" className="text-[0.8125rem] text-forge-300">{error}</p>}
      <div className="flex justify-end border-t border-line pt-4">
        <AppButton type="submit" disabled={pending}>{pending ? "Saving…" : "Save staging settings"}</AppButton>
      </div>
    </form>
  );
}
