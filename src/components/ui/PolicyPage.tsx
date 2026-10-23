import Link from "next/link";
import { Container } from "./Container";
import { Eyebrow } from "./Eyebrow";
import { StaticPip } from "./StaticPip";
import { site } from "@/lib/content";
import type { Policy, PolicyBlock } from "@content/policies";

const num = (i: number) => String(i + 1).padStart(2, "0");

function Block({ block }: { block: PolicyBlock }) {
  if ("note" in block) {
    return <p className="policy-note border-l-2 border-forge-500 pl-5 font-display text-[1.25rem] leading-snug tracking-[-0.01em] text-bone-50">{block.note}</p>;
  }
  if ("list" in block) {
    return (
      <>
        {block.lead && <p>{block.lead}</p>}
        <ul>{block.list.map((item) => <li key={item}>{item}</li>)}</ul>
      </>
    );
  }
  return <p>{block.p}</p>;
}

/**
 * A public policy document: static, server-rendered and readable without
 * motion or script. Numbered, anchored sections with a contents list, a
 * summary up front, a restrained PiP aside, and a print layout.
 */
export function PolicyPage({ policy, related }: { policy: Policy; related: { href: string; label: string } }) {
  const contents = (
    <ol className="flex flex-col gap-1 text-small">
      {policy.sections.map((s, i) => (
        <li key={s.id}>
          <a href={`#${s.id}`} className="group flex gap-3 rounded-sm py-1 text-bone-400 hover:text-bone-50 focus-visible:text-bone-50">
            <span className="num w-6 shrink-0 text-bone-600 group-hover:text-forge-400" aria-hidden="true">{num(i)}</span>
            <span>{s.title}</span>
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <article className="policy-doc" data-policy={policy.path.slice(1)}>
      <header className="relative overflow-hidden border-b border-line">
        <div className="absolute inset-0 grid-lines opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent_85%)] print:hidden" aria-hidden="true" />
        <Container className="relative pt-32 pb-12 sm:pt-40 sm:pb-16 print:pt-0 print:pb-6">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-end">
            <div className="min-w-0 lg:col-span-8">
              <Eyebrow className="mb-6">{policy.eyebrow}</Eyebrow>
              <h1 className="h1 max-w-[20ch] text-balance">{policy.heading}</h1>
              <p className="lead mt-8 max-w-[40rem]">{policy.intro}</p>
              <p className="num mt-6 text-small text-bone-400" data-testid="policy-updated">
                Last updated <time dateTime={policy.updated.iso}>{policy.updated.label}</time>
              </p>
              <p className="hidden text-small print:mt-2 print:block">{site.name} · {site.url.replace(/^https?:\/\//, "")}{policy.path}</p>
            </div>
            <figure className="flex items-center gap-4 rounded-md border border-line bg-ink-900/70 p-4 lg:col-span-4 lg:justify-self-end print:hidden" data-testid="policy-pip">
              <StaticPip className="size-14 shrink-0" />
              <figcaption className="text-small text-bone-200">
                <span className="block text-bone-50">“{policy.pipLine}”</span>
                <span className="mt-1 block font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-bone-600">PiP, studio mascot</span>
              </figcaption>
            </figure>
          </div>
        </Container>
      </header>

      <Container className="section-y print:py-0">
        <div className="grid gap-12 lg:grid-cols-12">
          <aside className="hidden lg:col-span-3 lg:block print:hidden">
            <nav aria-label="On this page" className="sticky top-28 max-h-[calc(100svh-8rem)] overflow-y-auto pr-2">
              <p className="eyebrow mb-4">On this page</p>
              {contents}
            </nav>
          </aside>

          <div className="min-w-0 lg:col-span-8 lg:col-start-5">
            <section aria-labelledby="policy-summary-title" className="policy-summary rounded-md border border-line bg-ink-900 p-6 sm:p-8" data-testid="policy-summary">
              <h2 id="policy-summary-title" className="eyebrow mb-5">{policy.summaryTitle}</h2>
              <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                {policy.summary.map((row) => (
                  <div key={row.label} className="min-w-0 border-t border-line pt-4">
                    <dt className="font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-bone-400">{row.label}</dt>
                    <dd className="mt-1.5 font-display text-[1.125rem] leading-snug text-bone-50">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <details className="mt-8 rounded-md border border-line bg-ink-900/60 p-5 lg:hidden print:hidden" data-testid="policy-contents-mobile">
              <summary className="cursor-pointer font-mono text-[0.75rem] uppercase tracking-[0.12em] text-bone-200">Contents · {policy.sections.length} sections</summary>
              <nav aria-label="On this page" className="mt-4">{contents}</nav>
            </details>

            <div className="mt-4">
              {policy.sections.map((s, i) => (
                <section key={s.id} id={s.id} aria-labelledby={`${s.id}-title`} className="policy-section scroll-mt-28 border-t border-line pt-10 mt-12 first:mt-10">
                  <div className="flex items-baseline gap-4">
                    <span className="num text-[0.8125rem] text-forge-400" aria-hidden="true">{num(i)}</span>
                    <h2 id={`${s.id}-title`} className="min-w-0 flex-1 font-display text-h3 font-semibold leading-tight tracking-[-0.015em] text-bone-50">{s.title}</h2>
                    <a href={`#${s.id}`} className="self-center rounded-sm px-1 font-mono text-[0.8125rem] text-bone-600 hover:text-forge-400 print:hidden" aria-label={`Link to this section: ${s.title}`}>#</a>
                  </div>
                  <div className="prose-pf mt-5 max-w-prose">
                    {s.blocks.map((b, j) => <Block key={j} block={b} />)}
                  </div>
                </section>
              ))}
            </div>

            <footer className="mt-16 flex flex-col gap-4 border-t border-line pt-8 text-small text-bone-400 sm:flex-row sm:items-center sm:justify-between">
              <p>Questions about this policy? Write to <a href={`mailto:${site.email}`} className="link-line text-bone-50">{site.email}</a>.</p>
              <p className="flex gap-6 print:hidden">
                <Link href={related.href} className="link-line text-bone-200 hover:text-bone-50">{related.label} →</Link>
                <a href="#main" className="link-line text-bone-200 hover:text-bone-50">Back to top ↑</a>
              </p>
            </footer>
          </div>
        </div>
      </Container>
    </article>
  );
}
