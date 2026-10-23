import Link from "next/link";
import { site } from "@/lib/content";
import { Monogram } from "@/components/ui/Logo";
import { LocalTime } from "./LocalTime";
import { nav } from "@/lib/navigation";
import { PixelCounterLine } from "@/pixel/PixelCounter";
import { AccountControl } from "./AccountMenu";
import { PipRestore } from "@/pixel/mascot/PipRestore";

const secondary = [
  { href: "/technologies", label: "Technologies" },
  { href: "/careers", label: "Careers" },
  { href: "/contact", label: "Contact" },
];
const socialLabels: Record<string, string> = { linkedin: "LinkedIn", instagram: "Instagram", github: "GitHub", x: "X" };

const legal = [
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/workplace-policy", label: "Workplace Policy" },
  { href: "/vaccination-policy", label: "Vaccination Policy" },
];

export function Footer() {
  const socials = Object.entries(site.social).filter(([, url]) => Boolean(url));
  const year = new Date().getFullYear();

  return (
    <footer className="relative mt-(--section-y) border-t border-line bg-ink-950 overflow-hidden">
      <div className="container-x pt-16 pb-8 sm:pt-20">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <Link href="/" className="inline-flex items-center gap-3 text-bone-50 rounded-xs" aria-label="Pixel Forge Technologies, home">
              <Monogram size={32} />
              <span className="font-display text-xl font-semibold tracking-[-0.02em]">Pixel Forge Technologies</span>
            </Link>
            <p className="mt-6 max-w-sm text-bone-400 text-small">{site.tagline}</p>
            <p className="mt-3 text-small text-bone-200">{site.location}</p>
            <div className="mt-8 flex flex-col gap-2 text-small">
              <a href={`mailto:${site.email}`} className="link-line w-fit text-bone-50">{site.email}</a>
              {site.phone && <a href={`tel:${site.phone}`} className="link-line w-fit text-bone-50">{site.phone}</a>}
              <LocalTime timezone={site.timezone} label="Studio time," />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7 lg:col-start-7">
            <div>
              <h2 className="eyebrow mb-5">Navigate</h2>
              <ul className="flex flex-col gap-3 text-small">
                {nav.map((n) => (
                  <li key={n.href}><Link href={n.href} className="link-line text-bone-200 hover:text-bone-50">{n.label}</Link></li>
                ))}
              </ul>
            </div>
            <div>
              <h2 className="eyebrow mb-5">Studio</h2>
              <ul className="flex flex-col gap-3 text-small">
                {secondary.map((n) => (
                  <li key={n.href}><Link href={n.href} className="link-line text-bone-200 hover:text-bone-50">{n.label}</Link></li>
                ))}
                {legal.map((n) => (
                  <li key={n.href}><Link href={n.href} className="link-line text-bone-200 hover:text-bone-50">{n.label}</Link></li>
                ))}
                <li><AccountControl variant="footer" /></li>
              </ul>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <h2 className="eyebrow mb-5">Elsewhere</h2>
              {socials.length ? (
                <ul className="flex flex-col gap-3 text-small">
                  {socials.map(([key, url]) => (
                    <li key={key}>
                      <a href={url} className="link-line text-bone-200 hover:text-bone-50" rel="me noopener" target="_blank">{socialLabels[key] ?? key}</a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-small text-bone-600">Social profiles are being forged. Soon.</p>
              )}
            </div>
          </div>
        </div>

        {/* Brand close: the promise, sized to the longest line so nothing clips at any width */}
        <div className="relative mt-16 select-none sm:mt-24" data-testid="footer-brand-close">
          <div className="pixel-rule mb-6" />
          <p className="text-center font-display font-bold uppercase leading-[0.86] tracking-[-0.045em] text-[clamp(1.75rem,11.4vw,10.25rem)] text-bone-50/90">
            <span className="block whitespace-nowrap">Every pixel<span className="text-forge-500">.</span></span>
            <span className="block whitespace-nowrap">Accounted for<span className="text-forge-500">.</span></span>
          </p>
        </div>

        <div className="mt-8 flex flex-col gap-4 border-t border-line pt-6 pb-16 text-[0.8125rem] text-bone-600 sm:pb-12 lg:flex-row lg:items-start lg:justify-between lg:pb-0">
          <div className="flex flex-col gap-1">
            <p>© {year} {site.legalName}. All rights reserved.</p>
            <p>{site.footerLine}</p>
          </div>
          <div className="flex flex-col gap-3 lg:items-end">
            <PixelCounterLine className="max-w-md text-bone-400 lg:pr-24" />
            <PipRestore />
          </div>
        </div>
      </div>
    </footer>
  );
}
