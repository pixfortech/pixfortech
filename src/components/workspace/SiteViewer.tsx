"use client";

import { useState } from "react";
import { AppButton, Badge, Card, CardHeader } from "@/components/app/primitives";
import { cn } from "@/lib/utils";

type Viewport = "desktop" | "tablet" | "phone";

const WIDTHS: Record<Viewport, string> = {
  desktop: "w-full",
  tablet: "w-full max-w-[768px]",
  phone: "w-full max-w-[390px]",
};

export function SiteViewer({
  projectTitle,
  previewUrl,
  settingsHref,
}: {
  projectTitle: string;
  previewUrl: string | null;
  settingsHref?: string;
}) {
  const [open, setOpen] = useState(Boolean(previewUrl));
  const [viewport, setViewport] = useState<Viewport>("desktop");
  const [nonce, setNonce] = useState(0);

  return (
    <Card className="overflow-hidden" data-testid="in-app-site-viewer">
      <CardHeader
        title="In-app site viewer"
        description={
          previewUrl
            ? "Browse the developed website virtually right inside Pixel Forge."
            : "Add a staging or live preview URL in project settings to browse the developed site here."
        }
        action={
          previewUrl ? (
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
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-pill border border-line bg-ink-900 px-2.5 py-1 text-[0.75rem] text-forge-300 hover:border-forge-500"
              >
                Open tab ↗
              </a>
            </div>
          ) : settingsHref ? (
            <AppButton size="sm" variant="secondary" href={settingsHref}>
              Set preview URL
            </AppButton>
          ) : undefined
        }
      />

      {previewUrl ? (
        <div className="border-t border-line bg-ink-950/80 px-4 py-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-ink-900 px-3 py-1.5 text-[0.75rem]">
            <div className="flex min-w-0 items-center gap-2">
              <Badge tone="good" dot>
                Live preview
              </Badge>
              <span className="truncate font-mono text-bone-300">{previewUrl}</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="shrink-0 text-bone-400 hover:text-bone-50 cursor-pointer"
            >
              {open ? "Collapse viewer" : "Launch viewer"}
            </button>
          </div>

          {open && (
            <div className="flex justify-center">
              <div className={cn("overflow-hidden rounded-lg border border-line bg-white shadow-2 transition-all duration-300", WIDTHS[viewport])}>
                <iframe
                  key={`${previewUrl}-${nonce}`}
                  src={previewUrl}
                  title={`${projectTitle} virtual preview`}
                  className="h-[520px] w-full border-0 bg-white"
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>
          )}
          <p className="mt-2.5 text-[0.6875rem] text-bone-500">
            Tip: If the hosted preview blocks embedded framing, use <strong className="text-bone-300">Open tab ↗</strong> above to inspect it in a full window.
          </p>
        </div>
      ) : (
        <div className="px-5 pb-5 text-[0.8125rem] text-bone-400">
          No preview URL configured yet.
        </div>
      )}
    </Card>
  );
}
