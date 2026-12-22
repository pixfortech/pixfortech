import { getSessionUser } from "@/server/auth/session";
import { authorizePreviewRelease } from "@/server/services/releases";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HOP_BY_HOP = new Set([
  "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
  "te", "trailer", "transfer-encoding", "upgrade", "host", "cookie",
  "content-length", "accept-encoding",
]);

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function errorHtml(status: number, title: string, detail: string) {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#101013;color:#f4f1ea;font-family:system-ui,sans-serif;padding:24px}main{max-width:440px;border:1px solid rgba(244,241,234,.14);border-radius:12px;padding:24px;background:#141418}h1{font-size:1.125rem;margin:0 0 8px}p{font-size:.875rem;color:#cfcbc2;margin:0;line-height:1.5}</style></head><body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(detail)}</p></main></body></html>`,
    {
      status,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "private, no-store, max-age=0",
        "x-robots-tag": "noindex, nofollow",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'",
      },
    },
  );
}

/**
 * Authenticated, session-bound reverse-proxy gateway for private staging previews.
 *
 * Security invariants enforced on EVERY request (HTML, assets, form POSTs, APIs):
 * - Re-checks the Better Auth session (logout / expiry immediately revokes access)
 * - Re-checks project tenancy & permissions (a copied URL cannot be opened by another user)
 * - Strips portal cookies before forwarding to the isolated staging origin
 * - Rejects unapproved origins, disabled projects, and expired builds
 * - Injects server-side upstream preview secret so staging hosts stay private
 * - Rewrites root-relative paths in HTML so navigation and forms stay inside the gateway
 */
async function proxyPreview(req: Request, ctx: { params: Promise<{ releaseId: string; path?: string[] }> }) {
  const { releaseId, path: segments = [] } = await ctx.params;

  const user = await getSessionUser();
  if (!user) {
    return errorHtml(401, "Sign in required", "Your session has ended. Sign in to the Pixel Forge portal to view this private preview.");
  }

  const authz = await authorizePreviewRelease(user, releaseId);
  if (!authz.ok) {
    return errorHtml(authz.status, authz.status === 410 ? "Preview expired" : "Preview unavailable", authz.reason);
  }

  // Build upstream target URL within the verified allowed origin
  const reqUrl = new URL(req.url);
  const subPath = segments.join("/");
  const targetUrl = new URL(subPath ? `/${subPath}` : authz.upstreamUrl.pathname, authz.upstreamUrl.origin);
  targetUrl.search = reqUrl.search;

  // Guard against path traversal escaping the approved origin
  if (targetUrl.origin !== authz.upstreamUrl.origin) {
    return errorHtml(403, "Blocked navigation", "Preview requests may only target the approved staging origin.");
  }

  // Forward headers with portal cookies stripped
  const upstreamHeaders = new Headers();
  req.headers.forEach((value, key) => {
    if (!HOP_BY_HOP.has(key.toLowerCase())) {
      upstreamHeaders.set(key, value);
    }
  });
  upstreamHeaders.set("x-pixelforge-preview", "1");
  upstreamHeaders.set("x-pixelforge-release-id", releaseId);
  if (process.env.STAGING_PREVIEW_UPSTREAM_SECRET) {
    upstreamHeaders.set("x-pixelforge-preview-secret", process.env.STAGING_PREVIEW_UPSTREAM_SECRET);
  }

  const method = req.method.toUpperCase();
  const body = method === "GET" || method === "HEAD" ? undefined : await req.arrayBuffer();

  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(targetUrl, {
      method,
      headers: upstreamHeaders,
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    return errorHtml(502, "Staging preview unreachable", "The staging deployment did not respond. Please try refreshing in a moment.");
  }

  // Detect upstream framing refusal headers
  const xfo = (upstreamRes.headers.get("x-frame-options") ?? "").toUpperCase();
  const upstreamCsp = upstreamRes.headers.get("content-security-policy") ?? "";
  const blocksFraming = xfo === "DENY" || /frame-ancestors\s+[^;]*'none'/i.test(upstreamCsp);

  const gatewayPrefix = `/api/preview/${releaseId}`;
  const outHeaders = new Headers();
  upstreamRes.headers.forEach((value, key) => {
    const low = key.toLowerCase();
    if (["transfer-encoding", "content-encoding", "content-length", "set-cookie", "x-frame-options", "content-security-policy"].includes(low)) return;
    outHeaders.set(key, value);
  });

  // Rewrite redirects within the same staging origin back through the gateway
  const location = upstreamRes.headers.get("location");
  if (location) {
    try {
      const locUrl = new URL(location, targetUrl);
      if (locUrl.origin === authz.upstreamUrl.origin) {
        const rel = locUrl.pathname.startsWith("/") ? locUrl.pathname : `/${locUrl.pathname}`;
        outHeaders.set("location", `${gatewayPrefix}${rel}${locUrl.search}`);
      }
    } catch {
      // ignore invalid redirect
    }
  }

  outHeaders.set("cache-control", "private, no-store, max-age=0");
  outHeaders.set("x-robots-tag", "noindex, nofollow");
  outHeaders.set("x-content-type-options", "nosniff");
  outHeaders.set("content-security-policy", blocksFraming ? "frame-ancestors 'none'" : "frame-ancestors 'self'");
  if (blocksFraming) outHeaders.set("x-frame-options", "DENY");

  const contentType = upstreamRes.headers.get("content-type") ?? "";
  if (contentType.includes("text/html")) {
    let html = await upstreamRes.text();
    // Rewrite root-relative href/src/action attributes so clicks and forms stay inside the authenticated gateway
    html = html
      .replace(/(href|src|action)=("\/(?!\/|api\/preview\/))/gi, `$1="${gatewayPrefix}/`)
      .replace(/(href|src|action)=('\/(?!\/|api\/preview\/))/gi, `$1='${gatewayPrefix}/`);
    return new Response(html, { status: upstreamRes.status, headers: outHeaders });
  }

  return new Response(upstreamRes.body, { status: upstreamRes.status, headers: outHeaders });
}

export async function GET(req: Request, ctx: { params: Promise<{ releaseId: string; path?: string[] }> }) {
  return proxyPreview(req, ctx);
}
export async function POST(req: Request, ctx: { params: Promise<{ releaseId: string; path?: string[] }> }) {
  return proxyPreview(req, ctx);
}
export async function PUT(req: Request, ctx: { params: Promise<{ releaseId: string; path?: string[] }> }) {
  return proxyPreview(req, ctx);
}
export async function PATCH(req: Request, ctx: { params: Promise<{ releaseId: string; path?: string[] }> }) {
  return proxyPreview(req, ctx);
}
export async function DELETE(req: Request, ctx: { params: Promise<{ releaseId: string; path?: string[] }> }) {
  return proxyPreview(req, ctx);
}
