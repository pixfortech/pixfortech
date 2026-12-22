import { NextResponse } from "next/server";
import { z } from "zod";
import { STAGING_PROVIDERS, RELEASE_STAGES } from "@/server/db/schema";
import { ingestDeploymentEvent, verifyDeploymentWebhookAuth } from "@/server/services/releases";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const structuredSchema = z.object({
  summary: z.string().max(400).optional().nullable(),
  added: z.array(z.string().max(400)).max(40).optional(),
  improved: z.array(z.string().max(400)).max(40).optional(),
  fixed: z.array(z.string().max(400)).max(40).optional(),
  removed: z.array(z.string().max(400)).max(40).optional(),
  testingInstructions: z.string().max(600).optional().nullable(),
});

const eventSchema = z.object({
  provider: z.enum(STAGING_PROVIDERS).default("custom"),
  projectId: z.string().min(1).optional(),
  hostingProjectId: z.string().min(1).optional(),
  repositoryId: z.string().min(1).optional(),
  branch: z.string().min(1).max(200).optional(),
  environment: z.string().min(1).max(80).default("staging"),
  deploymentId: z.string().min(1).max(200),
  commitSha: z.string().max(80).optional(),
  version: z.string().max(40).optional(),
  status: z.enum(["building", "ready", "failed", "cancelled"]),
  previewUrl: z.string().max(500).optional(),
  releaseStage: z.enum(RELEASE_STAGES).optional(),
  deployedAt: z.union([z.string(), z.number()]).optional(),
  expiresAt: z.union([z.string(), z.number()]).nullable().optional(),
  timezone: z.string().max(60).optional(),
  changedPaths: z.array(z.string().max(400)).max(500).optional(),
  changelog: structuredSchema.optional(),
  publicPrSummaries: z.array(z.string().max(400)).max(40).optional(),
  resolvedRequestIds: z.array(z.string().min(1).max(80)).max(40).optional(),
  errorMessage: z.string().max(400).optional(),
});

/**
 * Authenticated deployment event receiver for CI / hosting providers
 * (Vercel, Netlify, Cloudflare Pages, GitHub Actions, or custom webhooks).
 *
 * Requires HMAC-SHA256 signature in `x-pixelforge-signature`, `x-hub-signature-256`,
 * or `x-vercel-signature` verified against the project's webhook secret or
 * `STAGING_WEBHOOK_SECRET`.
 */
export async function POST(req: Request) {
  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json({ ok: false, error: "Unable to read request body." }, { status: 400 });
  }

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = eventSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid deployment event payload.", issues: parsed.error.issues.map((i) => i.message) }, { status: 400 });
  }

  const signature =
    req.headers.get("x-pixelforge-signature") ??
    req.headers.get("x-hub-signature-256") ??
    req.headers.get("x-vercel-signature");

  if (!verifyDeploymentWebhookAuth(rawBody, signature, parsed.data)) {
    return NextResponse.json({ ok: false, error: "Invalid or missing webhook signature." }, { status: 401 });
  }

  const result = await ingestDeploymentEvent(parsed.data);
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.reason }, { status: result.status });
  }

  return NextResponse.json(result, { status: 200 });
}
