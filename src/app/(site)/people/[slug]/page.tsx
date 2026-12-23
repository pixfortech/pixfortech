import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { Rise } from "@/components/ui/Entrance";
import { Button } from "@/components/ui/Button";
import { JsonLd } from "@/components/seo/JsonLd";
import { absoluteUrl, pageMetadata } from "@/lib/seo";
import { site } from "@/lib/content";
import { getProfilePreview, getPublicProfile, getStaffDossier, resolveSlugRedirect } from "@/server/services/profile";
import { getSessionUser } from "@/server/auth/session";
import { validateSlug } from "@/lib/profile/identity";
import { PixelRating, PixelReviewForm } from "@/components/profile/PixelRating";
import { Badge, Progress, fmtDate, humanise, statusTone } from "@/components/app/primitives";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }>; searchParams: Promise<{ preview?: string }> };

async function load(slugRaw: string, preview: boolean) {
  const slug = slugRaw.toLowerCase();
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return { profile: null, redirectTo: null, preview: false };
  const profile = await getPublicProfile(slug);
  if (profile) return { profile, redirectTo: null, preview: false };
  if (preview) {
    const own = await getProfilePreview(slug, await getSessionUser());
    if (own) return { profile: own, redirectTo: null, preview: true };
  }
  return { profile: null, redirectTo: await resolveSlugRedirect(slug), preview: false };
}

export async function generateMetadata({ params, searchParams }: Params): Promise<Metadata> {
  const { slug } = await params;
  const { preview } = await searchParams;
  const loaded = await load(slug, preview === "1");
  const profile = loaded.profile;
  if (!profile || loaded.preview) return pageMetadata({ title: profile ? `${profile.name} (preview)` : "Profile", description: "A Pixel Forge profile.", path: `/people/${slug}`, noIndex: true });
  const title = `${profile.name}${profile.title ? ` · ${profile.title}` : ""} | ${site.shortName}`;
  const description = profile.bio?.split("\n")[0].slice(0, 160) || `${profile.name} is part of the ${site.name} team.`;
  const meta = pageMetadata({ title, description, path: `/people/${profile.slug}`, type: "website" });
  if (profile.hasAvatar) {
    const image = absoluteUrl(`/api/avatar/${profile.id}?v=${profile.avatarVersion}`);
    meta.openGraph = { ...meta.openGraph, images: [{ url: image, alt: profile.name }] };
    meta.twitter = { ...meta.twitter, images: [image] };
  }
  return meta;
}

export default async function PersonPage({ params, searchParams }: Params) {
  const { slug } = await params;
  const { preview: previewParam } = await searchParams;
  const { profile, redirectTo, preview } = await load(slug, previewParam === "1");
  // Old addresses redirect permanently to the current one; only internal, validated slugs are ever used.
  if (!profile && redirectTo && validateSlug(redirectTo).ok) permanentRedirect(`/people/${redirectTo}`);
  if (!profile) notFound();
  if (profile.slug !== slug.toLowerCase()) permanentRedirect(`/people/${profile.slug}`);

  const [dossier, viewer] = await Promise.all([
    getStaffDossier(profile.id),
    getSessionUser().catch(() => null),
  ]);

  const previewBanner = preview ? <div className="border-b border-[#f0b35a]/40 bg-[#f0b35a]/10 px-4 py-2 text-center text-[0.8125rem] text-[#f5c98a]">Preview. This page is not published; only you can see it.</div> : null;
  const avatar = profile.hasAvatar ? `/api/avatar/${profile.id}?v=${profile.avatarVersion}` : null;
  const links = [
    profile.websiteUrl && { label: "Website", href: profile.websiteUrl },
    profile.linkedinUrl && { label: "LinkedIn", href: profile.linkedinUrl },
    profile.githubUrl && { label: "GitHub", href: profile.githubUrl },
  ].filter(Boolean) as { label: string; href: string }[];
  const person = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: profile.name,
    url: absoluteUrl(`/people/${profile.slug}`),
    ...(profile.title ? { jobTitle: profile.title } : {}),
    ...(profile.bio ? { description: profile.bio.split("\n")[0] } : {}),
    ...(avatar ? { image: absoluteUrl(avatar) } : {}),
    worksFor: { "@type": "Organization", name: site.name, url: site.url },
    ...(links.length ? { sameAs: links.map((l) => l.href) } : {}),
  };

  const { progressReport } = dossier;

  return (
    <>
      {preview ? null : <JsonLd data={person} />}
      {previewBanner}
      <header className="relative overflow-hidden border-b border-line">
        <div className="absolute inset-0 grid-lines opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" aria-hidden="true" />
        <Container className="relative pt-32 pb-16 sm:pt-40 sm:pb-20">
          <Rise><Eyebrow className="mb-6">People · {site.shortName}</Eyebrow></Rise>
          <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
            <Rise delay={0.1} className="lg:col-span-3">
              <div className="relative aspect-square w-40 overflow-hidden rounded-md border border-line bg-ink-850 sm:w-48" aria-hidden={!avatar}>
                {avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatar} alt={`Portrait of ${profile.name}`} className="h-full w-full object-cover" width={192} height={192} />
                ) : (
                  <span className="grid h-full w-full place-items-center font-display text-[3rem] font-semibold text-forge-400">{profile.name.split(" ").map((p) => p[0]).filter(Boolean).slice(0, 2).join("")}</span>
                )}
                <span className="absolute right-2 bottom-2 h-2 w-2 bg-forge-500" aria-hidden="true" />
              </div>
            </Rise>
            <div className="min-w-0 lg:col-span-9">
              <Rise delay={0.15}><h1 className="h1">{profile.name}</h1></Rise>
              {profile.title && <Rise delay={0.2}><p className="lead mt-3 text-bone-200">{profile.title}</p></Rise>}

              {/* Pixel Rating Summary Pill */}
              <Rise delay={0.22}>
                <div className="mt-5 inline-flex flex-wrap items-center gap-3 rounded-lg border border-line bg-ink-900/80 px-4 py-2.5">
                  {dossier.rating.average !== null ? (
                    <>
                      <PixelRating value={dossier.rating.average} size="md" />
                      <span className="text-[0.8125rem] text-bone-400">
                        · {dossier.rating.count} client {dossier.rating.count === 1 ? "review" : "reviews"}
                      </span>
                    </>
                  ) : (
                    <>
                      <PixelRating value={5} size="md" showValue={false} />
                      <span className="text-[0.8125rem] text-bone-300">
                        Pixel Rating · Ready for first client review
                      </span>
                    </>
                  )}
                </div>
              </Rise>

              {profile.bio && (
                <Rise delay={0.25}>
                  <div className="mt-6 max-w-[38rem] text-[1.0625rem] leading-relaxed text-bone-200">
                    {profile.bio.split(/\n{2,}/).map((para, i) => <p key={i} className={i ? "mt-4" : undefined}>{para}</p>)}
                  </div>
                </Rise>
              )}
              <Rise delay={0.3}>
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  {links.map((l) => (
                    <a key={l.label} href={l.href} rel="me noopener nofollow" target="_blank" className="inline-flex h-11 items-center rounded-pill border border-line-strong px-5 text-[0.9375rem] text-bone-50 hover:border-bone-50">{l.label}</a>
                  ))}
                  <Button href="/contact" size="md" variant="primary" arrow>Work with the team</Button>
                </div>
              </Rise>
            </div>
          </div>
        </Container>
      </header>

      {/* Client-Facing Delivery Profile: Progress Report, Projects Handled, Changes Made & Pixel Reviews */}
      <Container className="py-14 sm:py-20">
        {/* 1. Progress Report */}
        <section aria-labelledby="progress-report-title" data-testid="staff-progress-report">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <Eyebrow className="mb-2">Progress report</Eyebrow>
              <h2 id="progress-report-title" className="h3">Delivery snapshot</h2>
            </div>
            <p className="text-small text-bone-400">Live metrics across active &amp; delivered builds</p>
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-lg border border-line bg-ink-900/70 p-4">
              <p className="text-[0.75rem] uppercase tracking-[0.08em] text-bone-400">Projects handled</p>
              <p className="num mt-2 font-display text-[1.75rem] font-semibold text-bone-50">{progressReport.totalProjects}</p>
              <p className="mt-1 text-[0.75rem] text-bone-400">{progressReport.activeProjects} active · {progressReport.completedProjects} completed</p>
            </div>
            <div className="rounded-lg border border-line bg-ink-900/70 p-4">
              <p className="text-[0.75rem] uppercase tracking-[0.08em] text-bone-400">Average progress</p>
              <p className="num mt-2 font-display text-[1.75rem] font-semibold text-forge-300">{progressReport.avgProgress}%</p>
              <Progress value={progressReport.avgProgress} className="mt-2" label="Average project progress" />
            </div>
            <div className="rounded-lg border border-line bg-ink-900/70 p-4">
              <p className="text-[0.75rem] uppercase tracking-[0.08em] text-bone-400">Milestones done</p>
              <p className="num mt-2 font-display text-[1.75rem] font-semibold text-[#7ed0a2]">
                {progressReport.milestonesCompleted}
                <span className="text-[1rem] font-normal text-bone-400"> / {progressReport.milestonesTotal}</span>
              </p>
              <p className="mt-1 text-[0.75rem] text-bone-400">Client-visible milestones</p>
            </div>
            <div className="rounded-lg border border-line bg-ink-900/70 p-4">
              <p className="text-[0.75rem] uppercase tracking-[0.08em] text-bone-400">On-track rate</p>
              <p className="num mt-2 font-display text-[1.75rem] font-semibold text-bone-50">{progressReport.onTrackRate}%</p>
              <p className="mt-1 text-[0.75rem] text-bone-400">Schedule health</p>
            </div>
            <div className="rounded-lg border border-line bg-ink-900/70 p-4">
              <p className="text-[0.75rem] uppercase tracking-[0.08em] text-bone-400">Pixel rating</p>
              <div className="mt-2.5">
                {dossier.rating.average !== null ? (
                  <PixelRating value={dossier.rating.average} size="sm" />
                ) : (
                  <span className="text-[0.875rem] text-bone-300">No ratings yet</span>
                )}
              </div>
              <p className="mt-1.5 text-[0.75rem] text-bone-400">{progressReport.changesDelivered} updates logged</p>
            </div>
          </div>
        </section>

        {/* 2. Projects Handled */}
        <section className="mt-14" aria-labelledby="projects-handled-title" data-testid="staff-projects-handled">
          <Eyebrow className="mb-2">Portfolio &amp; assignments</Eyebrow>
          <h2 id="projects-handled-title" className="h3">Projects handled</h2>
          {dossier.projects.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-line-strong p-6 text-small text-bone-400">
              No projects assigned yet.
            </p>
          ) : (
            <ul className="mt-6 grid gap-4 md:grid-cols-2">
              {dossier.projects.map((p) => (
                <li key={p.id} className="rounded-lg border border-line bg-ink-900/70 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      {p.logoDataUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={p.logoDataUrl}
                          alt={`${p.title} logo`}
                          className="h-10 w-10 shrink-0 rounded-full border border-line bg-ink-950 object-contain p-0.5"
                        />
                      ) : (
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line bg-ink-950 font-display text-sm font-semibold text-forge-400">
                          {p.title.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-display text-[1.0625rem] font-semibold text-bone-50">{p.title}</p>
                        <p className="num text-[0.75rem] text-bone-400">
                          {p.code}{p.categoryPath ? ` · ${p.categoryPath.split(">").map((s) => s.trim()).join(" → ")}` : ""}
                        </p>
                      </div>
                    </div>
                    <Badge tone={p.health === "on_track" ? "good" : p.health === "at_risk" ? "warn" : "bad"} dot>
                      {humanise(p.health)}
                    </Badge>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2 text-[0.75rem]">
                    <Badge tone={statusTone(p.status)}>{humanise(p.status)}</Badge>
                    {p.phase && <span className="text-bone-300">{p.phase}</span>}
                    {p.targetDate && <span className="ml-auto text-bone-400">Target {fmtDate(p.targetDate)}</span>}
                  </div>
                  <Progress value={p.progress} className="mt-4" label={`${p.title} progress`} />
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 3. Changes Made & 4. Client Reviews (Pixel Ratings) */}
        <div className="mt-14 grid gap-10 lg:grid-cols-12">
          <section className="lg:col-span-6" aria-labelledby="changes-made-title" data-testid="staff-changes-made">
            <Eyebrow className="mb-2">Change log</Eyebrow>
            <h2 id="changes-made-title" className="h3">Recent changes made</h2>
            {dossier.changesMade.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-line-strong p-5 text-small text-bone-400">
                Completed milestones and client-visible updates will appear here automatically.
              </p>
            ) : (
              <ol className="mt-5 space-y-3">
                {dossier.changesMade.map((c) => (
                  <li key={c.id} className="flex items-start gap-3 rounded-lg border border-line bg-ink-900/60 p-4">
                    <span
                      className={c.kind === "milestone" ? "mt-1.5 h-2 w-2 shrink-0 bg-[#7ed0a2]" : "mt-1.5 h-2 w-2 shrink-0 bg-forge-500"}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.875rem] font-medium text-bone-50">{c.title}</p>
                      <p className="mt-1 text-[0.75rem] text-bone-400">
                        {c.projectTitle} · {fmtDate(c.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="lg:col-span-6" aria-labelledby="client-reviews-title" data-testid="staff-pixel-reviews">
            <Eyebrow className="mb-2">Client feedback</Eyebrow>
            <h2 id="client-reviews-title" className="h3">Reviews &amp; Pixel Ratings</h2>

            <div className="mt-5 space-y-4">
              {dossier.reviews.length === 0 ? (
                <p className="rounded-lg border border-dashed border-line-strong p-5 text-small text-bone-400">
                  No client reviews yet. Be the first to rate {profile.name.split(" ")[0]} using Pixels below.
                </p>
              ) : (
                <ul className="space-y-3">
                  {dossier.reviews.map((rev) => (
                    <li key={rev.id} className="rounded-lg border border-line bg-ink-900/70 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-[0.875rem] font-semibold text-bone-50">{rev.authorName}</p>
                          <p className="text-[0.75rem] text-bone-400">
                            {rev.projectTitle ? `${rev.projectTitle} · ` : ""}{fmtDate(rev.createdAt)}
                          </p>
                        </div>
                        <PixelRating value={rev.pixelRating} size="sm" />
                      </div>
                      <p className="mt-3 text-[0.875rem] leading-relaxed text-bone-200">{rev.comment}</p>
                    </li>
                  ))}
                </ul>
              )}

              {viewer?.id !== profile.id && (
                <PixelReviewForm
                  staffUserId={profile.id}
                  staffName={profile.name}
                  projects={dossier.projects.map((p) => ({ id: p.id, title: p.title }))}
                  signedIn={Boolean(viewer)}
                />
              )}
            </div>
          </section>
        </div>

        <p className="mt-16 border-t border-line pt-8 text-small text-bone-400">
          <Link href="/people" className="link-line text-bone-200">All people</Link> · <Link href="/about" className="link-line text-bone-200">About the studio</Link>
        </p>
      </Container>
    </>
  );
}
