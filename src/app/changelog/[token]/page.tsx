import { notFound } from "next/navigation";
import Link from "next/link";
import { getSharedChangelogByToken } from "@/server/services/changelogs";
import { Monogram } from "@/components/ui/Logo";
import { Badge, Progress, fmtDate, humanise } from "@/components/app/primitives";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Project Update Log",
  description: "Read-only encrypted project update log from Pixel Forge Technologies.",
  path: "/changelog",
  noIndex: true,
});

function formatStamp(d: Date, tz: string) {
  try {
    return `${d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: tz })} (${tz})`;
  } catch {
    return d.toISOString();
  }
}

export default async function SharedChangelogPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = await getSharedChangelogByToken(token);
  if (!data) notFound();
  const { project, entries } = data;

  return (
    <div className="min-h-[100svh] bg-ink-950 text-bone-50">
      <header className="border-b border-line bg-ink-900/90">
        <div className="container-x flex h-16 items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 text-bone-50">
            <Monogram size={22} />
            <span className="font-display text-sm font-semibold tracking-[-0.02em]">Pixel Forge · Update Log</span>
          </Link>
          <Badge tone="good" dot>
            Update log only · Encrypted
          </Badge>
        </div>
      </header>

      <main className="container-x max-w-3xl py-10 sm:py-14">
        <div className="rounded-lg border border-line bg-ink-850/80 p-6">
          <div className="flex flex-wrap items-center gap-4">
            {project.logoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={project.logoDataUrl} alt={`${project.title} logo`} className="h-12 w-12 rounded-md border border-line object-contain bg-ink-900 p-1" />
            ) : (
              <Monogram size={36} />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-semibold tracking-[-0.02em] text-bone-50">{project.title}</h1>
                <span className="num text-xs text-bone-400">{project.code}</span>
                <Badge tone="hot">{humanise(project.status)}</Badge>
              </div>
              {project.categoryPath && (
                <p className="mt-1 text-xs text-forge-300">{project.categoryPath}</p>
              )}
            </div>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 sm:items-center">
            <Progress value={project.progress} tone="hot" label={`${project.progress}% complete`} />
            <p className="text-xs text-bone-400 sm:text-right">
              {project.phase ? `Phase: ${project.phase}` : ""}
              {project.targetDate ? ` · Target: ${fmtDate(project.targetDate)}` : ""}
            </p>
          </div>
        </div>

        <section className="mt-8 space-y-4">
          <h2 className="font-display text-lg font-semibold text-bone-50">Published updates</h2>
          {entries.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line-strong p-6 text-sm text-bone-400">
              No updates published yet.
            </p>
          ) : (
            <ol className="space-y-4">
              {entries.map((e) => (
                <li key={e.id} className="rounded-lg border border-line bg-ink-900/80 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge tone="hot">{e.version}</Badge>
                      <h3 className="text-base font-medium text-bone-50">{e.payload.summary}</h3>
                    </div>
                    <time className="num text-xs text-bone-400">{formatStamp(e.publishedAt, e.timezone)}</time>
                  </div>
                  <div className="mt-3 space-y-2 text-sm text-bone-200">
                    {e.payload.added.length > 0 && (
                      <div>
                        <span className="font-semibold text-[#9fe0bb]">Added: </span>
                        {e.payload.added.join(" · ")}
                      </div>
                    )}
                    {e.payload.improved.length > 0 && (
                      <div>
                        <span className="font-semibold text-[#a5b0ff]">Improved: </span>
                        {e.payload.improved.join(" · ")}
                      </div>
                    )}
                    {e.payload.fixed.length > 0 && (
                      <div>
                        <span className="font-semibold text-[#ffb08a]">Fixed: </span>
                        {e.payload.fixed.join(" · ")}
                      </div>
                    )}
                    {e.payload.testingNotes && (
                      <p className="mt-2 rounded border border-line bg-ink-950/70 px-3 py-2 text-xs text-bone-300">
                        <strong className="text-bone-100">Please test:</strong> {e.payload.testingNotes}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </main>
    </div>
  );
}
