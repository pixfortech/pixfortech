import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { PageHeader } from "@/components/ui/PageHeader";
import { PipScene } from "@/pixel/scenes/PipScene";
import { CtaBand } from "@/components/ui/CtaBand";
import { pageMetadata } from "@/lib/seo";
import { listPublicProfilesWithStats } from "@/server/services/profile";
import { PixelRating } from "@/components/profile/PixelRating";
import { PixelPortrait } from "@/components/profile/PixelPortrait";

export const dynamic = "force-dynamic";

export const metadata = pageMetadata({ title: "People", description: "The people who forge the pixels at Pixel Forge Technologies.", path: "/people" });

export default async function PeoplePage() {
  const people = await listPublicProfilesWithStats();
  return (
    <>
      <PageHeader art={<PipScene kind="people" />} eyebrow="People" title={["The hands", "on the anvil."]} lead="Every published profile here belongs to someone who actually builds the work. Visit any profile to see projects handled, progress reports, changes made, and Pixel Ratings." compact />
      <Container className="py-16 sm:py-20">
        {people.length === 0 ? (
          <p className="max-w-[34rem] text-bone-400">Profiles are still being forged. The team is real; the pages are on their way. Until then, <Link href="/about" className="link-line text-bone-50">read about the studio</Link>.</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {people.map((p) => (
              <li key={p.id}>
                <Link href={`/people/${p.slug}`} className="group flex flex-col gap-3 rounded-lg border border-line bg-ink-850/60 p-5 transition-colors hover:border-forge-500">
                  <div className="flex items-center gap-4">
                    <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-md border border-line bg-ink-900 font-display text-[1.125rem] font-semibold text-forge-400">
                      {p.avatarUrl ? (
                        <PixelPortrait src={p.avatarUrl} alt={p.name} size="sm" showHint={false} />
                      ) : p.name.split(" ").map((s) => s[0]).filter(Boolean).slice(0, 2).join("")}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-bone-50 group-hover:text-forge-300">{p.name}</span>
                      {p.title && <span className="block truncate text-[0.875rem] text-bone-400">{p.title}</span>}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-faint pt-3 text-[0.75rem] text-bone-400">
                    {p.avgPixels !== null ? (
                      <PixelRating value={p.avgPixels} size="sm" />
                    ) : (
                      <PixelRating value={5} size="sm" showValue={false} />
                    )}
                    <span>{p.projectsCount} {p.projectsCount === 1 ? "project" : "projects"} · View profile →</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Container>
      <CtaBand title="Want to join them?" body="We hire people who like the craft more than the title." />
    </>
  );
}
