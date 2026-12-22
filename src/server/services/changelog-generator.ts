import { createHmac, timingSafeEqual } from "node:crypto";

export type ChangelogEntries = {
  added: string[];
  improved: string[];
  fixed: string[];
  removed: string[];
};

export type StructuredChangelogInput = {
  summary?: string | null;
  added?: string[];
  improved?: string[];
  fixed?: string[];
  removed?: string[];
  testingInstructions?: string | null;
};

export type GenerateChangelogInput = {
  structured?: StructuredChangelogInput | null;
  publicPrSummaries?: string[];
  resolvedRequests?: { id: string; ref: string; title: string; type: string }[];
  forbiddenTerms?: string[];
  isFirstRelease?: boolean;
};

export type GeneratedChangelog = {
  summary: string;
  entries: ChangelogEntries;
  testingInstructions: string | null;
  needsEnrichment: boolean;
};

const SECRET_PATTERNS = [
  /\b(sk_live|sk_test|pk_live|ghp_|gho_|ghu_|github_pat_|AKIA[0-9A-Z]{16}|xox[baprs]-|Bearer\s+[A-Za-z0-9._-]{12,})/i,
  /\b[A-Fa-f0-9]{32,}\b/,
  /(password|secret|api[_-]?key|token|private[_-]?key)\s*[:=]\s*\S+/i,
];

const INTERNAL_PATTERNS = [
  /^\s*(internal|wip|chore|refactor|ci|build|merge\s+branch|merge\s+pull\s+request|revert\s+")[:(\s]/i,
  /\b(INTERNAL[-_\s]?ONLY|DO\s+NOT\s+SHARE|stack\s*trace|at\s+\S+\.(ts|js|tsx|jsx):\d+)/i,
  /https?:\/\/(github\.com|gitlab\.com|bitbucket\.org|linear\.app|jira\.|localhost:\d+|127\.0\.0\.1)/i,
  /\b[A-Z]{2,6}-\d{2,6}\b/, // internal ticket IDs like ENG-142, JIRA-99 (PF-REQ handled separately)
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/, // email addresses
];

/**
 * Sanitises a candidate changelog line so raw commits, internal tickets,
 * secrets, source URLs, developer logs, or other client names never reach clients.
 * Returns null if the line is unsafe or empty after cleaning.
 */
export function sanitizeClientText(raw: string | null | undefined, forbiddenTerms: string[] = []): string | null {
  if (!raw) return null;
  const line = raw.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim();
  if (line.length < 4 || line.length > 280) return null;
  for (const re of SECRET_PATTERNS) {
    if (re.test(line)) return null;
  }
  for (const re of INTERNAL_PATTERNS) {
    if (re.test(line)) return null;
  }
  const lower = line.toLowerCase();
  for (const term of forbiddenTerms) {
    const clean = term.trim().toLowerCase();
    if (clean.length >= 3 && lower.includes(clean)) return null;
  }
  return line;
}

function dedupe(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const key = item.toLowerCase().replace(/[.!\s]+$/g, "");
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

function classifyPrSummary(line: string): keyof ChangelogEntries {
  if (/^(fix|fixed|resolve|resolved|repair|correct)/i.test(line)) return "fixed";
  if (/^(add|added|introduce|introduced|new\s)/i.test(line)) return "added";
  if (/^(remove|removed|retire|retired|drop|dropped)/i.test(line)) return "removed";
  return "improved";
}

/**
 * Generates plain-language, client-friendly release notes from verified structured
 * metadata, explicitly public PR summaries, and linked client-visible resolved requests.
 * Never fabricates changes: when no safe details exist, publishes a truthful minimal
 * entry and sets `needsEnrichment: true`.
 */
export function generateClientChangelog(input: GenerateChangelogInput): GeneratedChangelog {
  const forbidden = input.forbiddenTerms ?? [];
  const entries: ChangelogEntries = { added: [], improved: [], fixed: [], removed: [] };

  const s = input.structured;
  if (s) {
    for (const item of s.added ?? []) {
      const clean = sanitizeClientText(item, forbidden);
      if (clean) entries.added.push(clean);
    }
    for (const item of s.improved ?? []) {
      const clean = sanitizeClientText(item, forbidden);
      if (clean) entries.improved.push(clean);
    }
    for (const item of s.fixed ?? []) {
      const clean = sanitizeClientText(item, forbidden);
      if (clean) entries.fixed.push(clean);
    }
    for (const item of s.removed ?? []) {
      const clean = sanitizeClientText(item, forbidden);
      if (clean) entries.removed.push(clean);
    }
  }

  for (const pr of input.publicPrSummaries ?? []) {
    const clean = sanitizeClientText(pr, forbidden);
    if (clean) entries[classifyPrSummary(clean)].push(clean);
  }

  for (const req of input.resolvedRequests ?? []) {
    const clean = sanitizeClientText(req.title, forbidden);
    if (!clean) continue;
    const bucket: keyof ChangelogEntries =
      req.type === "bug" ? "fixed" : req.type === "feature" ? "added" : "improved";
    entries[bucket].push(clean);
  }

  entries.added = dedupe(entries.added);
  entries.improved = dedupe(entries.improved);
  entries.fixed = dedupe(entries.fixed);
  entries.removed = dedupe(entries.removed);

  const totalEntries = entries.added.length + entries.improved.length + entries.fixed.length + entries.removed.length;
  const cleanSummary = sanitizeClientText(s?.summary, forbidden);
  const cleanTesting = sanitizeClientText(s?.testingInstructions, forbidden);

  if (totalEntries === 0 && !cleanSummary) {
    return {
      summary: input.isFirstRelease ? "Your first preview is ready for testing" : "A new preview is ready for testing",
      entries,
      testingInstructions: cleanTesting,
      needsEnrichment: true,
    };
  }

  const derivedSummary =
    cleanSummary ??
    entries.added[0] ??
    entries.fixed[0] ??
    entries.improved[0] ??
    entries.removed[0] ??
    "A new preview is ready for testing";

  return {
    summary: derivedSummary,
    entries,
    testingInstructions: cleanTesting,
    needsEnrichment: false,
  };
}

/** Matches a git branch against an exact name or simple glob rule (e.g. "staging", "release/*"). */
export function matchesBranchRule(branch: string | null | undefined, rule: string): boolean {
  if (!branch) return false;
  const trimmedRule = rule.trim();
  if (!trimmedRule) return false;
  if (trimmedRule === "*") return true;
  const normalizedBranch = branch.replace(/^refs\/heads\//, "");
  const escaped = trimmedRule.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`).test(normalizedBranch);
}

/**
 * Validates that a preview URL is a safe http(s) URL without embedded credentials
 * whose exact origin matches the project's configured `allowedOrigin`.
 */
export function matchesAllowedOrigin(previewUrl: string | null | undefined, allowedOrigin: string | null | undefined): boolean {
  if (!previewUrl || !allowedOrigin) return false;
  try {
    const u = new URL(previewUrl);
    const allowed = new URL(allowedOrigin);
    if (!["http:", "https:"].includes(u.protocol)) return false;
    if (u.username || u.password) return false;
    return u.origin === allowed.origin;
  } catch {
    return false;
  }
}

/**
 * For shared repositories / monorepos, confirms whether any changed file path affects
 * this project's subdirectory or declared shared dependencies.
 */
export function matchesSharedRepoPaths(
  changedPaths: string[] | undefined,
  projectSubdir: string | null | undefined,
  sharedDeps: string[] = [],
): boolean {
  const subdir = projectSubdir?.trim().replace(/^\/+|\/+$/g, "");
  if (!subdir) return true; // dedicated repo, not a shared repo
  if (!changedPaths || changedPaths.length === 0) return false;
  const prefixes = [subdir, ...sharedDeps.map((d) => d.trim().replace(/^\/+|\/+$/g, "")).filter(Boolean)];
  return changedPaths.some((p) => {
    const norm = p.replace(/^\/+/, "");
    return prefixes.some((pref) => norm === pref || norm.startsWith(`${pref}/`));
  });
}

/** Constant-time HMAC-SHA256 webhook signature verification (`sha256=<hex>` or raw `<hex>`). */
export function verifyWebhookSignature(rawBody: string, signatureHeader: string | null, secret: string | null | undefined): boolean {
  if (!signatureHeader || !secret) return false;
  const provided = signatureHeader.startsWith("sha256=") ? signatureHeader.slice(7).trim() : signatureHeader.trim();
  if (!/^[a-f0-9]{64}$/i.test(provided)) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(provided.toLowerCase(), "utf8");
  const b = Buffer.from(expected.toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Sanitises a client-reported page path for feedback/issue forms. */
export function sanitizePagePath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    // If a full URL was pasted, keep only pathname + search (no credentials, no origin).
    if (/^https?:\/\//i.test(trimmed)) {
      const u = new URL(trimmed);
      return (u.pathname + u.search).slice(0, 240);
    }
  } catch {
    return null;
  }
  const normalized = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return normalized.replace(/[\r\n<>]/g, "").slice(0, 240);
}
