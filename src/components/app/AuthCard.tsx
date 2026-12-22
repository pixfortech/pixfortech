import type { ReactNode } from "react";

export function AuthCard({ title, lead, eyebrow, children, footer }: { title: string; lead?: string; eyebrow?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="w-full max-w-[26rem]">
      <div className="relative overflow-hidden rounded-lg border border-line bg-ink-850/90 p-6 shadow-2 backdrop-blur-md sm:p-8">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-forge-500/70 to-transparent" aria-hidden="true" />
        <span className="pointer-events-none absolute right-4 top-4 h-2 w-2 rounded-[1px] bg-forge-500/80" aria-hidden="true" />
        {eyebrow && <p className="mb-2 font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-forge-400" data-testid="auth-eyebrow">{eyebrow}</p>}
        <h1 className="font-display text-[1.5rem] font-semibold tracking-[-0.02em] text-bone-50">{title}</h1>
        {lead && <p className="mt-2 text-[0.875rem] text-bone-400">{lead}</p>}
        <div className="mt-6">{children}</div>
      </div>
      {footer && <div className="mt-4 text-center text-[0.8125rem] text-bone-400">{footer}</div>}
    </div>
  );
}
